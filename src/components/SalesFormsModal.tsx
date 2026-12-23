import { useMemo, useState } from 'react';
import {
  Building2,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  ExternalLink,
  FilePlus2,
  Link2,
  MessageCircle,
  Plus,
  Repeat2,
  SlidersHorizontal,
  Sparkles,
  Users,
  X,
} from 'lucide-react';
import {
  EL_SHOROUK_DISTRICTS,
  type CreateSalesFormPayload,
  type DemoUserProfile,
  type FinishingType,
  type LocationCategory,
  type OrientationType,
  type PropertyUnit,
  type SalesFormItem,
  type SalesFormMode,
  type SalesRangeAllocation,
} from '../types';
import { IMG_FACADE, IMG_KITCHEN, IMG_LIVING, IMG_MASTER } from '../data/topdealDefaults';
import {
  TOPDEAL_WHATSAPP_BOT_DISPLAY,
  buildWhatsAppBotUrl,
  buildWhatsAppStandardTemplate,
  computeNextSalesSequence,
  computeTopDealCodePreview,
} from '../utils/topdealCodePreview';

interface RegisterDataLauncherModalProps {
  open: boolean;
  onClose: () => void;
  currentUser: DemoUserProfile;
  forms: SalesFormItem[];
  activeAllocation?: SalesRangeAllocation;
  allocations?: SalesRangeAllocation[];
  units?: ReadonlyArray<Pick<PropertyUnit, 'code'>>;
  defaultResponderFormUrl?: string;
  onOpenInternalUnit: () => void;
  onOpenInternalLead: () => void;
  onOpenAddForm?: () => void;
  onOpenAiMatch?: () => void;
  onToast: (message: string, tone?: 'success' | 'info' | 'error') => void;
}

const UNIT_TYPE_OPTIONS = [
  'شقة سكنية',
  'دوبلكس',
  'فيلا مستقلة',
  'تاون هاوس',
  'تجاري',
  'عمارة كاملة',
  'أرض',
];

