import { useMemo, useState } from 'react';
import { Building2, ExternalLink, Search, X } from 'lucide-react';
import {
  EL_SHOROUK_DISTRICTS,
  type BuyerRequestPayload,
  type DemoUserProfile,
  type FinishingType,
  type LocationCategory,
  type OrientationType,
  type PropertyUnit,
  type SalesRangeAllocation,
  type SellerUnitPayload,
  type WaterMeterType,
} from '../types';
import { computeNextSalesSequence, computeTopDealCodePreview } from '../utils/topdealCodePreview';

interface BuyerRequestModalProps {
  open: boolean;
  onClose: () => void;
  onSubmit: (payload: BuyerRequestPayload & { team_id?: 'abdo' | 'farah' | 'independent' }) => Promise<void>;
  teamUsers?: DemoUserProfile[];
  canAssignSales?: boolean;
  currentUser?: DemoUserProfile;
}

export function BuyerRequestModal({
  open,
  onClose,
  onSubmit,
  teamUsers = [],
  canAssignSales = false,
  currentUser,
}: BuyerRequestModalProps) {
  const [clientName, setClientName] = useState('');
  const [clientPhone, setClientPhone] = useState('');
  const [district, setDistrict] = useState<string>(EL_SHOROUK_DISTRICTS[0]);
  const [budget, setBudget] = useState('6000000');
  const [assignedSalesEmail, setAssignedSalesEmail] = useState('');
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);

  if (!open) return null;

  const isTeamLeaderOnly =
    currentUser?.org_role === 'TEAM_LEADER' &&
    currentUser?.role === 'SALES' &&
    Boolean(currentUser?.team_id);

  const activeTeam = teamUsers.filter((u) => {
    if (!u.is_active || u.role === 'VIEWER') return false;
    if (isTeamLeaderOnly && currentUser?.team_id) {
      return u.team_id === currentUser.team_id || u.id === currentUser.id;
    }
    return true;
  });

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const selectedAssignee = activeTeam.find(
        (u) => u.email.toLowerCase() === assignedSalesEmail.toLowerCase()
      );
      await onSubmit({
        client_name: clientName.trim(),
        client_phone: clientPhone.trim(),
        interest_district: district,
        budget_egp: Number(budget),
        notes: notes.trim(),
        assigned_sales_email: selectedAssignee?.email,
        assigned_sales_name: selectedAssignee?.display_name,
        team_id: selectedAssignee?.team_id || currentUser?.team_id,
      });
      setClientName('');
      setClientPhone('');
      setAssignedSalesEmail('');
      setNotes('');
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
            <Search className="w-5 h-5 text-[#D4AF37] shrink-0" />
            <div className="min-w-0">
              <h2 className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white truncate">
                بدور على طلب؟ — تسجيل وإسناد عميل جديد
              </h2>
              <p className="text-[11px] sm:text-xs text-slate-500 dark:text-slate-400 truncate">
                يُضاف العميل مباشرة إلى CRM ويظهر رقمه للاستشاري المسند إليه والتيم ليدر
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
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-4">
            <div className="space-y-1">
              <label className="text-xs font-bold text-slate-700 dark:text-slate-300">
                اسم العميل *
              </label>
              <input
                type="text"
                required
                value={clientName}
                onChange={(e) => setClientName(e.target.value)}
                placeholder="مثال: م. أحمد محمود"
                className="w-full min-h-[44px] px-3 py-2 text-sm rounded-xl sm:rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#1E293B] text-slate-900 dark:text-white focus:outline-none focus:border-[#D4AF37]"
              />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-bold text-slate-700 dark:text-slate-300">
                رقم الهاتف *
              </label>
              <input
                type="tel"
                required
                dir="ltr"
                value={clientPhone}
                onChange={(e) => setClientPhone(e.target.value)}
                placeholder="01001234567"
                className="w-full min-h-[44px] px-3 py-2 text-sm font-mono-tabular rounded-xl sm:rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#1E293B] text-slate-900 dark:text-white focus:outline-none focus:border-[#D4AF37]"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-4">
            <div className="space-y-1">
              <label className="text-xs font-bold text-slate-700 dark:text-slate-300">
                المنطقة المطلوبة في الشروق *
              </label>
              <select
                value={district}
                onChange={(e) => setDistrict(e.target.value)}
                className="w-full min-h-[44px] px-3 py-2 text-sm rounded-xl sm:rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#1E293B] text-slate-900 dark:text-white focus:outline-none focus:border-[#D4AF37]"
              >
                {EL_SHOROUK_DISTRICTS.map((d) => (
                  <option key={d} value={d}>
                    {d}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1">
              <label className="text-xs font-bold text-slate-700 dark:text-slate-300">
                الميزانية المتوقعة (ج.م) *
              </label>
              <input
                type="number"
                required
                min={500000}
                step={50000}
                value={budget}
                onChange={(e) => setBudget(e.target.value)}
                className="w-full min-h-[44px] px-3 py-2 text-sm font-mono-tabular rounded-xl sm:rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#1E293B] text-slate-900 dark:text-white focus:outline-none focus:border-[#D4AF37]"
              />
            </div>
          </div>

          {canAssignSales && activeTeam.length > 0 && (
            <div className="space-y-1">
              <label className="text-xs font-bold text-slate-700 dark:text-slate-300">
                توزيع العميل إلى استشاري المبيعات
              </label>
              <select
                value={assignedSalesEmail}
                onChange={(e) => setAssignedSalesEmail(e.target.value)}
                className="w-full min-h-[44px] px-3 py-2 text-sm rounded-xl sm:rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#1E293B] text-slate-900 dark:text-white focus:outline-none focus:border-[#D4AF37]"
              >
                <option value="">إسناد إلى حسابي الحالي</option>
                {activeTeam.map((u) => {
                  const tLabel =
                    u.team_id === 'abdo'
                      ? 'فريق عبده'
                      : u.team_id === 'farah'
                        ? 'فريق فرح'
                        : 'بدون فريق';
                  return (
                    <option key={u.id} value={u.email}>
                      {u.display_name} ({tLabel})
                    </option>
                  );
                })}
              </select>
            </div>
          )}

          <div className="space-y-1">
            <label className="text-xs font-bold text-slate-700 dark:text-slate-300">
              مواصفات الطلب والملاحظات
            </label>
            <textarea
              rows={3}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="مثال: شقة 3 غرف متشطبة استلام فوري قريبة من النادي أو المدارس الدولية..."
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
            {submitting ? 'جاري التسجيل...' : 'حفظ الطلب في CRM'}
          </button>
        </div>
      </form>
    </div>
  );
}

interface SellerUnitModalProps {
  open: boolean;
  onClose: () => void;
  onSubmit: (payload: SellerUnitPayload) => Promise<void>;
  activeAllocation?: SalesRangeAllocation;
  units?: ReadonlyArray<Pick<PropertyUnit, 'code'>>;
  responderFormUrl?: string;
}

export function SellerUnitModal({
  open,
  onClose,
  onSubmit,
  activeAllocation,
  units = [],
  responderFormUrl,
}: SellerUnitModalProps) {
  const [locationCategory, setLocationCategory] = useState<LocationCategory>('كمبوند');
  const [district, setDistrict] = useState<string>(EL_SHOROUK_DISTRICTS[0]);
  const [orientation, setOrientation] = useState<OrientationType>('أمامي');
  const [unitType, setUnitType] = useState('شقة سكنية');
  const [finishing, setFinishing] = useState<FinishingType>('متشطب');
  const [areaSqm, setAreaSqm] = useState('175');
  const [floor, setFloor] = useState('الدور الثاني');
  const [rooms, setRooms] = useState('3');
  const [bathrooms, setBathrooms] = useState('2');
  const [priceEgp, setPriceEgp] = useState('5800000');
  const [ownerName, setOwnerName] = useState('');
  const [ownerPhone, setOwnerPhone] = useState('');
  const [publicNotes, setPublicNotes] = useState('');
  const [isFeatured, setIsFeatured] = useState(true);
  const [waterMeterType, setWaterMeterType] = useState<WaterMeterType>('عداد عمومي');
  const [utilities, setUtilities] = useState({
    electricity: true,
    gas: true,
    elevator: true,
    garage: true,
  });
  const [submitting, setSubmitting] = useState(false);

  const previewCode = useMemo(() => {
    const seq = computeNextSalesSequence(activeAllocation, units);
    return computeTopDealCodePreview({
      locationCategory,
      unitType,
      finishing,
      orientation,
      sequenceNumber: seq,
    });
  }, [activeAllocation, units, locationCategory, unitType, finishing, orientation]);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      await onSubmit({
        district,
        location_category: locationCategory,
        orientation,
        unit_type: unitType,
        finishing,
        area_sqm: Number(areaSqm),
        floor,
        rooms: Number(rooms),
        bathrooms: Number(bathrooms),
        price_egp: Number(priceEgp),
        owner_name: ownerName.trim(),
        owner_phone: ownerPhone.trim(),
        public_notes: publicNotes.trim(),
        is_featured: isFeatured,
        sales_range_id: activeAllocation?.id,
        utilities: {
          water: waterMeterType !== 'لا يوجد',
          water_meter_type: waterMeterType,
          ...utilities,
        },
      });
      setOwnerName('');
      setOwnerPhone('');
      setPublicNotes('');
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
        className="w-full max-w-2xl rounded-t-3xl sm:rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] shadow-2xl overflow-hidden max-h-[94dvh] sm:max-h-[92vh] flex flex-col"
      >
        <div className="sm:hidden flex justify-center pt-2.5 pb-1 shrink-0 bg-slate-50/80 dark:bg-[#1E293B]/60">
          <div className="w-10 h-1 rounded-full bg-slate-300 dark:bg-slate-700" />
        </div>

        <div className="px-4 sm:px-6 py-3 sm:py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between bg-slate-50/80 dark:bg-[#1E293B]/60 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <Building2 className="w-5 h-5 text-[#D4AF37] shrink-0" />
            <div className="min-w-0">
              <h2 className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white truncate">
                عندي وحدة للبيع؟ — إدخال وحدة بكود توب ديل
              </h2>
              <p className="text-[11px] sm:text-xs text-slate-500 dark:text-slate-400 truncate">
                يتم توليد الكود رسمياً من نطاق السيلز وحفظ بيانات المالك محمية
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
          {/* Live Auto-Generated Top Deal Code Banner */}
          <div className="rounded-xl border border-[#D4AF37]/40 bg-[#D4AF37]/10 px-4 py-3 flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="text-[11px] font-bold text-[#9c7d1d] dark:text-[#D4AF37]">
                الكود التلقائي المخصص للوحدة ({activeAllocation?.sales_name || 'Mahmoud Tawfik'})
              </div>
              <div className="text-lg font-extrabold font-mono-tabular text-slate-900 dark:text-white">
                {previewCode.code}
              </div>
            </div>
            {responderFormUrl && (
              <a
                href={responderFormUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 text-xs font-bold text-[#9c7d1d] dark:text-[#D4AF37] hover:underline min-h-[36px]"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                <span>أو الإدخال عبر Google Form</span>
              </a>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
            <div className="space-y-1">
              <label className="text-xs font-bold text-slate-700 dark:text-slate-300">
                الموقع *
              </label>
              <select
                value={locationCategory}
                onChange={(e) => setLocationCategory(e.target.value as LocationCategory)}
                className="w-full min-h-[44px] px-3 py-2 text-sm rounded-xl sm:rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#1E293B] text-slate-900 dark:text-white focus:outline-none focus:border-[#D4AF37]"
              >
                <option value="كمبوند">كمبوند</option>
                <option value="أحياء">أحياء</option>
                <option value="مناطق">مناطق</option>
                <option value="إسكان">إسكان</option>
              </select>
            </div>
            <div className="space-y-1 sm:col-span-2">
              <label className="text-xs font-bold text-slate-700 dark:text-slate-300">
                المنطقة / الكمبوند في الشروق *
              </label>
              <select
                value={district}
                onChange={(e) => setDistrict(e.target.value)}
                className="w-full min-h-[44px] px-3 py-2 text-sm rounded-xl sm:rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#1E293B] text-slate-900 dark:text-white focus:outline-none focus:border-[#D4AF37]"
              >
                {EL_SHOROUK_DISTRICTS.map((d) => (
                  <option key={d} value={d}>
                    {d}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1">
              <label className="text-xs font-bold text-slate-700 dark:text-slate-300">
                الاتجاه *
              </label>
              <select
                value={orientation}
                onChange={(e) => setOrientation(e.target.value as OrientationType)}
                className="w-full min-h-[44px] px-3 py-2 text-sm rounded-xl sm:rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#1E293B] text-slate-900 dark:text-white focus:outline-none focus:border-[#D4AF37]"
              >
                <option value="أمامي">أمامي</option>
                <option value="خلفي">خلفي</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="space-y-1">
              <label className="text-xs font-bold text-slate-700 dark:text-slate-300">
                نوع الوحدة *
              </label>
              <select
                value={unitType}
                onChange={(e) => setUnitType(e.target.value)}
                className="w-full min-h-[44px] px-3 py-2 text-sm rounded-xl sm:rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#1E293B] text-slate-900 dark:text-white focus:outline-none focus:border-[#D4AF37]"
              >
                <option value="شقة سكنية">شقة سكنية</option>
                <option value="شقة بحديقة">شقة بحديقة</option>
                <option value="دوبلكس">دوبلكس</option>
                <option value="فيلا مستقلة">فيلا كاملة للبيع</option>
                <option value="تاون هاوس">تاون هاوس</option>
                <option value="تجاري">تجاري</option>
                <option value="عمارة كاملة">عمارة كاملة</option>
                <option value="أرض">أرض</option>
              </select>
            </div>
            <div className="space-y-1">
              <label className="text-xs font-bold text-slate-700 dark:text-slate-300">
                نوع التشطيب *
              </label>
              <select
                value={finishing}
                onChange={(e) => setFinishing(e.target.value as FinishingType)}
                className="w-full min-h-[44px] px-3 py-2 text-sm rounded-xl sm:rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#1E293B] text-slate-900 dark:text-white focus:outline-none focus:border-[#D4AF37]"
              >
                <option value="متشطب">متشطب</option>
                <option value="نصف تشطيب">نصف تشطيب</option>
              </select>
            </div>
            <div className="space-y-1">
              <label className="text-xs font-bold text-slate-700 dark:text-slate-300">
                هل يوجد عداد مياه؟
              </label>
              <select
                value={waterMeterType}
                onChange={(e) => setWaterMeterType(e.target.value as WaterMeterType)}
                className="w-full min-h-[44px] px-3 py-2 text-sm rounded-xl sm:rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#1E293B] text-slate-900 dark:text-white focus:outline-none focus:border-[#D4AF37]"
              >
                <option value="عداد عمومي">عداد عمومي</option>
                <option value="عداد خاص">عداد خاص</option>
                <option value="لا يوجد">لا يوجد</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="space-y-1">
              <label className="text-xs font-bold text-slate-700 dark:text-slate-300">
                المساحة (م²) *
              </label>
              <input
                type="number"
                required
                min={50}
                value={areaSqm}
                onChange={(e) => setAreaSqm(e.target.value)}
                className="w-full min-h-[44px] px-3 py-2 text-sm font-mono-tabular rounded-xl sm:rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#1E293B] text-slate-900 dark:text-white focus:outline-none focus:border-[#D4AF37]"
              />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-bold text-slate-700 dark:text-slate-300">الدور *</label>
              <input
                type="text"
                required
                value={floor}
                onChange={(e) => setFloor(e.target.value)}
                className="w-full min-h-[44px] px-3 py-2 text-sm rounded-xl sm:rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#1E293B] text-slate-900 dark:text-white focus:outline-none focus:border-[#D4AF37]"
              />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-bold text-slate-700 dark:text-slate-300">الغرف</label>
              <input
                type="number"
                min={1}
                max={10}
                value={rooms}
                onChange={(e) => setRooms(e.target.value)}
                className="w-full min-h-[44px] px-3 py-2 text-sm font-mono-tabular rounded-xl sm:rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#1E293B] text-slate-900 dark:text-white focus:outline-none focus:border-[#D4AF37]"
              />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-bold text-slate-700 dark:text-slate-300">الحمامات</label>
              <input
                type="number"
                min={1}
                max={8}
                value={bathrooms}
                onChange={(e) => setBathrooms(e.target.value)}
                className="w-full min-h-[44px] px-3 py-2 text-sm font-mono-tabular rounded-xl sm:rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#1E293B] text-slate-900 dark:text-white focus:outline-none focus:border-[#D4AF37]"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="space-y-1">
              <label className="text-xs font-bold text-slate-700 dark:text-slate-300">
                السعر المطلوب (ج.م) *
              </label>
              <input
                type="number"
                required
                min={500000}
                step={50000}
                value={priceEgp}
                onChange={(e) => setPriceEgp(e.target.value)}
                className="w-full min-h-[44px] px-3 py-2 text-sm font-mono-tabular rounded-xl sm:rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#1E293B] text-slate-900 dark:text-white focus:outline-none focus:border-[#D4AF37]"
              />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-bold text-slate-700 dark:text-slate-300">
                اسم المالك (سري للإدارة) *
              </label>
              <input
                type="text"
                required
                value={ownerName}
                onChange={(e) => setOwnerName(e.target.value)}
                placeholder="مثال: م. شريف نصر"
                className="w-full min-h-[44px] px-3 py-2 text-sm rounded-xl sm:rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#1E293B] text-slate-900 dark:text-white focus:outline-none focus:border-[#D4AF37]"
              />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-bold text-slate-700 dark:text-slate-300">
                هاتف المالك (يُخفى عن المبيعات) *
              </label>
              <input
                type="tel"
                required
                dir="ltr"
                value={ownerPhone}
                onChange={(e) => setOwnerPhone(e.target.value)}
                placeholder="01009876543"
                className="w-full min-h-[44px] px-3 py-2 text-sm font-mono-tabular rounded-xl sm:rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#1E293B] text-slate-900 dark:text-white focus:outline-none focus:border-[#D4AF37]"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3 pt-1">
            {(
              [
                ['electricity', 'عداد كهرباء'],
                ['gas', 'عداد غاز'],
                ['elevator', 'أسانسير'],
                ['garage', 'جراج'],
              ] as const
            ).map(([key, label]) => (
              <label
                key={key}
                className="inline-flex items-center gap-2 min-h-[36px] px-2.5 rounded-lg border border-slate-200 dark:border-slate-700/80 bg-slate-50/70 dark:bg-[#1E293B]/60 text-xs font-semibold text-slate-700 dark:text-slate-300 cursor-pointer"
              >
                <input
                  type="checkbox"
                  checked={utilities[key]}
                  onChange={(e) =>
                    setUtilities((prev) => ({ ...prev, [key]: e.target.checked }))
                  }
                  className="accent-[#D4AF37] w-4 h-4 rounded"
                />
                <span>{label}</span>
              </label>
            ))}

            <label className="inline-flex items-center gap-2 min-h-[36px] text-xs font-bold text-[#9c7d1d] dark:text-[#D4AF37] cursor-pointer sm:mr-auto">
              <input
                type="checkbox"
                checked={isFeatured}
                onChange={(e) => setIsFeatured(e.target.checked)}
                className="accent-[#D4AF37] w-4 h-4 rounded"
              />
              <span>إظهار ضمن الوحدات المميزة</span>
            </label>
          </div>

          <div className="space-y-1">
            <label className="text-xs font-bold text-slate-700 dark:text-slate-300">
              وصف وملاحظات عامة للوحدة
            </label>
            <textarea
              rows={2}
              value={publicNotes}
              onChange={(e) => setPublicNotes(e.target.value)}
              placeholder="مثال: فيو مباشر على الحديقة المركزية، بحري صريح، استلام فوري..."
              className="w-full px-3 py-2.5 text-sm rounded-xl sm:rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#1E293B] text-slate-900 dark:text-white focus:outline-none focus:border-[#D4AF37]"
            />
          </div>
        </div>

        <div className="shrink-0 px-4 sm:px-6 pt-3 pb-[max(0.875rem,env(safe-area-inset-bottom))] sm:py-4 border-t border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-[#1E293B]/60 flex items-center justify-end gap-2">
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
            className="flex-1 sm:flex-none px-5 min-h-[44px] rounded-xl sm:rounded-lg bg-[#D4AF37] hover:bg-[#c5a02e] text-[#0F172A] text-xs font-extrabold disabled:opacity-60 cursor-pointer"
          >
            {submitting ? 'جاري النشر...' : `نشر الوحدة بالكود ${previewCode.code}`}
          </button>
        </div>
      </form>
    </div>
  );
}
