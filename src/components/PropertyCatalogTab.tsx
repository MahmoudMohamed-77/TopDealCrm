import { useEffect, useMemo, useState } from 'react';
import {
  Building2,
  Camera,
  Check,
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
  MessageCircle,
  PauseCircle,
  Play,
  RefreshCw,
  Search,
  SlidersHorizontal,
  Sparkles,
  Star,
  Unlock,
  X,
  XCircle,
} from 'lucide-react';
import { getCachedGoogleAccessToken } from '../services/googleAuth';
import {
  DEFAULT_DRIVE_PHOTOS_FOLDER_URL,
  extractDriveFolderId,
  fetchMediaInDriveFolder,
  fetchPublicDriveMediaBatchFromServer,
  getCachedFolderMedia,
  type FolderMediaPayload,
} from '../services/googleDrivePhotos';
import { EL_SHOROUK_DISTRICTS, type PropertyUnit, type UserRole } from '../types';
import { buildWhatsAppUnitPitch, formatEgp } from '../utils/format';
import { matchesAnyField } from '../utils/searchNormalize';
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
  onOpenAiMatch?: () => void;
  onToast?: (message: string, tone?: 'success' | 'info' | 'error') => void;
}

const PRICE_RANGES = [
  { id: 'all', label: 'كل الأسعار' },
  { id: 'under_5m', label: 'أقل من 5 مليون' },
  { id: '5m_8m', label: '5 إلى 8 مليون' },
  { id: 'over_8m', label: 'أكثر من 8 مليون' },
  { id: 'unpriced', label: 'السعر عند التواصل' },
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
  onOpenAiMatch,
  onToast,
}: PropertyCatalogTabProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [districtFilter, setDistrictFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [priceFilter, setPriceFilter] = useState<string>('all');
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);
  const [copiedCardId, setCopiedCardId] = useState<number | null>(null);
  const [brokenImages, setBrokenImages] = useState<Record<number, boolean>>({});
  const [currentPage, setCurrentPage] = useState(1);
  const [showDrivePanel, setShowDrivePanel] = useState(false);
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

  useEffect(() => {
    if (
      districtFilter !== 'all' &&
      districtOptions.length > 0 &&
      !districtOptions.some((d) => d.name === districtFilter)
    ) {
      setDistrictFilter('all');
    }
  }, [districtFilter, districtOptions]);

  const filteredUnits = useMemo(() => {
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
      if (priceFilter === 'unpriced' && u.price_egp > 0) return false;

      return matchesAnyField(
        [
          u.code,
          u.district,
          u.title,
          u.public_notes,
          u.unit_type,
          u.finishing,
          u.orientation,
          u.location_category,
          u.floor,
          u.drive_category_path,
          u.assigned_sales_name,
        ],
        searchQuery
      );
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

  // Progressively load REAL Google Drive photos & videos in fast 6-card chunks + preload next page
  useEffect(() => {
    const visibleFolderIds = pagedUnits
      .map((u) => u.drive_folder_id || extractDriveFolderId(u.drive_folder_url))
      .filter((fid): fid is string => Boolean(fid));

    // Hydrate any folder already cached in memory/sessionStorage immediately (0ms, no spinner!)
    const cachedHits: Record<string, FolderMediaPayload> = {};
    const missingFolderIds: string[] = [];
    for (const fid of visibleFolderIds) {
      if (mediaByFolderId[fid]) continue;
      const hit = getCachedFolderMedia(fid);
      if (hit) {
        cachedHits[fid] = hit;
      } else {
        missingFolderIds.push(fid);
      }
    }

    if (Object.keys(cachedHits).length > 0) {
      setMediaByFolderId((prev) => ({ ...prev, ...cachedHits }));
    }

    const uniqueMissing = Array.from(new Set(missingFolderIds));
    if (uniqueMissing.length === 0) return;

    let active = true;
    setLoadingFolderIds((prev) => {
      const next = { ...prev };
      for (const fid of uniqueMissing) next[fid] = true;
      return next;
    });

    const token = getCachedGoogleAccessToken();

    // Split into 6-card micro-batches so the first row of cards renders immediately (~0.5s) instead of waiting for all 24
    const chunks: string[][] = [];
    for (let i = 0; i < uniqueMissing.length; i += 6) {
      chunks.push(uniqueMissing.slice(i, i + 6));
    }

    const loadChunk = async (chunk: string[]) => {
      try {
        if (token) {
          const settled = await Promise.all(
            chunk.map(async (fid) => {
              const payload = await fetchMediaInDriveFolder(fid, token);
              return [fid, payload] as const;
            })
          );
          if (active) {
            const batchEntries: Record<string, FolderMediaPayload> = {};
            for (const [fid, payload] of settled) batchEntries[fid] = payload;
            setMediaByFolderId((prev) => ({ ...prev, ...batchEntries }));
          }
        } else {
          const res = await fetchPublicDriveMediaBatchFromServer(chunk, { fast: true });
          if (active) {
            setMediaByFolderId((prev) => ({ ...prev, ...res }));
          }
        }
      } catch {
        // Ignore transient chunk error so remaining chunks still complete
      } finally {
        if (active) {
          setLoadingFolderIds((prev) => {
            const next = { ...prev };
            for (const fid of chunk) delete next[fid];
            return next;
          });
        }
      }
    };

    const loadProgressively = async () => {
      // Fire first 2 chunks (top 12 cards) right away, then the remaining chunks in parallel
      const firstWave = chunks.slice(0, 2);
      const secondWave = chunks.slice(2);
      await Promise.all(firstWave.map(loadChunk));
      if (active && secondWave.length > 0) {
        await Promise.all(secondWave.map(loadChunk));
      }
    };

    loadProgressively();

    return () => {
      active = false;
    };
  }, [pagedUnits, driveSyncMeta?.syncedAt, mediaByFolderId]);

  useEffect(() => {
    setBrokenImages({});
  }, [driveSyncMeta?.syncedAt]);

  // Quietly pre-warm the NEXT page's first 12 cards in the background so clicking "Next Page" feels instant
  useEffect(() => {
    if (safePage >= totalPages) return;
    const token = getCachedGoogleAccessToken();
    if (token) return; // Avoid background OAuth quota bursts

    const nextStart = safePage * PAGE_SIZE;
    const nextUnits = filteredUnits.slice(nextStart, nextStart + 12);
    const nextMissing = Array.from(
      new Set(
        nextUnits
          .map((u) => u.drive_folder_id || extractDriveFolderId(u.drive_folder_url))
          .filter((fid): fid is string => Boolean(fid))
          .filter((fid) => !mediaByFolderId[fid] && !getCachedFolderMedia(fid))
      )
    );
    if (nextMissing.length === 0) return;

    const timer = setTimeout(() => {
      const first6 = nextMissing.slice(0, 6);
      const next6 = nextMissing.slice(6, 12);
      void fetchPublicDriveMediaBatchFromServer(first6, { fast: true }).then(() => {
        if (next6.length > 0) {
          void fetchPublicDriveMediaBatchFromServer(next6, { fast: true });
        }
      });
    }, 900);

    return () => clearTimeout(timer);
  }, [filteredUnits, safePage, totalPages, mediaByFolderId]);

  const activeFilterCount =
    (districtFilter !== 'all' ? 1 : 0) +
    (statusFilter !== 'all' ? 1 : 0) +
    (priceFilter !== 'all' ? 1 : 0);

  const hasActiveFilters = searchQuery.trim() !== '' || activeFilterCount > 0;

  const resetFilters = () => {
    setSearchQuery('');
    setDistrictFilter('all');
    setStatusFilter('all');
    setPriceFilter('all');
  };

  const handleQuickCopyPitch = async (e: React.MouseEvent, unit: PropertyUnit) => {
    e.stopPropagation();
    const folderHref =
      unit.drive_folder_url ||
      (unit.drive_folder_id ? `https://drive.google.com/drive/folders/${unit.drive_folder_id}` : null);
    const pitch =
      folderHref && activeRole !== 'VIEWER'
        ? `${buildWhatsAppUnitPitch(unit)}\n\nرابط الصور والفيديوهات (Google Drive):\n${folderHref}`
        : buildWhatsAppUnitPitch(unit);
    try {
      await navigator.clipboard.writeText(pitch);
      setCopiedCardId(unit.id);
      onToast?.(`تم نسخ مواصفات ${unit.code} للواتساب`, 'success');
      setTimeout(() => setCopiedCardId((prev) => (prev === unit.id ? null : prev)), 2000);
    } catch {
      onToast?.('تعذر النسخ التلقائي', 'error');
    }
  };

  const hasGoogleToken = Boolean(getCachedGoogleAccessToken());

  return (
    <div className="space-y-4 sm:space-y-5">
      {/* Clean Page Header & Quiet Metadata */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white tracking-tight">
            {title}
          </h1>
          <div className="mt-1 text-xs text-slate-500 dark:text-slate-400 flex flex-wrap items-center gap-2">
            <span>
              <strong className="font-mono-tabular text-slate-800 dark:text-slate-200">
                {filteredUnits.length}
              </strong>{' '}
              من <span className="font-mono-tabular">{units.length}</span> وحدة
            </span>
            {typeof realMotherCount === 'number' && realMotherCount > 0 && activeRole !== 'VIEWER' && (
              <>
                <span aria-hidden="true">·</span>
                <span>
                  الداتا الأم: <span className="font-mono-tabular font-semibold">{realMotherCount}</span>
                </span>
              </>
            )}
            {activeRole === 'SALES' && (
              <>
                <span aria-hidden="true">·</span>
                <span className="inline-flex items-center gap-1 text-[#9c7d1d] dark:text-[#D4AF37]">
                  <Lock className="w-3 h-3" />
                  أرقام الملاك محمية
                </span>
              </>
            )}
            {activeRole === 'VIEWER' && (
              <>
                <span aria-hidden="true">·</span>
                <span className="inline-flex items-center gap-1 text-violet-600 dark:text-violet-400 font-semibold">
                  كتالوج عرض الوحدات المتاحة
                </span>
              </>
            )}
          </div>
        </div>

        {activeRole !== 'VIEWER' && (onOpenAiMatch || onRefreshPublicDrive || onSyncGoogleDrive) && (
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {onOpenAiMatch && (
              <button
                type="button"
                onClick={onOpenAiMatch}
                className="min-h-[44px] sm:min-h-0 inline-flex items-center gap-1.5 px-3 py-2 sm:py-1.5 rounded-xl sm:rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold transition-colors cursor-pointer whitespace-nowrap"
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>بوت مطابقة الطلبات</span>
              </button>
            )}

            {onRefreshPublicDrive && (
              <button
                type="button"
                disabled={syncingDrive}
                onClick={() => {
                  setMediaByFolderId({});
                  onRefreshPublicDrive(folderUrlInput);
                }}
                className="min-h-[44px] sm:min-h-0 inline-flex items-center gap-1.5 px-3 py-2 sm:py-1.5 rounded-xl sm:rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] hover:border-slate-300 dark:hover:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 transition-colors cursor-pointer whitespace-nowrap disabled:opacity-60"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${syncingDrive ? 'animate-spin text-[#D4AF37]' : 'text-slate-400'}`} />
                <span>{syncingDrive ? 'جاري التحديث...' : 'تحديث Drive'}</span>
              </button>
            )}

            {(onRefreshPublicDrive || onSyncGoogleDrive) && (
              <button
                type="button"
                onClick={() => setShowDrivePanel((v) => !v)}
                className={`min-h-[44px] sm:min-h-0 inline-flex items-center gap-1.5 px-3 py-2 sm:py-1.5 rounded-xl sm:rounded-lg border text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                  showDrivePanel
                    ? 'border-slate-900 bg-slate-900 text-white dark:border-[#D4AF37] dark:bg-[#D4AF37]/15 dark:text-[#E5C158]'
                    : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] text-slate-700 dark:text-slate-200 hover:border-slate-300 dark:hover:border-slate-700'
                }`}
              >
                <FolderSync className="w-3.5 h-3.5" />
                <span>إعدادات Drive</span>
              </button>
            )}
          </div>
        )}
      </div>

      {/* On-Demand Google Drive & Sheet Settings Drawer */}
      {activeRole !== 'VIEWER' && (onRefreshPublicDrive || onSyncGoogleDrive) && (showDrivePanel || (syncingDrive && Boolean(driveSyncStatus))) && (
        <div className="rounded-xl border border-slate-200/80 dark:border-slate-800/80 bg-white dark:bg-[#111827] p-4 space-y-3">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="text-xs font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <span>{driveSyncMeta ? driveSyncMeta.folderName : 'مجلد Google Drive الرسمي'}</span>
                {driveSyncMeta && (
                  <span className="text-[11px] font-medium text-emerald-600 dark:text-emerald-400">
                    · استبعاد خلفي مفعّل
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                {syncingDrive && driveSyncStatus ? (
                  <span className="text-[#9c7d1d] dark:text-[#D4AF37] font-semibold inline-flex items-center gap-1.5">
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    {driveSyncStatus}
                  </span>
                ) : (
                  subtitle
                )}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <a
                href={folderUrlInput || DEFAULT_DRIVE_PHOTOS_FOLDER_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:border-[#D4AF37] transition-colors"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                <span>فتح المجلد</span>
              </a>

              <button
                type="button"
                onClick={() => setShowAdvancedDriveInputs((v) => !v)}
                className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:border-[#D4AF37] transition-colors cursor-pointer"
              >
                {showAdvancedDriveInputs ? 'إخفاء الروابط' : 'تغيير الروابط'}
              </button>

              {onSyncGoogleDrive && (
                <button
                  type="button"
                  disabled={syncingDrive}
                  onClick={() =>
                    onSyncGoogleDrive(folderUrlInput, sheetUrlInput.trim() || undefined)
                  }
                  className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-white hover:bg-slate-50 text-[#1f1f1f] border border-slate-300 text-xs font-semibold transition-colors disabled:opacity-60 cursor-pointer whitespace-nowrap"
                >
                  <svg className="w-3.5 h-3.5 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                    <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
                    <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
                    <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" />
                    <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" />
                  </svg>
                  <span>{hasGoogleToken ? 'مزامنة Google' : 'Sign in with Google'}</span>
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

      {/* Mobile-First Instant Search & Quick Filter Bar */}
      <div className="rounded-2xl md:rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#1E293B] p-3 sm:p-4 space-y-3">
        <div className="flex items-center gap-2 md:grid md:grid-cols-12 md:gap-3">
          <div className="flex-1 md:col-span-5 relative">
            <Search className="w-4 h-4 text-slate-400 absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="ابحث بالكود (FA100352) أو المنطقة..."
              className="w-full min-h-[44px] pr-10 pl-9 py-2.5 text-sm rounded-xl md:rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0F172A] text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:border-[#D4AF37]"
            />
            {searchQuery && (
              <button
                type="button"
                aria-label="مسح البحث"
                onClick={() => setSearchQuery('')}
                className="absolute left-1.5 top-1/2 -translate-y-1/2 min-w-[36px] min-h-[36px] flex items-center justify-center text-slate-400 hover:text-slate-700 dark:hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={() => setMobileFiltersOpen((v) => !v)}
            className={`md:hidden min-h-[44px] px-3.5 rounded-xl border text-xs font-bold inline-flex items-center gap-1.5 shrink-0 transition-colors cursor-pointer ${
              mobileFiltersOpen || activeFilterCount > 0
                ? 'border-[#D4AF37] bg-[#D4AF37]/15 text-[#9c7d1d] dark:text-[#D4AF37]'
                : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0F172A] text-slate-700 dark:text-slate-200'
            }`}
          >
            <SlidersHorizontal className="w-4 h-4" />
            <span>فلاتر</span>
            {activeFilterCount > 0 && (
              <span className="font-mono-tabular text-[11px]">({activeFilterCount})</span>
            )}
          </button>

          <div className="hidden md:block md:col-span-3">
            <select
              aria-label="تصفية حسب القسم أو المنطقة"
              value={districtFilter}
              onChange={(e) => setDistrictFilter(e.target.value)}
              className="w-full min-h-[44px] px-3 py-2.5 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0F172A] text-slate-900 dark:text-white focus:outline-none focus:border-[#D4AF37]"
            >
              <option value="all">جميع الأقسام والمناطق ({units.length})</option>
              {districtOptions.map((d) => (
                <option key={d.name} value={d.name}>
                  {d.label}
                </option>
              ))}
            </select>
          </div>

          <div className="hidden md:block md:col-span-2">
            <select
              aria-label="تصفية حسب الحالة"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="w-full min-h-[44px] px-3 py-2.5 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0F172A] text-slate-900 dark:text-white focus:outline-none focus:border-[#D4AF37]"
            >
              <option value="all">كل الحالات</option>
              <option value="متاح">متاح</option>
              <option value="إيقاف بيع">إيقاف بيع</option>
              <option value="مباع">مباع</option>
            </select>
          </div>

          <div className="hidden md:block md:col-span-2">
            <select
              aria-label="تصفية حسب السعر"
              value={priceFilter}
              onChange={(e) => setPriceFilter(e.target.value)}
              className="w-full min-h-[44px] px-3 py-2.5 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0F172A] text-slate-900 dark:text-white focus:outline-none focus:border-[#D4AF37]"
            >
              {PRICE_RANGES.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* 1-Tap Horizontal Quick Filter Bar (Thumb-Friendly on Mobile) */}
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5 md:hidden">
          <button
            type="button"
            onClick={() => {
              setStatusFilter('all');
              setPriceFilter('all');
            }}
            className={`min-h-[36px] px-3 py-1.5 rounded-lg text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
              statusFilter === 'all' && priceFilter === 'all'
                ? 'bg-slate-900 text-white dark:bg-[#D4AF37] dark:text-[#0F172A]'
                : 'bg-slate-100 dark:bg-[#0F172A] text-slate-600 dark:text-slate-300'
            }`}
          >
            الكل
          </button>
          <button
            type="button"
            onClick={() => setStatusFilter((s) => (s === 'متاح' ? 'all' : 'متاح'))}
            className={`min-h-[36px] px-3 py-1.5 rounded-lg text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
              statusFilter === 'متاح'
                ? 'bg-emerald-600 text-white'
                : 'bg-slate-100 dark:bg-[#0F172A] text-slate-600 dark:text-slate-300'
            }`}
          >
            متاح فقط
          </button>
          {PRICE_RANGES.filter((r) => r.id !== 'all' && r.id !== 'unpriced').map((r) => (
            <button
              key={r.id}
              type="button"
              onClick={() => setPriceFilter((p) => (p === r.id ? 'all' : r.id))}
              className={`min-h-[36px] px-3 py-1.5 rounded-lg text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                priceFilter === r.id
                  ? 'bg-slate-900 text-white dark:bg-[#D4AF37] dark:text-[#0F172A]'
                  : 'bg-slate-100 dark:bg-[#0F172A] text-slate-600 dark:text-slate-300'
              }`}
            >
              {r.label}
            </button>
          ))}
        </div>

        {/* Collapsible Mobile Detailed Filters */}
        {mobileFiltersOpen && (
          <div className="md:hidden pt-3 border-t border-slate-100 dark:border-slate-800 grid grid-cols-1 gap-2.5">
            <select
              aria-label="تصفية حسب القسم أو المنطقة"
              value={districtFilter}
              onChange={(e) => setDistrictFilter(e.target.value)}
              className="w-full min-h-[44px] px-3 py-2.5 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0F172A] text-slate-900 dark:text-white focus:outline-none focus:border-[#D4AF37]"
            >
              <option value="all">جميع الأقسام والمناطق ({units.length})</option>
              {districtOptions.map((d) => (
                <option key={d.name} value={d.name}>
                  {d.label}
                </option>
              ))}
            </select>
            <div className="grid grid-cols-2 gap-2">
              <select
                aria-label="تصفية حسب الحالة"
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="w-full min-h-[44px] px-3 py-2.5 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0F172A] text-slate-900 dark:text-white focus:outline-none focus:border-[#D4AF37]"
              >
                <option value="all">كل الحالات</option>
                <option value="متاح">متاح</option>
                <option value="إيقاف بيع">إيقاف بيع</option>
                <option value="مباع">مباع</option>
              </select>
              <select
                aria-label="تصفية حسب السعر"
                value={priceFilter}
                onChange={(e) => setPriceFilter(e.target.value)}
                className="w-full min-h-[44px] px-3 py-2.5 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0F172A] text-slate-900 dark:text-white focus:outline-none focus:border-[#D4AF37]"
              >
                {PRICE_RANGES.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.label}
                  </option>
                ))}
              </select>
            </div>
          </div>
        )}

        {hasActiveFilters && (
          <div className="pt-2.5 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-xs">
            <span className="text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
              <SlidersHorizontal className="w-3.5 h-3.5" />
              <span>نتائج التصفية: <strong className="font-mono-tabular text-slate-800 dark:text-slate-200">{filteredUnits.length}</strong></span>
            </span>
            <button
              type="button"
              onClick={resetFilters}
              className="text-[#D4AF37] font-bold hover:underline cursor-pointer min-h-[32px] px-2"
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
            {activeRole !== 'VIEWER' && (
              <button
                type="button"
                onClick={onOpenSellerModal}
                className="px-4 py-2 rounded-lg bg-[#D4AF37] text-[#0F172A] text-sm font-bold hover:bg-[#c5a02e] cursor-pointer"
              >
                إضافة وحدة للبيع
              </button>
            )}
          </div>
        </div>
      ) : (
        <>
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
            {pagedUnits.map((unit, cardIndex) => {
              const isAvailable = unit.status === 'متاح';
              const isPaused = unit.status === 'إيقاف بيع';
              const fId = unit.drive_folder_id || extractDriveFolderId(unit.drive_folder_url);
              const folderMedia = fId ? mediaByFolderId[fId] || getCachedFolderMedia(fId) : undefined;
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
                  className="group rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#1E293B] overflow-hidden hover:border-[#D4AF37]/70 active:scale-[0.995] transition-all cursor-pointer flex flex-col"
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
                        priority={cardIndex < 6}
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

                    {/* Footer Role-Aware Status Line & 1-Tap WhatsApp Copy */}
                    <div className="pt-2.5 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2 text-xs">
                      {activeRole !== 'VIEWER' && unit.phone_unlocked && unit.owner_phone ? (
                        <span className="inline-flex items-center gap-1.5 text-emerald-600 dark:text-emerald-400 font-semibold truncate min-w-0">
                          <Unlock className="w-3.5 h-3.5 shrink-0" />
                          <span className="truncate">{unit.owner_name}</span>
                        </span>
                      ) : activeRole !== 'VIEWER' && unit.phone_request_status === 'PENDING' ? (
                        <span className="inline-flex items-center gap-1.5 text-amber-600 dark:text-amber-400 font-semibold min-w-0">
                          <Lock className="w-3.5 h-3.5 shrink-0" />
                          <span className="truncate">طلب الرقم قيد المراجعة</span>
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1.5 text-slate-500 dark:text-slate-400 font-medium min-w-0">
                          <Camera className="w-3.5 h-3.5 text-[#D4AF37] shrink-0" />
                          <span className="truncate">
                            {realPhotosCount > 0 || realVideosCount > 0
                              ? `${realPhotosCount} صورة · ${realVideosCount} فيديو`
                              : isMediaLoading
                                ? 'جاري التحميل...'
                                : activeRole === 'VIEWER'
                                  ? 'معرض صور الوحدة'
                                  : 'عرض مجلد Drive'}
                          </span>
                        </span>
                      )}

                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={(e) => handleQuickCopyPitch(e, unit)}
                          aria-label={`نسخ مواصفات ${unit.code} للواتساب`}
                          className={`min-h-[36px] inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border text-[11px] font-bold transition-colors cursor-pointer whitespace-nowrap ${
                            copiedCardId === unit.id
                              ? 'border-emerald-500 bg-emerald-600 text-white'
                              : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-[#D4AF37]'
                          }`}
                        >
                          {copiedCardId === unit.id ? (
                            <Check className="w-3.5 h-3.5" />
                          ) : (
                            <MessageCircle className="w-3.5 h-3.5 text-[#D4AF37]" />
                          )}
                          <span>{copiedCardId === unit.id ? 'نُسخ' : 'واتساب'}</span>
                        </button>
                      </div>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>

          {/* Fast Pagination for 800–1,000+ Real Units */}
          {totalPages > 1 && (
            <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-slate-200 dark:border-slate-800">
              <div className="text-xs text-slate-500 dark:text-slate-400 font-mono-tabular">
                صفحة {safePage} من {totalPages} ({filteredUnits.length} وحدة)
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={safePage <= 1}
                  onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                  className="min-h-[44px] inline-flex items-center gap-1 px-4 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-bold text-slate-700 dark:text-slate-200 hover:border-[#D4AF37] disabled:opacity-40 cursor-pointer"
                >
                  <ChevronRight className="w-4 h-4" />
                  <span>السابق</span>
                </button>
                <button
                  type="button"
                  disabled={safePage >= totalPages}
                  onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                  className="min-h-[44px] inline-flex items-center gap-1 px-4 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-bold text-slate-700 dark:text-slate-200 hover:border-[#D4AF37] disabled:opacity-40 cursor-pointer"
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
