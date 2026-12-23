import { useEffect, useMemo } from 'react';
import { X } from 'lucide-react';
import type { PropertyUnit } from '../types';

/** Price slider range (EGP). The top stop means "no upper limit". */
export const PRICE_MAX = 20_000_000;
const PRICE_STEP = 100_000;
/** Area slider range (m²). The top stop means "no upper limit". */
export const AREA_MIN = 0;
export const AREA_MAX = 600;
const AREA_STEP = 5;

export interface UnitFilters {
  pMin: number;
  pMax: number;
  includeUnpriced: boolean;
  aMin: number;
  aMax: number;
  types: string[];
  rooms: string[];
  baths: string[];
  floors: string[];
  facing: string[];
  status: string[];
  districts: string[];
  cities: string[];
  /** «وحداتي»: only the units registered under the signed-in rep. */
  mine: boolean;
}

export type ChipFilterKey = 'types' | 'rooms' | 'baths' | 'floors' | 'facing' | 'status' | 'districts' | 'cities';

export const DEFAULT_UNIT_FILTERS: UnitFilters = {
  pMin: 0,
  pMax: PRICE_MAX,
  includeUnpriced: true,
  aMin: AREA_MIN,
  aMax: AREA_MAX,
  types: [],
  rooms: [],
  baths: [],
  floors: [],
  facing: [],
  status: [],
  districts: [],
  cities: [],
  mine: false,
};

export type UnitSort = 'new' | 'price_asc' | 'price_desc' | 'area_desc';

export const SORT_OPTIONS: Array<{ id: UnitSort; label: string }> = [
  { id: 'new', label: 'الأحدث' },
  { id: 'price_asc', label: 'السعر: من الأقل' },
  { id: 'price_desc', label: 'السعر: من الأعلى' },
  { id: 'area_desc', label: 'المساحة: من الأكبر' },
];

/** Guests (VIEWER) see a paused unit as «تم الحجز»; everyone else keeps «إيقاف بيع». */
export function statusLabel(status: string, guest?: boolean): string {
  if (!guest) return status;
  return String(status).replace(/[إا]يقاف\s*(ال)?بيع/g, 'تم الحجز');
}

const STATUS_DOT: Record<string, string> = {
  متاح: '#12804A',
  'إيقاف بيع': '#C02D2D',
  مباع: '#8B1414',
};

const ROOM_OPTIONS = ['1', '2', '3', '4', '+5'];
const BATH_OPTIONS = ['1', '2', '3', '4', '+5'];
const FLOOR_OPTIONS = ['أرضي', '1 – 3', '4 – 7', '8 – 12', '+12', 'روف'];
const FACING_OPTIONS = ['أمامي', 'خلفي'];
const PRICE_PRESETS: Array<[string, number, number]> = [
  ['أقل من 5 مليون', 0, 5_000_000],
  ['5 – 8 مليون', 5_000_000, 8_000_000],
  ['8 – 12 مليون', 8_000_000, 12_000_000],
  ['أكثر من 12 مليون', 12_000_000, PRICE_MAX],
];

const GROUP_TITLES: Record<ChipFilterKey, string> = {
  cities: 'المدينة',
  types: 'نوع الوحدة',
  rooms: 'غرف النوم',
  baths: 'الحمامات',
  floors: 'الدور',
  facing: 'الواجهة',
  status: 'الحالة',
  districts: 'القسم / المنطقة',
};

/** Cities Top Deal works in, in the order shown in the filters. */
export const CITY_OPTIONS = ['الشروق', 'هليوبوليس الجديدة', 'مدينتي', 'بدر', 'العبور'] as const;

const CITY_FIELD_LABEL = /مدين|city|منطق|موقع|عنوان|مشروع|كمبوند|compound|حي|قسم|location/i;

/**
 * Which city a unit is in. The sheets have no city column, so this reads the
 * district, the Mother DB tab and the location-like columns. «نادي هليوبوليس»
 * is a club inside El Shorouk, so plain «هليوبوليس» next to «الشروق/نادي» stays
 * Shorouk; anything not clearly Madinaty or New Heliopolis is Shorouk.
 */
