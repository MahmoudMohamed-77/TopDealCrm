import { useMemo, useState } from 'react';
import {
  Building2,
  CheckCircle2,
  Lock,
  PauseCircle,
  Search,
  SlidersHorizontal,
  Star,
  Unlock,
  XCircle,
} from 'lucide-react';
import { EL_SHOROUK_DISTRICTS, type PropertyUnit, type UserRole } from '../types';
import { formatEgp } from '../utils/format';

interface PropertyCatalogTabProps {
  title: string;
  subtitle: string;
  units: PropertyUnit[];
  loading: boolean;
  activeRole: UserRole;
  onSelectUnit: (unit: PropertyUnit) => void;
  onOpenSellerModal: () => void;
}

const PRICE_RANGES = [
  { id: 'all', label: 'كل الأسعار' },
  { id: 'under_5m', label: 'أقل من 5 مليون' },
  { id: '5m_8m', label: '5 إلى 8 مليون' },
  { id: 'over_8m', label: 'أكثر من 8 مليون' },
] as const;

export function PropertyCatalogTab({
  title,
  subtitle,
  units,
  loading,
  activeRole,
  onSelectUnit,
  onOpenSellerModal,
}: PropertyCatalogTabProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [districtFilter, setDistrictFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [priceFilter, setPriceFilter] = useState<string>('all');
  const [brokenImages, setBrokenImages] = useState<Record<number, boolean>>({});

  const filteredUnits = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return units.filter((u) => {
      if (districtFilter !== 'all' && u.district !== districtFilter) return false;
      if (statusFilter !== 'all' && u.status !== statusFilter) return false;
      if (priceFilter === 'under_5m' && u.price_egp >= 5_000_000) return false;
      if (priceFilter === '5m_8m' && (u.price_egp < 5_000_000 || u.price_egp > 8_000_000)) {
        return false;
      }
      if (priceFilter === 'over_8m' && u.price_egp <= 8_000_000) return false;

      if (q) {
        const haystack = `${u.code} ${u.district} ${u.title} ${u.public_notes} ${u.unit_type}`.toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });
  }, [units, searchQuery, districtFilter, statusFilter, priceFilter]);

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
        <div className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-3 whitespace-nowrap">
          <span>
            المعروض:{' '}
            <strong className="font-mono-tabular text-slate-900 dark:text-white">
              {filteredUnits.length}
            </strong>{' '}
            من <span className="font-mono-tabular">{units.length}</span> وحدة
          </span>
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

      {/* Instant Search & Filter Bar */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#1E293B] p-4">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
          <div className="md:col-span-5 relative">
            <Search className="w-4 h-4 text-slate-400 absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="ابحث بكود الوحدة (مثال FA100109)، الحي، أو الملاحظات..."
              className="w-full pr-10 pl-3 py-2.5 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0F172A] text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:border-[#D4AF37]"
            />
          </div>

          <div className="md:col-span-3">
            <select
              aria-label="تصفية حسب المنطقة"
              value={districtFilter}
              onChange={(e) => setDistrictFilter(e.target.value)}
              className="w-full px-3 py-2.5 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0F172A] text-slate-900 dark:text-white focus:outline-none focus:border-[#D4AF37]"
            >
              <option value="all">جميع مناطق الشروق</option>
              {EL_SHOROUK_DISTRICTS.map((d) => (
                <option key={d} value={d}>
                  {d}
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
      {loading ? (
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
            جرب تغيير المنطقة أو نطاق السعر، أو أضف وحدة جديدة مباشرة إلى قاعدة بيانات مدينة الشروق.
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
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
          {filteredUnits.map((unit) => {
            const isAvailable = unit.status === 'متاح';
            const isPaused = unit.status === 'إيقاف بيع';

            return (
              <article
                key={unit.id}
                onClick={() => onSelectUnit(unit)}
                className="group rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#1E293B] overflow-hidden hover:border-[#D4AF37]/70 transition-colors cursor-pointer flex flex-col"
              >
                {/* Media Frame */}
                <div className="relative aspect-[4/3] bg-slate-200 dark:bg-slate-900 overflow-hidden">
                  {!brokenImages[unit.id] ? (
                    <img
                      src={unit.cover_image_url}
                      alt={`${unit.district} - ${unit.code}`}
                      referrerPolicy="no-referrer"
                      onError={() =>
                        setBrokenImages((prev) => ({
                          ...prev,
                          [unit.id]: true,
                        }))
                      }
                      className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300"
                    />
                  ) : (
                    <div className="w-full h-full flex flex-col items-center justify-center bg-gradient-to-br from-slate-800 to-slate-900 text-slate-400 p-4 text-center">
                      <Building2 className="w-9 h-9 text-[#D4AF37] mb-2" />
                      <span className="text-xs font-semibold text-white">{unit.district}</span>
                    </div>
                  )}

                  <div className="absolute inset-0 bg-gradient-to-t from-slate-950/85 via-slate-950/20 to-transparent" />

                  {/* Top overlay: Code & Featured star */}
                  <div className="absolute top-3 right-3 left-3 flex items-center justify-between gap-2">
                    <span className="px-2.5 py-1 rounded-md bg-slate-950/75 backdrop-blur-sm text-[#D4AF37] font-mono-tabular text-xs font-bold tracking-wide">
                      {unit.code}
                    </span>
                    <div className="flex items-center gap-1.5">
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
                      <div className="text-base font-extrabold truncate">{unit.district}</div>
                      <div className="text-xs text-slate-200/90 truncate">
                        {unit.unit_type} · {unit.finishing}
                      </div>
                    </div>
                    <div className="text-base font-extrabold font-mono-tabular text-[#D4AF37] whitespace-nowrap">
                      {formatEgp(unit.price_egp)}
                    </div>
                  </div>
                </div>

                {/* Card Body */}
                <div className="p-4 flex-1 flex flex-col justify-between space-y-3">
                  <div>
                    <h3 className="text-sm font-bold text-slate-900 dark:text-white line-clamp-1">
                      {unit.title}
                    </h3>
                    <div className="mt-2 flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300 flex-wrap">
                      <span className="font-mono-tabular font-bold text-slate-900 dark:text-white">
                        {unit.area_sqm} م²
                      </span>
                      <span className="text-slate-400" aria-hidden="true">
                        ·
                      </span>
                      <span>{unit.rooms} غرف نوم</span>
                      <span className="text-slate-400" aria-hidden="true">
                        ·
                      </span>
                      <span>{unit.bathrooms} حمام</span>
                      <span className="text-slate-400" aria-hidden="true">
                        ·
                      </span>
                      <span>{unit.floor}</span>
                    </div>
                  </div>

                  {/* Footer Role-Aware Status Line */}
                  <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2 text-xs">
                    {unit.phone_unlocked ? (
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
                        <Lock className="w-3.5 h-3.5 text-[#D4AF37] shrink-0" />
                        <span>رقم المالك مخفي</span>
                      </span>
                    )}

                    <span className="text-[#D4AF37] font-bold group-hover:underline whitespace-nowrap shrink-0">
                      التفاصيل والمعاينة
                    </span>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
