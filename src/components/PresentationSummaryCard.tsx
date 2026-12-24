/**
 * Dashboard card: presentations booked in the period, how many were uploaded to the marketing
 * Drive folder, how many are still missing, and who is behind. Data: server/presentationBoard.ts.
 */
import { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle2, Clapperboard, Loader2 } from 'lucide-react';
import { fetchPresentationBoard, type PresentationBoard } from '../services/presentationBoard';

interface Props {
  from: string;
  to: string;
  label: string;
  className?: string;
  onOpen: () => void;
}

export function PresentationSummaryCard({ from, to, label, className = '', onOpen }: Props) {
  const [board, setBoard] = useState<PresentationBoard | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let alive = true;
    fetchPresentationBoard()
      .then((b) => alive && (setBoard(b), setError('')))
      .catch((e) => alive && setError(e instanceof Error ? e.message : 'تعذر قراءة شيت البرزنتيشن'));
    return () => {
      alive = false;
    };
  }, []);

  const s = useMemo(() => {
    const rows = (board?.rows || []).filter((r) => r.date_key && r.date_key >= from && r.date_key <= to);
    const done = rows.filter((r) => r.done).length;
    const per = new Map<string, { name: string; total: number; missing: number }>();
    const montage = new Map<string, number>();
    for (const r of rows) {
      const k = r.email || r.employee || '—';
      const cur = per.get(k) || { name: r.employee || r.email || '—', total: 0, missing: 0 };
      cur.total += 1;
      if (!r.done) cur.missing += 1;
      per.set(k, cur);
      if (r.done) {
        const m = r.montage_status || 'بدون حالة';
        montage.set(m, (montage.get(m) || 0) + 1);
      }
    }
    return {
      total: rows.length,
      done,
      missing: rows.length - done,
      behind: [...per.values()].filter((p) => p.missing > 0).sort((a, b) => b.missing - a.missing).slice(0, 5),
      montage: [...montage.entries()].sort((a, b) => b[1] - a[1]),
    };
  }, [board, from, to]);

  const pct = s.total ? Math.round((s.done / s.total) * 100) : 0;

  return (
    <div className={`${className} p-4`}>
      <div className="flex items-center justify-between gap-2 mb-3">
        <h2 className="text-sm font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
          <Clapperboard className="w-4 h-4 text-violet-500" /> البرزنتيشن والماركتنج — {label}
        </h2>
        <button type="button" onClick={onOpen} className="text-xs font-bold text-[#9c7d1d] dark:text-[#D4AF37]">
          فتح المتابعة ←
        </button>
      </div>

      {error && <p className="text-xs text-rose-600">{error}</p>}
      {!board && !error && (
        <p className="text-xs text-slate-500 flex items-center gap-1">
          <Loader2 className="w-3 h-3 animate-spin" /> بيقرا الشيت والدرايف…
        </p>
      )}

      {board && (
        <div className="grid gap-4 md:grid-cols-3">
          <div className="grid grid-cols-3 gap-2 md:col-span-1">
            <button type="button" onClick={onOpen} className="rounded-xl bg-slate-50 dark:bg-slate-800/50 p-3 text-right">
              <p className="text-[11px] text-slate-500">محجوز</p>
              <p className="text-xl font-extrabold">{s.total}</p>
            </button>
            <button type="button" onClick={onOpen} className="rounded-xl bg-emerald-50 dark:bg-emerald-950/30 p-3 text-right">
              <p className="text-[11px] text-emerald-700 dark:text-emerald-400 flex items-center gap-1">
                <CheckCircle2 className="w-3 h-3" /> اترفع
              </p>
              <p className="text-xl font-extrabold text-emerald-600">{s.done}</p>
            </button>
            <button type="button" onClick={onOpen} className="rounded-xl bg-rose-50 dark:bg-rose-950/30 p-3 text-right">
              <p className="text-[11px] text-rose-700 dark:text-rose-400 flex items-center gap-1">
                <AlertTriangle className="w-3 h-3" /> Missing
              </p>
              <p className="text-xl font-extrabold text-rose-600">{s.missing}</p>
            </button>
            <div className="col-span-3">
              <div className="flex justify-between text-[11px] text-slate-500 mb-1">
                <span>نسبة الإنجاز</span>
                <span className="font-bold">{pct}%</span>
              </div>
              <div className="h-1.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                <div className="h-full bg-emerald-500" style={{ width: `${pct}%` }} />
              </div>
            </div>
          </div>

          <div>
            <p className="text-xs font-bold text-slate-600 dark:text-slate-300 mb-2">مين عنده Missing</p>
            {s.behind.length ? (
              <ul className="space-y-1.5">
                {s.behind.map((p) => (
                  <li key={p.name} className="flex items-center justify-between text-xs">
                    <span className="truncate">{p.name}</span>
                    <span className="font-bold text-rose-600">
                      {p.missing} من {p.total}
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-xs text-emerald-600">{s.total ? 'كله اترفع ✅' : 'مفيش حجوزات في الفترة دي.'}</p>
            )}
          </div>

          <div>
            <p className="text-xs font-bold text-slate-600 dark:text-slate-300 mb-2">حالة المونتاج (اللي اترفع)</p>
            {s.montage.length ? (
              <ul className="space-y-1.5">
                {s.montage.map(([m, n]) => (
                  <li key={m} className="flex items-center justify-between text-xs">
                    <span className="truncate">{m}</span>
                    <span className="font-bold">{n}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-xs text-slate-500">—</p>
            )}
            {board.unbooked.length > 0 && (
              <p className="text-[11px] text-amber-700 dark:text-amber-400 mt-2">
                {board.unbooked.length} فولدر على الدرايف بكود مش في الحجوزات
              </p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
