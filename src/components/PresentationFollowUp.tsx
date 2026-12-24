/**
 * متابعة البرزنتيشن: the booking sheet checked against the marketing Drive folder.
 * A code whose folder exists in Drive = presentation done; otherwise it is "Missing".
 * Edits go straight into the sheet (booking fields: the owning rep + admin; montage: admin).
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ExternalLink,
  FolderOpen,
  Loader2,
  Pencil,
  RefreshCw,
  Search,
  Users,
} from 'lucide-react';
import type { DemoUserProfile } from '../types';
import {
  fetchPresentationBoard,
  setPresentationCell,
  teamOfEmail,
  type PresentationBoard,
  type PresentationField,
  type PresentationRow,
} from '../services/presentationBoard';

interface Props {
  currentUser: DemoUserProfile;
  onToast: (message: string, tone?: 'success' | 'info' | 'error') => void;
  /** bumps when a booking was just added in the app → re-read the sheet */
  refreshKey?: number;
}

type StatusFilter = 'ALL' | 'DONE' | 'MISSING';

const FIELD_LABEL: Record<PresentationField, string> = {
  date: 'تاريخ البرزنتيشن',
  time: 'الساعة',
  client: 'العميل',
  notes: 'ملاحظات',
  montageStatus: 'حالة المونتاج',
  montageNotes: 'ملاحظات المونتاج',
  editor: 'المونتير',
  publisher: 'الناشر',
};


const monthKeyOf = (dateKey: string) => dateKey.slice(0, 7);
const MONTHS_AR = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];
const monthLabel = (mk: string) => {
  const [y, m] = mk.split('-').map(Number);
  return y && m ? `${MONTHS_AR[m - 1]} ${y}` : mk;
};

