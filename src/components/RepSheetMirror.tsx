import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Archive,
  Check,
  ExternalLink,
  Eye,
  FileSpreadsheet,
  Loader2,
  Lock,
  MessageCircle,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { fetchRepBook, runRepBookOp, type RepBook, type RepBookTab } from '../services/repSheetWriteback';
import { matchesAnyField } from '../utils/searchNormalize';

const PAGE = 200;
const isTrue = (v: string) => /^(true|صح|نعم|✓)$/i.test(String(v || '').trim());
const isUrl = (v: string) => /^https?:\/\/\S+$/i.test(String(v || '').trim());

interface Props {
  salesEmail: string;
  salesName: string;
  onToast: (message: string, tone?: 'success' | 'info' | 'error') => void;
  /** the sheet could not be opened (not shared / no access) — lets the parent fall back */
  onUnavailable?: (reason: string) => void;
}

type Editing = { row: number; col: number; value: string; expected: string };

/**
 * A rep's report sheet, mirrored in the app: the same visible tabs in the same order, the same columns,
 * the sheet's own dropdowns and checkboxes, and the archive checkbox that moves a row to the archive tab.
 * Rep + admin can add / edit / delete / archive; the CEO, the sales manager and the team leader only view.
 */
export function RepSheetMirror({ salesEmail, salesName, onToast, onUnavailable }: Props) {
  const [book, setBook] = useState<RepBook | null>(null);
  const [tabName, setTabName] = useState('');
  const [tab, setTab] = useState<RepBookTab | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [limit, setLimit] = useState(PAGE);
  const [editing, setEditing] = useState<Editing | null>(null);
  const [busy, setBusy] = useState(false);
  const [addRow, setAddRow] = useState<Record<number, string> | null>(null);
  const [order, setOrder] = useState<'newest' | 'sheet'>('newest');

  const canEdit = book?.access === 'edit';

  // Tabs list (once per rep).
  useEffect(() => {
    let cancelled = false;
    setBook(null);
    setTab(null);
    setTabName('');
    setError('');
    setLoading(true);
    fetchRepBook(salesEmail)
      .then((b) => {
        if (cancelled) return;
        setBook(b);
        const titles = b.tabs.map((t) => t.title);
        setTabName(titles.find((t) => /^main report$/i.test(t.trim())) || titles[0] || '');
      })
      .catch((err) => {
        if (cancelled) return;
        const msg = err instanceof Error ? err.message : 'تعذر فتح الشيت';
        setError(msg);
        onUnavailable?.(msg);
      })
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [salesEmail]);

  const loadTab = useCallback(
    async (name: string, fresh = false) => {
      if (!name) return;
      setLoading(true);
      setError('');
      try {
        const b = await fetchRepBook(salesEmail, name, fresh);
        setBook(b);
        setTab(b.tab || null);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'تعذر تحميل التبويب');
      } finally {
        setLoading(false);
      }
    },
    [salesEmail]
  );

  useEffect(() => {
    setEditing(null);
    setAddRow(null);
    setSearch('');
    setLimit(PAGE);
    void loadTab(tabName);
  }, [tabName, loadTab]);

  const view = useMemo(() => {
    if (!tab) return null;
    const header = tab.structured ? tab.values[tab.headerIdx] || [] : [];
    const body = tab.values.slice(tab.headerIdx + 1);
    const width = tab.width;
    // Hide the sheet's empty margins (no header, no data).
    const cols = Array.from({ length: width }, (_, i) => i).filter(
      (i) => String(header[i] || '').trim() || body.some((r) => String(r[i] || '').trim())
    );
    const formula = new Set(tab.formulaCells.map(([r, c]) => `${r}:${c}`));
    const locked = new Set(tab.lockedCols);
    // A row is real only if someone TYPED something in it. The sheet's empty tail rows still hold
    // per-row formulas (follow up, WhatsApp…) and unticked checkboxes (FALSE) — those are not data.
    const typed = (ri: number, c: number) => {
      const v = String(tab.values[ri]?.[c] ?? '').trim();
      if (!v) return false;
      if (!tab.structured) return true;
      if (locked.has(c) || formula.has(`${ri}:${c}`)) return false;
      if (tab.validations[String(c)]?.kind === 'checkbox' && !isTrue(v)) return false;
      return true;
    };
    const dataRows = body
      .map((cells, i) => ({ row: tab.headerIdx + 1 + i, cells }))
      .filter((r) => cols.some((c) => typed(r.row, c)));
    // A column whose recent rows are formulas is filled by the sheet, not typed (WhatsApp link, follow up…).
    const lastRows = new Set(dataRows.slice(-5).map((r) => r.row));
    const formulaCols = new Set<number>();
    tab.formulaCells.forEach(([r, c]) => lastRows.has(r) && formulaCols.add(c));
    const rows = order === 'newest' ? [...dataRows].reverse() : dataRows; // reps add at the bottom of the sheet
    const phoneCol = cols.find((c) => /رقم|number|phone|تواصل/i.test(String(header[c] || '')));
    return { header, cols, rows, formula, locked, formulaCols, phoneCol };
  }, [tab, order]);

  const filtered = useMemo(() => {
    if (!view) return [];
    const q = search.trim();
    return q ? view.rows.filter((r) => matchesAnyField(r.cells.map(String), q)) : view.rows;
  }, [view, search]);

  const rule = (c: number) => tab?.validations[String(c)];
  const suggestions = (c: number) => tab?.suggestions[String(c)] || [];
  const rowValues = (row: number) => (tab?.values[row] || []).slice(0, tab?.width || 0).map((x) => String(x ?? ''));

  const afterWrite = async (msg: string, gotoTab?: string) => {
    onToast(msg, 'success');
    if (gotoTab && gotoTab !== tabName) setTabName(gotoTab);
    else await loadTab(tabName, true);
  };

  const saveCell = async (e: Editing) => {
    if (!tab || e.value.trim() === e.expected.trim()) {
      setEditing(null);
      return;
    }
    setBusy(true);
    const res = await runRepBookOp(salesEmail, { op: 'set', tab: tab.title, ...e });
    setBusy(false);
    if (!res.ok) {
      onToast(res.error || 'فشل الحفظ', 'error');
      if (res.conflict) void loadTab(tabName, true);
      return;
    }
    setTab((t) => {
      if (!t) return t;
      const values = t.values.map((r) => [...r]);
      while (values[e.row].length <= e.col) values[e.row].push('');
      values[e.row][e.col] = e.value;
      return { ...t, values };
    });
    setEditing(null);
    onToast(`تم الحفظ في شيت ${salesName}`, 'success');
  };

  const toggleCheckbox = async (row: number, col: number, current: string) => {
    if (!tab) return;
    const turningOn = !isTrue(current);
    if (tab.archive && col === tab.archive.col && turningOn) {
      if (!window.confirm(`أرشفة الصف ${row + 1}؟ هيتنقل لتبويب «${tab.archive.to}» ويتشال من «${tab.title}».`)) return;
      setBusy(true);
      const res = await runRepBookOp(salesEmail, { op: 'archive', tab: tab.title, row, expectedRow: rowValues(row) });
      setBusy(false);
      if (!res.ok) {
        onToast(res.error || 'فشلت الأرشفة', 'error');
        if (res.conflict) void loadTab(tabName, true);
        return;
      }
      await afterWrite(`تمت الأرشفة في «${tab.archive.to}»`, tab.archive.to);
      return;
    }
    await saveCell({ row, col, value: turningOn ? 'TRUE' : 'FALSE', expected: current });
  };

  const deleteRow = async (row: number) => {
    if (!tab) return;
    const name = String(tab.values[row]?.find((c, i) => i > 0 && String(c || '').trim()) || '');
    if (!window.confirm(`مسح الصف ${row + 1}${name ? ` (${name})` : ''} من شيت ${salesName}؟ المسح نهائي من الشيت.`)) return;
    setBusy(true);
    const res = await runRepBookOp(salesEmail, { op: 'delete', tab: tab.title, row, expectedRow: rowValues(row) });
    setBusy(false);
    if (!res.ok) {
      onToast(res.error || 'فشل المسح', 'error');
      if (res.conflict) void loadTab(tabName, true);
      return;
    }
    await afterWrite('تم مسح الصف من الشيت');
  };

  const submitAdd = async () => {
    if (!tab || !addRow) return;
    const values: Record<number, string> = {};
    for (const [k, v] of Object.entries(addRow)) if (String(v).trim()) values[Number(k)] = String(v).trim();
    if (!Object.keys(values).length) {
      onToast('املا خانة واحدة على الأقل', 'error');
      return;
    }
    setBusy(true);
    const res = await runRepBookOp(salesEmail, { op: 'add', tab: tab.title, values });
    setBusy(false);
    if (!res.ok) {
      onToast(res.error || 'فشلت الإضافة', 'error');
      return;
    }
    setAddRow({}); // keep the row open for the next entry, like a sheet
    await afterWrite(`تمت إضافة صف في «${tab.title}»`);
  };

  const inputFor = (c: number, value: string, onChange: (v: string) => void, onKey?: (e: React.KeyboardEvent) => void, autoFocus = false) => {
    const r = rule(c);
    const cls =
      'min-h-[32px] px-1.5 rounded-lg border border-amber-400 bg-white dark:bg-[#0F172A] text-slate-900 dark:text-white text-xs';
    if (r?.kind === 'checkbox') {
      return (
        <input
          type="checkbox"
          checked={isTrue(value)}
          onChange={(e) => onChange(e.target.checked ? 'TRUE' : '')}
          className="w-4 h-4 accent-emerald-600"
        />
      );
    }
    if (r?.kind === 'list' && r.options.length) {
      return (
        <select autoFocus={autoFocus} value={value} onChange={(e) => onChange(e.target.value)} onKeyDown={onKey} className={cls}>
          <option value="">—</option>
          {value && !r.options.includes(value) && <option value={value}>{value}</option>}
          {r.options.map((o) => (
            <option key={o} value={o}>
              {o}
            </option>
          ))}
        </select>
      );
    }
    const s = suggestions(c);
    const listId = s.length ? `mirror-${tabName}-${c}`.replace(/\s+/g, '_') : undefined;
    return (
      <>
        <input
          autoFocus={autoFocus}
          value={value}
          list={listId}
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={onKey}
          className={`${cls} min-w-[120px] w-full`}
        />
        {listId && (
          <datalist id={listId}>
            {s.map((o) => (
              <option key={o} value={o} />
            ))}
          </datalist>
        )}
      </>
    );
  };

  const renderCell = (row: number, c: number, v: string) => {
    if (!tab || !view) return null;
    const header = String(view.header[c] || '');
    if (rule(c)?.kind === 'checkbox') {
      const editable = canEdit && !busy && tab.structured;
      const isArchive = tab.archive?.col === c;
      return (
        <td key={c} className="py-1.5 px-2 text-center">
          <input
            type="checkbox"
            checked={isTrue(v)}
            disabled={!editable}
            onChange={() => void toggleCheckbox(row, c, v)}
            title={isArchive ? `أرشفة → ${tab.archive?.to}` : undefined}
            className={`w-4 h-4 ${isArchive ? 'accent-rose-600' : 'accent-emerald-600'} ${editable ? 'cursor-pointer' : ''}`}
          />
        </td>
      );
    }
    const isFormula = view.locked.has(c) || view.formula.has(`${row}:${c}`);
    const isEditing = editing && editing.row === row && editing.col === c;
    if (isEditing && editing) {
      const onKey = (e: React.KeyboardEvent) => {
        if (e.key === 'Enter') void saveCell(editing);
        if (e.key === 'Escape') setEditing(null);
      };
      return (
        <td key={c} className="py-1 px-1 bg-amber-50 dark:bg-amber-950/30">
          <div className="flex items-center gap-1">
            {inputFor(c, editing.value, (value) => setEditing({ ...editing, value }), onKey, true)}
            <button
              type="button"
              disabled={busy}
              onClick={() => void saveCell(editing)}
              className="w-7 h-7 shrink-0 rounded-lg bg-emerald-600 text-white inline-flex items-center justify-center cursor-pointer disabled:opacity-60"
              title="حفظ"
            >
              {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
            </button>
            <button
              type="button"
              onClick={() => setEditing(null)}
              className="w-7 h-7 shrink-0 rounded-lg border border-slate-300 inline-flex items-center justify-center cursor-pointer"
              title="إلغاء"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </td>
      );
    }
    // WhatsApp link cells: open the chat with the row's phone.
    if (/whats/i.test(header) && v && view.phoneCol !== undefined) {
      let phone = String(tab.values[row]?.[view.phoneCol] || '').replace(/\D/g, '');
      if (phone.length === 10) phone = `20${phone}`;
      if (phone.length === 11 && phone.startsWith('0')) phone = `2${phone}`;
      return (
        <td key={c} className="py-1.5 px-2">
          {phone ? (
            <a
              href={`https://wa.me/${phone}`}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400 font-bold hover:underline"
            >
              <MessageCircle className="w-3.5 h-3.5" /> {v}
            </a>
          ) : (
            v
          )}
        </td>
      );
    }
    const editable = canEdit && tab.structured && !isFormula && !busy;
    return (
      <td
        key={c}
        onClick={editable ? () => setEditing({ row, col: c, value: v, expected: v }) : undefined}
        title={isFormula ? 'محسوبة بمعادلة في الشيت' : editable ? v || 'اضغط للتعديل' : v || undefined}
        className={`py-1.5 px-2 max-w-[260px] truncate ${
          isFormula
            ? 'text-slate-500 bg-slate-50/60 dark:bg-slate-800/30'
            : editable
              ? 'cursor-text hover:bg-amber-50 dark:hover:bg-amber-950/20 text-slate-800 dark:text-slate-200'
              : 'text-slate-700 dark:text-slate-300'
        }`}
      >
        {isUrl(v) ? (
          <a href={v} target="_blank" rel="noopener noreferrer" onClick={(e) => e.stopPropagation()} className="text-sky-700 dark:text-sky-400 hover:underline">
            {v.length > 40 ? `${v.slice(0, 40)}…` : v}
          </a>
        ) : (
          v || <span className="text-slate-300 dark:text-slate-600">·</span>
        )}
      </td>
    );
  };

  return (
    <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] shadow-sm overflow-hidden">
      {/* Header */}
      <div className="px-4 pt-4 pb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <FileSpreadsheet className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0" />
          <div className="min-w-0">
            <div className="text-sm font-black text-slate-900 dark:text-white truncate">
              {book?.sheet_title || `ريبورت ${salesName}`}
            </div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400">
              نسخة مراية من الشيت · كل تعديل بيتكتب في الشيت نفسه
            </div>
          </div>
          {book && (
            <span
              className={`shrink-0 inline-flex items-center gap-1 text-[11px] font-bold px-2 py-0.5 rounded-md border ${
                canEdit
                  ? 'text-emerald-700 dark:text-emerald-300 bg-emerald-500/10 border-emerald-500/25'
                  : 'text-slate-600 dark:text-slate-300 bg-slate-500/10 border-slate-400/30'
              }`}
            >
              {canEdit ? <Check className="w-3 h-3" /> : <Eye className="w-3 h-3" />}
              {canEdit ? 'إضافة · تعديل · مسح' : 'مشاهدة فقط'}
            </span>
          )}
        </div>
        {book && (
          <a
            href={tab ? `${book.sheet_url}#gid=${book.tabs.find((t) => t.title === tab.title)?.gid ?? 0}` : book.sheet_url}
            target="_blank"
            rel="noopener noreferrer"
            className="min-h-[36px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-bold inline-flex items-center gap-1.5 text-slate-700 dark:text-slate-200 hover:border-emerald-500"
          >
            <ExternalLink className="w-3.5 h-3.5" /> فتح في Google Sheets
          </a>
        )}
      </div>

      {/* The sheet's tabs, same names and order */}
      {book && (
        <div className="flex items-end gap-0.5 overflow-x-auto px-3 border-b border-slate-200 dark:border-slate-800">
          {book.tabs.map((t) => {
            const active = t.title === tabName;
            return (
              <button
                key={t.title}
                type="button"
                onClick={() => setTabName(t.title)}
                className={`shrink-0 min-h-[38px] px-3.5 text-xs font-bold border-b-2 whitespace-nowrap cursor-pointer transition-colors ${
                  active
                    ? 'border-emerald-600 text-slate-900 dark:text-white bg-slate-100/80 dark:bg-slate-800/70 rounded-t-lg'
                    : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {/^arch/i.test(t.title.trim()) && <Archive className="w-3 h-3 inline-block ml-1 -mt-0.5" />}
                {t.title}
              </button>
            );
          })}
        </div>
      )}

      {/* Toolbar */}
      {tab && (
        <div className="px-4 py-3 flex flex-wrap items-center justify-between gap-2">
          <div className="text-[11px] text-slate-500 dark:text-slate-400">
            «{tab.title}» · {view?.rows.length ?? 0} صف
            {tab.structured && canEdit && ' · اضغط على خانة لتعديلها (Enter حفظ · Esc إلغاء)'}
            {tab.structured && (
              <span className="inline-flex items-center gap-1 mr-2">
                <Lock className="w-3 h-3" /> = معادلة في الشيت
              </span>
            )}
            {tab.archive && (
              <span className="inline-flex items-center gap-1 mr-2 text-rose-600 dark:text-rose-400">
                <Archive className="w-3 h-3" /> علامة «{String(view?.header[tab.archive.col] || 'ارشف')}» بتنقل الصف لـ «{tab.archive.to}»
              </span>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {canEdit && tab.structured && (
              <button
                type="button"
                onClick={() => setAddRow((r) => (r ? null : {}))}
                className="min-h-[38px] px-3 rounded-xl bg-[#D4AF37] hover:bg-[#c5a02e] text-[#0F172A] text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
              >
                {addRow ? <X className="w-3.5 h-3.5" /> : <Plus className="w-3.5 h-3.5" />}
                {addRow ? 'إغلاق صف الإضافة' : 'إضافة صف'}
              </button>
            )}
            <div className="inline-flex rounded-xl border border-slate-300 dark:border-slate-700 overflow-hidden text-xs font-bold">
              {(
                [
                  ['newest', 'الأحدث أولاً'],
                  ['sheet', 'ترتيب الشيت'],
                ] as const
              ).map(([k, label]) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => setOrder(k)}
                  className={`min-h-[38px] px-3 cursor-pointer ${
                    order === k ? 'bg-slate-900 text-white dark:bg-[#D4AF37] dark:text-slate-900' : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="بحث في التبويب..."
                className="min-h-[38px] pr-9 pl-3 text-xs rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#1E293B] text-slate-900 dark:text-white"
              />
            </div>
            <button
              type="button"
              onClick={() => void loadTab(tabName, true)}
              disabled={loading}
              className="min-h-[38px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60 text-slate-700 dark:text-slate-200"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              تحديث
            </button>
          </div>
        </div>
      )}

      {tab?.stale && (
        <div className="mx-4 mb-3 rounded-xl border border-amber-300 bg-amber-50 dark:bg-amber-950/30 text-amber-800 dark:text-amber-200 text-xs p-3">
          جوجل شيتس قافل القراءة دقيقة (الحد بيتقسم على كل الشيتات) — ده آخر نسخة اتقرت من {new Date(tab.fetchedAt).toLocaleTimeString('ar-EG', { hour: '2-digit', minute: '2-digit' })}. دوس «تحديث» كمان شوية.
        </div>
      )}
      {error && <div className="mx-4 mb-3 rounded-xl border border-rose-300 bg-rose-50 dark:bg-rose-950/30 text-rose-700 dark:text-rose-300 text-xs p-3">{error}</div>}
      {loading && !tab && (
        <div className="py-10 flex justify-center text-slate-400">
          <Loader2 className="w-5 h-5 animate-spin" />
        </div>
      )}

      {tab && view && view.cols.length === 0 && (
        <div className="py-10 text-center text-xs text-slate-500">التبويب ده فاضي في الشيت.</div>
      )}

      {tab && view && view.cols.length > 0 && (
        <div className="overflow-auto max-h-[72vh] overscroll-contain border-t border-slate-100 dark:border-slate-800">
          <table className="w-full text-right border-separate border-spacing-0 text-xs">
            {tab.structured && (
              <thead>
                <tr className="text-[11px] font-bold text-slate-500 dark:text-slate-400">
                  <th className="sticky top-0 right-0 z-30 bg-slate-100 dark:bg-[#1E293B] border-b border-slate-200 dark:border-slate-700 py-2 px-2 w-12 text-center">صف</th>
                  {view.cols.map((c) => (
                    <th key={c} className="sticky top-0 z-20 bg-slate-100 dark:bg-[#1E293B] border-b border-slate-200 dark:border-slate-700 py-2 px-2 whitespace-nowrap">
                      <span className="inline-flex items-center gap-1">
                        {(view.locked.has(c) || view.formulaCols.has(c)) && <Lock className="w-3 h-3" />}
                        {String(view.header[c] || '').trim() || '—'}
                      </span>
                    </th>
                  ))}
                  {canEdit && <th className="sticky top-0 z-20 bg-slate-100 dark:bg-[#1E293B] border-b border-slate-200 dark:border-slate-700 py-2 px-2 w-10" />}
                </tr>
              </thead>
            )}
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
              {/* New row, like typing in the first empty line of the sheet */}
              {addRow && tab.structured && (
                <tr className="bg-amber-50/70 dark:bg-amber-950/20">
                  <td className="py-1 px-2 text-center text-[10px] font-bold text-amber-700">جديد</td>
                  {view.cols.map((c) => {
                    const auto = view.locked.has(c) || view.formulaCols.has(c);
                    const isArchive = tab.archive?.col === c;
                    return (
                      <td key={c} className="py-1 px-1">
                        {auto || isArchive ? (
                          <span className="text-[10px] text-slate-400">{auto ? 'تلقائي' : ''}</span>
                        ) : (
                          inputFor(c, addRow[c] || '', (v) => setAddRow((r) => ({ ...(r || {}), [c]: v })), (e) => {
                            if (e.key === 'Enter') void submitAdd();
                          })
                        )}
                      </td>
                    );
                  })}
                  <td className="py-1 px-1">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void submitAdd()}
                      className="w-8 h-8 rounded-lg bg-emerald-600 text-white inline-flex items-center justify-center cursor-pointer disabled:opacity-60"
                      title="حفظ الصف في الشيت"
                    >
                      {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />}
                    </button>
                  </td>
                </tr>
              )}
              {filtered.slice(0, limit).map((r) => (
                <tr key={r.row} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30 [&>td]:border-b [&>td]:border-slate-100 dark:[&>td]:border-slate-800/70">
                  <td className="sticky right-0 z-10 bg-white dark:bg-[#0F172A] border-l border-slate-100 dark:border-slate-800 py-1.5 px-2 text-center text-slate-400 font-mono-tabular">{r.row + 1}</td>
                  {view.cols.map((c) => renderCell(r.row, c, String(r.cells[c] ?? '')))}
                  {canEdit && tab.structured && (
                    <td className="py-1 px-1 text-center">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void deleteRow(r.row)}
                        className="w-7 h-7 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/30 inline-flex items-center justify-center cursor-pointer disabled:opacity-50"
                        title="مسح الصف من الشيت"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
          {filtered.length > limit && (
            <div className="p-3 text-center">
              <button
                type="button"
                onClick={() => setLimit((l) => l + PAGE)}
                className="px-4 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-bold cursor-pointer text-slate-700 dark:text-slate-200"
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