export function unitCity(u: PropertyUnit): (typeof CITY_OPTIONS)[number] {
  const parts = [u.district, u.source_tab || ''];
  for (const fld of u.source_fields || []) {
    if (CITY_FIELD_LABEL.test(fld.label)) parts.push(fld.value);
  }
  const t = parts.join(' | ');
  if (/مدينتي|madinaty/i.test(t)) return 'مدينتي';
  if (/(ال)?عبور|\bobour\b|\bobor\b/i.test(t)) return 'العبور';
  if (/(مدينة|مدينه)\s*بدر|(^|[\s|،,\-])بدر($|[\s|،,\-])|\bbadr\b/i.test(t)) return 'بدر';
  if (/(هليوبوليس|هليوبلس|هليوبولس|هيليوبوليس)\s*(ال)?جديد|new\s*heliopolis/i.test(t)) return 'هليوبوليس الجديدة';
  if (/هليوبوليس|هليوبلس|هليوبولس|هيليوبوليس|heliopolis/i.test(t) && !/الشروق|نادي|shorouk|club/i.test(t)) {
    return 'هليوبوليس الجديدة';
  }
  return 'الشروق';
}

const toLatinDigits = (s: string) =>
  s.replace(/[٠-٩]/g, (c) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(c)));

/** Rooms/baths: 0 in the sheet means "not filled", so it never matches a selection. */
export function countKey(n: number | null | undefined): string | null {
  if (!n || n <= 0) return null;
  return n >= 5 ? '+5' : String(Math.round(n));
}

/** Map the free-text floor column of the mother sheet to a bucket. */
export function floorBucket(floor: string | null | undefined): string | null {
  const f = toLatinDigits(String(floor || '')).trim();
  if (!f || f === '—') return null;
  if (/روف|رووف|سطح|roof/i.test(f)) return 'روف';
  if (/ارض|أرض|بدروم|ground/i.test(f)) return 'أرضي';
  const m = f.match(/\d+/);
  let n: number;
  if (m) {
    n = parseInt(m[0], 10);
  } else {
    const words: Array<[RegExp, number]> = [
      [/حادي عشر/, 11], [/ثاني عشر/, 12], [/عاشر/, 10], [/تاسع/, 9], [/ثامن/, 8],
      [/سابع/, 7], [/سادس/, 6], [/خامس/, 5], [/رابع/, 4], [/ثالث/, 3], [/ثاني|تاني/, 2], [/[اأإ]ول/, 1],
    ];
    const hit = words.find(([re]) => re.test(f));
    if (!hit) return null;
    n = hit[1];
  }
  if (n === 0) return 'أرضي';
  if (n <= 3) return '1 – 3';
  if (n <= 7) return '4 – 7';
  if (n <= 12) return '8 – 12';
  return '+12';
}

const millions = (n: number) => String(Math.round(n / 10_000) / 100);

export function priceSummary(f: UnitFilters): string {
  if (f.pMin === 0 && f.pMax >= PRICE_MAX) return 'كل الأسعار';
  if (f.pMin === 0) return `حتى ${millions(f.pMax)} مليون`;
  if (f.pMax >= PRICE_MAX) return `من ${millions(f.pMin)} مليون فأكثر`;
  return `${millions(f.pMin)} – ${millions(f.pMax)} مليون`;
}

export function areaSummary(f: UnitFilters): string {
  if (f.aMin <= AREA_MIN && f.aMax >= AREA_MAX) return 'كل المساحات';
  if (f.aMax >= AREA_MAX) return `من ${f.aMin} م² فأكثر`;
  return `${f.aMin} – ${f.aMax} م²`;
}

export function unitMatchesFilters(u: PropertyUnit, f: UnitFilters): boolean {
  const price = Number(u.price_egp) || 0;
  if (price <= 0) {
    if (!f.includeUnpriced) return false;
  } else if (price < f.pMin || (f.pMax < PRICE_MAX && price > f.pMax)) {
    return false;
  }

  const areaActive = f.aMin > AREA_MIN || f.aMax < AREA_MAX;
  if (areaActive) {
    const area = Number(u.area_sqm) || 0;
    if (area <= 0) return false;
    if (area < f.aMin || (f.aMax < AREA_MAX && area > f.aMax)) return false;
  }

  const has = (list: string[], v: string | null | undefined) =>
    list.length === 0 || (v != null && list.includes(v));

  return (
    has(f.types, u.unit_type) &&
    has(f.rooms, countKey(u.rooms)) &&
    has(f.baths, countKey(u.bathrooms)) &&
    has(f.floors, floorBucket(u.floor)) &&
    has(f.facing, u.orientation) &&
    has(f.status, u.status) &&
    has(f.districts, u.district) &&
    has(f.cities || [], unitCity(u))
  );
}

