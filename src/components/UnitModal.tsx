import { statusLabel } from './UnitFiltersPanel';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowUpDown,
  Building2,
  Camera,
  Car,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  Copy,
  Droplets,
  ExternalLink,
  Film,
  Flame,
  ImageOff,
  Loader2,
  Lock,
  MessageCircle,
  Phone,
  Play,
  ShieldAlert,
  Unlock,
  X,
  Zap,
} from 'lucide-react';
import { getCachedGoogleAccessToken } from '../services/googleAuth';
import {
  extractDriveFolderId,
  fetchMediaInDriveFolder,
  getCachedFolderMedia,
} from '../services/googleDrivePhotos';
import type { DriveMediaItem, PropertyUnit, UnitStatus, UserRole } from '../types';
import { buildWhatsAppUnitPitch, formatEgp } from '../utils/format';
import { DriveImage } from './DriveImage';
import { salesContactForUnit } from '../data/salesContacts';

interface UnitModalProps {
  unit: PropertyUnit | null;
  activeRole: UserRole;
  onClose: () => void;
  onRequestPhone: (unitCode: string, reason: string) => Promise<void>;
  onUpdateUnit: (
    unitId: number,
    payload: { status?: UnitStatus; is_featured?: boolean }
  ) => Promise<void>;
  onToast: (message: string, tone?: 'success' | 'info' | 'error') => void;
  /** The signed-in rep is this unit's own sales → reveal the phone with one click, no reason. */
  isOwnUnit?: boolean;
}

