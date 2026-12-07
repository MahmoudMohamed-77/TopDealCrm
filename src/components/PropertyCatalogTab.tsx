import { useEffect, useMemo, useState } from 'react';
import {
  Building2,
  Camera,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  Film,
  FolderOpen,
  FolderSync,
  ImageOff,
  Loader2,
  Lock,
  PauseCircle,
  Play,
  RefreshCw,
  Search,
  SlidersHorizontal,
  Star,
  Unlock,
  XCircle,
} from 'lucide-react';
import { getCachedGoogleAccessToken } from '../services/googleAuth';
import {
  DEFAULT_DRIVE_PHOTOS_FOLDER_URL,
  extractDriveFolderId,
  fetchMediaInDriveFolder,
  fetchPublicDriveMediaBatchFromServer,
  type FolderMediaPayload,
} from '../services/googleDrivePhotos';
import { EL_SHOROUK_DISTRICTS, type PropertyUnit, type UserRole } from '../types';
import { formatEgp } from '../utils/format';
import { DriveImage } from './DriveImage';

export interface DriveSyncMeta {
  folderName: string;
  totalUnits: number;
  totalPhotos: number;
  sheetTitle?: string;
  mode?: 'PUBLIC_DRIVE' | 'OAUTH_DRIVE';
  syncedAt: string;
}

interface PropertyCatalogTabProps {
  title: string;
  subtitle: string;
  units: PropertyUnit[];
  loading: boolean;
  activeRole: UserRole;
  realMotherCount?: number | null;
  driveFolderUrl?: string;
  savedSheetUrl?: string;
  syncingDrive?: boolean;
  driveSyncStatus?: string;
  driveSyncMeta?: DriveSyncMeta | null;
  onRefreshPublicDrive?: (folderUrl: string) => Promise<void>;
  onSyncGoogleDrive?: (folderUrl: string, optionalSheetUrl?: string) => Promise<void>;
  onSelectUnit: (unit: PropertyUnit) => void;
  onOpenSellerModal: () => void;
}

const PRICE_RANGES = [
  { id: 'all', label: 'كل الأسعار' },
  { id: 'under_5m', label: 'أقل من 5 مليون' },
  { id: '5m_8m', label: '5 إلى 8 مليون' },
  { id: 'over_8m', label: 'أكثر من 8 مليون' },
] as const;

const PAGE_SIZE = 24;