export function sortUnits(list: PropertyUnit[], sort: UnitSort): PropertyUnit[] {
  if (sort === 'new') return list;
  const copy = [...list];
  const p = (u: PropertyUnit) => (u.price_egp > 0 ? u.price_egp : Number.POSITIVE_INFINITY);
  if (sort === 'price_asc') copy.sort((a, b) => p(a) - p(b));
  if (sort === 'price_desc') copy.sort((a, b) => (b.price_egp || 0) - (a.price_egp || 0));
  if (sort === 'area_desc') copy.sort((a, b) => (b.area_sqm || 0) - (a.area_sqm || 0));
  return copy;
}

export interface ActiveFilterChip {
  key: string;
  label: string;
  clear: () => void;
}

export function buildActiveFilterChips(
  f: UnitFilters,
  setFilters: (next: UnitFilters) => void,
  guest = false
): ActiveFilterChip[] {
  const chips: ActiveFilterChip[] = [];
  if (!(f.pMin === 0 && f.pMax >= PRICE_MAX)) {
    chips.push({
      key: 'price',
      label: `السعر: ${priceSummary(f)}`,
      clear: () => setFilters({ ...f, pMin: 0, pMax: PRICE_MAX }),
    });
  }
  if (!(f.aMin <= AREA_MIN && f.aMax >= AREA_MAX)) {
    chips.push({
      key: 'area',
      label: `المساحة: ${areaSummary(f)}`,
      clear: () => setFilters({ ...f, aMin: AREA_MIN, aMax: AREA_MAX }),
    });
  }
  (Object.keys(GROUP_TITLES) as ChipFilterKey[]).forEach((k) => {
    if (f[k]?.length) {
      chips.push({
        key: k,
        label: `${GROUP_TITLES[k]}: ${(k === 'status' ? f[k].map((v) => statusLabel(v, guest)) : f[k]).join('، ')}`,
        clear: () => setFilters({ ...f, [k]: [] }),
      });
    }
  });
  if (f.mine) {
    chips.push({ key: 'mine', label: 'وحداتي', clear: () => setFilters({ ...f, mine: false }) });
  }
  if (!f.includeUnpriced) {
    chips.push({
      key: 'unpriced',
      label: 'بدون «السعر عند التواصل»',
      clear: () => setFilters({ ...f, includeUnpriced: true }),
    });
  }
  return chips;
}

const chipCls = (on: boolean) =>
  `min-h-[40px] px-3.5 rounded-xl border text-sm font-medium inline-flex items-center gap-2 cursor-pointer transition-colors ${
    on
      ? 'bg-[#14213D] border-[#14213D] text-white dark:bg-[#D4AF37] dark:border-[#D4AF37] dark:text-[#0F172A]'
      : 'bg-white dark:bg-[#0F172A] border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-[#D4AF37]'
  }`;

const fieldCls =
  'w-full h-11 px-3 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0F172A] text-slate-900 dark:text-white focus:outline-none focus:border-[#D4AF37] text-right';

const parseNum = (v: string) => {
  const d = toLatinDigits(v).replace(/[^0-9]/g, '');
  return d ? parseInt(d, 10) : 0;
};

interface DualRangeProps {
  min: number;
  max: number;
  step: number;
  low: number;
  high: number;
  labelLow: string;
  labelHigh: string;
  onChange: (low: number, high: number) => void;
}

