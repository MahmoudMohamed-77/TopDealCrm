import { useCallback, useEffect, useMemo, useState } from 'react';
import { Check, Loader2, Lock, RefreshCw, Search, X } from 'lucide-react';
import {
  fetchRepMainReportGrid,
  updateRepMainReportCell,
  type RepMainReportGrid,
} from '../services/repSheetWriteback';
import { matchesAnyField } from '../utils/searchNormalize';

/** Main Report dropdowns — the same values the reps already use in their sheets. */
export const MAIN_REPORT_OPTIONS: Record<'request_type' | 'finishing' | 'floor', string[]> = {
  request_type: ['شقة', 'فيلا', 'دوبلكس', 'قطعة ارض', 'روف', 'غير محدد'],
  finishing: ['متشطب', 'نصف تشطيب', 'نصف تشطيب او متشطب'],
  floor: ['لا يوجد تحديد', 'متكرر', 'روف', 'ارضي بجاردن', 'بيزمنت وارضي', 'ارضي واول', 'ارضي', 'بنتاهوس', 'متكرر دوبلكس'],
};

const normH = (h: string) =>
  String(h || '')
    .trim()
    .toLowerCase()
    .replace(/[أإآ]/g, 'ا')
    .replace(/ة/g, 'ه');

function optionsForHeader(header: string): string[] | null {
  const h = normH(header);
  if (/نوع الطلب|نوع الوحده/.test(h)) return MAIN_REPORT_OPTIONS.request_type;
  if (/الحاله|التشطيب/.test(h)) return MAIN_REPORT_OPTIONS.finishing;
  if (/دور/.test(h)) return MAIN_REPORT_OPTIONS.floor;
  return null;
}

const PAGE = 100;

interface Props {
  salesEmail: string;
  salesName: string;
  canEdit: boolean;
  /** bump to reload (e.g. after a row was added) */
  refreshKey?: number;
  onToast: (message: string, tone?: 'success' | 'info' | 'error') => void;
}