export function PropertyCatalogTab({
  title,
  subtitle,
  units,
  loading,
  activeRole,
  realMotherCount,
  driveFolderUrl = DEFAULT_DRIVE_PHOTOS_FOLDER_URL,
  savedSheetUrl = '',
  syncingDrive = false,
  driveSyncStatus = '',
  driveSyncMeta = null,
  onRefreshPublicDrive,
  onSyncGoogleDrive,
  onSelectUnit,
  onOpenSellerModal,
}: PropertyCatalogTabProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [districtFilter, setDistrictFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [priceFilter, setPriceFilter] = useState<string>('all');
  const [brokenImages, setBrokenImages] = useState<Record<number, boolean>>({});
  const [currentPage, setCurrentPage] = useState(1);
  const [showAdvancedDriveInputs, setShowAdvancedDriveInputs] = useState(false);
  const [folderUrlInput, setFolderUrlInput] = useState(driveFolderUrl);
  const [sheetUrlInput, setSheetUrlInput] = useState(savedSheetUrl);

  // Real Drive photos & videos resolved per folderId for the currently visible 24 cards
  const [mediaByFolderId, setMediaByFolderId] = useState<Record<string, FolderMediaPayload>>({});
  const [loadingFolderIds, setLoadingFolderIds] = useState<Record<string, boolean>>({});

  useEffect(() => {
    setFolderUrlInput(driveFolderUrl);
  }, [driveFolderUrl]);

  useEffect(() => {
    if (savedSheetUrl) setSheetUrlInput(savedSheetUrl);
  }, [savedSheetUrl]);

  const districtOptions = useMemo(() => {
    const counts = new Map<string, number>();
    for (const u of units) {
      if (u.district) {
        counts.set(u.district, (counts.get(u.district) || 0) + 1);
      }
    }
    if (counts.size > 0) {
      return Array.from(counts.entries())
        .sort((a, b) => b[1] - a[1])
        .map(([name, count]) => ({ name, label: `${name} (${count})` }));
    }
    return EL_SHOROUK_DISTRICTS.map((d) => ({ name: d, label: d }));
  }, [units]);

  const filteredUnits = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return units.filter((u) => {
      if (districtFilter !== 'all' && u.district !== districtFilter) return false;
      if (statusFilter !== 'all' && u.status !== statusFilter) return false;
      if (priceFilter === 'under_5m' && (u.price_egp <= 0 || u.price_egp >= 5_000_000)) return false;
      if (
        priceFilter === '5m_8m' &&
        (u.price_egp < 5_000_000 || u.price_egp > 8_000_000)
      ) {
        return false;
      }
      if (priceFilter === 'over_8m' && u.price_egp <= 8_000_000) return false;

      if (q) {
        const haystack =
          `${u.code} ${u.district} ${u.title} ${u.public_notes} ${u.unit_type} ${u.drive_category_path || ''} ${u.assigned_sales_name}`.toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });
  }, [units, searchQuery, districtFilter, statusFilter, priceFilter]);

  const totalPages = Math.max(1, Math.ceil(filteredUnits.length / PAGE_SIZE));
  const safePage = Math.min(currentPage, totalPages);

  useEffect(() => {
    setCurrentPage(1);
  }, [searchQuery, districtFilter, statusFilter, priceFilter, units.length]);

  const pagedUnits = useMemo(() => {
    const start = (safePage - 1) * PAGE_SIZE;
    return filteredUnits.slice(start, start + PAGE_SIZE);
  }, [filteredUnits, safePage]);

  // Batch-load REAL Google Drive photos & videos for the currently visible 24 cards
  useEffect(() => {
    const missingFolderIds = pagedUnits
      .map((u) => u.drive_folder_id || extractDriveFolderId(u.drive_folder_url))
      .filter((fid): fid is string => Boolean(fid))
      .filter((fid) => !mediaByFolderId[fid]);

    const uniqueMissing = Array.from(new Set(missingFolderIds));
    if (uniqueMissing.length === 0) return;

    let active = true;
    setLoadingFolderIds((prev) => {
      const next = { ...prev };
      for (const fid of uniqueMissing) next[fid] = true;
      return next;
    });

    const token = getCachedGoogleAccessToken();

    const loadBatch = async () => {
      try {
        if (token) {
          // Authenticated Drive API v3 (supports private folders too)
          const batchEntries: Record<string, FolderMediaPayload> = {};
          for (let i = 0; i < uniqueMissing.length; i += 6) {
            if (!active) break;
            const chunk = uniqueMissing.slice(i, i + 6);
            const settled = await Promise.all(
              chunk.map(async (fid) => {
                const payload = await fetchMediaInDriveFolder(fid, token);
                return [fid, payload] as const;
              })
            );
            for (const [fid, payload] of settled) {
              batchEntries[fid] = payload;
            }
            if (active) {
              setMediaByFolderId((prev) => ({ ...prev, ...batchEntries }));
            }
          }
        } else {
          // Fast server-side batch proxy for public Google Drive folder (1 single HTTP request for all 24 cards!)
          const res = await fetchPublicDriveMediaBatchFromServer(uniqueMissing);
          if (active) {
            setMediaByFolderId((prev) => ({ ...prev, ...res }));
          }
        }
      } catch {
        // Ignore transient network errors
      } finally {
        if (active) {
          setLoadingFolderIds((prev) => {
            const next = { ...prev };
            for (const fid of uniqueMissing) delete next[fid];
            return next;
          });
        }
      }
    };

    loadBatch();

    return () => {
      active = false;
    };
  }, [pagedUnits, driveSyncMeta?.syncedAt, mediaByFolderId]);

  const hasActiveFilters =
    searchQuery.trim() !== '' ||
    districtFilter !== 'all' ||
    statusFilter !== 'all' ||
    priceFilter !== 'all';

  const resetFilters = () => {
    setSearchQuery('');
    setDistrictFilter('all');
    setStatusFilter('all');
    setPriceFilter('all');
  };

  const hasGoogleToken = Boolean(getCachedGoogleAccessToken());

  return (
    <div className="space-y-6">
      {/* Header & Count */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900 dark:text-white tracking-tight">
            {title}
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">{subtitle}</p>
        </div>
        <div className="text-xs text-slate-500 dark:text-slate-400 flex flex-wrap items-center gap-3 whitespace-nowrap">
          <span>
            المعروض:{' '}
            <strong className="font-mono-tabular text-slate-900 dark:text-white">
              {filteredUnits.length}
            </strong>{' '}
            من <span className="font-mono-tabular font-bold">{units.length}</span> وحدة فعلية
          </span>
          {typeof realMotherCount === 'number' && realMotherCount > 0 && (
            <>
              <span aria-hidden="true">·</span>
              <span className="text-emerald-600 dark:text-emerald-400 font-bold">
                إجمالي Admin Mother:{' '}
                <span className="font-mono-tabular">{realMotherCount}</span> وحدة
              </span>
            </>
          )}
          {activeRole === 'SALES' && (
            <>
              <span aria-hidden="true">·</span>
              <span className="inline-flex items-center gap-1 text-[#D4AF37] font-semibold">
                <Lock className="w-3.5 h-3.5" />
                حماية أرقام الملاك مفعلة
              </span>
            </>
          )}
        </div>
      </div>

      {/* Live Google Drive Real Units, Photos & Videos Sync Bar */}
      {(onRefreshPublicDrive || onSyncGoogleDrive) && (
        <div className="rounded-xl border border-[#D4AF37]/40 bg-gradient-to-l from-[#D4AF37]/10 via-white to-white dark:from-[#D4AF37]/10 dark:via-[#1E293B] dark:to-[#1E293B] p-4 space-y-3">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div className="flex items-start gap-3 min-w-0">
              <div className="w-10 h-10 rounded-lg bg-[#D4AF37]/15 border border-[#D4AF37]/40 flex items-center justify-center shrink-0">
                <FolderSync className="w-5 h-5 text-[#9c7d1d] dark:text-[#D4AF37]" />
              </div>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-sm font-extrabold text-slate-900 dark:text-white">
                    مجلد Google Drive الرسمي (الصور والفيديوهات والأعداد الفعلية)
                  </h2>
                  {driveSyncMeta && (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 text-[11px] font-bold">
                      <CheckCircle2 className="w-3 h-3" />
                      {driveSyncMeta.folderName}: {driveSyncMeta.totalUnits} وحدة فعلية
                    </span>
                  )}
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5 leading-relaxed">
                  {syncingDrive && driveSyncStatus ? (
                    <span className="text-[#9c7d1d] dark:text-[#D4AF37] font-bold inline-flex items-center gap-1.5">
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      {driveSyncStatus}
                    </span>
                  ) : driveSyncMeta ? (
                    <>
                      تم تحميل جميع أقسام <strong>{driveSyncMeta.folderName}</strong> (أحياء،
                      مناطق، كمبوندات، دوبلكسات، فيلات، إسكان، تجاري) مع الصور والفيديوهات
                      الحقيقية لكل وحدة
                      {driveSyncMeta.sheetTitle ? ` + دمج شيت "${driveSyncMeta.sheetTitle}"` : ''}.
                    </>
                  ) : (
                    <>
                      جاري الاتصال المباشر بمجلد Google Drive لجلب العدد الفعلي الكامل للوحدات
                      والصور والفيديوهات الحقيقية...
                    </>
                  )}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <a
                href={folderUrlInput || DEFAULT_DRIVE_PHOTOS_FOLDER_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0F172A] text-xs font-bold text-slate-700 dark:text-slate-200 hover:border-[#D4AF37] transition-colors"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                <span>فتح Drive</span>
              </a>

              {onRefreshPublicDrive && (
                <button
                  type="button"
                  disabled={syncingDrive}
                  onClick={() => {
                    setMediaByFolderId({});
                    onRefreshPublicDrive(folderUrlInput);
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#D4AF37] hover:bg-[#c5a02e] text-[#0F172A] text-xs font-extrabold transition-colors disabled:opacity-60 cursor-pointer whitespace-nowrap"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${syncingDrive ? 'animate-spin' : ''}`} />
                  <span>{syncingDrive ? 'جاري التحديث...' : 'تحديث العدد والصور من Drive'}</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => setShowAdvancedDriveInputs((v) => !v)}
                className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0F172A] text-xs font-bold text-slate-700 dark:text-slate-200 hover:border-[#D4AF37] transition-colors cursor-pointer"
              >
                {showAdvancedDriveInputs ? 'إخفاء الروابط' : 'ربط Master Sheet'}
              </button>

              {onSyncGoogleDrive && (
                <button
                  type="button"
                  disabled={syncingDrive}
                  onClick={() =>
                    onSyncGoogleDrive(folderUrlInput, sheetUrlInput.trim() || undefined)
                  }
                  className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-white hover:bg-slate-50 text-[#1f1f1f] border border-[#747775] shadow-sm text-xs font-bold transition-colors disabled:opacity-60 cursor-pointer whitespace-nowrap"
                >
                  <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                    <path
                      fill="#4285F4"
                      d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                    />
                    <path
                      fill="#34A853"
                      d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                    />
                    <path
                      fill="#FBBC05"
                      d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
                    />
                    <path
                      fill="#EA4335"
                      d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
                    />
                  </svg>
                  <span>
                    {hasGoogleToken ? 'مزامنة بحساب Google' : 'Sign in with Google'}
                  </span>
                </button>
              )}
            </div>
          </div>

          {showAdvancedDriveInputs && (
            <div className="pt-3 border-t border-slate-200 dark:border-slate-700/80 grid grid-cols-1 md:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                  رابط مجلد الصور والفيديوهات في Google Drive
                </label>
                <input
                  type="url"
                  dir="ltr"
                  value={folderUrlInput}
                  onChange={(e) => setFolderUrlInput(e.target.value)}
                  placeholder="https://drive.google.com/drive/folders/..."
                  className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0F172A] text-slate-900 dark:text-white focus:outline-none focus:border-[#D4AF37]"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                  رابط شيت Admin Master Mother Database (لدمج الأسعار والمساحات والملاك)
                </label>
                <input
                  type="url"
                  dir="ltr"
                  value={sheetUrlInput}
                  onChange={(e) => setSheetUrlInput(e.target.value)}
                  placeholder="https://docs.google.com/spreadsheets/d/..."
                  className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0F172A] text-slate-900 dark:text-white focus:outline-none focus:border-[#D4AF37]"
                />
              </div>
            </div>
          )}
        </div>
      )}

      {/* Instant Search & Filter Bar */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#1E293B] p-4">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
          <div className="md:col-span-5 relative">
            <Search className="w-4 h-4 text-slate-400 absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="ابحث بكود الوحدة (مثال FA100352، KF300165، VF100002)، القسم، أو المنطقة..."
              className="w-full pr-10 pl-3 py-2.5 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0F172A] text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:border-[#D4AF37]"
            />
          </div>

          <div className="md:col-span-3">
            <select
              aria-label="تصفية حسب القسم أو المنطقة"
              value={districtFilter}
              onChange={(e) => setDistrictFilter(e.target.value)}
              className="w-full px-3 py-2.5 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0F172A] text-slate-900 dark:text-white focus:outline-none focus:border-[#D4AF37]"
            >
              <option value="all">جميع الأقسام والمناطق ({units.length})</option>
              {districtOptions.map((d) => (
                <option key={d.name} value={d.name}>
                  {d.label}
                </option>
              ))}
            </select>
          </div>

          <div className="md:col-span-2">
            <select
              aria-label="تصفية حسب الحالة"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="w-full px-3 py-2.5 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0F172A] text-slate-900 dark:text-white focus:outline-none focus:border-[#D4AF37]"
            >
              <option value="all">كل الحالات</option>
              <option value="متاح">متاح</option>
              <option value="إيقاف بيع">إيقاف بيع</option>
              <option value="مباع">مباع</option>
            </select>
          </div>

          <div className="md:col-span-2">
            <select
              aria-label="تصفية حسب السعر"
              value={priceFilter}
              onChange={(e) => setPriceFilter(e.target.value)}
              className="w-full px-3 py-2.5 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0F172A] text-slate-900 dark:text-white focus:outline-none focus:border-[#D4AF37]"
            >
              {PRICE_RANGES.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        {hasActiveFilters && (
          <div className="mt-3 pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-xs">
            <span className="text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
              <SlidersHorizontal className="w-3.5 h-3.5" />
              تم تطبيق عوامل تصفية نشطة
            </span>
            <button
              type="button"
              onClick={resetFilters}
              className="text-[#D4AF37] font-semibold hover:underline cursor-pointer"
            >
              مسح التصفية
            </button>
          </div>
        )}
      </div>

      {/* Loading Skeleton */}
      {loading || (syncingDrive && units.length <= 25) ? (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
          {[1, 2, 3, 4, 5, 6].map((n) => (
            <div
              key={n}
              className="h-80 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#1E293B] animate-pulse"
            />
          ))}
        </div>
      ) : filteredUnits.length === 0 ? (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#1E293B] p-12 text-center space-y-3">
          <Building2 className="w-10 h-10 text-slate-400 mx-auto" />
          <h3 className="text-base font-bold text-slate-900 dark:text-white">
            لا توجد وحدات مطابقة لبحثك الحالي
          </h3>
          <p className="text-sm text-slate-500 dark:text-slate-400 max-w-md mx-auto">
            جرب تغيير القسم أو كود البحث، أو أضف وحدة جديدة مباشرة إلى قاعدة بيانات مدينة الشروق.
          </p>
          <div className="pt-2 flex items-center justify-center gap-3">
            {hasActiveFilters && (
              <button
                type="button"
                onClick={resetFilters}
                className="px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-sm font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                إظهار جميع الوحدات
              </button>
            )}
            <button
              type="button"
              onClick={onOpenSellerModal}
              className="px-4 py-2 rounded-lg bg-[#D4AF37] text-[#0F172A] text-sm font-bold hover:bg-[#c5a02e] cursor-pointer"
            >
              إضافة وحدة للبيع
            </button>
          </div>
        </div>
      ) : (
        <>
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
            {pagedUnits.map((unit) => {
              const isAvailable = unit.status === 'متاح';
              const isPaused = unit.status === 'إيقاف بيع';
              const fId = unit.drive_folder_id || extractDriveFolderId(unit.drive_folder_url);
              const folderMedia = fId ? mediaByFolderId[fId] : undefined;
              const isMediaLoading = Boolean(fId && loadingFolderIds[fId] && !folderMedia);

              const realPhotosCount =
                folderMedia?.photos.length ??
                unit.drive_photo_ids?.length ??
                0;
              const realVideosCount =
                folderMedia?.videos.length ??
                unit.drive_video_ids?.length ??
                0;

              const coverFromDrive =
                folderMedia?.photos[0]?.thumbnailUrl ||
                folderMedia?.videos[0]?.thumbnailUrl ||
                '';
              const effectiveCover = coverFromDrive || unit.cover_image_url || '';
              const coverIsVideoOnly =
                Boolean(folderMedia && folderMedia.photos.length === 0 && folderMedia.videos.length > 0);

              return (
                <article
                  key={unit.id}
                  onClick={() =>
                    onSelectUnit(
                      folderMedia
                        ? {
                            ...unit,
                            cover_image_url: effectiveCover,
                            gallery_urls: folderMedia.photoUrls,
                            drive_photo_ids: folderMedia.photoIds,
                            drive_video_ids: folderMedia.videoIds,
                            drive_media: folderMedia.media,
                          }
                        : unit
                    )
                  }
                  className="group rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#1E293B] overflow-hidden hover:border-[#D4AF37]/70 transition-colors cursor-pointer flex flex-col"
                >
                  {/* Real Media Frame (Never fake stock photos for Drive units) */}
                  <div className="relative aspect-[4/3] bg-slate-900 overflow-hidden">
                    {isMediaLoading && !effectiveCover ? (
                      <div className="w-full h-full flex flex-col items-center justify-center bg-slate-900 text-slate-400 gap-2">
                        <Loader2 className="w-6 h-6 text-[#D4AF37] animate-spin" />
                        <span className="text-[11px] font-semibold">
                          جاري تحميل صور وفيديوهات {unit.code}...
                        </span>
                      </div>
                    ) : effectiveCover && !brokenImages[unit.id] ? (
                      <DriveImage
                        src={effectiveCover}
                        alt={`${unit.district} - ${unit.code}`}
                        onError={() =>
                          setBrokenImages((prev) => ({
                            ...prev,
                            [unit.id]: true,
                          }))
                        }
                        className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300"
                      />
                    ) : (
                      <div className="w-full h-full flex flex-col items-center justify-center bg-gradient-to-br from-slate-800 to-slate-950 text-slate-400 p-4 text-center gap-1.5">
                        <ImageOff className="w-8 h-8 text-slate-500" />
                        <span className="text-xs font-bold text-slate-200">{unit.code}</span>
                        <span className="text-[11px] text-slate-400">
                          لا توجد صور مرفوعة داخل مجلد Drive حتى الآن
                        </span>
                      </div>
                    )}

                    {coverIsVideoOnly && (
                      <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                        <div className="w-12 h-12 rounded-full bg-slate-950/80 border-2 border-[#D4AF37] text-[#D4AF37] flex items-center justify-center shadow-lg">
                          <Play className="w-5 h-5 fill-current mr-0.5" />
                        </div>
                      </div>
                    )}

                    <div className="absolute inset-0 bg-gradient-to-t from-slate-950/90 via-slate-950/20 to-transparent" />

                    {/* Top overlay: Code, Photo/Video counts & Status */}
                    <div className="absolute top-3 right-3 left-3 flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="px-2.5 py-1 rounded-md bg-slate-950/80 backdrop-blur-sm text-[#D4AF37] font-mono-tabular text-xs font-bold tracking-wide">
                          {unit.code}
                        </span>
                        {realPhotosCount > 0 && (
                          <span className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-slate-950/80 backdrop-blur-sm text-white text-[11px] font-mono-tabular font-bold">
                            <Camera className="w-3 h-3 text-[#D4AF37]" />
                            {realPhotosCount}
                          </span>
                        )}
                        {realVideosCount > 0 && (
                          <span className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-rose-600/90 backdrop-blur-sm text-white text-[11px] font-mono-tabular font-bold">
                            <Film className="w-3 h-3" />
                            {realVideosCount}
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        {unit.is_featured && (
                          <span className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-[#D4AF37] text-[#0F172A] text-[11px] font-extrabold">
                            <Star className="w-3 h-3 fill-current" />
                            مميز
                          </span>
                        )}
                        <span
                          className={`inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-bold backdrop-blur-sm ${
                            isAvailable
                              ? 'bg-emerald-600/90 text-white'
                              : isPaused
                                ? 'bg-amber-600/90 text-white'
                                : 'bg-rose-600/90 text-white'
                          }`}
                        >
                          {isAvailable ? (
                            <CheckCircle2 className="w-3 h-3" />
                          ) : isPaused ? (
                            <PauseCircle className="w-3 h-3" />
                          ) : (
                            <XCircle className="w-3 h-3" />
                          )}
                          {unit.status}
                        </span>
                      </div>
                    </div>

                    {/* Bottom overlay: District & Price */}
                    <div className="absolute bottom-3 right-3 left-3 flex items-end justify-between gap-2 text-white">
                      <div className="min-w-0">
                        <div className="text-sm font-extrabold truncate">{unit.district}</div>
                        <div className="text-[11px] text-slate-200/90 truncate">
                          {unit.unit_type} · {unit.finishing} · {unit.orientation}
                        </div>
                      </div>
                      {unit.price_egp > 0 && (
                        <div className="text-sm font-extrabold font-mono-tabular text-[#D4AF37] whitespace-nowrap">
                          {formatEgp(unit.price_egp)}
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Card Body */}
                  <div className="p-4 flex-1 flex flex-col justify-between space-y-3">
                    <div>
                      <h3 className="text-sm font-bold text-slate-900 dark:text-white line-clamp-1">
                        {unit.title}
                      </h3>
                      <div className="mt-2 flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300 flex-wrap">
                        {unit.area_sqm > 0 ? (
                          <>
                            <span className="font-mono-tabular font-bold text-slate-900 dark:text-white">
                              {unit.area_sqm} م²
                            </span>
                            <span className="text-slate-400" aria-hidden="true">
                              ·
                            </span>
                            <span>{unit.rooms} غرف</span>
                            <span className="text-slate-400" aria-hidden="true">
                              ·
                            </span>
                            <span>{unit.floor}</span>
                          </>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-[11px] text-slate-500 dark:text-slate-400 truncate">
                            <FolderOpen className="w-3.5 h-3.5 text-[#D4AF37] shrink-0" />
                            <span className="truncate">
                              {unit.drive_category_path || unit.district}
                            </span>
                          </span>
                        )}
                      </div>
                    </div>

                    {/* Footer Role-Aware Status Line */}
                    <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2 text-xs">
                      {unit.phone_unlocked && unit.owner_phone ? (
                        <span className="inline-flex items-center gap-1.5 text-emerald-600 dark:text-emerald-400 font-semibold truncate">
                          <Unlock className="w-3.5 h-3.5 shrink-0" />
                          <span className="truncate">{unit.owner_name}</span>
                        </span>
                      ) : unit.phone_request_status === 'PENDING' ? (
                        <span className="inline-flex items-center gap-1.5 text-amber-600 dark:text-amber-400 font-semibold">
                          <Lock className="w-3.5 h-3.5 shrink-0" />
                          <span>طلب الرقم قيد المراجعة</span>
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1.5 text-slate-500 dark:text-slate-400 font-medium">
                          <Camera className="w-3.5 h-3.5 text-[#D4AF37] shrink-0" />
                          <span>
                            {realPhotosCount > 0 || realVideosCount > 0
                              ? `${realPhotosCount} صورة · ${realVideosCount} فيديو`
                              : isMediaLoading
                                ? 'جاري التحميل...'
                                : 'عرض مجلد Drive'}
                          </span>
                        </span>
                      )}

                      <span className="text-[#D4AF37] font-bold group-hover:underline whitespace-nowrap shrink-0">
                        عرض الصور والفيديو
                      </span>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>

          {/* Fast Pagination for 800–1,000+ Real Units */}
          {totalPages > 1 && (
            <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-200 dark:border-slate-800">
              <div className="text-xs text-slate-500 dark:text-slate-400 font-mono-tabular">
                صفحة {safePage} من {totalPages} ({filteredUnits.length} وحدة فعلية)
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={safePage <= 1}
                  onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-bold text-slate-700 dark:text-slate-200 hover:border-[#D4AF37] disabled:opacity-40 cursor-pointer"
                >
                  <ChevronRight className="w-4 h-4" />
                  <span>السابق</span>
                </button>
                <button
                  type="button"
                  disabled={safePage >= totalPages}
                  onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-bold text-slate-700 dark:text-slate-200 hover:border-[#D4AF37] disabled:opacity-40 cursor-pointer"
                >
                  <span>التالي</span>
                  <ChevronLeft className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