function DualRange({ min, max, step, low, high, labelLow, labelHigh, onChange }: DualRangeProps) {
  const pct = (v: number) => ((Math.min(max, Math.max(min, v)) - min) / (max - min)) * 100;
  return (
    <div className="tdh-range relative h-7" dir="rtl">
      <div className="absolute top-3 left-0 right-0 h-1 rounded bg-slate-200 dark:bg-slate-700" />
      <div
        className="absolute top-3 h-1 rounded bg-[#D4AF37]"
        style={{ right: `${pct(low)}%`, left: `${100 - pct(high)}%` }}
      />
      <input
        type="range"
        aria-label={labelLow}
        min={min}
        max={max}
        step={step}
        value={Math.min(low, max)}
        onChange={(e) => onChange(Math.min(Number(e.target.value), high - step), high)}
      />
      <input
        type="range"
        aria-label={labelHigh}
        min={min}
        max={max}
        step={step}
        value={Math.min(high, max)}
        onChange={(e) => onChange(low, Math.max(Number(e.target.value), low + step))}
      />
    </div>
  );
}

interface UnitFiltersModalProps {
  open: boolean;
  units: PropertyUnit[];
  filters: UnitFilters;
  resultCount: number;
  onChange: (next: UnitFilters) => void;
  onReset: () => void;
  onClose: () => void;
  /** VIEWER: show «تم الحجز» instead of «إيقاف بيع». */
  guest?: boolean;
  /** Sales rep: is this unit registered under them? Enables the «وحداتي» filter. */
  isOwnUnit?: (u: PropertyUnit) => boolean;
}

