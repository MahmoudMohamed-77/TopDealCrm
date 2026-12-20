import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { CheckCircle2, Clock, Eye, Send, Star, Trash2, X, XCircle } from 'lucide-react';
import type { DemoUserProfile, PropertyUnit } from '../types';
import { TEAM_LABELS_AR } from '../types';
import {
  canReviewNomination,
  FEATURED_REASONS,
  isNominationReviewer,
  normalizeUnitCode,
  unitFactsText,
  type FeaturedNomination,
} from '../services/featuredNominations';

type TabKey = 'noms' | 'add' | 'pending' | 'done' | 'all';

interface FeaturedUnitsTabProps {
  catalogUnits: PropertyUnit[];
  nominations: FeaturedNomination[];
  effectiveUser: DemoUserProfile;
  /** Writes always go out as the signed-in account; disabled while an admin previews someone else. */
  isPreviewing: boolean;
  /** Renders the shared catalog grid (search + filters) for a set of units. */
  renderCatalog: (units: PropertyUnit[], key: string, onSelect: (u: PropertyUnit) => void) => ReactNode;
  onSelectUnit: (u: PropertyUnit) => void;
  onNominate: (unit: PropertyUnit, reasons: string[], note: string) => Promise<void>;
  onReview: (n: FeaturedNomination, decision: 'APPROVED' | 'REJECTED', comment: string) => Promise<void>;
  onWithdraw: (n: FeaturedNomination) => Promise<void>;
  onToast: (message: string, tone?: 'success' | 'info' | 'error') => void;
}

