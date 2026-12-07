import { useEffect, useMemo, useState } from 'react';
import {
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
  Flame,
  Loader2,
  Lock,
  MessageCircle,
  Phone,
  ShieldAlert,
  Star,
  Unlock,
  X,
  Zap,
  ArrowUpDown,
} from 'lucide-react';
import { getCachedGoogleAccessToken } from '../services/googleAuth';
import {
  extractDriveFolderId,
  fetchPhotosInDriveFolder,
} from '../services/googleDrivePhotos';
import type { PropertyUnit, UnitStatus, UserRole } from '../types';
import { buildWhatsAppUnitPitch, formatEgp } from '../utils/format';
import { DriveImage } from './DriveImage';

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
}

export function UnitModal({
  unit,
  activeRole,
  onClose,
  onRequestPhone,
  onUpdateUnit,
  onToast,
}: UnitModalProps) {
  const [activePhotoIndex, setActivePhotoIndex] = useState(0);
  const [reason, setReason] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [copiedWhatsApp, setCopiedWhatsApp] = useState(false);
  const [copiedPhone, setCopiedPhone] = useState(false);
  const [driveGalleryUrls, setDriveGalleryUrls] = useState<string[] | null>(null);
  const [loadingDrivePhotos, setLoadingDrivePhotos] = useState(false);

  const unitDriveFolderId = useMemo(
    () => unit?.drive_folder_id || extractDriveFolderId(unit?.drive_folder_url) || null,
    [unit?.drive_folder_id, unit?.drive_folder_url]
  );

  useEffect(() => {
    setActivePhotoIndex(0);
    setReason('');
    setCopiedWhatsApp(false);
    setCopiedPhone(false);
    setDriveGalleryUrls(null);
    setLoadingDrivePhotos(false);
  }, [unit?.id]);

  // Lazy-load ALL real photos from the unit's Google Drive folder whenever signed in
  useEffect(() => {
    if (!unit || !unitDriveFolderId) return;
    const token = getCachedGoogleAccessToken();
    if (!token) return;

    // If unit already has multiple Drive photos loaded, keep them; otherwise fetch full folder
    const alreadyHasDrivePhotos = unit.gallery_urls.some((u) => u.startsWith('gdrive://'));
    if (alreadyHasDrivePhotos && unit.gallery_urls.length > 1) return;

    let active = true;
    setLoadingDrivePhotos(true);
    fetchPhotosInDriveFolder(unitDriveFolderId, token)
      .then((res) => {
        if (!active) return;
        if (res.photoUrls.length > 0) {
          setDriveGalleryUrls(res.photoUrls);
          setActivePhotoIndex(0);
        }
      })
      .catch(() => {
        // Keep fallback cover silently if folder is inaccessible
      })
      .finally(() => {
        if (active) setLoadingDrivePhotos(false);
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

  if (!unit) return null;

  const basePhotos = unit.gallery_urls.length > 0 ? unit.gallery_urls : [unit.cover_image_url];
  const photos = driveGalleryUrls && driveGalleryUrls.length > 0 ? driveGalleryUrls : basePhotos;
  const currentPhoto = photos[Math.min(activePhotoIndex, photos.length - 1)];
  const driveFolderHref =
    unit.drive_folder_url ||
    (unitDriveFolderId ? `https://drive.google.com/drive/folders/${unitDriveFolderId}` : null);

  const handleCopyWhatsApp = async () => {
    try {
      await navigator.clipboard.writeText(buildWhatsAppUnitPitch(unit));
      setCopiedWhatsApp(true);
      onToast('تم نسخ تفاصيل الوحدة جاهزة للإرسال عبر واتساب', 'success');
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
    if (reason.trim().length < 4) {
      onToast('يرجى كتابة سبب واضح لطلب رقم المالك (مثال: حجز معاينة)', 'error');
      return;
    }
    setSubmitting(true);
    try {
      await onRequestPhone(unit.code, reason.trim());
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
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 backdrop-blur-sm p-4 overflow-y-auto"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="unit-modal-title"
    >
      <div
        className="w-full max-w-4xl rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] shadow-2xl overflow-hidden my-auto max-h-[92vh] flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Modal Header */}
        <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-start justify-between gap-4 shrink-0 bg-slate-50/80 dark:bg-[#1E293B]/60">
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
              <span>تفاصيل الوحدة</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono-tabular text-[#D4AF37] font-bold">{unit.code}</span>
              <span aria-hidden="true">·</span>
              <span>{unit.unit_type}</span>
              <span aria-hidden="true">·</span>
              <span>{unit.finishing}</span>
            </div>
            <h2
              id="unit-modal-title"
              className="text-lg md:text-xl font-extrabold text-slate-900 dark:text-white mt-0.5 truncate"
            >
              {unit.code} — {unit.district}
            </h2>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {canManageUnit && (
              <>
                <button
                  type="button"
                  onClick={() => onUpdateUnit(unit.id, { is_featured: !unit.is_featured })}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold border transition-colors cursor-pointer ${
                    unit.is_featured
                      ? 'bg-[#D4AF37]/15 border-[#D4AF37]/50 text-[#D4AF37]'
                      : 'border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-[#D4AF37]'
                  }`}
                >
                  <Star className={`w-3.5 h-3.5 ${unit.is_featured ? 'fill-current' : ''}`} />
                  <span>{unit.is_featured ? 'مميز' : 'تمييز'}</span>
                </button>
                <select
                  aria-label="تحديث حالة الوحدة"
                  value={unit.status}
                  onChange={(e) =>
                    onUpdateUnit(unit.id, { status: e.target.value as UnitStatus })
                  }
                  className="px-2.5 py-1.5 rounded-lg text-xs font-bold border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#1E293B] text-slate-900 dark:text-white focus:outline-none focus:border-[#D4AF37]"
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
              className="p-2 rounded-lg text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white hover:bg-slate-200/70 dark:hover:bg-slate-800 transition-colors cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Scrollable Content */}
        <div className="p-6 overflow-y-auto space-y-6">
          {/* Photo Gallery Lightbox */}
          <div className="space-y-3">
            <div className="relative aspect-[16/9] rounded-xl overflow-hidden bg-slate-200 dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
              <DriveImage
                src={currentPhoto}
                alt={`${unit.title} - صورة ${activePhotoIndex + 1}`}
                className="w-full h-full object-cover"
              />
              <div className="absolute bottom-3 left-3 flex items-center gap-2">
                <span className="px-2.5 py-1 rounded-md bg-slate-950/75 text-white text-xs font-mono-tabular">
                  {activePhotoIndex + 1} / {photos.length}
                </span>
                {loadingDrivePhotos && (
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-slate-950/80 text-[#D4AF37] text-xs font-bold">
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    <span>جاري تحميل صور Drive...</span>
                  </span>
                )}
              </div>

              {driveFolderHref && (
                <a
                  href={driveFolderHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="absolute top-3 left-3 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-950/75 hover:bg-slate-950 text-white text-xs font-bold backdrop-blur-sm transition-colors"
                >
                  <Camera className="w-3.5 h-3.5 text-[#D4AF37]" />
                  <span>فتح مجلد الصور في Google Drive</span>
                  <ExternalLink className="w-3 h-3 opacity-80" />
                </a>
              )}

              {photos.length > 1 && (
                <>
                  <button
                    type="button"
                    aria-label="الصورة السابقة"
                    onClick={() =>
                      setActivePhotoIndex((prev) => (prev - 1 + photos.length) % photos.length)
                    }
                    className="absolute right-3 top-1/2 -translate-y-1/2 w-10 h-10 rounded-full bg-slate-950/65 text-white hover:bg-slate-950 flex items-center justify-center transition-colors cursor-pointer"
                  >
                    <ChevronRight className="w-5 h-5" />
                  </button>
                  <button
                    type="button"
                    aria-label="الصورة التالية"
                    onClick={() => setActivePhotoIndex((prev) => (prev + 1) % photos.length)}
                    className="absolute left-3 top-1/2 -translate-y-1/2 w-10 h-10 rounded-full bg-slate-950/65 text-white hover:bg-slate-950 flex items-center justify-center transition-colors cursor-pointer"
                  >
                    <ChevronLeft className="w-5 h-5" />
                  </button>
                </>
              )}
            </div>

            {photos.length > 1 && (
              <div className="flex items-center gap-2 overflow-x-auto pb-1">
                {photos.map((url, idx) => (
                  <button
                    key={`${url}-${idx}`}
                    type="button"
                    onClick={() => setActivePhotoIndex(idx)}
                    className={`relative w-20 h-14 rounded-lg overflow-hidden shrink-0 border-2 transition-all cursor-pointer ${
                      idx === activePhotoIndex
                        ? 'border-[#D4AF37]'
                        : 'border-transparent opacity-65 hover:opacity-100'
                    }`}
                  >
                    <DriveImage
                      src={url}
                      alt={`معاينة ${idx + 1}`}
                      className="w-full h-full object-cover"
                    />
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
                {formatEgp(unit.price_egp)}
              </div>
            </div>
            <div>
              <div className="text-xs text-slate-500 dark:text-slate-400">المساحة</div>
              <div className="text-base font-bold text-slate-900 dark:text-white font-mono-tabular mt-0.5">
                {unit.area_sqm} م²
              </div>
            </div>
            <div>
              <div className="text-xs text-slate-500 dark:text-slate-400">التقسيم</div>
              <div className="text-base font-bold text-slate-900 dark:text-white mt-0.5">
                {unit.rooms} غرف + {unit.bathrooms} حمام
              </div>
            </div>
            <div>
              <div className="text-xs text-slate-500 dark:text-slate-400">الدور</div>
              <div className="text-base font-bold text-slate-900 dark:text-white mt-0.5">
                {unit.floor}
              </div>
            </div>
          </div>

          {/* Payment Plan & Utilities */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-2">
              <div className="text-xs font-bold text-slate-500 dark:text-slate-400">
                نظام السداد والتفاصيل العامة
              </div>
              <div className="text-sm font-semibold text-slate-900 dark:text-white">
                {unit.installment_years > 0 ? (
                  <>
                    مقدم{' '}
                    <span className="font-mono-tabular text-[#D4AF37]">
                      {formatEgp(unit.down_payment_egp)}
                    </span>{' '}
                    — والباقي تقسيط على {unit.installment_years} سنوات
                  </>
                ) : (
                  'السداد كاش بالكامل — استلام فوري'
                )}
              </div>
              <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-300 pt-1">
                {unit.public_notes}
              </p>
            </div>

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
              <div className="text-xs text-slate-500 dark:text-slate-400 pt-1 flex items-center gap-1.5">
                <Building2 className="w-3.5 h-3.5" />
                <span>الاستشاري المسؤول: {unit.assigned_sales_name}</span>
              </div>
            </div>
          </div>

          {/* 1-Click Copy WhatsApp Pitch */}
          <button
            type="button"
            onClick={handleCopyWhatsApp}
            className="w-full py-3 px-4 rounded-xl bg-gradient-to-l from-[#D4AF37] via-[#c7a331] to-[#9b8c3b] text-[#0F172A] font-extrabold text-sm flex items-center justify-center gap-2 hover:brightness-105 transition-all cursor-pointer"
          >
            {copiedWhatsApp ? (
              <>
                <Check className="w-4 h-4" />
                <span>تم نسخ تفاصيل الوحدة بنجاح للواتساب</span>
              </>
            ) : (
              <>
                <MessageCircle className="w-4 h-4" />
                <span>نسخ تفاصيل الوحدة للواتساب</span>
              </>
            )}
          </button>

          {/* Private Admin Notes (CEO / Admin Only) */}
          {unit.private_admin_notes && (
            <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-100/80 dark:bg-slate-800/70 p-4 space-y-1">
              <div className="flex items-center gap-2 text-xs font-bold text-slate-700 dark:text-[#D4AF37]">
                <ShieldAlert className="w-4 h-4" />
                <span>ملاحظات إدارية سرية (تظهر للمدير التنفيذي والأدمن فقط)</span>
              </div>
              <p className="text-sm text-slate-700 dark:text-slate-200">
                {unit.private_admin_notes}
              </p>
            </div>
          )}

          {/* Role-Aware Owner Contact Box */}
          {unit.phone_unlocked && unit.owner_phone ? (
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
          ) : (
            <form
              onSubmit={handleSubmitRequest}
              className="rounded-xl border border-[#D4AF37]/50 bg-[#D4AF37]/5 dark:bg-[#1E293B]/90 p-5 space-y-3"
            >
              <div className="flex items-center gap-2 text-sm font-bold text-[#9c7d1d] dark:text-[#D4AF37]">
                <Lock className="w-4 h-4 shrink-0" />
                <span>رقم المالك مخفي لحماية قاعدة بيانات الشركة — اطلب الرقم من الأدمن</span>
              </div>
              <textarea
                rows={2}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="اكتب سبب الطلب للأدمن (مثال: العميل جاهز لمعاينة الوحدة غداً الساعة 5 عصراً)..."
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0F172A] px-3.5 py-2.5 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:border-[#D4AF37]"
              />
              <div className="flex flex-wrap items-center justify-between gap-3">
                <span className="text-xs text-slate-500 dark:text-slate-400">
                  يصل الطلب فوراً للوحة م. عماد الهواري والأدمن للموافقة بضغطة واحدة
                </span>
                <button
                  type="submit"
                  disabled={submitting}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#D4AF37] text-[#0F172A] text-sm font-extrabold hover:bg-[#c5a02e] disabled:opacity-60 transition-colors cursor-pointer whitespace-nowrap"
                >
                  <Lock className="w-4 h-4" />
                  <span>{submitting ? 'جاري إرسال الطلب...' : 'اطلب الرقم من الأدمن الآن'}</span>
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