export function RegisterDataLauncherModal({
  open,
  onClose,
  currentUser,
  forms,
  activeAllocation,
  allocations = [],
  units = [],
  defaultResponderFormUrl,
  onOpenInternalUnit,
  onOpenInternalLead,
  onOpenAddForm,
  onOpenAiMatch,
  onToast,
}: RegisterDataLauncherModalProps) {
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [selectedAllocationId, setSelectedAllocationId] = useState<string>('');
  const [locationCategory, setLocationCategory] = useState<LocationCategory>('كمبوند');
  const [unitType, setUnitType] = useState<string>('شقة سكنية');
  const [finishing, setFinishing] = useState<FinishingType>('متشطب');
  const [orientation, setOrientation] = useState<OrientationType>('أمامي');
  const [district, setDistrict] = useState<string>(EL_SHOROUK_DISTRICTS[0]);
  const [areaSqm, setAreaSqm] = useState<string>('175');
  const [rooms, setRooms] = useState<string>('3');
  const [bathrooms, setBathrooms] = useState<string>('2');
  const [floor, setFloor] = useState<string>('الدور الثاني');
  const [priceEgp, setPriceEgp] = useState<string>('5800000');
  const [driveUrl, setDriveUrl] = useState<string>('');
  const [notes, setNotes] = useState<string>('');
  const [ownerName, setOwnerName] = useState<string>('');
  const [ownerPhone, setOwnerPhone] = useState<string>('');
  const [includeFormLink, setIncludeFormLink] = useState<boolean>(true);
  const [showTemplateEditor, setShowTemplateEditor] = useState<boolean>(false);
  const [showLegacyForms, setShowLegacyForms] = useState<boolean>(false);

  const canManage = currentUser.role === 'CEO' || currentUser.role === 'ADMIN';
  const canSwitchSalesRange =
    canManage ||
    currentUser.org_role === 'SALES_MANAGER' ||
    currentUser.org_role === 'TEAM_LEADER';

  const effectiveAllocation = useMemo(() => {
    if (canSwitchSalesRange && selectedAllocationId) {
      const picked = allocations.find((a) => a.id === selectedAllocationId);
      if (picked) return picked;
    }
    return activeAllocation || allocations[0];
  }, [canSwitchSalesRange, selectedAllocationId, allocations, activeAllocation]);

  const nextSequence = useMemo(
    () => computeNextSalesSequence(effectiveAllocation, units),
    [effectiveAllocation, units]
  );

  const codePreview = useMemo(
    () =>
      computeTopDealCodePreview({
        locationCategory,
        unitType,
        finishing,
        orientation,
        sequenceNumber: nextSequence,
      }),
    [locationCategory, unitType, finishing, orientation, nextSequence]
  );

  const linkedGoogleForm = useMemo(() => {
    if (effectiveAllocation?.responder_form_url) {
      return effectiveAllocation.responder_form_url;
    }
    const assignedGoogle = forms.find(
      (f) => f.mode === 'GOOGLE_FORM' && Boolean(f.form_url)
    );
    return assignedGoogle?.form_url || defaultResponderFormUrl || '';
  }, [effectiveAllocation, forms, defaultResponderFormUrl]);

  const salesNameLabel =
    effectiveAllocation?.sales_name ||
    currentUser.sales_alias ||
    currentUser.display_name;

  const rangeLabel = effectiveAllocation
    ? `${effectiveAllocation.range_start}–${effectiveAllocation.range_end}`
    : undefined;

  const standardTemplateText = useMemo(
    () =>
      buildWhatsAppStandardTemplate({
        code: codePreview.code,
        salesName: salesNameLabel,
        rangeLabel,
        locationCategory,
        unitType,
        finishing,
        orientation,
        district,
        areaSqm,
        rooms,
        bathrooms,
        floor,
        priceEgp,
        driveUrl,
        notes,
        ownerName,
        ownerPhone,
        linkedFormUrl: includeFormLink ? linkedGoogleForm : undefined,
      }),
    [
      codePreview.code,
      salesNameLabel,
      rangeLabel,
      locationCategory,
      unitType,
      finishing,
      orientation,
      district,
      areaSqm,
      rooms,
      bathrooms,
      floor,
      priceEgp,
      driveUrl,
      notes,
      ownerName,
      ownerPhone,
      includeFormLink,
      linkedGoogleForm,
    ]
  );

  const whatsappBotHref = useMemo(
    () => buildWhatsAppBotUrl(standardTemplateText),
    [standardTemplateText]
  );

  if (!open) return null;

  const handleCopyText = async (id: string, text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      onToast(`تم نسخ ${label}`, 'success');
      setTimeout(() => setCopiedId(null), 2200);
    } catch {
      onToast('تعذر النسخ إلى الحافظة', 'error');
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/75 backdrop-blur-sm p-0 sm:p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-2xl rounded-t-3xl sm:rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] shadow-2xl overflow-hidden max-h-[94dvh] sm:max-h-[92vh] flex flex-col"
      >
        <div className="sm:hidden flex justify-center pt-2.5 pb-1 shrink-0 bg-slate-50/80 dark:bg-[#1E293B]/60">
          <div className="w-10 h-1 rounded-full bg-slate-300 dark:bg-slate-700" />
        </div>

        {/* Compact modal bar */}
        <div className="px-4 sm:px-6 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between bg-slate-50/80 dark:bg-[#1E293B]/60 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <MessageCircle className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0" />
            <div className="min-w-0">
              <h2 className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white truncate">
                إضافة data عبر بوت واتساب — {currentUser.display_name}
              </h2>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                رقم البوت: <span dir="ltr" className="font-mono-tabular font-bold">{TOPDEAL_WHATSAPP_BOT_DISPLAY}</span> · مزامن مع كودك الجاي
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق"
            className="w-11 h-11 shrink-0 flex items-center justify-center rounded-xl text-slate-400 hover:text-slate-800 dark:hover:text-white cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="p-4 sm:p-6 overflow-y-auto overscroll-y-contain space-y-5">
          {onOpenAiMatch && (
            <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-slate-100 dark:bg-[#1E293B] border border-slate-200 dark:border-slate-700">
              <button
                type="button"
                className="min-h-[40px] px-3 rounded-lg bg-white dark:bg-[#0F172A] text-emerald-700 dark:text-emerald-400 text-xs font-extrabold shadow-xs inline-flex items-center justify-center gap-1.5 cursor-default"
              >
                <MessageCircle className="w-3.5 h-3.5 shrink-0" />
                <span>بوت 1: إضافة data</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  onOpenAiMatch();
                  onClose();
                }}
                className="relative z-10 min-h-[40px] px-3 rounded-lg text-slate-700 dark:text-slate-200 hover:bg-white/70 dark:hover:bg-[#0F172A]/60 active:scale-[0.98] text-xs font-extrabold inline-flex items-center justify-center gap-1.5 transition-all cursor-pointer"
              >
                <Sparkles className="w-3.5 h-3.5 text-[#D4AF37] shrink-0" />
                <span>بوت 2: مطابقة الطلبات</span>
              </button>
            </div>
          )}

          {/* Screenshot-matched Hero Section */}
          <div className="space-y-1.5">
            <div className="text-xs font-extrabold text-emerald-600 dark:text-emerald-400">
              إضافة data
            </div>
            <h3 className="text-xl sm:text-2xl font-black text-slate-900 dark:text-white leading-snug">
              ابعتها لينا وهنرفعهالك.
            </h3>
            <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 leading-relaxed">
              املا البيانات، دوس إرسال، وابعت الرسالة زي ما هي من واتسابك لرقم البوت — البوت بيسجّل الوحدة في شيت الداتا بتاعك بنفس الكود ويرد عليك بتأكيد. لو في خانة «؟» املاها في الرسالة قبل الإرسال.
            </p>
          </div>

          {/* Live Next Unit Code Sync Bar */}
          <div className="rounded-2xl border border-[#D4AF37]/40 bg-[#D4AF37]/10 dark:bg-[#D4AF37]/10 p-3.5 sm:p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="text-[11px] font-bold text-[#9c7d1d] dark:text-[#D4AF37]">
                  كود الوحدة الجاي ({salesNameLabel}
                  {rangeLabel ? ` · النطاق ${rangeLabel}` : ''})
                </div>
                <div className="flex items-baseline gap-2 mt-0.5">
                  <span
                    dir="ltr"
                    className="text-xl sm:text-2xl font-black font-mono-tabular tracking-tight text-slate-900 dark:text-white"
                  >
                    {codePreview.code}
                  </span>
                  <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                    تسلسل #{nextSequence}
                  </span>
                </div>
              </div>

              {canSwitchSalesRange && allocations.length > 0 && (
                <select
                  aria-label="اختيار نطاق السيلز"
                  value={effectiveAllocation?.id || ''}
                  onChange={(e) => setSelectedAllocationId(e.target.value)}
                  className="min-h-[40px] px-3 py-1.5 text-xs font-bold rounded-xl border border-[#D4AF37]/50 bg-white dark:bg-[#0F172A] text-slate-900 dark:text-white focus:outline-none focus:border-[#D4AF37]"
                >
                  {allocations.map((alloc) => (
                    <option key={alloc.id} value={alloc.id}>
                      {alloc.sales_name} ({alloc.range_start}–{alloc.range_end})
                    </option>
                  ))}
                </select>
              )}
            </div>

            {/* 1-tap Code Parameter Selectors */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              <select
                aria-label="الموقع"
                value={locationCategory}
                onChange={(e) => setLocationCategory(e.target.value as LocationCategory)}
                className="min-h-[40px] px-2.5 py-1.5 text-xs font-bold rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#1E293B] text-slate-900 dark:text-white focus:outline-none focus:border-[#D4AF37]"
              >
                <option value="كمبوند">كمبوند</option>
                <option value="أحياء">أحياء</option>
                <option value="مناطق">مناطق</option>
                <option value="إسكان">إسكان</option>
              </select>

              <select
                aria-label="نوع الوحدة"
                value={unitType}
                onChange={(e) => setUnitType(e.target.value)}
                className="min-h-[40px] px-2.5 py-1.5 text-xs font-bold rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#1E293B] text-slate-900 dark:text-white focus:outline-none focus:border-[#D4AF37]"
              >
                {UNIT_TYPE_OPTIONS.map((typeOption) => (
                  <option key={typeOption} value={typeOption}>
                    {typeOption}
                  </option>
                ))}
              </select>

              <select
                aria-label="التشطيب"
                value={finishing}
                onChange={(e) => setFinishing(e.target.value as FinishingType)}
                className="min-h-[40px] px-2.5 py-1.5 text-xs font-bold rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#1E293B] text-slate-900 dark:text-white focus:outline-none focus:border-[#D4AF37]"
              >
                <option value="متشطب">متشطب</option>
                <option value="نصف تشطيب">نصف تشطيب</option>
              </select>

              <select
                aria-label="الاتجاه"
                value={orientation}
                onChange={(e) => setOrientation(e.target.value as OrientationType)}
                className="min-h-[40px] px-2.5 py-1.5 text-xs font-bold rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#1E293B] text-slate-900 dark:text-white focus:outline-none focus:border-[#D4AF37]"
              >
                <option value="أمامي">أمامي</option>
                <option value="خلفي">خلفي</option>
              </select>
            </div>

            {/* Directly visible Price, Floor, Rooms & Bathrooms fields */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-0.5">
              <div className="space-y-1">
                <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300">
                  السعر (ج.م)
                </label>
                <input
                  type="number"
                  min={0}
                  dir="ltr"
                  value={priceEgp}
                  onChange={(e) => setPriceEgp(e.target.value)}
                  placeholder="5800000"
                  className="w-full min-h-[42px] px-2.5 py-1.5 text-xs font-mono-tabular font-bold rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#1E293B] text-slate-900 dark:text-white focus:outline-none focus:border-[#D4AF37]"
                />
              </div>

              <div className="space-y-1">
                <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300">
                  الدور
                </label>
                <input
                  type="text"
                  list="topdeal-floor-options"
                  value={floor}
                  onChange={(e) => setFloor(e.target.value)}
                  placeholder="الدور الثاني"
                  className="w-full min-h-[42px] px-2.5 py-1.5 text-xs font-bold rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#1E293B] text-slate-900 dark:text-white focus:outline-none focus:border-[#D4AF37]"
                />
                <datalist id="topdeal-floor-options">
                  <option value="أرضي بحديقة" />
                  <option value="الدور الأرضي" />
                  <option value="الدور الأول" />
                  <option value="الدور الثاني" />
                  <option value="الدور الثالث" />
                  <option value="الدور الرابع" />
                  <option value="الدور الخامس" />
                  <option value="رووف / بنتهاوس" />
                </datalist>
              </div>

              <div className="space-y-1">
                <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300">
                  عدد الغرف
                </label>
                <input
                  type="number"
                  min={0}
                  dir="ltr"
                  value={rooms}
                  onChange={(e) => setRooms(e.target.value)}
                  placeholder="3"
                  className="w-full min-h-[42px] px-2.5 py-1.5 text-xs font-mono-tabular font-bold rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#1E293B] text-slate-900 dark:text-white focus:outline-none focus:border-[#D4AF37]"
                />
              </div>

              <div className="space-y-1">
                <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300">
                  عدد الحمامات
                </label>
                <input
                  type="number"
                  min={0}
                  dir="ltr"
                  value={bathrooms}
                  onChange={(e) => setBathrooms(e.target.value)}
                  placeholder="2"
                  className="w-full min-h-[42px] px-2.5 py-1.5 text-xs font-mono-tabular font-bold rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#1E293B] text-slate-900 dark:text-white focus:outline-none focus:border-[#D4AF37]"
                />
              </div>
            </div>

            {/* Owner — the bot writes these into the rep's data sheet */}
            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300">
                  اسم المالك
                </label>
                <input
                  type="text"
                  value={ownerName}
                  onChange={(e) => setOwnerName(e.target.value)}
                  placeholder="مثال: أ. محمد"
                  className="w-full min-h-[42px] px-2.5 py-1.5 text-xs font-bold rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#1E293B] text-slate-900 dark:text-white focus:outline-none focus:border-[#D4AF37]"
                />
              </div>
              <div className="space-y-1">
                <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300">
                  رقم المالك
                </label>
                <input
                  type="tel"
                  dir="ltr"
                  value={ownerPhone}
                  onChange={(e) => setOwnerPhone(e.target.value)}
                  placeholder="01xxxxxxxxx"
                  className="w-full min-h-[42px] px-2.5 py-1.5 text-xs font-mono-tabular font-bold rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#1E293B] text-slate-900 dark:text-white focus:outline-none focus:border-[#D4AF37]"
                />
              </div>
            </div>

            {/* Expandable Quick Template Details */}
            <div className="pt-1">
              <button
                type="button"
                onClick={() => setShowTemplateEditor((v) => !v)}
                className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-700 dark:text-slate-200 hover:text-[#9c7d1d] dark:hover:text-[#D4AF37] cursor-pointer min-h-[36px]"
              >
                <SlidersHorizontal className="w-3.5 h-3.5" />
                <span>
                  {showTemplateEditor
                    ? 'إخفاء تعديل تفاصيل القالب'
                    : 'تعديل تفاصيل إضافية (المنطقة، المساحة، جوجل درايف، ملاحظات)'}
                </span>
                {showTemplateEditor ? (
                  <ChevronUp className="w-3.5 h-3.5" />
                ) : (
                  <ChevronDown className="w-3.5 h-3.5" />
                )}
              </button>

              {showTemplateEditor && (
                <div className="mt-3 pt-3 border-t border-[#D4AF37]/25 grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div className="space-y-1">
                    <label className="text-[11px] font-bold text-slate-700 dark:text-slate-300">
                      المنطقة / الكمبوند
                    </label>
                    <select
                      value={district}
                      onChange={(e) => setDistrict(e.target.value)}
                      className="w-full min-h-[42px] px-3 py-2 text-xs rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#1E293B] text-slate-900 dark:text-white focus:outline-none focus:border-[#D4AF37]"
                    >
                      {EL_SHOROUK_DISTRICTS.map((d) => (
                        <option key={d} value={d}>
                          {d}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="space-y-1">
                    <label className="text-[11px] font-bold text-slate-700 dark:text-slate-300">
                      المساحة (م²)
                    </label>
                    <input
                      type="number"
                      min={20}
                      dir="ltr"
                      value={areaSqm}
                      onChange={(e) => setAreaSqm(e.target.value)}
                      className="w-full min-h-[42px] px-3 py-2 text-xs font-mono-tabular rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#1E293B] text-slate-900 dark:text-white focus:outline-none focus:border-[#D4AF37]"
                    />
                  </div>

                  <div className="space-y-1">
                    <label className="text-[11px] font-bold text-slate-700 dark:text-slate-300">
                      لينك صور جوجل درايف (اختياري)
                    </label>
                    <input
                      type="url"
                      dir="ltr"
                      value={driveUrl}
                      onChange={(e) => setDriveUrl(e.target.value)}
                      placeholder="https://drive.google.com/drive/folders/..."
                      className="w-full min-h-[42px] px-3 py-2 text-xs font-mono-tabular rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#1E293B] text-slate-900 dark:text-white focus:outline-none focus:border-[#D4AF37]"
                    />
                  </div>

                  <div className="sm:col-span-2 space-y-1">
                    <label className="text-[11px] font-bold text-slate-700 dark:text-slate-300">
                      ملاحظات إضافية
                    </label>
                    <input
                      type="text"
                      value={notes}
                      onChange={(e) => setNotes(e.target.value)}
                      placeholder="مثال: بحري صريح، فيو جاردن، خالصة أقساط..."
                      className="w-full min-h-[42px] px-3 py-2 text-xs rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#1E293B] text-slate-900 dark:text-white focus:outline-none focus:border-[#D4AF37]"
                    />
                  </div>

                  {linkedGoogleForm && (
                    <label className="sm:col-span-2 flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-300 cursor-pointer pt-1">
                      <input
                        type="checkbox"
                        checked={includeFormLink}
                        onChange={(e) => setIncludeFormLink(e.target.checked)}
                        className="w-4 h-4 accent-emerald-600 rounded"
                      />
                      <span>تضمين رابط Google Form المربوط بالسيلز داخل رسالة القالب القياسي</span>
                    </label>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Screenshot-matched WhatsApp Bot Chat Preview Card */}
          <div className="rounded-2xl bg-[#efeae2] dark:bg-[#131d2e] border border-[#e2d9c8] dark:border-slate-800 p-4 space-y-3 shadow-inner">
            <div className="flex items-center justify-between gap-3 pb-2.5 border-b border-black/10 dark:border-white/10">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-full bg-white dark:bg-emerald-950/80 border border-emerald-500/30 flex items-center justify-center shrink-0">
                  <Repeat2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                </div>
                <div>
                  <div className="text-sm font-extrabold text-slate-900 dark:text-white flex items-center gap-1.5">
                    <span>وكيل الذكاء الاصطناعي</span>
                    <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                      · متاح
                    </span>
                  </div>
                  <div
                    dir="ltr"
                    className="text-[11px] font-mono-tabular font-semibold text-emerald-700 dark:text-emerald-400"
                  >
                    {TOPDEAL_WHATSAPP_BOT_DISPLAY}
                  </div>
                </div>
              </div>

              <button
                type="button"
                onClick={() =>
                  handleCopyText('template', standardTemplateText, 'القالب القياسي')
                }
                className="inline-flex items-center gap-1.5 px-3 min-h-[36px] rounded-xl bg-white/90 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-[11px] font-bold text-slate-700 dark:text-slate-200 hover:border-emerald-500 cursor-pointer"
              >
                {copiedId === 'template' ? (
                  <Check className="w-3.5 h-3.5 text-emerald-600" />
                ) : (
                  <Copy className="w-3.5 h-3.5 text-emerald-600" />
                )}
                <span>{copiedId === 'template' ? 'تم النسخ' : 'نسخ القالب'}</span>
              </button>
            </div>

            {/* Forwarded Standard Template WhatsApp Bubble */}
            <div className="rounded-2xl rounded-tr-sm bg-[#dcf8c6] dark:bg-[#103828] border border-emerald-700/10 dark:border-emerald-500/20 p-3.5 shadow-sm space-y-1.5">
              <div className="text-[11px] italic text-emerald-800/75 dark:text-emerald-300/75 flex items-center gap-1">
                <span>Forwarded</span>
                <span aria-hidden="true">↪</span>
              </div>
              <pre
                dir="auto"
                className="whitespace-pre-wrap break-words font-sans text-xs sm:text-[13px] leading-relaxed text-slate-900 dark:text-emerald-50"
              >
                {standardTemplateText}
              </pre>
            </div>

            {/* 2x2 Unit Media Preview Grid + Typing Dots (matching screenshot) */}
            <div className="flex items-end justify-between gap-3">
              <div className="grid grid-cols-2 gap-1 w-52 sm:w-64 rounded-xl overflow-hidden bg-[#dcf8c6] dark:bg-[#103828] p-1 shadow-sm">
                <img
                  src={IMG_LIVING}
                  alt="معاينة ريسبشن"
                  className="w-full h-14 sm:h-16 object-cover rounded-lg"
                />
                <img
                  src={IMG_KITCHEN}
                  alt="معاينة مطبخ"
                  className="w-full h-14 sm:h-16 object-cover rounded-lg"
                />
                <img
                  src={IMG_MASTER}
                  alt="معاينة غرفة"
                  className="w-full h-14 sm:h-16 object-cover rounded-lg"
                />
                <img
                  src={IMG_FACADE}
                  alt="معاينة واجهة"
                  className="w-full h-14 sm:h-16 object-cover rounded-lg"
                />
              </div>

              <div className="px-3.5 py-2 rounded-2xl bg-white dark:bg-slate-800 shadow-sm flex items-center gap-1">
                <span className="w-1.5 h-1.5 rounded-full bg-slate-400" />
                <span className="w-1.5 h-1.5 rounded-full bg-slate-400 opacity-75" />
                <span className="w-1.5 h-1.5 rounded-full bg-slate-400 opacity-50" />
              </div>
            </div>
          </div>

          {/* 2 Numbered Steps */}
          <div className="grid grid-cols-2 gap-2 py-1">
            {[
              { num: '1', label: 'ابعتها لينا' },
              { num: '2', label: 'هنرفعهالك' },
            ].map((step) => (
              <div
                key={step.num}
                className="flex items-center justify-center gap-2 text-xs sm:text-sm font-extrabold text-slate-800 dark:text-slate-100"
              >
                <span className="w-6 h-6 rounded-full bg-emerald-600 text-white text-xs font-black flex items-center justify-center shrink-0">
                  {step.num}
                </span>
                <span className="truncate">{step.label}</span>
              </div>
            ))}
          </div>

          {/* Primary WhatsApp CTA Section */}
          <div className="space-y-2.5">
            <h4 className="text-base sm:text-lg font-black text-slate-900 dark:text-white">
              ابعتها لينا
            </h4>

            <a
              href={whatsappBotHref}
              target="_blank"
              rel="noopener noreferrer"
              className="group flex items-center justify-between gap-3 rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#1E293B] p-3.5 sm:p-4 shadow-sm hover:border-emerald-500 hover:shadow-md transition-all min-h-[72px]"
            >
              <div className="flex items-center gap-3.5 min-w-0">
                <div className="w-12 h-12 rounded-2xl bg-[#16A34A] group-hover:bg-[#15803D] text-white flex items-center justify-center shrink-0 shadow-sm transition-colors">
                  <MessageCircle className="w-6 h-6" />
                </div>
                <div className="min-w-0">
                  <div className="text-sm sm:text-base font-black text-slate-900 dark:text-white flex flex-wrap items-center gap-2">
                    <span>ابعت على واتساب</span>
                    <span
                      dir="ltr"
                      className="text-xs font-mono-tabular font-bold text-emerald-700 dark:text-emerald-400"
                    >
                      {TOPDEAL_WHATSAPP_BOT_DISPLAY}
                    </span>
                  </div>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    ابعت التفاصيل، الصور و لينك جوجل درايف بكل سهولة بالقالب القياسي الجاهز.
                  </p>
                </div>
              </div>
              <ExternalLink className="w-4 h-4 text-slate-400 group-hover:text-emerald-600 shrink-0" />
            </a>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() =>
                  handleCopyText('template_btn', standardTemplateText, 'القالب القياسي')
                }
                className="min-h-[44px] px-4 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#1E293B]/60 text-xs font-bold text-slate-800 dark:text-slate-200 hover:border-emerald-500 inline-flex items-center justify-center gap-2 cursor-pointer"
              >
                {copiedId === 'template_btn' ? (
                  <Check className="w-4 h-4 text-emerald-600" />
                ) : (
                  <Copy className="w-4 h-4 text-emerald-600" />
                )}
                <span>{copiedId === 'template_btn' ? 'تم نسخ القالب القياسي' : 'نسخ القالب القياسي'}</span>
              </button>

              {linkedGoogleForm ? (
                <a
                  href={linkedGoogleForm}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="min-h-[44px] px-4 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#1E293B]/60 text-xs font-bold text-slate-800 dark:text-slate-200 hover:border-[#D4AF37] inline-flex items-center justify-center gap-2"
                >
                  <Link2 className="w-4 h-4 text-[#9c7d1d] dark:text-[#D4AF37]" />
                  <span>فتح Google Form المربوط</span>
                </a>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenInternalUnit();
                  }}
                  className="min-h-[44px] px-4 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#1E293B]/60 text-xs font-bold text-slate-800 dark:text-slate-200 hover:border-[#D4AF37] inline-flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Building2 className="w-4 h-4 text-[#9c7d1d] dark:text-[#D4AF37]" />
                  <span>إدخال وحدة داخل النظام</span>
                </button>
              )}
            </div>
          </div>

          {/* Collapsible Legacy Forms & CRM Lead Intake */}
          <div className="pt-2 border-t border-slate-200 dark:border-slate-800">
            <button
              type="button"
              onClick={() => setShowLegacyForms((v) => !v)}
              className="w-full min-h-[44px] px-3 rounded-xl flex items-center justify-between text-xs font-bold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800/60 cursor-pointer"
            >
              <span>طرق التسجيل الأخرى (Google Forms / فورم CRM / فورم داخلي)</span>
              {showLegacyForms ? (
                <ChevronUp className="w-4 h-4" />
              ) : (
                <ChevronDown className="w-4 h-4" />
              )}
            </button>

            {showLegacyForms && (
              <div className="mt-2.5 space-y-2.5">
                {forms.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-slate-300 dark:border-slate-700 p-6 text-center text-xs text-slate-500 dark:text-slate-400">
                    لا توجد فورمات مخصصة حالياً.
                  </div>
                ) : (
                  forms.map((form) => {
                    const isGoogle = form.mode === 'GOOGLE_FORM' && Boolean(form.form_url);
                    const isUnit = form.mode === 'INTERNAL_UNIT';

                    return (
                      <div
                        key={form.id}
                        className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#1E293B]/70 p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                      >
                        <div className="min-w-0 space-y-0.5">
                          <div className="flex flex-wrap items-center gap-2 text-[11px]">
                            <span
                              className={`inline-flex items-center gap-1 font-bold ${
                                isGoogle
                                  ? 'text-emerald-700 dark:text-emerald-300'
                                  : isUnit
                                    ? 'text-[#9c7d1d] dark:text-[#D4AF37]'
                                    : 'text-sky-700 dark:text-sky-300'
                              }`}
                            >
                              {isGoogle ? (
                                <Link2 className="w-3.5 h-3.5" />
                              ) : isUnit ? (
                                <Building2 className="w-3.5 h-3.5" />
                              ) : (
                                <Users className="w-3.5 h-3.5" />
                              )}
                              <span>
                                {isGoogle
                                  ? 'Google Form'
                                  : isUnit
                                    ? 'فورم وحدة داخل النظام'
                                    : 'فورم عميل CRM'}
                              </span>
                            </span>
                            <span className="text-slate-400">·</span>
                            <span className="font-semibold text-slate-500 dark:text-slate-400">
                              {form.assigned_user_name}
                            </span>
                          </div>
                          <h5 className="text-xs font-extrabold text-slate-900 dark:text-white">
                            {form.title}
                          </h5>
                          <p className="text-[11px] text-slate-600 dark:text-slate-300 leading-relaxed">
                            {form.description}
                          </p>
                        </div>

                        <div className="flex items-center gap-2 shrink-0 w-full sm:w-auto">
                          {isGoogle && form.form_url ? (
                            <>
                              <button
                                type="button"
                                onClick={() =>
                                  handleCopyText(form.id, form.form_url!, `رابط "${form.title}"`)
                                }
                                className="inline-flex items-center justify-center gap-1.5 px-3 min-h-[44px] rounded-xl sm:rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-bold text-slate-700 dark:text-slate-200 hover:border-[#D4AF37] cursor-pointer"
                              >
                                {copiedId === form.id ? (
                                  <Check className="w-4 h-4 text-emerald-500" />
                                ) : (
                                  <Copy className="w-4 h-4 text-[#D4AF37]" />
                                )}
                                <span>{copiedId === form.id ? 'نُسخ' : 'نسخ'}</span>
                              </button>
                              <a
                                href={form.form_url}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="flex-1 sm:flex-none inline-flex items-center justify-center gap-1.5 px-4 min-h-[44px] rounded-xl sm:rounded-lg bg-[#D4AF37] hover:bg-[#c5a02e] text-[#0F172A] text-xs font-extrabold transition-colors whitespace-nowrap"
                              >
                                <ExternalLink className="w-4 h-4" />
                                <span>فتح الفورم</span>
                              </a>
                            </>
                          ) : (
                            <button
                              type="button"
                              onClick={() => {
                                onClose();
                                if (isUnit) {
                                  onOpenInternalUnit();
                                } else {
                                  onOpenInternalLead();
                                }
                              }}
                              className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-4 min-h-[44px] rounded-xl sm:rounded-lg bg-[#D4AF37] hover:bg-[#c5a02e] text-[#0F172A] text-xs font-extrabold transition-colors cursor-pointer whitespace-nowrap"
                            >
                              <FilePlus2 className="w-4 h-4" />
                              <span>ابدأ التسجيل</span>
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="px-4 sm:px-6 pt-3 pb-[max(0.875rem,env(safe-area-inset-bottom))] sm:py-4 border-t border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#1E293B]/40 flex flex-wrap items-center justify-between gap-2 shrink-0">
          {canManage && onOpenAddForm ? (
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenAddForm();
              }}
              className="inline-flex items-center justify-center gap-1.5 px-3.5 min-h-[44px] rounded-xl sm:rounded-lg border border-[#D4AF37]/50 bg-[#D4AF37]/10 text-[#9c7d1d] dark:text-[#D4AF37] text-xs font-extrabold hover:bg-[#D4AF37]/20 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>إضافة فورم جديد لسيلز</span>
            </button>
          ) : (
            <span className="text-[11px] sm:text-xs text-slate-500 dark:text-slate-400">
              الكود القياسي يتحدث تلقائياً حسب نطاق {salesNameLabel}
            </span>
          )}
          <button
            type="button"
            onClick={onClose}
            className="px-4 min-h-[44px] rounded-xl sm:rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-bold text-slate-700 dark:text-slate-300 cursor-pointer"
          >
            إغلاق
          </button>
        </div>
      </div>
    </div>
  );
}

interface AddSalesFormModalProps {
  open: boolean;
  onClose: () => void;
  teamUsers: DemoUserProfile[];
  allocations: SalesRangeAllocation[];
  onSubmit: (payload: CreateSalesFormPayload) => Promise<void>;
}

export function AddSalesFormModal({
  open,
  onClose,
  teamUsers,
  allocations,
  onSubmit,
}: AddSalesFormModalProps) {
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [mode, setMode] = useState<SalesFormMode>('GOOGLE_FORM');
  const [formUrl, setFormUrl] = useState('');
  const [assignedUserId, setAssignedUserId] = useState<string>('ALL');
  const [submitting, setSubmitting] = useState(false);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      await onSubmit({
        title: title.trim(),
        description: description.trim(),
        mode,
        form_url: mode === 'GOOGLE_FORM' ? formUrl.trim() : undefined,
        assigned_user_id: assignedUserId,
      });
      setTitle('');
      setDescription('');
      setFormUrl('');
      setAssignedUserId('ALL');
      onClose();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/75 backdrop-blur-sm p-0 sm:p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
    >
      <form
        onSubmit={handleSubmit}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg rounded-t-3xl sm:rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] shadow-2xl overflow-hidden max-h-[92dvh] flex flex-col"
      >
        <div className="sm:hidden flex justify-center pt-2.5 pb-1 shrink-0 bg-slate-50/80 dark:bg-[#1E293B]/60">
          <div className="w-10 h-1 rounded-full bg-slate-300 dark:bg-slate-700" />
        </div>

        <div className="px-4 sm:px-6 py-3 sm:py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between bg-slate-50/80 dark:bg-[#1E293B]/60 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <FilePlus2 className="w-5 h-5 text-[#D4AF37] shrink-0" />
            <div className="min-w-0">
              <h2 className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white truncate">
                إضافة فورم جديد لتسجيل الداتا
              </h2>
              <p className="text-[11px] sm:text-xs text-slate-500 dark:text-slate-400 truncate">
                يظهر الفورم مباشرة عند عضو المبيعات المختار عند التسجيل
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق"
            className="w-11 h-11 shrink-0 flex items-center justify-center rounded-xl text-slate-400 hover:text-slate-800 dark:hover:text-white cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-4 sm:p-6 overflow-y-auto overscroll-y-contain space-y-4">
          <div className="space-y-1">
            <label className="text-xs font-bold text-slate-700 dark:text-slate-300">
              عنوان الفورم *
            </label>
            <input
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="مثال: فورم داتا وحدات الشروق — أحمد دسوقي"
              className="w-full min-h-[44px] px-3 py-2 text-sm rounded-xl sm:rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#1E293B] text-slate-900 dark:text-white focus:outline-none focus:border-[#D4AF37]"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <label className="text-xs font-bold text-slate-700 dark:text-slate-300">
                مخصص لـ (عضو المبيعات) *
              </label>
              <select
                value={assignedUserId}
                onChange={(e) => setAssignedUserId(e.target.value)}
                className="w-full min-h-[44px] px-3 py-2 text-xs font-bold rounded-xl sm:rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#1E293B] text-slate-900 dark:text-white focus:outline-none focus:border-[#D4AF37]"
              >
                <option value="ALL">جميع فريق المبيعات (الكل)</option>
                <optgroup label="حسابات البوابة المسجلة">
                  {teamUsers.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.display_name} ({u.role})
                    </option>
                  ))}
                </optgroup>
                <optgroup label="نطاقات السيلز (Master DB)">
                  {allocations
                    .filter((a) => !a.demo_user_id)
                    .map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.sales_name} ({a.range_start}–{a.range_end})
                      </option>
                    ))}
                </optgroup>
              </select>
            </div>

            <div className="space-y-1">
              <label className="text-xs font-bold text-slate-700 dark:text-slate-300">
                نوع الفورم *
              </label>
              <select
                value={mode}
                onChange={(e) => setMode(e.target.value as SalesFormMode)}
                className="w-full min-h-[44px] px-3 py-2 text-xs font-bold rounded-xl sm:rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#1E293B] text-slate-900 dark:text-white focus:outline-none focus:border-[#D4AF37]"
              >
                <option value="GOOGLE_FORM">رابط Google Form (Responder Link)</option>
                <option value="INTERNAL_UNIT">نموذج وحدة داخلي بكود تلقائي</option>
                <option value="INTERNAL_LEAD">نموذج عميل / مشتري (CRM)</option>
              </select>
            </div>
          </div>

          {mode === 'GOOGLE_FORM' && (
            <div className="space-y-1">
              <label className="text-xs font-bold text-slate-700 dark:text-slate-300">
                رابط Google Form (Responder Link) *
              </label>
              <input
                type="url"
                required
                dir="ltr"
                value={formUrl}
                onChange={(e) => setFormUrl(e.target.value)}
                placeholder="https://docs.google.com/forms/d/e/.../viewform"
                className="w-full min-h-[44px] px-3 py-2 text-xs font-mono-tabular rounded-xl sm:rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#1E293B] text-slate-900 dark:text-white focus:outline-none focus:border-[#D4AF37]"
              />
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                عند اختيار عضو مبيعات محدد، يتم أيضاً تحديث رابط الـ Responder الخاص به في جدول النطاقات تلقائياً.
              </p>
            </div>
          )}

          <div className="space-y-1">
            <label className="text-xs font-bold text-slate-700 dark:text-slate-300">
              وصف أو تعليمات للسيلز
            </label>
            <textarea
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="مثال: استخدم هذا الفورم لتسجيل وحدات الكمبوندات والشقق الجديدة يومياً..."
              className="w-full px-3 py-2.5 text-sm rounded-xl sm:rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#1E293B] text-slate-900 dark:text-white focus:outline-none focus:border-[#D4AF37]"
            />
          </div>
        </div>

        <div className="shrink-0 px-4 sm:px-6 pt-3 pb-[max(0.875rem,env(safe-area-inset-bottom))] sm:py-4 border-t border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-[#1E293B]/60 grid grid-cols-2 sm:flex sm:items-center sm:justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="px-4 min-h-[44px] rounded-xl sm:rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-bold text-slate-700 dark:text-slate-300 cursor-pointer"
          >
            إلغاء
          </button>
          <button
            type="submit"
            disabled={submitting}
            className="px-5 min-h-[44px] rounded-xl sm:rounded-lg bg-[#D4AF37] hover:bg-[#c5a02e] text-[#0F172A] text-xs font-extrabold disabled:opacity-60 cursor-pointer"
          >
            {submitting ? 'جاري الحفظ...' : 'حفظ وإضافة الفورم'}
          </button>
        </div>
      </form>
    </div>
  );
}