/** The rep's Main Report tab as in Google Sheets — click a cell to edit it, saved straight to the sheet. */
export function MainReportSheetGrid({ salesEmail, salesName, canEdit, refreshKey = 0, onToast }: Props) {
  const [grid, setGrid] = useState<RepMainReportGrid | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [limit, setLimit] = useState(PAGE);
  const [editing, setEditing] = useState<{ row: number; col: number; value: string; expected: string } | null>(null);
  const [saving, setSaving] = useState(false);

  const load = useCallback(
    async (fresh = false) => {
      setLoading(true);
      setError('');
      try {
        setGrid(await fetchRepMainReportGrid(salesEmail, fresh));
      } catch (err) {
        setError(err instanceof Error ? err.message : 'تعذر تحميل الشيت');
      } finally {
        setLoading(false);
      }
    },
    [salesEmail]
  );

  useEffect(() => {
    setEditing(null);
    setLimit(PAGE);
    void load(refreshKey > 0);
  }, [load, refreshKey]);

  const view = useMemo(() => {
    if (!grid) return null;
    const header = grid.values[grid.headerIdx] || [];
    const body = grid.values.slice(grid.headerIdx + 1);
    const width = Math.max(header.length, ...body.map((r) => r.length));
    // Hide columns with no header and no data (the sheet's empty margins).
    const cols = Array.from({ length: width }, (_, i) => i).filter(
      (i) => String(header[i] || '').trim() || body.some((r) => String(r[i] || '').trim())
    );
    const formula = new Set(grid.formulaCells.map(([r, c]) => `${r}:${c}`));
    const locked = new Set(grid.lockedCols);
    // Newest first, like the latest entries a rep adds at the bottom of the sheet.
    const rows = body
      .map((cells, i) => ({ row: grid.headerIdx + 1 + i, cells }))
      .filter((r) => cols.some((c) => String(r.cells[c] || '').trim()))
      .reverse();
    return { header, cols, rows, formula, locked };
  }, [grid]);

  const filtered = useMemo(() => {
    if (!view) return [];
    const q = search.trim();
    return q ? view.rows.filter((r) => matchesAnyField(r.cells.map(String), q)) : view.rows;
  }, [view, search]);

  const save = async () => {
    if (!editing || !grid) return;
    if (editing.value.trim() === editing.expected.trim()) {
      setEditing(null);
      return;
    }
    setSaving(true);
    const res = await updateRepMainReportCell(salesEmail, editing);
    setSaving(false);
    if (!res.ok) {
      onToast(res.error, 'error');
      if (res.conflict) void load(true);
      return;
    }
    // Update locally right away; the next read brings any formula results.
    setGrid((g) => {
      if (!g) return g;
      const values = g.values.map((r) => [...r]);
      while (values[editing.row].length <= editing.col) values[editing.row].push('');
      values[editing.row][editing.col] = editing.value;
      return { ...g, values };
    });
    setEditing(null);
    onToast(`تم الحفظ في شيت ${salesName}`, 'success');
  };

  return (
    <div>
      <div className="px-4 pb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="text-[11px] text-slate-500 dark:text-slate-400">
          {grid ? (
            <>
              تبويب «{grid.tab}» من شيت {salesName} · {view?.rows.length ?? 0} صف
              {canEdit && ' · اضغط على أي خانة لتعديلها (Enter للحفظ · Esc للإلغاء)'}
              <span className="inline-flex items-center gap-1 mr-2">
                <Lock className="w-3 h-3" /> = محسوبة بمعادلة
              </span>
            </>
          ) : (
            'جاري فتح الشيت…'
          )}
        </div>
        <div className="flex items-center gap-2">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="بحث في الشيت..."
              className="min-h-[38px] pr-9 pl-3 text-xs rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#1E293B] text-slate-900 dark:text-white"
            />
          </div>
          <button
            type="button"
            onClick={() => void load(true)}
            disabled={loading}
            className="min-h-[38px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            تحديث
          </button>
        </div>
      </div>

      {error && <div className="mx-4 mb-3 rounded-xl border border-rose-300 bg-rose-50 text-rose-700 text-xs p-3">{error}</div>}
      {!grid && loading && (
        <div className="py-10 flex justify-center text-slate-400">
          <Loader2 className="w-5 h-5 animate-spin" />
        </div>
      )}

      {view && (
        <div className="overflow-x-auto">
          <table className="w-full text-right border-collapse text-xs">
            <thead>
              <tr className="bg-slate-50 dark:bg-[#1E293B] border-y border-slate-200 dark:border-slate-800 text-[11px] font-bold text-slate-500">
                <th className="py-2 px-2 w-12 text-center">صف</th>
                {view.cols.map((c) => (
                  <th key={c} className="py-2 px-2 whitespace-nowrap">
                    <span className="inline-flex items-center gap-1">
                      {view.locked.has(c) && <Lock className="w-3 h-3" />}
                      {String(view.header[c] || '').trim() || '—'}
                    </span>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
              {filtered.slice(0, limit).map((r) => (
                <tr key={r.row} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30">
                  <td className="py-1.5 px-2 text-center text-slate-400 font-mono-tabular">{r.row + 1}</td>
                  {view.cols.map((c) => {
                    const v = String(r.cells[c] ?? '');
                    const isFormula = view.locked.has(c) || view.formula.has(`${r.row}:${c}`);
                    const isEditing = editing && editing.row === r.row && editing.col === c;
                    const opts = optionsForHeader(String(view.header[c] || ''));
                    if (isEditing) {
                      const onKey = (e: React.KeyboardEvent) => {
                        if (e.key === 'Enter') void save();
                        if (e.key === 'Escape') setEditing(null);
                      };
                      return (
                        <td key={c} className="py-1 px-1 bg-amber-50 dark:bg-amber-950/30">
                          <div className="flex items-center gap-1">
                            {opts ? (
                              <select
                                autoFocus
                                value={editing.value}
                                onChange={(e) => setEditing({ ...editing, value: e.target.value })}
                                onKeyDown={onKey}
                                className="min-h-[32px] px-1.5 rounded-lg border border-amber-400 bg-white dark:bg-[#0F172A]"
                              >
                                {!opts.includes(editing.expected) && editing.expected && (
                                  <option value={editing.expected}>{editing.expected}</option>
                                )}
                                <option value="">—</option>
                                {opts.map((o) => (
                                  <option key={o} value={o}>
                                    {o}
                                  </option>
                                ))}
                              </select>
                            ) : (
                              <input
                                autoFocus
                                value={editing.value}
                                onChange={(e) => setEditing({ ...editing, value: e.target.value })}
                                onKeyDown={onKey}
                                className="min-h-[32px] min-w-[120px] px-2 rounded-lg border border-amber-400 bg-white dark:bg-[#0F172A]"
                              />
                            )}
                            <button
                              type="button"
                              disabled={saving}
                              onClick={() => void save()}
                              className="w-7 h-7 rounded-lg bg-emerald-600 text-white inline-flex items-center justify-center cursor-pointer disabled:opacity-60"
                              title="حفظ"
                            >
                              {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditing(null)}
                              className="w-7 h-7 rounded-lg border border-slate-300 inline-flex items-center justify-center cursor-pointer"
                              title="إلغاء"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      );
                    }
                    const editable = canEdit && !isFormula && !saving;
                    return (
                      <td
                        key={c}
                        onClick={editable ? () => setEditing({ row: r.row, col: c, value: v, expected: v }) : undefined}
                        title={isFormula ? 'محسوبة بمعادلة في الشيت' : editable ? 'اضغط للتعديل' : undefined}
                        className={`py-1.5 px-2 max-w-[240px] truncate ${
                          isFormula
                            ? 'text-slate-400 bg-slate-50/60 dark:bg-slate-800/30'
                            : editable
                              ? 'cursor-text hover:bg-amber-50 dark:hover:bg-amber-950/20 text-slate-800 dark:text-slate-200'
                              : 'text-slate-700 dark:text-slate-300'
                        }`}
                      >
                        {v || <span className="text-slate-300">·</span>}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
          {filtered.length > limit && (
            <div className="p-3 text-center">
              <button
                type="button"
                onClick={() => setLimit((l) => l + PAGE)}
                className="px-4 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-bold cursor-pointer"
              >
                عرض {Math.min(PAGE, filtered.length - limit)} صف كمان ({filtered.length - limit} متبقي)
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