export function PresentationFollowUp({ currentUser, onToast, refreshKey = 0 }: Props) {
  const [board, setBoard] = useState<PresentationBoard | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [status, setStatus] = useState<StatusFilter>('ALL');
  const [employee, setEmployee] = useState('ALL');
  const [month, setMonth] = useState('ALL');
  const [q, setQ] = useState('');
  const [editing, setEditing] = useState<{ key: string; field: PresentationField; value: string } | null>(null);
  const [saving, setSaving] = useState(false);

  const isManager =
    currentUser.role === 'CEO' || currentUser.role === 'ADMIN' || currentUser.org_role === 'SALES_MANAGER';
  const isLeader = currentUser.org_role === 'TEAM_LEADER';
  const me = currentUser.email.toLowerCase();

  const load = useCallback(
    async (fresh = false) => {
      setLoading(true);
      try {
        const b = await fetchPresentationBoard(fresh);
        setBoard(b);
        setError('');
      } catch (err) {
        setError(err instanceof Error ? err.message : 'تعذر فتح شيت البرزنتيشن.');
      } finally {
        setLoading(false);
      }
    },
    []
  );

  useEffect(() => {
    void load(refreshKey > 0);
  }, [load, refreshKey]);

  // Who sees which rows: managers all; a leader their team; a rep their own.
  const scoped = useMemo(() => {
    const rows = board?.rows || [];
    if (isManager || board?.role === 'admin' || board?.role === 'manager') return rows;
    return rows.filter((r) => {
      if (r.can_edit) return true; // own booking
      if (isLeader && currentUser.team_id && teamOfEmail(r.email) === currentUser.team_id) return true;
      return r.email === me;
    });
  }, [board, isManager, isLeader, currentUser.team_id, me]);

  const months = useMemo(() => {
    const s = new Set(scoped.map((r) => monthKeyOf(r.date_key)).filter(Boolean));
    return [...s].sort().reverse();
  }, [scoped]);

  const inMonth = useMemo(
    () => (month === 'ALL' ? scoped : scoped.filter((r) => monthKeyOf(r.date_key) === month)),
    [scoped, month]
  );

  const perEmployee = useMemo(() => {
    const map = new Map<string, { key: string; name: string; total: number; done: number; missing: number }>();
    for (const r of inMonth) {
      const key = r.email || r.employee || '—';
      const cur = map.get(key) || { key, name: r.employee || r.email || '—', total: 0, done: 0, missing: 0 };
      cur.total += 1;
      if (r.done) cur.done += 1;
      else cur.missing += 1;
      map.set(key, cur);
    }
    return [...map.values()].sort((a, b) => b.missing - a.missing || b.total - a.total);
  }, [inMonth]);

  const visible = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return inMonth
      .filter((r) => (status === 'ALL' ? true : status === 'DONE' ? r.done : !r.done))
      .filter((r) => (employee === 'ALL' ? true : (r.email || r.employee || '—') === employee))
      .filter((r) =>
        needle
          ? `${r.code} ${r.employee} ${r.email} ${r.notes} ${r.client} ${r.montage_status} ${r.editor} ${r.publisher}`
              .toLowerCase()
              .includes(needle)
          : true
      )
      .sort((a, b) => (b.date_key || '').localeCompare(a.date_key || '') || a.code.localeCompare(b.code));
  }, [inMonth, status, employee, q]);

  const totals = useMemo(() => {
    const done = inMonth.filter((r) => r.done).length;
    return { total: inMonth.length, done, missing: inMonth.length - done };
  }, [inMonth]);

  const canEditField = (r: PresentationRow, f: PresentationField) => {
    const cell = r.cells[f];
    if (!cell || cell.locked) return false;
    const montage = f === 'montageStatus' || f === 'montageNotes' || f === 'editor' || f === 'publisher';
    return montage ? Boolean(board?.can_edit_montage) : r.can_edit;
  };

  const save = async () => {
    if (!editing || !board) return;
    const row = board.rows.find((r) => r.key === editing.key);
    const cell = row?.cells[editing.field];
    if (!row || !cell) return;
    if (editing.value.trim() === cell.value.trim()) {
      setEditing(null);
      return;
    }
    setSaving(true);
    const res = await setPresentationCell(row.key, editing.field, editing.value, cell.value);
    setSaving(false);
    if (!res.ok) {
      onToast(res.error || 'تعذر الحفظ في الشيت', 'error');
      if (res.conflict) void load(true);
      return;
    }
    onToast(`اتحفظ في الشيت: ${FIELD_LABEL[editing.field]} — ${row.code}`, 'success');
    setEditing(null);
    void load(true);
  };

  const renderCell = (r: PresentationRow, f: PresentationField, shown: string, wide = false) => {
    const isEditing = editing?.key === r.key && editing.field === f;
    const editable = canEditField(r, f);
    if (isEditing) {
      const options = board?.options[f];
      return (
        <div className="flex items-center gap-1 min-w-[140px]">
          {options && options.length ? (
            <select
              autoFocus
              value={editing.value}
              onChange={(e) => setEditing({ ...editing, value: e.target.value })}
              className="flex-1 rounded-lg border border-[#D4AF37] bg-white dark:bg-slate-900 px-2 py-1 text-xs"
            >
              <option value="">—</option>
              {options.map((o) => (
                <option key={o} value={o}>
                  {o}
                </option>
              ))}
            </select>
          ) : (
            <input
              autoFocus
              type={f === 'time' ? 'time' : 'text'}
              placeholder={f === 'date' ? 'مثال: 20/12/2026 13:00' : ''}
              value={editing.value}
              onChange={(e) => setEditing({ ...editing, value: e.target.value })}
              onKeyDown={(e) => {
                if (e.key === 'Enter') void save();
                if (e.key === 'Escape') setEditing(null);
              }}
              className={`flex-1 rounded-lg border border-[#D4AF37] bg-white dark:bg-slate-900 px-2 py-1 text-xs ${wide ? 'min-w-[180px]' : ''}`}
            />
          )}
          <button
            type="button"
            disabled={saving}
            onClick={() => void save()}
            className="rounded-lg bg-[#D4AF37] px-2 py-1 text-[11px] font-bold text-slate-900 disabled:opacity-50"
          >
            {saving ? <Loader2 className="h-3 w-3 animate-spin" /> : 'حفظ'}
          </button>
          <button type="button" onClick={() => setEditing(null)} className="text-[11px] text-slate-500 px-1">
            ✕
          </button>
        </div>
      );
    }
    return (
      <div className={`group flex items-start gap-1 ${wide ? 'max-w-[260px]' : ''}`}>
        <span className={`${shown ? '' : 'text-slate-400'} whitespace-pre-wrap break-words`}>{shown || '—'}</span>
        {editable && (
          <button
            type="button"
            title={`تعديل ${FIELD_LABEL[f]}`}
            onClick={() => {
              const raw = r.cells[f]?.value || '';
              setEditing({ key: r.key, field: f, value: raw });
            }}
            className="opacity-40 group-hover:opacity-100 text-[#B8941F] shrink-0 mt-0.5"
          >
            <Pencil className="h-3 w-3" />
          </button>
        )}
      </div>
    );
  };

  // montage / uploader columns come from marketing's sheet — shown once it is linked
  const showMontage = Boolean(board?.tabs.matched);
  const pct = totals.total ? Math.round((totals.done / totals.total) * 100) : 0;
  const sheetLink = board
    ? `${board.sheet_url}${board.booking_gid !== null ? `#gid=${board.booking_gid}` : ''}`
    : '';

  return (
    <section className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:p-6 space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <p className="text-xs font-bold text-[#D4AF37] mb-1">شيت الحجوزات × فولدر الماركتنج على الدرايف</p>
          <h2 className="text-lg sm:text-xl font-extrabold text-slate-900 dark:text-white">متابعة البرزنتيشن</h2>
          <p className="text-xs text-slate-500 mt-1">
            لو فولدر باسم الكود اترفع على الدرايف يبقى البرزنتيشن اتعمل، ولو لسه يبقى Missing. التحديث تلقائي من الشيت والدرايف.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {board && (
            <>
              <a
                href={sheetLink}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 rounded-xl border border-slate-200 dark:border-slate-700 px-3 py-2 text-xs font-bold"
              >
                <ExternalLink className="h-3.5 w-3.5" /> الشيت
              </a>
              <a
                href={board.folder_url}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 rounded-xl border border-slate-200 dark:border-slate-700 px-3 py-2 text-xs font-bold"
              >
                <FolderOpen className="h-3.5 w-3.5" /> فولدر الدرايف
              </a>
            </>
          )}
          <button
            type="button"
            onClick={() => void load(true)}
            disabled={loading}
            className="inline-flex items-center gap-1 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 px-3 py-2 text-xs font-bold disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} /> تحديث
          </button>
        </div>
      </div>

      {error && (
        <div className="rounded-2xl border border-rose-200 bg-rose-50 dark:bg-rose-950/30 dark:border-rose-900 p-4 text-sm text-rose-700 dark:text-rose-300 flex gap-2">
          <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}
      {board?.stale && (
        <div className="rounded-xl bg-amber-50 dark:bg-amber-950/30 text-amber-800 dark:text-amber-300 text-xs p-3">
          جوجل قافل القراءة مؤقتاً — دي آخر نسخة اتقرت ({new Date(board.fetched_at).toLocaleTimeString('ar-EG')}).
        </div>
      )}

      {loading && !board && (
        <div className="flex items-center justify-center py-12 text-slate-500 gap-2 text-sm">
          <Loader2 className="h-4 w-4 animate-spin" /> بيقرا الشيت والدرايف…
        </div>
      )}

      {board && (
        <>
          {/* KPIs */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <button
              type="button"
              onClick={() => setStatus('ALL')}
              className={`text-right rounded-2xl border p-4 ${status === 'ALL' ? 'border-[#D4AF37] ring-1 ring-[#D4AF37]' : 'border-slate-200 dark:border-slate-800'}`}
            >
              <p className="text-xs text-slate-500">البرزنتيشن المحجوزة</p>
              <p className="text-2xl font-extrabold text-slate-900 dark:text-white">{totals.total}</p>
            </button>
            <button
              type="button"
              onClick={() => setStatus('DONE')}
              className={`text-right rounded-2xl border p-4 ${status === 'DONE' ? 'border-emerald-500 ring-1 ring-emerald-500' : 'border-slate-200 dark:border-slate-800'}`}
            >
              <p className="text-xs text-slate-500 flex items-center gap-1">
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" /> اتعملت (اترفعت)
              </p>
              <p className="text-2xl font-extrabold text-emerald-600">{totals.done}</p>
            </button>
            <button
              type="button"
              onClick={() => setStatus('MISSING')}
              className={`text-right rounded-2xl border p-4 ${status === 'MISSING' ? 'border-rose-500 ring-1 ring-rose-500' : 'border-slate-200 dark:border-slate-800'}`}
            >
              <p className="text-xs text-slate-500 flex items-center gap-1">
                <AlertTriangle className="h-3.5 w-3.5 text-rose-500" /> Missing
              </p>
              <p className="text-2xl font-extrabold text-rose-600">{totals.missing}</p>
            </button>
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 p-4">
              <p className="text-xs text-slate-500">نسبة الإنجاز</p>
              <p className="text-2xl font-extrabold text-slate-900 dark:text-white">{pct}%</p>
              <div className="mt-2 h-1.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                <div className="h-full bg-emerald-500" style={{ width: `${pct}%` }} />
              </div>
            </div>
          </div>

          {/* Who did / who did not */}
          {perEmployee.length > 1 && (
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 overflow-hidden">
              <div className="px-4 py-2.5 bg-slate-50 dark:bg-slate-800/50 text-xs font-bold flex items-center gap-1.5">
                <Users className="h-3.5 w-3.5" /> مين عمل البرزنتيشن ومين لأ
              </div>
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {perEmployee.map((p) => (
                  <button
                    key={p.key}
                    type="button"
                    onClick={() => setEmployee(employee === p.key ? 'ALL' : p.key)}
                    className={`w-full flex items-center gap-3 px-4 py-2 text-sm text-right hover:bg-slate-50 dark:hover:bg-slate-800/40 ${employee === p.key ? 'bg-amber-50 dark:bg-amber-950/20' : ''}`}
                  >
                    <span className="flex-1 font-bold truncate">{p.name}</span>
                    <span className="text-xs text-slate-500">{p.total} محجوز</span>
                    <span className="text-xs font-bold text-emerald-600 w-16">✅ {p.done}</span>
                    <span className={`text-xs font-bold w-20 ${p.missing ? 'text-rose-600' : 'text-slate-400'}`}>⚠️ {p.missing} Missing</span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Filters */}
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative flex-1 min-w-[180px]">
              <Search className="h-4 w-4 absolute right-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder="ابحث بالكود أو السيلز أو الملاحظات…"
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 pr-9 pl-3 py-2 text-sm"
              />
            </div>
            <select
              value={month}
              onChange={(e) => setMonth(e.target.value)}
              className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
            >
              <option value="ALL">كل الشهور</option>
              {months.map((m) => (
                <option key={m} value={m}>
                  {monthLabel(m)}
                </option>
              ))}
            </select>
            {perEmployee.length > 1 && (
              <select
                value={employee}
                onChange={(e) => setEmployee(e.target.value)}
                className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
              >
                <option value="ALL">كل السيلز</option>
                {perEmployee.map((p) => (
                  <option key={p.key} value={p.key}>
                    {p.name}
                  </option>
                ))}
              </select>
            )}
          </div>

          {/* Table */}
          <div className="overflow-auto max-h-[70vh] rounded-2xl border border-slate-200 dark:border-slate-800">
            <table className="w-full text-xs border-separate border-spacing-0">
              <thead className="sticky top-0 z-10 bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                <tr className="[&>th]:px-3 [&>th]:py-2.5 [&>th]:text-right [&>th]:font-bold [&>th]:whitespace-nowrap">
                  <th>الكود</th>
                  <th>الحالة</th>
                  <th>{FIELD_LABEL.date}</th>
                  <th>السيلز</th>
                  <th>{FIELD_LABEL.notes}</th>
                  <th>الملفات</th>
                  {showMontage && (
                    <>
                      <th>رفعه</th>
                      <th>{FIELD_LABEL.montageStatus}</th>
                      <th>{FIELD_LABEL.editor}</th>
                      <th>{FIELD_LABEL.publisher}</th>
                      <th>{FIELD_LABEL.montageNotes}</th>
                    </>
                  )}
                </tr>
              </thead>
              <tbody>
                {visible.map((r) => (
                  <tr
                    key={r.key}
                    className={`align-top [&>td]:px-3 [&>td]:py-2 [&>td]:border-b [&>td]:border-slate-100 dark:[&>td]:border-slate-800 ${r.done ? '' : 'bg-rose-50/40 dark:bg-rose-950/10'}`}
                  >
                    <td className="font-mono font-bold whitespace-nowrap">{r.code}</td>
                    <td className="whitespace-nowrap">
                      {r.done ? (
                        <a
                          href={r.folder?.url}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 rounded-full bg-emerald-100 dark:bg-emerald-900/40 text-emerald-700 dark:text-emerald-300 px-2 py-0.5 font-bold"
                        >
                          <CheckCircle2 className="h-3 w-3" /> اترفع
                        </a>
                      ) : (
                        <span className="inline-flex items-center gap-1 rounded-full bg-rose-100 dark:bg-rose-900/40 text-rose-700 dark:text-rose-300 px-2 py-0.5 font-bold">
                          <AlertTriangle className="h-3 w-3" /> Missing
                        </span>
                      )}
                    </td>
                    <td className="whitespace-nowrap">{renderCell(r, 'date', r.date)}</td>
                    <td className="whitespace-nowrap">
                      <div className="font-bold">{r.employee || '—'}</div>
                      {r.booked_at && <div className="text-[10px] text-slate-400">اتحجز {r.booked_at}</div>}
                    </td>
                    <td>{renderCell(r, 'notes', r.notes === '---' ? '' : r.notes, true)}</td>
                    <td className="whitespace-nowrap">
                      {r.done ? (
                        <span>
                          {r.files_count ?? '—'}
                          {r.folder?.modified && <span className="text-slate-400"> · {r.folder.modified}</span>}
                        </span>
                      ) : (
                        '—'
                      )}
                    </td>
                    {showMontage && (
                      <>
                        <td className="whitespace-nowrap max-w-[160px] truncate" title={r.uploaded_by}>
                          {r.uploaded_by || '—'}
                        </td>
                        <td className="whitespace-nowrap">{renderCell(r, 'montageStatus', r.montage_status)}</td>
                        <td className="whitespace-nowrap">{renderCell(r, 'editor', r.editor)}</td>
                        <td className="whitespace-nowrap">{renderCell(r, 'publisher', r.publisher)}</td>
                        <td>{renderCell(r, 'montageNotes', r.montage_notes, true)}</td>
                      </>
                    )}
                  </tr>
                ))}
                {!visible.length && (
                  <tr>
                    <td colSpan={showMontage ? 11 : 6} className="text-center text-slate-500 py-10">
                      مفيش برزنتيشن بالفلتر ده.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          {(isManager || board.role !== 'staff') && board.unbooked.length > 0 && (
            <div className="rounded-2xl border border-amber-200 dark:border-amber-900 bg-amber-50/60 dark:bg-amber-950/20 p-4">
              <p className="text-xs font-bold text-amber-800 dark:text-amber-300 mb-2">
                فولدرات اترفعت على الدرايف بكود مش موجود في الحجوزات ({board.unbooked.length}) — راجع الكود أو سجّل الحجز:
              </p>
              <div className="flex flex-wrap gap-2">
                {board.unbooked.map((f) => (
                  <a
                    key={f.url}
                    href={f.url}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 rounded-lg bg-white dark:bg-slate-900 border border-amber-200 dark:border-amber-900 px-2 py-1 text-xs font-mono"
                  >
                    <FolderOpen className="h-3 w-3" /> {f.name}
                  </a>
                ))}
              </div>
            </div>
          )}
        </>
      )}
    </section>
  );
}