export function UnitModal({
  unit,
  activeRole,
  onClose,
  onRequestPhone,
  onUpdateUnit,
  onToast,
  isOwnUnit = false,
}: UnitModalProps) {
  const [activeMediaIndex, setActiveMediaIndex] = useState(0);
  const [mediaTab, setMediaTab] = useState<'all' | 'image' | 'video'>('all');
  const [reason, setReason] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [copiedWhatsApp, setCopiedWhatsApp] = useState(false);
  const [copiedPhone, setCopiedPhone] = useState(false);
  const [fetchedMedia, setFetchedMedia] = useState<DriveMediaItem[] | null>(null);
  const [loadingDriveMedia, setLoadingDriveMedia] = useState(false);
  const phoneFormRef = useRef<HTMLFormElement | null>(null);

  const unitDriveFolderId = useMemo(
    () => unit?.drive_folder_id || extractDriveFolderId(unit?.drive_folder_url) || null,
    [unit?.drive_folder_id, unit?.drive_folder_url]
  );

  useEffect(() => {
    setActiveMediaIndex(0);
    setMediaTab('all');
    setReason('');
    setCopiedWhatsApp(false);
    setCopiedPhone(false);
    setFetchedMedia(unit?.drive_media && unit.drive_media.length > 0 ? unit.drive_media : null);
    setLoadingDriveMedia(false);
  }, [unit?.id, unit?.drive_media]);

  // Load ALL real photos & videos from the unit's Google Drive folder (including subfolders if fast card scan skipped them)
  useEffect(() => {
    if (!unit || !unitDriveFolderId) return;
    const cached = getCachedFolderMedia(unitDriveFolderId);
    const hasExisting = Boolean(unit.drive_media && unit.drive_media.length > 0);
    const needsSubfolderUpgrade = Boolean(cached?.partial);
    if (hasExisting && !needsSubfolderUpgrade) return;

    let active = true;
    const token = getCachedGoogleAccessToken();
    if (!hasExisting) setLoadingDriveMedia(true);

    fetchMediaInDriveFolder(unitDriveFolderId, token, { full: true })
      .then((res) => {
        if (!active) return;
        if (res.media.length > 0 || !hasExisting) {
          setFetchedMedia(res.media);
          if (!hasExisting) setActiveMediaIndex(0);
        }
      })
      .catch(() => {
        if (active && !hasExisting) setFetchedMedia([]);
      })
      .finally(() => {
        if (active) setLoadingDriveMedia(false);
      });

    return () => {
      active = false;
    };
  }, [unit, unitDriveFolderId]);

  useEffect(() => {
    if (!unit) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [unit, onClose]);

  const allMediaItems = useMemo<DriveMediaItem[]>(() => {
    if (!unit) return [];
    if (fetchedMedia && fetchedMedia.length > 0) return fetchedMedia;
    if (unit.drive_media && unit.drive_media.length > 0) return unit.drive_media;
    const urls =
      unit.gallery_urls.length > 0
        ? unit.gallery_urls
        : unit.cover_image_url
          ? [unit.cover_image_url]
          : [];
    return urls.map((u, idx) => ({
      id: `local_${idx}`,
      name: `صورة ${idx + 1}`,
      kind: 'image',
      url: u,
      thumbnailUrl: u,
      previewUrl: u,
    }));
  }, [unit, fetchedMedia]);

  const photoCount = useMemo(
    () => allMediaItems.filter((m) => m.kind === 'image').length,
    [allMediaItems]
  );
  const videoCount = useMemo(
    () => allMediaItems.filter((m) => m.kind === 'video').length,
    [allMediaItems]
  );

  const visibleMedia = useMemo(() => {
    if (mediaTab === 'image') return allMediaItems.filter((m) => m.kind === 'image');
    if (mediaTab === 'video') return allMediaItems.filter((m) => m.kind === 'video');
    return allMediaItems;
  }, [allMediaItems, mediaTab]);

  useEffect(() => {
    setActiveMediaIndex(0);
  }, [mediaTab]);

  if (!unit) return null;

  const currentItem = visibleMedia[Math.min(activeMediaIndex, Math.max(0, visibleMedia.length - 1))];
  const driveFolderHref =
    unit.drive_folder_url ||
    (unitDriveFolderId ? `https://drive.google.com/drive/folders/${unitDriveFolderId}` : null);

  // Owner's WhatsApp — only reachable once the phone is unlocked (own unit or approved request).
  const ownerWhatsAppHref = (() => {
    if (activeRole === 'VIEWER' || !unit.phone_unlocked || !unit.owner_phone) return '';
    let d = unit.owner_phone.replace(/[^0-9]/g, '');
    if (d.startsWith('00')) d = d.slice(2);
    if (d.startsWith('0')) d = `2${d}`; // 01xxxxxxxxx → 201xxxxxxxxx
    else if (d.length === 10 && d.startsWith('1')) d = `20${d}`;
    if (d.length < 10) return '';
    const msg = `السلام عليكم أستاذ ${unit.owner_name || ''}، معاك من توب ديل للاستثمار العقاري بخصوص الوحدة كود ${unit.code}`;
    return `https://wa.me/${d}?text=${encodeURIComponent(msg)}`;
  })();

  const handleCopyWhatsApp = async () => {
    try {
      const pitch =
        driveFolderHref && activeRole !== 'VIEWER'
          ? `${buildWhatsAppUnitPitch(unit)}\n\nرابط الصور والفيديوهات (Google Drive):\n${driveFolderHref}`
          : buildWhatsAppUnitPitch(unit);
      await navigator.clipboard.writeText(pitch);
      setCopiedWhatsApp(true);
      onToast(
        activeRole === 'VIEWER'
          ? 'تم نسخ مواصفات الوحدة بنجاح'
          : 'تم نسخ تفاصيل الوحدة + رابط Drive جاهزة للإرسال عبر واتساب',
        'success'
      );
      setTimeout(() => setCopiedWhatsApp(false), 2200);
    } catch {
      onToast('تعذر النسخ التلقائي — يرجى النسخ يدوياً', 'error');
    }
  };

  const handleCopyPhone = async () => {
    if (!unit.owner_phone) return;
    try {
      await navigator.clipboard.writeText(unit.owner_phone);
      setCopiedPhone(true);
      onToast(`تم نسخ رقم المالك: ${unit.owner_phone}`, 'success');
      setTimeout(() => setCopiedPhone(false), 2000);
    } catch {
      onToast('تعذر نسخ الرقم', 'error');
    }
  };

  const handleSubmitRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isOwnUnit && reason.trim().length < 4) {
      onToast('يرجى كتابة سبب واضح لطلب رقم المالك (مثال: حجز معاينة)', 'error');
      return;
    }
    setSubmitting(true);
    try {
      await onRequestPhone(unit.code, isOwnUnit ? 'وحدة مسجلة باسمي' : reason.trim());
      setReason('');
    } finally {
      setSubmitting(false);
    }
  };

  const waterLabel = unit.utilities.water_meter_type
    ? `مياه (${unit.utilities.water_meter_type})`
    : 'مياه';

  const utilityItems = [
    { key: 'electricity', label: 'عداد كهرباء', active: unit.utilities.electricity, Icon: Zap },
    { key: 'water', label: waterLabel, active: unit.utilities.water, Icon: Droplets },
    { key: 'gas', label: 'غاز طبيعي', active: unit.utilities.gas, Icon: Flame },
    { key: 'elevator', label: 'أسانسير', active: unit.utilities.elevator, Icon: ArrowUpDown },
    { key: 'garage', label: 'جراج خاص', active: unit.utilities.garage, Icon: Car },
  ];

  const canManageUnit = activeRole === 'CEO' || activeRole === 'ADMIN';

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/75 backdrop-blur-sm p-0 sm:p-4 overflow-y-auto"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="unit-modal-title"
    >
      <div
        className="w-full max-w-4xl rounded-t-3xl sm:rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] shadow-2xl overflow-hidden sm:my-auto max-h-[94dvh] sm:max-h-[92vh] flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Mobile Drag Handle */}
        <div className="sm:hidden pt-2.5 pb-1 bg-slate-50/80 dark:bg-[#1E293B]/60 shrink-0">
          <div className="w-10 h-1.5 rounded-full bg-slate-300 dark:bg-slate-700 mx-auto" />
        </div>

        {/* Top Modal Header */}
        <div className="px-4 sm:px-6 py-3 sm:py-4 border-b border-slate-200 dark:border-slate-800 flex items-start justify-between gap-3 shrink-0 bg-slate-50/80 dark:bg-[#1E293B]/60">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
              <span className="font-mono-tabular text-[#D4AF37] font-bold">{unit.code}</span>
              <span aria-hidden="true">·</span>
              <span>{unit.unit_type}</span>
              <span aria-hidden="true">·</span>
              <span>{unit.finishing}</span>
              {unit.drive_category_path && (
                <>
                  <span aria-hidden="true" className="hidden sm:inline">·</span>
                  <span className="hidden sm:inline truncate">{unit.drive_category_path}</span>
                </>
              )}
            </div>
            <h2
              id="unit-modal-title"
              className="text-base sm:text-xl font-extrabold text-slate-900 dark:text-white mt-0.5 truncate"
            >
              {unit.code} — {unit.district}
            </h2>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            {canManageUnit && (
              <>
                <select
                  aria-label="تحديث حالة الوحدة"
                  value={unit.status}
                  onChange={(e) =>
                    onUpdateUnit(unit.id, { status: e.target.value as UnitStatus })
                  }
                  className="min-h-[40px] px-2 py-1.5 rounded-lg text-xs font-bold border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#1E293B] text-slate-900 dark:text-white focus:outline-none focus:border-[#D4AF37]"
                >
                  <option value="متاح">متاح</option>
                  <option value="إيقاف بيع">إيقاف بيع</option>
                  <option value="مباع">مباع</option>
                </select>
              </>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="إغلاق النافذة"
              className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white hover:bg-slate-200/70 dark:hover:bg-slate-800 transition-colors cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Scrollable Content */}
        <div className="p-4 sm:p-6 overflow-y-auto overscroll-y-contain space-y-5 sm:space-y-6 flex-1">
          {/* Unified Real Photos & Videos Gallery Lightbox */}
          <div className="space-y-3">
            {/* Media Filter Bar & Drive Link */}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs">
                <button
                  type="button"
                  onClick={() => setMediaTab('all')}
                  className={`px-3 py-1.5 rounded-lg font-bold border transition-colors cursor-pointer ${
                    mediaTab === 'all'
                      ? 'bg-[#D4AF37] text-[#0F172A] border-[#D4AF37]'
                      : 'border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-[#D4AF37]'
                  }`}
                >
                  الكل ({allMediaItems.length})
                </button>
                <button
                  type="button"
                  onClick={() => setMediaTab('image')}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg font-bold border transition-colors cursor-pointer ${
                    mediaTab === 'image'
                      ? 'bg-[#D4AF37] text-[#0F172A] border-[#D4AF37]'
                      : 'border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-[#D4AF37]'
                  }`}
                >
                  <Camera className="w-3.5 h-3.5" />
                  <span>صور ({photoCount})</span>
                </button>
                <button
                  type="button"
                  onClick={() => setMediaTab('video')}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg font-bold border transition-colors cursor-pointer ${
                    mediaTab === 'video'
                      ? 'bg-rose-600 text-white border-rose-600'
                      : 'border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-rose-500'
                  }`}
                >
                  <Film className="w-3.5 h-3.5" />
                  <span>فيديوهات ({videoCount})</span>
                </button>
              </div>

              {driveFolderHref && activeRole !== 'VIEWER' && (
                <a
                  href={driveFolderHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 dark:bg-slate-800 hover:bg-slate-800 dark:hover:bg-slate-700 text-white text-xs font-bold transition-colors"
                >
                  <Camera className="w-3.5 h-3.5 text-[#D4AF37]" />
                  <span>فتح مجلد Google Drive</span>
                  <ExternalLink className="w-3 h-3 opacity-80" />
                </a>
              )}
            </div>

            {/* Main Viewer Stage */}
            <div className="relative aspect-[16/9] rounded-xl overflow-hidden bg-slate-950 border border-slate-200 dark:border-slate-800">
              {loadingDriveMedia && visibleMedia.length === 0 ? (
                <div className="w-full h-full flex flex-col items-center justify-center text-slate-300 gap-2">
                  <Loader2 className="w-8 h-8 text-[#D4AF37] animate-spin" />
                  <span className="text-sm font-bold">
                    جاري تحميل الصور والفيديوهات الحقيقية من Google Drive...
                  </span>
                </div>
              ) : !currentItem ? (
                <div className="w-full h-full flex flex-col items-center justify-center text-slate-400 gap-2 p-6 text-center">
                  <ImageOff className="w-10 h-10 text-slate-500" />
                  <div className="text-sm font-bold text-slate-200">
                    لا توجد {mediaTab === 'video' ? 'فيديوهات' : 'صور'} داخل هذا القسم في مجلد
                    Drive
                  </div>
                  {driveFolderHref && (
                    <a
                      href={driveFolderHref}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="mt-1 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#D4AF37] text-[#0F172A] text-xs font-extrabold"
                    >
                      <span>فتح المجلد على Google Drive</span>
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  )}
                </div>
              ) : currentItem.kind === 'video' ? (
                <iframe
                  key={currentItem.id}
                  src={currentItem.previewUrl}
                  title={currentItem.name}
                  allow="autoplay; fullscreen"
                  allowFullScreen
                  className="w-full h-full border-0 bg-black"
                />
              ) : (
                <DriveImage
                  key={currentItem.id}
                  src={currentItem.url}
                  alt={`${unit.code} - ${currentItem.name}`}
                  className="w-full h-full object-contain bg-slate-950"
                />
              )}

              {currentItem && (
                <div className="absolute bottom-3 left-3 flex items-center gap-2 pointer-events-none">
                  <span className="px-2.5 py-1 rounded-md bg-slate-950/80 text-white text-xs font-mono-tabular">
                    {activeMediaIndex + 1} / {visibleMedia.length}
                  </span>
                  <span className="px-2.5 py-1 rounded-md bg-slate-950/80 text-slate-200 text-xs max-w-[220px] truncate">
                    {currentItem.kind === 'video' ? '🎬 ' : '📷 '}
                    {currentItem.name}
                  </span>
                </div>
              )}

              {visibleMedia.length > 1 && currentItem?.kind !== 'video' && (
                <>
                  <button
                    type="button"
                    aria-label="السابق"
                    onClick={() =>
                      setActiveMediaIndex(
                        (prev) => (prev - 1 + visibleMedia.length) % visibleMedia.length
                      )
                    }
                    className="absolute right-3 top-1/2 -translate-y-1/2 w-11 h-11 rounded-full bg-slate-950/70 text-white hover:bg-slate-950 flex items-center justify-center transition-colors cursor-pointer"
                  >
                    <ChevronRight className="w-5 h-5" />
                  </button>
                  <button
                    type="button"
                    aria-label="التالي"
                    onClick={() =>
                      setActiveMediaIndex((prev) => (prev + 1) % visibleMedia.length)
                    }
                    className="absolute left-3 top-1/2 -translate-y-1/2 w-11 h-11 rounded-full bg-slate-950/70 text-white hover:bg-slate-950 flex items-center justify-center transition-colors cursor-pointer"
                  >
                    <ChevronLeft className="w-5 h-5" />
                  </button>
                </>
              )}
            </div>

            {/* Unified Photos + Videos Thumbnails Strip */}
            {visibleMedia.length > 1 && (
              <div className="flex items-center gap-2 overflow-x-auto pb-1">
                {visibleMedia.map((item, idx) => (
                  <button
                    key={`${item.id}-${idx}`}
                    type="button"
                    onClick={() => setActiveMediaIndex(idx)}
                    title={item.name}
                    className={`relative w-24 h-16 rounded-lg overflow-hidden shrink-0 border-2 transition-all cursor-pointer bg-slate-900 ${
                      idx === activeMediaIndex
                        ? 'border-[#D4AF37]'
                        : 'border-transparent opacity-70 hover:opacity-100'
                    }`}
                  >
                    <DriveImage
                      src={item.thumbnailUrl}
                      alt={item.name}
                      className="w-full h-full object-cover"
                    />
                    {item.kind === 'video' && (
                      <div className="absolute inset-0 bg-slate-950/45 flex items-center justify-center">
                        <div className="w-7 h-7 rounded-full bg-rose-600/95 text-white flex items-center justify-center shadow">
                          <Play className="w-3.5 h-3.5 fill-current mr-0.5" />
                        </div>
                      </div>
                    )}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Key Specs Grid */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#1E293B] p-4">
            <div>
              <div className="text-xs text-slate-500 dark:text-slate-400">السعر الإجمالي</div>
              <div className="text-lg font-extrabold text-[#D4AF37] font-mono-tabular mt-0.5">
                {unit.price_egp > 0 ? formatEgp(unit.price_egp) : 'يُحدد من الشيت'}
              </div>
            </div>
            <div>
              <div className="text-xs text-slate-500 dark:text-slate-400">المساحة</div>
              <div className="text-base font-bold text-slate-900 dark:text-white font-mono-tabular mt-0.5">
                {unit.area_sqm > 0 ? `${unit.area_sqm} م²` : '—'}
              </div>
            </div>
            <div>
              <div className="text-xs text-slate-500 dark:text-slate-400">التقسيم</div>
              <div className="text-base font-bold text-slate-900 dark:text-white mt-0.5">
                {unit.rooms > 0 ? `${unit.rooms} غرف + ${unit.bathrooms} حمام` : unit.unit_type}
              </div>
            </div>
            <div>
              <div className="text-xs text-slate-500 dark:text-slate-400">الدور / الاتجاه</div>
              <div className="text-base font-bold text-slate-900 dark:text-white mt-0.5">
                {unit.floor !== '—' ? unit.floor : unit.orientation}
              </div>
            </div>
          </div>

          {/* All real details from the unit's row in the Admin Master Mother Database */}
          {unit.source_fields && unit.source_fields.length > 0 && (
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
              <div className="px-4 py-2.5 bg-slate-50 dark:bg-[#1E293B] border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
                <span className="text-xs font-extrabold text-slate-700 dark:text-slate-200">
                  كل تفاصيل الوحدة من الشيت الأم
                </span>
                {unit.source_tab && (
                  <span className="text-[10px] font-bold text-slate-400 truncate">تبويب: {unit.source_tab}</span>
                )}
              </div>
              <dl className="grid grid-cols-1 sm:grid-cols-2 divide-y sm:divide-y-0 divide-slate-100 dark:divide-slate-800">
                {unit.source_fields.map((f, idx) => (
                  <div
                    key={`${f.label}-${idx}`}
                    className="flex items-start justify-between gap-3 px-4 py-2 border-b border-slate-100 dark:border-slate-800/70"
                  >
                    <dt className="text-xs text-slate-500 dark:text-slate-400 shrink-0">{f.label}</dt>
                    <dd className="text-sm font-semibold text-slate-900 dark:text-white text-left break-words">
                      {statusLabel(f.value, activeRole === 'VIEWER')}
                    </dd>
                  </div>
                ))}
              </dl>
            </div>
          )}

          {/* Payment Plan & Utilities (only what the sheet really says — nothing guessed) */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {(unit.installment_years > 0 || (unit.public_notes && !unit.source_fields?.length)) && (
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-2">
                <div className="text-xs font-bold text-slate-500 dark:text-slate-400">
                  نظام السداد والتفاصيل العامة
                </div>
                {unit.installment_years > 0 && (
                  <div className="text-sm font-semibold text-slate-900 dark:text-white">
                    مقدم{' '}
                    <span className="font-mono-tabular text-[#D4AF37]">
                      {formatEgp(unit.down_payment_egp)}
                    </span>{' '}
                    — والباقي تقسيط على {unit.installment_years} سنوات
                  </div>
                )}
                {unit.public_notes && (
                  <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-300 pt-1">
                    {unit.public_notes}
                  </p>
                )}
              </div>
            )}

            {unit.utilities_known !== false && (
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-3">
                <div className="text-xs font-bold text-slate-500 dark:text-slate-400">
                  المرافق والخدمات المتوفرة
                </div>
                <div className="grid grid-cols-2 gap-2.5 text-xs">
                  {utilityItems.map(({ key, label, active, Icon }) => (
                    <div
                      key={key}
                      className={`flex items-center gap-2 px-3 py-2 rounded-lg border ${
                        active
                          ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 font-semibold'
                          : 'border-slate-200 dark:border-slate-800 text-slate-400 line-through'
                      }`}
                    >
                      <Icon className="w-4 h-4 shrink-0" />
                      <span>{label}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
          {unit.assigned_sales_name && (
            <div className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
              <Building2 className="w-3.5 h-3.5" />
              <span>السيلز المسؤول: {unit.assigned_sales_name}</span>
            </div>
          )}

          {/* 1-Click Copy WhatsApp Pitch */}
          <button
            type="button"
            onClick={handleCopyWhatsApp}
            className="w-full py-3 px-4 rounded-xl bg-gradient-to-l from-[#D4AF37] via-[#c7a331] to-[#9b8c3b] text-[#0F172A] font-extrabold text-sm flex items-center justify-center gap-2 hover:brightness-105 transition-all cursor-pointer"
          >
            {copiedWhatsApp ? (
              <>
                <Check className="w-4 h-4" />
                <span>
                  {activeRole === 'VIEWER'
                    ? 'تم نسخ مواصفات الوحدة'
                    : 'تم نسخ تفاصيل الوحدة ورابط الصور للواتساب'}
                </span>
              </>
            ) : (
              <>
                <MessageCircle className="w-4 h-4" />
                <span>
                  {activeRole === 'VIEWER'
                    ? 'نسخ مواصفات الوحدة للاستفسار مع توب ديل'
                    : 'نسخ تفاصيل الوحدة ورابط Drive للواتساب'}
                </span>
              </>
            )}
          </button>

          {/* Private Admin Notes (CEO / Admin Only) */}
          {activeRole !== 'VIEWER' && unit.private_admin_notes && (
            <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-100/80 dark:bg-slate-800/70 p-4 space-y-1">
              <div className="flex items-center gap-2 text-xs font-bold text-slate-700 dark:text-[#D4AF37]">
                <ShieldAlert className="w-4 h-4" />
                <span>ملاحظات إدارية سرية (تظهر للمدير التنفيذي والأدمن فقط)</span>
              </div>
              <p className="text-sm text-slate-700 dark:text-slate-200 break-all">
                {unit.private_admin_notes}
              </p>
            </div>
          )}

          {/* Role-Aware Owner Contact Box (Hidden from VIEWER — external guests see clean Top Deal inquiry note) */}
          {activeRole === 'VIEWER' ? (
            <div className="rounded-xl border border-[#D4AF37]/40 bg-[#D4AF37]/8 dark:bg-[#1E293B] p-4 flex items-start gap-3">
              <Building2 className="w-5 h-5 text-[#D4AF37] shrink-0 mt-0.5" />
              <div className="space-y-1">
                <div className="text-sm font-bold text-slate-900 dark:text-white">
                  لحجز معاينة أو معرفة تفاصيل التفاوض — كود الوحدة {unit.code}
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                  تواصل مباشرة مع فريق مبيعات شركة توب ديل للاستثمار العقاري واذكر كود الوحدة{' '}
                  <span className="font-mono-tabular font-bold text-[#9c7d1d] dark:text-[#D4AF37]">
                    {unit.code}
                  </span>{' '}
                  لترتيب المعاينة في مدينة الشروق.
                </p>
                {(() => {
                  const c = salesContactForUnit(unit.assigned_sales_name, unit.code);
                  const local = `0${c.phone.slice(2)}`;
                  const msg = `السلام عليكم، عايز أستفسر عن الوحدة كود ${unit.code} من توب ديل للاستثمار العقاري`;
                  return (
                    <div className="pt-2 space-y-2">
                      <div className="text-xs text-slate-700 dark:text-slate-200">
                        مسؤول المبيعات: <span className="font-bold">{c.name}</span> ·{' '}
                        <span dir="ltr" className="font-mono-tabular font-bold">{local}</span>
                      </div>
                      <div className="flex flex-wrap gap-2">
                        <a
                          href={`https://wa.me/${c.phone}?text=${encodeURIComponent(msg)}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="min-h-[40px] px-4 rounded-xl bg-[#25D366] hover:bg-[#1eb957] text-white text-xs font-extrabold inline-flex items-center gap-1.5"
                        >
                          <MessageCircle className="w-4 h-4" />
                          <span>واتساب</span>
                        </a>
                        <a
                          href={`tel:+${c.phone}`}
                          className="min-h-[40px] px-4 rounded-xl border border-slate-300 dark:border-slate-600 bg-white dark:bg-[#0F172A] text-slate-900 dark:text-white text-xs font-extrabold inline-flex items-center gap-1.5"
                        >
                          <Phone className="w-4 h-4" />
                          <span>اتصال</span>
                        </a>
                      </div>
                    </div>
                  );
                })()}
              </div>
            </div>
          ) : unit.phone_unlocked && unit.owner_phone ? (
            <div className="rounded-xl bg-emerald-600 text-white p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="space-y-1">
                <div className="flex items-center gap-2 text-xs font-semibold text-emerald-100">
                  <Unlock className="w-4 h-4" />
                  <span>
                    {activeRole === 'SALES'
                      ? 'تمت الموافقة على إظهار رقم المالك لهذه الوحدة'
                      : 'بيانات التواصل مع المالك (صلاحية كاملة)'}
                  </span>
                </div>
                <div className="text-base font-extrabold flex flex-wrap items-center gap-2">
                  <span>{unit.owner_name}</span>
                  <span aria-hidden="true">—</span>
                  <span className="font-mono-tabular tracking-wider" dir="ltr">
                    {unit.owner_phone}
                  </span>
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={handleCopyPhone}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-white text-emerald-800 text-xs font-extrabold hover:bg-emerald-50 transition-colors cursor-pointer whitespace-nowrap"
                >
                  {copiedPhone ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                  <span>{copiedPhone ? 'تم النسخ' : 'نسخ الرقم'}</span>
                </button>
                <a
                  href={`tel:${unit.owner_phone}`}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold transition-colors whitespace-nowrap"
                >
                  <Phone className="w-4 h-4" />
                  <span>اتصال</span>
                </a>
                {ownerWhatsAppHref && (
                  <a
                    href={ownerWhatsAppHref}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#25D366] hover:bg-[#1ebe5a] text-white text-xs font-bold transition-colors whitespace-nowrap"
                  >
                    <MessageCircle className="w-4 h-4" />
                    <span>واتساب</span>
                  </a>
                )}
              </div>
            </div>
          ) : unit.phone_request_status === 'PENDING' ? (
            <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-4 flex items-start gap-3">
              <Clock className="w-5 h-5 text-amber-500 shrink-0 mt-0.5" />
              <div className="space-y-1">
                <div className="text-sm font-bold text-amber-700 dark:text-amber-300">
                  طلب إظهار رقم المالك قيد المراجعة حالياً
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-300">
                  تم إرسال طلبك بنجاح إلى قائمة الموافقات. فور موافقة م. عماد الهواري أو الأدمن سيظهر
                  لك الرقم تلقائياً هنا.
                </p>
              </div>
            </div>
          ) : isOwnUnit ? (
            <form
              ref={phoneFormRef}
              onSubmit={handleSubmitRequest}
              className="rounded-xl border border-emerald-500/40 bg-emerald-500/5 p-4 flex flex-wrap items-center justify-between gap-3"
            >
              <div className="flex items-center gap-2 text-sm font-bold text-emerald-700 dark:text-emerald-300">
                <Unlock className="w-4 h-4 shrink-0" />
                <span>الوحدة مسجلة باسمك — الرقم متاح لك مباشرة</span>
              </div>
              <button
                type="submit"
                disabled={submitting}
                className="min-h-[44px] inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-emerald-600 text-white text-sm font-extrabold hover:bg-emerald-700 disabled:opacity-60 cursor-pointer"
              >
                <Phone className="w-4 h-4" />
                <span>{submitting ? 'جاري الإظهار...' : 'إظهار رقم المالك'}</span>
              </button>
            </form>
          ) : (
            <form
              ref={phoneFormRef}
              onSubmit={handleSubmitRequest}
              className="rounded-xl border border-[#D4AF37]/50 bg-[#D4AF37]/5 dark:bg-[#1E293B]/90 p-4 sm:p-5 space-y-3"
            >
              <div className="flex items-center gap-2 text-sm font-bold text-[#9c7d1d] dark:text-[#D4AF37]">
                <Lock className="w-4 h-4 shrink-0" />
                <span>الوحدة مسجلة باسم سيلز آخر — اكتب سبب الطلب ويظهر الرقم فوراً</span>
              </div>
              <textarea
                rows={2}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="سبب الطلب (مثال: العميل جاهز لمعاينة الوحدة غداً الساعة 5 عصراً)..."
                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0F172A] px-3.5 py-2.5 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:border-[#D4AF37]"
              />
              <div className="flex flex-wrap items-center justify-between gap-3">
                <span className="text-xs text-slate-500 dark:text-slate-400">
                  الموافقة تلقائية وفورية — ويتسجل الطلب باسمك للإدارة
                </span>
                <button
                  type="submit"
                  disabled={submitting}
                  className="min-h-[44px] w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-[#D4AF37] text-[#0F172A] text-sm font-extrabold hover:bg-[#c5a02e] disabled:opacity-60 transition-colors cursor-pointer whitespace-nowrap"
                >
                  <Lock className="w-4 h-4" />
                  <span>{submitting ? 'جاري إرسال الطلب...' : 'اطلب الرقم (موافقة فورية)'}</span>
                </button>
              </div>
            </form>
          )}
        </div>

        {/* Thumb-Zone Sticky Bottom Action Bar */}
        <div className="shrink-0 border-t border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-[#0F172A]/95 backdrop-blur-md px-4 sm:px-6 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] flex items-center gap-2.5">
          <button
            type="button"
            onClick={handleCopyWhatsApp}
            className="flex-1 min-h-[44px] py-2.5 px-4 rounded-xl bg-[#D4AF37] hover:bg-[#c5a02e] text-[#0F172A] font-extrabold text-xs sm:text-sm flex items-center justify-center gap-2 active:scale-[0.98] transition-all cursor-pointer whitespace-nowrap"
          >
            {copiedWhatsApp ? (
              <>
                <Check className="w-4 h-4 shrink-0" />
                <span>{activeRole === 'VIEWER' ? 'تم النسخ' : 'تم نسخ عرض الواتساب'}</span>
              </>
            ) : (
              <>
                <MessageCircle className="w-4 h-4 shrink-0" />
                <span>{activeRole === 'VIEWER' ? 'نسخ المواصفات' : 'نسخ للواتساب'}</span>
              </>
            )}
          </button>

          {activeRole !== 'VIEWER' && unit.phone_unlocked && unit.owner_phone ? (
            <a
              href={`tel:${unit.owner_phone}`}
              className="min-h-[44px] px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs sm:text-sm font-extrabold inline-flex items-center justify-center gap-2 shrink-0 active:scale-[0.98] transition-all whitespace-nowrap"
            >
              <Phone className="w-4 h-4" />
              <span>اتصال بالمالك</span>
            </a>
          ) : null}
          {ownerWhatsAppHref ? (
            <a
              href={ownerWhatsAppHref}
              target="_blank"
              rel="noopener noreferrer"
              aria-label="فتح واتساب المالك"
              className="min-h-[44px] px-4 py-2.5 rounded-xl bg-[#25D366] hover:bg-[#1ebe5a] text-white text-xs sm:text-sm font-extrabold inline-flex items-center justify-center gap-2 shrink-0 active:scale-[0.98] transition-all whitespace-nowrap"
            >
              <MessageCircle className="w-4 h-4" />
              <span>واتساب المالك</span>
            </a>
          ) : activeRole !== 'VIEWER' && unit.phone_unlocked && unit.owner_phone ? null : activeRole !== 'VIEWER' && unit.phone_request_status !== 'PENDING' ? (
            <button
              type="button"
              onClick={() => {
                phoneFormRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
                const textarea = phoneFormRef.current?.querySelector('textarea');
                textarea?.focus();
              }}
              className="min-h-[44px] px-4 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#1E293B] hover:border-[#D4AF37] text-slate-800 dark:text-slate-100 text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-1.5 shrink-0 cursor-pointer whitespace-nowrap"
            >
              <Lock className="w-4 h-4 text-[#D4AF37]" />
              <span>اطلب الرقم</span>
            </button>
          ) : null}
        </div>
      </div>
    </div>
  );
}