const BADGE: Record<FeaturedNomination['status'], { cls: string; label: string; Icon: typeof Clock }> = {
  PENDING: { cls: 'bg-amber-100 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300', label: 'بانتظار المراجعة', Icon: Clock },
  APPROVED: { cls: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-300', label: 'معتمدة — مميزة', Icon: CheckCircle2 },
  REJECTED: { cls: 'bg-red-100 text-red-800 dark:bg-red-500/15 dark:text-red-300', label: 'مرفوضة', Icon: XCircle },
};

function friendlyError(err: unknown): string {
  const msg = err instanceof Error ? err.message : String(err);
  if (/permission|insufficient/i.test(msg)) return 'مش مسموح لك بالعملية دي';
  if (msg.startsWith('{')) return 'حصل خطأ في الحفظ، جرّب تاني';
  return msg;
}

export function FeaturedUnitsTab({
  catalogUnits,
  nominations,
  effectiveUser,
  isPreviewing,
  renderCatalog,
  onSelectUnit,
  onNominate,
  onReview,
  onWithdraw,
  onToast,
}: FeaturedUnitsTabProps) {
  const myEmail = effectiveUser.email.toLowerCase();
  const isViewer = effectiveUser.role === 'VIEWER';
  const isReviewer = isNominationReviewer(effectiveUser);
  
  const unitByCode = useMemo(() => {
    const m = new Map<string, PropertyUnit>();
    catalogUnits.forEach((u) => m.set(normalizeUnitCode(u.code).toUpperCase(), u));
    return m;
  }, [catalogUnits]);
  const unitOf = (n: FeaturedNomination) => unitByCode.get(n.unit_code.toUpperCase());

  const mine = useMemo(() => nominations.filter((n) => n.nominated_by_email === myEmail), [nominations, myEmail]);
  const allApprovedUnits = useMemo(() => {
    const seen = new Set<string>();
    const out: PropertyUnit[] = [];
    nominations.forEach((n) => {
      if (n.status !== 'APPROVED') return;
      const u = unitOf(n);
      if (u && !seen.has(u.code)) {
        seen.add(u.code);
        out.push(u);
      }
    });
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [nominations, unitByCode]);
  const reviewable = useMemo(
    () => nominations.filter((n) => canReviewNomination(effectiveUser, n)),
    [nominations, effectiveUser]
  );
  const pendingReview = reviewable.filter((n) => n.status === 'PENDING');
  const doneReview = reviewable.filter((n) => n.status !== 'PENDING');

  const tabs: Array<[TabKey, string, number]> = [['all', 'الوحدات المميزة', allApprovedUnits.length]];
  if (!isViewer) {
    tabs.push(['noms', 'ترشيحاتي', mine.length]);
    tabs.push(['add', 'رشّح وحدة', catalogUnits.length]);
  }
  if (isReviewer) {
    tabs.push(['pending', 'بانتظار المراجعة', pendingReview.length]);
    tabs.push(['done', 'تمت مراجعتها', doneReview.length]);
  }

  const [tab, setTab] = useState<TabKey>(() =>
    isReviewer && pendingReview.length > 0 ? 'pending' : 'all'
  );
  useEffect(() => {
    if (!tabs.some(([k]) => k === tab)) setTab(tabs[0]?.[0] ?? 'all');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [effectiveUser.id]);

  // --- nomination dialog ---
  const [dlgUnit, setDlgUnit] = useState<PropertyUnit | null>(null);

  const openNominate = (u: PropertyUnit) => {
    const block = nominationBlockReason(u, mine, isPreviewing);
    if (block) {
      onToast(block, 'info');
      return;
    }
    setDlgUnit(u);
  };

  const submitNomination = async (reasons: string[], note: string) => {
    if (!dlgUnit) return;
    try {
      await onNominate(dlgUnit, reasons, note);
      onToast(NOMINATION_SENT_TOAST, 'success');
      setDlgUnit(null);
      setTab('noms');
    } catch (err) {
      onToast(friendlyError(err), 'error');
    }
  };

  // --- review ---
  const [comments, setComments] = useState<Record<string, string>>({});
  const [reviewBusy, setReviewBusy] = useState<string | null>(null);
  const decide = async (n: FeaturedNomination, decision: 'APPROVED' | 'REJECTED') => {
    if (isPreviewing) {
      onToast('وضع المعاينة: المراجعة بتتعمل من حساب المراجع نفسه', 'info');
      return;
    }
    const c = (comments[n.id] || '').trim();
    if (decision === 'REJECTED' && c.length < 2) {
      onToast('اكتب تعليق للسيلز قبل الرفض', 'error');
      return;
    }
    setReviewBusy(n.id);
    try {
      await onReview(n, decision, c);
      onToast(decision === 'APPROVED' ? 'اتعتمدت — ظهرت عند كل السيلز في الوحدات المميزة' : 'اترفضت واتبعت التعليق للسيلز', 'success');
    } catch (err) {
      onToast(friendlyError(err), 'error');
    } finally {
      setReviewBusy(null);
    }
  };

  const withdraw = async (n: FeaturedNomination) => {
    if (isPreviewing) return;
    try {
      await onWithdraw(n);
      onToast(n.status === 'APPROVED' ? 'اتشالت من الوحدات المميزة' : 'اتلغى الترشيح', 'success');
    } catch (err) {
      onToast(friendlyError(err), 'error');
    }
  };

  const othersFor = (n: FeaturedNomination) =>
    nominations
      .filter((o) => o.id !== n.id && o.unit_code.toUpperCase() === n.unit_code.toUpperCase())
      .map((o) => o.nominated_by_name);

  const renderCard = (n: FeaturedNomination, mode: 'own' | 'review' | 'done') => {
    const b = BADGE[n.status];
    const u = unitOf(n);
    const others = mode === 'review' ? othersFor(n) : [];
    return (
      <article key={n.id} className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-4 shadow-sm flex flex-col gap-3">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="font-mono text-sm font-extrabold text-[#14213D] dark:text-white">{n.unit_code}</span>
              <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-bold ${b.cls}`}>
                <b.Icon className="w-3 h-3" />
                {b.label}
              </span>
            </div>
            <p className="text-sm text-slate-700 dark:text-slate-200 mt-1 truncate">{n.unit_title}</p>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">{u ? unitFactsText(u) : n.unit_facts}</p>
          </div>
          {u && (
            <button
              type="button"
              onClick={() => onSelectUnit(u)}
              className="shrink-0 inline-flex items-center gap-1 rounded-lg border border-slate-300 dark:border-slate-700 px-2.5 py-1.5 text-xs font-bold text-slate-600 dark:text-slate-300 hover:border-[#D4AF37] cursor-pointer"
            >
              <Eye className="w-3.5 h-3.5" /> التفاصيل
            </button>
          )}
        </div>

        {mode !== 'own' && (
          <p className="text-xs text-slate-600 dark:text-slate-300">
            السيلز: <b>{n.nominated_by_name || n.nominated_by_email}</b> · {TEAM_LABELS_AR[n.team_id]}
          </p>
        )}

        <div className="flex flex-wrap gap-1.5">
          {n.reasons.map((r) => (
            <span key={r} className="rounded-full bg-[#D4AF37]/15 text-[#8a6d12] dark:text-[#D4AF37] px-2 py-0.5 text-[11px] font-bold">
              {r}
            </span>
          ))}
        </div>
        {n.note && <p className="text-sm text-slate-700 dark:text-slate-200">السبب: «{n.note}»</p>}
        {others.length > 0 && (
          <p className="text-[11px] text-slate-500">مرشّحة كمان من: {others.join('، ')} — كل ترشيح بيتراجع لوحده</p>
        )}

        {n.status !== 'PENDING' && n.review_note && (
          <p className="text-xs rounded-lg bg-slate-50 dark:bg-slate-800/60 px-3 py-2 text-slate-700 dark:text-slate-200">
            {n.status === 'APPROVED' ? 'اعتمدها' : 'رفضها'} {n.reviewed_by_name}: {n.review_note}
          </p>
        )}

        {mode === 'review' && (
          <div className="flex flex-col gap-2">
            <textarea
              rows={2}
              value={comments[n.id] || ''}
              onChange={(e) => setComments((c) => ({ ...c, [n.id]: e.target.value }))}
              placeholder="تعليقك للسيلز (مطلوب عند الرفض)"
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#1E293B] px-3 py-2 text-sm text-slate-900 dark:text-white focus:outline-none focus:border-[#D4AF37]"
            />
            <div className="flex gap-2">
              <button
                type="button"
                disabled={reviewBusy === n.id}
                onClick={() => decide(n, 'APPROVED')}
                className="flex-1 min-h-[40px] rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-bold disabled:opacity-50 cursor-pointer"
              >
                اعتماد
              </button>
              <button
                type="button"
                disabled={reviewBusy === n.id}
                onClick={() => decide(n, 'REJECTED')}
                className="flex-1 min-h-[40px] rounded-lg border border-red-300 text-red-700 dark:text-red-300 hover:bg-red-50 dark:hover:bg-red-500/10 text-sm font-bold disabled:opacity-50 cursor-pointer"
              >
                رفض
              </button>
            </div>
          </div>
        )}

        {mode === 'own' && !isPreviewing && (
          <div className="flex gap-2">
            {n.status === 'REJECTED' && u && (
              <button
                type="button"
                onClick={() => openNominate(u)}
                className="inline-flex items-center gap-1 rounded-lg bg-[#14213D] text-white px-3 py-1.5 text-xs font-bold cursor-pointer"
              >
                <Send className="w-3.5 h-3.5" /> رشّحها تاني
              </button>
            )}
            <button
              type="button"
              onClick={() => withdraw(n)}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-1.5 text-xs font-bold text-slate-600 dark:text-slate-300 hover:border-red-400 hover:text-red-600 cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" /> {n.status === 'APPROVED' ? 'شيلها من المميزة' : n.status === 'PENDING' ? 'إلغاء الترشيح' : 'مسح'}
            </button>
          </div>
        )}
      </article>
    );
  };

  const empty = (text: string) => (
    <div className="rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 p-10 text-center text-sm text-slate-500">
      {text}
    </div>
  );

  const list = (rows: FeaturedNomination[], mode: 'own' | 'review' | 'done', emptyText: string) =>
    rows.length === 0 ? empty(emptyText) : (
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {rows.map((n) => renderCard(n, mode))}
      </div>
    );

  return (
    <div className="flex flex-col gap-4">
      <header className="rounded-2xl bg-gradient-to-l from-[#14213D] to-[#1f3263] text-white p-5">
        <h1 className="text-xl font-extrabold flex items-center gap-2">
          <Star className="w-5 h-5 text-[#D4AF37] fill-current" /> وحدات مميزة
        </h1>
        <p className="text-sm text-slate-200 mt-1 leading-relaxed">
          أي سيلز يدوس ☆ على الوحدة ويكتب السبب (الموقع، السعر، المساحة، التشطيب…)، والتيم ليدر أو السيلز مانجر يراجع.
          أول ما تتعتمد بتظهر هنا عند كل السيلز.
        </p>
      </header>

      <nav className="flex gap-2 overflow-x-auto pb-1" role="tablist">
        {tabs.map(([k, label, count]) => (
          <button
            key={k}
            type="button"
            role="tab"
            aria-selected={tab === k}
            onClick={() => setTab(k)}
            className={`shrink-0 inline-flex items-center gap-2 rounded-xl px-4 min-h-[44px] text-sm font-bold border transition-colors cursor-pointer ${
              tab === k
                ? 'bg-[#D4AF37] border-[#D4AF37] text-[#14213D]'
                : 'bg-white dark:bg-[#111827] border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-200 hover:border-[#D4AF37]'
            }`}
          >
            {label}
            <span className={`rounded-full px-2 text-xs ${tab === k ? 'bg-[#14213D]/15' : 'bg-slate-100 dark:bg-slate-800'}`}>{count}</span>
          </button>
        ))}
      </nav>

      {tab === 'noms' && list(mine, 'own', 'مفيش ترشيحات هنا')}

      {tab === 'add' && (
        <>
          <div className="rounded-xl bg-[#D4AF37]/10 border border-[#D4AF37]/40 px-4 py-3 text-sm text-[#14213D] dark:text-[#D4AF37] font-bold">
            دوّر بالكود أو استخدم الفلاتر، واضغط على الوحدة اللي عايز ترشّحها كمميزة.
          </div>
          {renderCatalog(catalogUnits, 'featured-add', openNominate)}
        </>
      )}

      {tab === 'pending' && list(pendingReview, 'review', 'مفيش ترشيحات بانتظار مراجعتك')}
      {tab === 'done' && list(doneReview, 'done', 'لسه ما راجعتش ترشيحات')}
      {tab === 'all' &&
        (allApprovedUnits.length === 0
          ? empty('لسه مفيش وحدات معتمدة كمميزة')
          : renderCatalog(allApprovedUnits, 'featured-all', onSelectUnit))}

      {dlgUnit && (
        <NominateFeaturedDialog
          unit={dlgUnit}
          onClose={() => setDlgUnit(null)}
          onSubmit={submitNomination}
        />
      )}
    </div>
  );
}

export const NOMINATION_SENT_TOAST = 'اتبعتت للتيم ليدر / السيلز مانجر للمراجعة';

/** Why this unit can't be nominated right now (or null if it can). */
export function nominationBlockReason(
  u: PropertyUnit,
  myNominations: FeaturedNomination[],
  isPreviewing: boolean
): string | null {
  if (isPreviewing) return 'وضع المعاينة: الترشيح بيتعمل من حساب السيلز نفسه';
  if (u.is_featured) return 'الوحدة دي مميزة بالفعل وظاهرة عند كل السيلز';
  const code = normalizeUnitCode(u.code).toUpperCase();
  const existing = myNominations.find((n) => n.unit_code.toUpperCase() === code);
  if (existing?.status === 'PENDING') return 'الوحدة دي مترشحة منك بالفعل وبانتظار المراجعة';
  return null;
}

export function NominateFeaturedDialog({
  unit,
  onClose,
  onSubmit,
}: {
  unit: PropertyUnit;
  onClose: () => void;
  onSubmit: (reasons: string[], note: string) => Promise<void>;
}) {
  const [picks, setPicks] = useState<string[]>([]);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const send = async () => {
    if (picks.length === 0) return;
    setBusy(true);
    try {
      await onSubmit(picks, note);
    } finally {
      setBusy(false);
    }
  };
  return (
    <div
      className="fixed inset-0 z-[70] flex items-end sm:items-center justify-center bg-black/50 p-0 sm:p-4"
      onClick={() => !busy && onClose()}
      role="dialog"
      aria-modal="true"
      aria-labelledby="nominate-title"
    >
      <div
        className="w-full sm:max-w-lg rounded-t-2xl sm:rounded-2xl bg-white dark:bg-[#0F172A] p-5 flex flex-col gap-4 max-h-[90vh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 id="nominate-title" className="text-lg font-extrabold text-[#14213D] dark:text-white flex items-center gap-2">
              <Star className="w-5 h-5 text-[#D4AF37] fill-current" /> ترشيح وحدة كمميزة
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">بعد ما التيم ليدر أو السيلز مانجر يعتمدها، هتظهر عند كل السيلز في «الوحدات المميزة»</p>
          </div>
          <button type="button" aria-label="إغلاق" onClick={onClose} className="p-1 text-slate-500 cursor-pointer">
            <X className="w-5 h-5" />
          </button>
        </div>
        <div className="rounded-xl bg-slate-50 dark:bg-slate-800/60 px-4 py-3">
          <p className="font-mono font-extrabold text-[#14213D] dark:text-white">{unit.code}</p>
          <p className="text-sm text-slate-700 dark:text-slate-200">{unit.title}</p>
          <p className="text-xs text-slate-500 mt-0.5">{unitFactsText(unit)}</p>
        </div>
        <div>
          <p className="text-sm font-bold text-slate-800 dark:text-slate-100 mb-2">ليه مميزة؟ (اختار سبب واحد على الأقل)</p>
          <div className="flex flex-wrap gap-2">
            {FEATURED_REASONS.map((r) => {
              const on = picks.includes(r);
              return (
                <button
                  key={r}
                  type="button"
                  aria-pressed={on}
                  onClick={() => setPicks((p) => (on ? p.filter((x) => x !== r) : [...p, r]))}
                  className={`min-h-[40px] rounded-full px-4 text-sm font-bold border cursor-pointer ${
                    on
                      ? 'bg-[#D4AF37] border-[#D4AF37] text-[#14213D]'
                      : 'border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-[#D4AF37]'
                  }`}
                >
                  {r}
                </button>
              );
            })}
          </div>
        </div>
        <label className="flex flex-col gap-1">
          <span className="text-sm font-bold text-slate-800 dark:text-slate-100">اكتب السبب</span>
          <textarea
            rows={3}
            maxLength={600}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="مثلاً: مساحة كبيرة بسعر قريب من الشقق الأصغر"
            className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#1E293B] px-3 py-2 text-sm text-slate-900 dark:text-white focus:outline-none focus:border-[#D4AF37]"
          />
        </label>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={onClose}
            className="flex-1 min-h-[44px] rounded-xl border border-slate-300 dark:border-slate-700 text-sm font-bold text-slate-700 dark:text-slate-200 cursor-pointer"
          >
            إلغاء
          </button>
          <button
            type="button"
            disabled={busy || picks.length === 0}
            onClick={send}
            className="flex-1 min-h-[44px] rounded-xl bg-[#14213D] text-white text-sm font-bold disabled:opacity-50 inline-flex items-center justify-center gap-2 cursor-pointer"
          >
            <Send className="w-4 h-4" /> إرسال للمراجعة
          </button>
        </div>
      </div>
    </div>
  );
}