export function UnitFiltersModal({
  open,
  units,
  filters: f,
  resultCount,
  onChange,
  onReset,
  onClose,
  guest = false,
  isOwnUnit,
}: UnitFiltersModalProps) {
  const ownCount = useMemo(
    () => (isOwnUnit ? units.filter(isOwnUnit).length : 0),
    [units, isOwnUnit]
  );
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  // Options (with live counts) built from the real units of this page.
  const groups = useMemo(() => {
    const countBy = (fn: (u: PropertyUnit) => string | null | undefined) => {
      const m = new Map<string, number>();
      for (const u of units) {
        const k = fn(u);
        if (k) m.set(k, (m.get(k) || 0) + 1);
      }
      return m;
    };
    const fromData = (m: Map<string, number>) =>
      Array.from(m.entries())
        .sort((a, b) => b[1] - a[1])
        .map(([v]) => v);

    const typeCounts = countBy((u) => u.unit_type);
    const statusCounts = countBy((u) => u.status);
    const districtCounts = countBy((u) => u.district);
    const roomCounts = countBy((u) => countKey(u.rooms));
    const bathCounts = countBy((u) => countKey(u.bathrooms));
    const floorCounts = countBy((u) => floorBucket(u.floor));
    const facingCounts = countBy((u) => u.orientation);
    const cityCounts = countBy((u) => unitCity(u));

    const g: Array<{ key: ChipFilterKey; options: string[]; counts: Map<string, number> }> = [
      { key: 'cities', options: [...CITY_OPTIONS], counts: cityCounts },
      { key: 'types', options: fromData(typeCounts), counts: typeCounts },
      { key: 'rooms', options: ROOM_OPTIONS, counts: roomCounts },
      { key: 'baths', options: BATH_OPTIONS, counts: bathCounts },
      { key: 'floors', options: FLOOR_OPTIONS, counts: floorCounts },
      { key: 'facing', options: FACING_OPTIONS, counts: facingCounts },
      { key: 'status', options: fromData(statusCounts), counts: statusCounts },
      { key: 'districts', options: fromData(districtCounts), counts: districtCounts },
    ];
    return g.filter((x) => x.options.length > 0);
  }, [units]);

  if (!open) return null;

  const toggle = (key: ChipFilterKey, val: string | null) => {
    if (val === null) return onChange({ ...f, [key]: [] });
    const cur = f[key] || [];
    onChange({ ...f, [key]: cur.includes(val) ? cur.filter((x) => x !== val) : [...cur, val] });
  };

  const renderGroup = (g: (typeof groups)[number]) => (
    <section key={g.key} className={`space-y-3 ${g.key === 'cities' ? '' : 'pt-5 border-t border-slate-100 dark:border-slate-800'}`}>
      <h3 className="text-base font-bold text-slate-900 dark:text-white">{GROUP_TITLES[g.key]}</h3>
      <div className={`flex flex-wrap gap-2 ${g.key === 'districts' ? 'max-h-48 overflow-y-auto' : ''}`}>
        <button
          type="button"
          aria-pressed={(f[g.key] || []).length === 0}
          className={chipCls((f[g.key] || []).length === 0)}
          onClick={() => toggle(g.key, null)}
        >
          الكل
        </button>
        {g.options.map((opt) => {
          const on = (f[g.key] || []).includes(opt);
          const n = g.counts.get(opt) || 0;
          return (
            <button
              key={opt}
              type="button"
              aria-pressed={on}
              className={chipCls(on)}
              onClick={() => toggle(g.key, opt)}
            >
              {g.key === 'status' && STATUS_DOT[opt] && (
                <span
                  aria-hidden="true"
                  className="w-2.5 h-2.5 rounded-full ring-2 ring-white"
                  style={{ background: STATUS_DOT[opt] }}
                />
              )}
              {g.key === 'status' ? statusLabel(opt, guest) : opt}
              <span className={`text-[11px] font-mono-tabular ${on ? 'opacity-80' : 'text-slate-400'}`}>{n}</span>
            </button>
          );
        })}
      </div>
    </section>
  );

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-[#0C1220]/60"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="unit-filters-title"
        dir="rtl"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-[880px] max-h-[calc(100vh-24px)] sm:max-h-[calc(100vh-48px)] flex flex-col overflow-hidden rounded-2xl bg-white dark:bg-[#1E293B] shadow-2xl"
      >
        <div className="flex items-center justify-between px-5 sm:px-6 py-4 border-b border-slate-100 dark:border-slate-800">
          <h2 id="unit-filters-title" className="text-xl font-extrabold text-slate-900 dark:text-white">
            الفلاتر
          </h2>
          <button
            type="button"
            aria-label="إغلاق"
            onClick={onClose}
            className="w-11 h-11 rounded-full flex items-center justify-center text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="overflow-y-auto px-5 sm:px-6 py-5 space-y-6">
          {/* My units (sales rep) */}
          {isOwnUnit && (
            <section className="space-y-3">
              <h3 className="text-base font-bold text-slate-900 dark:text-white">الوحدات</h3>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  aria-pressed={!f.mine}
                  className={chipCls(!f.mine)}
                  onClick={() => onChange({ ...f, mine: false })}
                >
                  كل الوحدات
                </button>
                <button
                  type="button"
                  aria-pressed={f.mine}
                  className={chipCls(f.mine)}
                  onClick={() => onChange({ ...f, mine: true })}
                >
                  وحداتي (المسجلة باسمي)
                  <span className={`text-[11px] font-mono-tabular ${f.mine ? 'opacity-80' : 'text-slate-400'}`}>
                    {ownCount}
                  </span>
                </button>
              </div>
            </section>
          )}

          {/* City */}
          {groups
            .filter((g) => g.key === 'cities')
            .map((g) => (
              <div key={g.key} className={isOwnUnit ? 'pt-5 border-t border-slate-100 dark:border-slate-800' : ''}>
                {renderGroup(g)}
              </div>
            ))}

          {/* Price */}
          <section className="space-y-4 pt-5 border-t border-slate-100 dark:border-slate-800">
            <div className="flex items-baseline justify-between gap-2">
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                السعر <span className="text-xs font-medium text-slate-500">(ج.م)</span>
              </h3>
              <span className="text-sm font-bold text-[#9c7d1d] dark:text-[#D4AF37]">{priceSummary(f)}</span>
            </div>
            <div className="flex items-end gap-3">
              <label className="flex-1 flex flex-col gap-1.5 text-xs text-slate-500">
                من
                <input
                  className={fieldCls}
                  dir="ltr"
                  inputMode="numeric"
                  value={f.pMin.toLocaleString('en-US')}
                  onChange={(e) => onChange({ ...f, pMin: Math.min(parseNum(e.target.value), PRICE_MAX) })}
                  onBlur={() => f.pMin > f.pMax && onChange({ ...f, pMin: f.pMax, pMax: f.pMin })}
                />
              </label>
              <span aria-hidden="true" className="h-11 flex items-center text-slate-400">—</span>
              <label className="flex-1 flex flex-col gap-1.5 text-xs text-slate-500">
                إلى
                <input
                  className={fieldCls}
                  dir="ltr"
                  inputMode="numeric"
                  value={f.pMax >= PRICE_MAX ? `${PRICE_MAX.toLocaleString('en-US')}+` : f.pMax.toLocaleString('en-US')}
                  onChange={(e) => onChange({ ...f, pMax: Math.min(parseNum(e.target.value), PRICE_MAX) })}
                  onBlur={() => f.pMin > f.pMax && onChange({ ...f, pMin: f.pMax, pMax: f.pMin })}
                />
              </label>
            </div>
            <DualRange
              min={0}
              max={PRICE_MAX}
              step={PRICE_STEP}
              low={f.pMin}
              high={f.pMax}
              labelLow="أقل سعر"
              labelHigh="أعلى سعر"
              onChange={(lo, hi) => onChange({ ...f, pMin: lo, pMax: hi })}
            />
            <div className="flex flex-wrap gap-2">
              {PRICE_PRESETS.map(([label, lo, hi]) => {
                const on = f.pMin === lo && f.pMax === hi;
                return (
                  <button
                    key={label}
                    type="button"
                    aria-pressed={on}
                    className={chipCls(on)}
                    onClick={() => onChange(on ? { ...f, pMin: 0, pMax: PRICE_MAX } : { ...f, pMin: lo, pMax: hi })}
                  >
                    {label}
                  </button>
                );
              })}
            </div>
            <label className="flex items-center gap-2.5 min-h-[40px] text-sm text-slate-700 dark:text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={f.includeUnpriced}
                onChange={() => onChange({ ...f, includeUnpriced: !f.includeUnpriced })}
                className="w-5 h-5 accent-[#14213D]"
              />
              إظهار الوحدات «السعر عند التواصل» أيضاً
            </label>
          </section>

          {/* Area */}
          <section className="space-y-4 pt-5 border-t border-slate-100 dark:border-slate-800">
            <div className="flex items-baseline justify-between gap-2">
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                المساحة <span className="text-xs font-medium text-slate-500">(م²)</span>
              </h3>
              <span className="text-sm font-bold text-[#9c7d1d] dark:text-[#D4AF37]">{areaSummary(f)}</span>
            </div>
            <div className="flex items-end gap-3">
              <label className="flex-1 flex flex-col gap-1.5 text-xs text-slate-500">
                من
                <input
                  className={fieldCls}
                  dir="ltr"
                  inputMode="numeric"
                  value={f.aMin}
                  onChange={(e) => onChange({ ...f, aMin: Math.min(parseNum(e.target.value), AREA_MAX) })}
                  onBlur={() => f.aMin > f.aMax && onChange({ ...f, aMin: f.aMax, aMax: f.aMin })}
                />
              </label>
              <span aria-hidden="true" className="h-11 flex items-center text-slate-400">—</span>
              <label className="flex-1 flex flex-col gap-1.5 text-xs text-slate-500">
                إلى
                <input
                  className={fieldCls}
                  dir="ltr"
                  inputMode="numeric"
                  value={f.aMax >= AREA_MAX ? `${AREA_MAX}+` : f.aMax}
                  onChange={(e) => onChange({ ...f, aMax: Math.min(parseNum(e.target.value), AREA_MAX) })}
                  onBlur={() => f.aMin > f.aMax && onChange({ ...f, aMin: f.aMax, aMax: f.aMin })}
                />
              </label>
            </div>
            <DualRange
              min={AREA_MIN}
              max={AREA_MAX}
              step={AREA_STEP}
              low={f.aMin}
              high={f.aMax}
              labelLow="أقل مساحة"
              labelHigh="أكبر مساحة"
              onChange={(lo, hi) => onChange({ ...f, aMin: lo, aMax: hi })}
            />
          </section>

          {/* Chip groups */}
          {groups.filter((g) => g.key !== 'cities').map(renderGroup)}
        </div>

        <div className="flex items-center justify-between gap-3 px-5 sm:px-6 py-4 border-t border-slate-100 dark:border-slate-800 bg-slate-50 dark:bg-[#0F172A]">
          <button
            type="button"
            onClick={onReset}
            className="min-h-[44px] px-3 text-sm font-medium underline text-slate-600 dark:text-slate-300 cursor-pointer"
          >
            مسح الكل
          </button>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[52px] min-w-[200px] px-5 rounded-xl bg-[#D4AF37] hover:bg-[#c9a227] text-[#2B2100] text-base font-extrabold cursor-pointer"
          >
            عرض {resultCount} وحدة
          </button>
        </div>
      </div>
    </div>
  );
}
