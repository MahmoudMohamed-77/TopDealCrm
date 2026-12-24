/**
 * Codes with no photos on the resale Drive, for EVERY sales rep (the sheet's own «Analysis Control»
 * table only shows the one rep picked in its dropdown cell). A unit has photos when its Drive folder
 * (named by the code) holds photos or videos. Pick a rep from the dropdown; click a code to open it.
 */
import { useMemo, useState } from 'react';
import { ImageOff, Images, Loader2, User } from 'lucide-react';
import { SALES_CONTACTS } from '../data/salesContacts';
import type { PropertyUnit } from '../types';

interface Props {
  units: PropertyUnit[];
  /** false while the Drive catalog is still loading (then every unit would look photo-less) */
  driveLoaded: boolean;
  searchQuery: string;
  onSelectUnit: (unit: PropertyUnit) => void;
}

const fold = (v: string) =>
  String(v || '')
    .trim()
    .toLowerCase()
    .replace(/[أإآ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/[.\s_-]+/g, '');

/** Units that are off the market don't need photos. */
const OFF_MARKET = /بيع|مباع|اتباع|ملغ|مسحوب|سحب|withdrawn|sold/i;

function contactOf(name: string) {
  const k = fold(name);
  if (!k) return null;
  return SALES_CONTACTS.find((c) => fold(c.name) === k || (c.aliases || []).some((a) => fold(a) === k)) || null;
}

const hasPhotos = (u: PropertyUnit) => (u.drive_photo_ids?.length || 0) > 0 || (u.drive_video_ids?.length || 0) > 0;

export function MissingPhotosBySales({ units, driveLoaded, searchQuery, onSelectUnit }: Props) {
  const [sales, setSales] = useState('ALL');

  const groups = useMemo(() => {
    const map = new Map<string, { key: string; name: string; phone: string; total: number; missing: PropertyUnit[] }>();
    for (const u of units) {
      if (!u.code || OFF_MARKET.test(String(u.status || ''))) continue;
      const raw = u.assigned_sales_name || 'بدون سيلز';
      const c = contactOf(raw);
      const key = c ? fold(c.name) : fold(raw) || 'none';
      const g =
        map.get(key) ||
        { key, name: c?.name || raw, phone: c ? `0${c.phone.slice(-10)}` : '', total: 0, missing: [] as PropertyUnit[] };
      g.total += 1;
      if (!hasPhotos(u)) g.missing.push(u);
      map.set(key, g);
    }
    return [...map.values()].sort((a, b) => b.missing.length - a.missing.length || a.name.localeCompare(b.name));
  }, [units]);

  const rows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return groups
      .filter((g) => sales === 'ALL' || g.key === sales)
      .flatMap((g) => g.missing.map((u) => ({ u, g })))
      .filter(({ u, g }) =>
        q ? `${u.code} ${u.title || ''} ${u.district || ''} ${g.name} ${g.phone}`.toLowerCase().includes(q) : true
      )
      .sort((a, b) => a.g.name.localeCompare(b.g.name) || a.u.code.localeCompare(b.u.code));
  }, [groups, sales, searchQuery]);

  const totalMissing = groups.reduce((s, g) => s + g.missing.length, 0);
  const selected = groups.find((g) => g.key === sales);

  return (
    <div className="rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
      <div className="bg-amber-700 text-white px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs font-extrabold">
        <span className="inline-flex items-center gap-1.5">
          <ImageOff className="w-4 h-4" /> أكواد ليس لها صور على درايف الريسيل
        </span>
        <div className="flex items-center gap-2">
          <label htmlFor="missing-photos-sales" className="sr-only">
            اختر السيلز
          </label>
          <select
            id="missing-photos-sales"
            value={sales}
            onChange={(e) => setSales(e.target.value)}
            className="rounded-lg bg-white text-slate-900 px-2 py-1 text-xs font-bold focus:outline-none cursor-pointer"
          >
            <option value="ALL">كل السيلز ({totalMissing} كود)</option>
            {groups.map((g) => (
              <option key={g.key} value={g.key}>
                {g.name} — {g.missing.length} من {g.total}
              </option>
            ))}
          </select>
          <span className="font-mono-tabular">{rows.length} كود</span>
        </div>
      </div>

      {!driveLoaded ? (
        <div className="py-8 flex items-center justify-center gap-2 text-xs text-slate-500">
          <Loader2 className="w-4 h-4 animate-spin" /> بيقرا فولدرات الدرايف… (لحد ما يخلص كل الوحدات هتبان من غير صور)
        </div>
      ) : (
        <>
          {selected && (
            <div className="px-4 py-2.5 bg-amber-50 dark:bg-amber-950/20 text-xs flex flex-wrap items-center gap-4 border-b border-slate-200 dark:border-slate-800">
              <span className="inline-flex items-center gap-1 font-bold">
                <User className="w-3.5 h-3.5 text-[#D4AF37]" /> {selected.name}
              </span>
              {selected.phone && (
                <span dir="ltr" className="font-mono-tabular">
                  {selected.phone}
                </span>
              )}
              <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400 font-bold">
                <Images className="w-3.5 h-3.5" /> بصور: {selected.total - selected.missing.length}
              </span>
              <span className="text-rose-600 font-bold">من غير صور: {selected.missing.length}</span>
            </div>
          )}
          <div className="overflow-auto max-h-[60vh]">
            <table className="w-full text-right border-collapse text-xs">
              <thead className="sticky top-0">
                <tr className="bg-slate-900 text-white">
                  <th className="py-2.5 px-4 font-bold">الكود</th>
                  <th className="py-2.5 px-4 font-bold">الوحدة</th>
                  <th className="py-2.5 px-4 font-bold">اسم السيلز</th>
                  <th className="py-2.5 px-4 font-bold">رقم التواصل</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {rows.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="py-8 text-center text-slate-500">
                      {sales === 'ALL' ? 'كل الوحدات ليها صور ✅' : 'السيلز ده كل وحداته ليها صور ✅'}
                    </td>
                  </tr>
                ) : (
                  rows.map(({ u, g }) => (
                    <tr key={`${u.code}-${u.id}`} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                      <td className="py-2.5 px-4">
                        <button
                          type="button"
                          onClick={() => onSelectUnit(u)}
                          title="افتح الوحدة"
                          className="font-mono-tabular font-extrabold text-[#9c7d1d] dark:text-[#D4AF37] hover:underline cursor-pointer"
                        >
                          {u.code}
                        </button>
                      </td>
                      <td className="py-2.5 px-4 text-slate-600 dark:text-slate-300 max-w-[280px] truncate" title={u.title}>
                        {u.title || u.district || '—'}
                      </td>
                      <td className="py-2.5 px-4 font-bold text-slate-900 dark:text-white">{g.name}</td>
                      <td className="py-2.5 px-4 font-mono-tabular font-bold" dir="ltr">
                        {g.phone || '—'}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}
