import { useMemo, useState } from 'react';
import {
  ArrowDownRight,
  ArrowUpRight,
  Award,
  BadgeCheck,
  Coins,
  Building2,
  CalendarCheck,
  ClipboardCheck,
  Database,
  Lightbulb,
  Minus,
  Presentation,
  Share2,
  ShieldAlert,
  Sparkles,
  Star,
  Users,
} from 'lucide-react';
import {
  TEAM_LABELS_AR,
  type Lead,
  type PhoneAccessRequest,
  type PresentationBooking,
  type PropertyUnit,
  type SalesReportFixedConfig,
  type SalesTaskItem,
  type TeamId,
  type TeamInspectionRecord,
} from '../types';
import type { SheetClientRow, SheetRepAggregate } from '../services/teamSheetsSync';
import type { FeaturedNomination } from '../services/featuredNominations';
import { SALES_CONTACTS } from '../data/salesContacts';
import { getLeadOrigin } from '../utils/leadOrigin';
import { PresentationSummaryCard } from './PresentationSummaryCard';
import { computePoints, EGP_PER_POINT, POINTS_MODE, POINTS_RULES, type PointsMetric } from '../data/pointsRules';

/* ------------------------------------------------------------------ dates (Cairo) */

function cairoToday(): string {
  try {
    const p = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date());
    const g = (t: string) => p.find((x) => x.type === t)?.value || '';
    return `${g('year')}-${g('month')}-${g('day')}`;
  } catch {
    return new Date().toISOString().slice(0, 10);
  }
}
const addDays = (key: string, n: number) => {
  const d = new Date(`${key}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};

type PeriodKey = 'month' | 'prev_month' | 'week' | 'today';
interface Period {
  from: string;
  to: string;
  /** month / year when the period is a calendar month (monthly sheet numbers exist only for months) */
  month?: number;
  year?: number;
  label: string;
}

function periodsFor(key: PeriodKey, today: string): { cur: Period; prev: Period } {
  const y = Number(today.slice(0, 4));
  const m = Number(today.slice(5, 7));
  const monthRange = (yy: number, mm: number, label: string): Period => {
    const from = `${yy}-${String(mm).padStart(2, '0')}-01`;
    const last = new Date(Date.UTC(yy, mm, 0)).getUTCDate();
    return { from, to: `${yy}-${String(mm).padStart(2, '0')}-${String(last).padStart(2, '0')}`, month: mm, year: yy, label };
  };
  const back = (yy: number, mm: number, n: number) => {
    const t = yy * 12 + (mm - 1) - n;
    return [Math.floor(t / 12), (t % 12) + 1] as const;
  };
  if (key === 'month') {
    const [py, pm] = back(y, m, 1);
    return { cur: monthRange(y, m, `شهر ${m}`), prev: monthRange(py, pm, `شهر ${pm}`) };
  }
  if (key === 'prev_month') {
    const [py, pm] = back(y, m, 1);
    const [qy, qm] = back(y, m, 2);
    return { cur: monthRange(py, pm, `شهر ${pm}`), prev: monthRange(qy, qm, `شهر ${qm}`) };
  }
  if (key === 'week') {
    return {
      cur: { from: addDays(today, -6), to: today, label: 'آخر 7 أيام' },
      prev: { from: addDays(today, -13), to: addDays(today, -7), label: 'الأسبوع اللي قبله' },
    };
  }
  return {
    cur: { from: today, to: today, label: 'النهارده' },
    prev: { from: addDays(today, -1), to: addDays(today, -1), label: 'امبارح' },
  };
}
const inPeriod = (dateKey: string | undefined | null, p: Period) => {
  const k = String(dateKey || '').slice(0, 10);
  return Boolean(k) && k >= p.from && k <= p.to;
};

/* ------------------------------------------------------------------ who is who */

const fold = (v: string) =>
  String(v || '')
    .trim()
    .toLowerCase()
    .replace(/\(.*?\)/g, '')
    .replace(/[أإآ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/^م\.?\s*/, '')
    .replace(/\s+/g, ' ')
    .trim();

interface Rep {
  key: string;
  name: string;
  team: TeamId;
}

/** One person, whatever name / email each page writes him with. */
/** the rep's report e-mail on a lead card (distribution-sheet cards carry it) */
const emailOf = (l: Lead) => (l as Lead & { assigned_sales_email?: string }).assigned_sales_email || undefined;

function makeResolver(configs: SalesReportFixedConfig[]) {
  const byEmail = new Map<string, Rep>();
  const byName = new Map<string, Rep>();
  const reps: Rep[] = [];
  for (const c of configs) {
    const rep: Rep = { key: c.rep_key, name: c.sales_name, team: c.team_id };
    reps.push(rep);
    byEmail.set(c.sales_email.toLowerCase(), rep);
    for (const n of [c.sales_name, c.display_name_ar]) if (fold(n)) byName.set(fold(n), rep);
    const contact = SALES_CONTACTS.find(
      (s) => fold(s.name) === fold(c.sales_name) || (s.aliases || []).some((a) => fold(a) === fold(c.sales_name))
    );
    if (contact) for (const a of [contact.name, ...(contact.aliases || [])]) if (fold(a) && !byName.has(fold(a))) byName.set(fold(a), rep);
  }
  const extra = new Map<string, Rep>();
  const resolve = (name?: string, email?: string, team?: TeamId): Rep | null => {
    const e = String(email || '').toLowerCase();
    if (e && byEmail.has(e)) return byEmail.get(e)!;
    const n = fold(name || '');
    if (!n) return null;
    if (byName.has(n)) return byName.get(n)!;
    for (const [k, r] of byName) if (k.length >= 3 && (n.startsWith(`${k} `) || k.startsWith(`${n} `))) return r;
    // Someone without a report config (e.g. a new rep): still counted under his own name.
    if (!extra.has(n)) extra.set(n, { key: `x:${n}`, name: String(name).trim(), team: team || 'independent' });
    return extra.get(n)!;
  };
  return { reps, resolve, extras: () => [...extra.values()] };
}

/* ------------------------------------------------------------------ metrics */

type MetricKey = 'data' | 'clients' | 'visits' | 'presentations' | 'own_leads' | 'ads';
const METRICS: Array<{ key: MetricKey; label: string; unit: string; monthlyOnly?: boolean }> = [
  { key: 'data', label: 'داتا (وحدات)', unit: 'داتا', monthlyOnly: true },
  { key: 'clients', label: 'عملاء في الريبورت', unit: 'عميل' },
  { key: 'visits', label: 'معاينات', unit: 'معاينة' },
  { key: 'presentations', label: 'بريزنتيشن', unit: 'بريزنتيشن' },
  { key: 'own_leads', label: 'ليدز جابها بنفسه', unit: 'ليد' },
  { key: 'ads', label: 'إعلانات', unit: 'إعلان', monthlyOnly: true },
];
type Totals = Record<MetricKey, number> & { distributed: number };
const zero = (): Totals => ({ data: 0, clients: 0, visits: 0, presentations: 0, own_leads: 0, ads: 0, distributed: 0 });

interface Props {
  salesReportConfigs: SalesReportFixedConfig[];
  sheetRepRows: SheetRepAggregate[];
  sheetClientRows: SheetClientRow[];
  teamInspections: TeamInspectionRecord[];
  presentationBookings: PresentationBooking[];
  leads: Lead[];
  /**
   * The sales manager's distribution sheet as lead cards (null while it loads). When present it is
   * THE source of "distributed" — the reps' own report rows only count as their own leads.
   */
  distributedLeads?: Lead[] | null;
  units: PropertyUnit[];
  phoneRequests: PhoneAccessRequest[];
  featuredNominations: FeaturedNomination[];
  salesTasks: SalesTaskItem[];
  onNavigate: (tab: string) => void;
}

/**
 * One page that summarizes the whole app for the CEO / sales manager: who brought the most data,
 * clients, visits and presentations, how the manager's leads were handed out, team conversion,
 * the inventory, and what is waiting for a decision — with insights written from those numbers.
 * Deliberately no per-rep tables (those live in «متابعة القادة والفريق» and each rep's report).
 */
export function InsightsBoard(props: Props) {
  const today = useMemo(cairoToday, []);
  const [periodKey, setPeriodKey] = useState<PeriodKey>('month');
  const [metric, setMetric] = useState<MetricKey>('clients');
  const [team, setTeam] = useState<TeamId | 'all'>('all');
  const [openRep, setOpenRep] = useState<string | null>(null);
  const { cur, prev } = useMemo(() => periodsFor(periodKey, today), [periodKey, today]);
  const monthly = Boolean(cur.month);

  const stats = useMemo(() => {
    const R = makeResolver(props.salesReportConfigs);
    const per = (p: Period) => {
      const map = new Map<string, Totals>();
      const add = (rep: Rep | null, k: keyof Totals, n = 1) => {
        if (!rep) return;
        const t = map.get(rep.key) || zero();
        t[k] += n;
        map.set(rep.key, t);
      };
      if (p.month) {
        // Monthly sheet numbers (Master Data Center): one row per rep and month.
        const seen = new Set<string>();
        for (const r of props.sheetRepRows) {
          if (r.sheet_month !== p.month || r.sheet_year !== p.year) continue;
          const rep = R.resolve(r.sales_name, r.sales_email, r.team_id);
          if (!rep || seen.has(rep.key)) continue;
          seen.add(rep.key);
          add(rep, 'data', r.data || 0);
          add(rep, 'ads', r.ads || 0);
        }
      }
      for (const c of props.sheetClientRows) if (inPeriod(c.date_key, p)) add(R.resolve(c.sales_name, c.sales_email, c.team_id), 'clients');
      for (const v of props.teamInspections) if (inPeriod(v.date_key, p)) add(R.resolve(v.sales_name, v.sales_email, v.team_id), 'visits');
      for (const b of props.presentationBookings)
        if (b.status !== 'CANCELLED' && inPeriod(b.date_key, p)) add(R.resolve(b.employee_name, b.employee_email, b.team_id), 'presentations');
      const dist = props.distributedLeads;
      for (const l of props.leads) {
        if (!inPeriod(l.lead_date || l.created_at, p)) continue;
        const origin = getLeadOrigin(l);
        if (dist && origin !== 'OWN') continue; // distributed ones are counted from the sheet below
        const rep = R.resolve(l.assigned_sales_name, undefined, l.team_id);
        add(rep, origin === 'OWN' ? 'own_leads' : 'distributed');
      }
      for (const l of dist || []) {
        if (!inPeriod(l.lead_date || l.created_at, p) || !l.assigned_sales_id) continue;
        add(R.resolve(l.assigned_sales_name, emailOf(l), l.team_id), 'distributed');
      }
      return map;
    };
    const curMap = per(cur);
    const prevMap = per(prev);
    const reps = [...R.reps, ...R.extras()].filter((r, i, a) => a.findIndex((x) => x.key === r.key) === i);
    const sum = (m: Map<string, Totals>, filter: (r: Rep) => boolean) => {
      const t = zero();
      for (const r of reps) {
        if (!filter(r)) continue;
        const v = m.get(r.key);
        if (v) for (const k of Object.keys(t) as Array<keyof Totals>) t[k] += v[k];
      }
      return t;
    };
    return { reps, curMap, prevMap, sum };
  }, [props.salesReportConfigs, props.sheetRepRows, props.sheetClientRows, props.teamInspections, props.presentationBookings, props.leads, props.distributedLeads, cur, prev]);

  const teamFilter = (r: Rep) => team === 'all' || r.team === team;
  const totals = stats.sum(stats.curMap, teamFilter);
  const prevTotals = stats.sum(stats.prevMap, teamFilter);

  const ranking = useMemo(() => {
    return stats.reps
      .filter(teamFilter)
      .map((r) => ({ rep: r, cur: stats.curMap.get(r.key) || zero(), prev: stats.prevMap.get(r.key) || zero() }))
      .sort((a, b) => b.cur[metric] - a.cur[metric] || b.cur.clients - a.cur.clients);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stats, metric, team]);

  /* ---------------- monthly points (bonus) ---------------- */
  const [pointsMonthKey, setPointsMonthKey] = useState<'month' | 'prev_month'>('month');
  const points = useMemo(() => {
    const p = periodsFor(pointsMonthKey, today).cur;
    const R = makeResolver(props.salesReportConfigs);
    // Official monthly numbers come from the Master Data Center (one row per rep and month);
    // a rep missing there is counted from his report / inspections in the app.
    const mdc = new Map<string, Record<PointsMetric, number>>();
    for (const r of props.sheetRepRows) {
      if (r.sheet_month !== p.month || r.sheet_year !== p.year) continue;
      const rep = R.resolve(r.sales_name, r.sales_email, r.team_id);
      if (rep && !mdc.has(rep.key)) mdc.set(rep.key, { data: r.data || 0, visits: r.visits || 0, clients: r.clients || 0 });
    }
    const app = new Map<string, Record<PointsMetric, number>>();
    const bump = (key: string | undefined, k: PointsMetric) => {
      if (!key) return;
      const v = app.get(key) || { data: 0, visits: 0, clients: 0 };
      v[k] += 1;
      app.set(key, v);
    };
    for (const c of props.sheetClientRows) if (inPeriod(c.date_key, p)) bump(R.resolve(c.sales_name, c.sales_email, c.team_id)?.key, 'clients');
    for (const v of props.teamInspections) if (inPeriod(v.date_key, p)) bump(R.resolve(v.sales_name, v.sales_email, v.team_id)?.key, 'visits');
    const reps = [...R.reps, ...R.extras()].filter((r, i, a) => a.findIndex((x) => x.key === r.key) === i);
    return {
      label: p.label,
      rows: reps
        .filter((r) => team === 'all' || r.team === team)
        .map((rep) => {
          const fromMdc = mdc.get(rep.key);
          const values = fromMdc || app.get(rep.key) || { data: 0, visits: 0, clients: 0 };
          return { rep, source: fromMdc ? 'Master Data Center' : 'التطبيق', ...computePoints(values) };
        })
        .sort((a, b) => b.total - a.total || b.lines.filter((l) => l.satisfied).length - a.lines.filter((l) => l.satisfied).length),
    };
  }, [pointsMonthKey, today, props.salesReportConfigs, props.sheetRepRows, props.sheetClientRows, props.teamInspections, team]);
  const pointsTotal = points.rows.reduce((s, r) => s + r.total, 0);
  const pointsEarners = points.rows.filter((r) => r.total > 0).length;

  /* ---------------- distribution of the manager's leads ---------------- */
  const distribution = useMemo(() => {
    const R = makeResolver(props.salesReportConfigs);
    const fromSheet = Boolean(props.distributedLeads);
    const rows = fromSheet
      ? (props.distributedLeads || []).filter((l) => inPeriod(l.lead_date || l.created_at, cur))
      : props.leads.filter((l) => inPeriod(l.lead_date || l.created_at, cur) && getLeadOrigin(l) === 'DISTRIBUTED');
    const toRep = new Map<string, { name: string; n: number; open: number }>();
    const byWho = new Map<string, number>();
    for (const l of rows) {
      const rep = l.assigned_sales_id ? R.resolve(l.assigned_sales_name, emailOf(l), l.team_id) : null;
      if (team !== 'all' && rep?.team !== team) continue;
      const k = rep?.key || l.assigned_sales_name;
      const e = toRep.get(k) || { name: rep?.name || l.assigned_sales_name, n: 0, open: 0 };
      e.n += 1;
      if (l.status === 'جديد') e.open += 1;
      toRep.set(k, e);
      const who = String(l.assigned_by_name || 'السيلز مانجر').trim();
      byWho.set(who, (byWho.get(who) || 0) + 1);
    }
    const list = [...toRep.values()].sort((a, b) => b.n - a.n);
    return { total: list.reduce((s, x) => s + x.n, 0), reps: list, byWho: [...byWho.entries()].sort((a, b) => b[1] - a[1]), untouched: list.reduce((s, x) => s + x.open, 0) };
  }, [props.leads, props.distributedLeads, props.salesReportConfigs, cur, team]);

  /* ---------------- team funnel ---------------- */
  const funnel = (['abdo', 'farah', 'independent'] as TeamId[]).map((t) => {
    const s = stats.sum(stats.curMap, (r) => r.team === t);
    return { team: t, ...s };
  });

  /* ---------------- inventory ---------------- */
  const inventory = useMemo(() => {
    const u = props.units;
    const byStatus = { متاح: 0, 'إيقاف بيع': 0, مباع: 0 } as Record<string, number>;
    const byType = new Map<string, number>();
    for (const x of u) {
      byStatus[x.status] = (byStatus[x.status] || 0) + 1;
      if (x.status === 'متاح') byType.set(x.unit_type || 'غير محدد', (byType.get(x.unit_type || 'غير محدد') || 0) + 1);
    }
    return { total: u.length, byStatus, featured: u.filter((x) => x.is_featured).length, topTypes: [...byType.entries()].sort((a, b) => b[1] - a[1]).slice(0, 4) };
  }, [props.units]);

  /* ---------------- waiting for a decision ---------------- */
  const pending = {
    phones: props.phoneRequests.filter((r) => r.status === 'PENDING').length,
    nominations: props.featuredNominations.filter((n) => n.status === 'PENDING').length,
    overdueTasks: props.salesTasks.filter((t) => t.status !== 'DONE' && t.due_date && t.due_date.slice(0, 10) < today).length,
    presentationsToday: props.presentationBookings.filter((b) => b.date_key === today && b.status === 'CONFIRMED').length,
  };

  /* ---------------- insights (plain sentences from the numbers) ---------------- */
  const insights = useMemo(() => {
    const out: Array<{ tone: 'good' | 'warn' | 'info'; text: string }> = [];
    const all = stats.reps.filter(teamFilter).map((r) => ({ r, c: stats.curMap.get(r.key) || zero(), p: stats.prevMap.get(r.key) || zero() }));
    const top = (k: MetricKey) => [...all].sort((a, b) => b.c[k] - a.c[k])[0];
    for (const m of METRICS.filter((x) => x.key !== 'ads')) {
      if (m.monthlyOnly && !monthly) continue;
      const t = top(m.key);
      const total = totals[m.key];
      if (t && t.c[m.key] > 0 && total > 0) {
        out.push({ tone: 'good', text: `${t.r.name} الأول في ${m.label}: ${t.c[m.key]} ${m.unit} (${Math.round((t.c[m.key] / total) * 100)}% من الإجمالي).` });
      }
    }
    // Biggest jump in clients vs the previous period.
    const jump = [...all].sort((a, b) => b.c.clients - b.p.clients - (a.c.clients - a.p.clients))[0];
    if (jump && jump.c.clients - jump.p.clients >= 3) {
      out.push({ tone: 'good', text: `أكبر تحسن: ${jump.r.name} سجّل ${jump.c.clients} عميل مقابل ${jump.p.clients} في ${prev.label}.` });
    }
    const pct = (a: number, b: number) => (b > 0 ? Math.round(((a - b) / b) * 100) : null);
    const dv = pct(totals.visits, prevTotals.visits);
    if (dv !== null && Math.abs(dv) >= 10) {
      out.push({ tone: dv > 0 ? 'good' : 'warn', text: `المعاينات ${dv > 0 ? 'زادت' : 'قلت'} ${Math.abs(dv)}% عن ${prev.label} (${totals.visits} مقابل ${prevTotals.visits}).` });
    }
    if (totals.clients > 0) {
      const conv = Math.round((totals.visits / totals.clients) * 100);
      const best = funnel.filter((f) => f.clients >= 5).sort((a, b) => b.visits / b.clients - a.visits / a.clients)[0];
      out.push({
        tone: conv >= 15 ? 'good' : 'warn',
        text: `${conv}% من العملاء نزلوا معاينة${best ? ` — أعلى تحويل: ${TEAM_LABELS_AR[best.team]} (${Math.round((best.visits / best.clients) * 100)}%)` : ''}.`,
      });
    }
    const idle = all.filter((x) => x.r.key.indexOf('x:') !== 0 && x.c.clients === 0 && x.c.visits === 0 && x.c.presentations === 0);
    if (idle.length && periodKey !== 'today') {
      out.push({ tone: 'warn', text: `محتاجين متابعة (0 عملاء و0 معاينات ${cur.label}): ${idle.map((x) => x.r.name).join('، ')}.` });
    }
    if (distribution.total) {
      const first = distribution.reps[0];
      out.push({
        tone: distribution.untouched > distribution.total / 2 ? 'warn' : 'info',
        text: `اتوزع ${distribution.total} ليد على ${distribution.reps.length} سيلز — أكتر واحد استلم ${first.name} (${first.n})${distribution.untouched ? `، و${distribution.untouched} لسه حالتهم «جديد»` : ''}.`,
      });
    }
    const districts = new Map<string, number>();
    for (const l of props.leads) if (inPeriod(l.lead_date || l.created_at, cur) && l.interest_district) districts.set(l.interest_district, (districts.get(l.interest_district) || 0) + 1);
    const topD = [...districts.entries()].sort((a, b) => b[1] - a[1])[0];
    if (topD && topD[1] >= 3) out.push({ tone: 'info', text: `أكتر مكان العملاء بيطلبوه ${cur.label}: ${topD[0]} (${topD[1]} طلب).` });
    const done = props.presentationBookings.filter((b) => inPeriod(b.date_key, cur));
    const cancelled = done.filter((b) => b.status === 'CANCELLED').length;
    if (done.length >= 4 && cancelled / done.length >= 0.25) {
      out.push({ tone: 'warn', text: `${cancelled} من ${done.length} بريزنتيشن اتلغوا ${cur.label} — راجع المواعيد.` });
    }
    if (inventory.byStatus['إيقاف بيع'] > 0) {
      out.push({ tone: 'info', text: `${inventory.byStatus['متاح']} وحدة متاحة و${inventory.byStatus['إيقاف بيع']} إيقاف بيع في المخزون.` });
    }
    return out.slice(0, 9);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stats, team, monthly, totals, prevTotals, distribution, props.leads, props.presentationBookings, inventory, periodKey]);

  const metricInfo = METRICS.find((m) => m.key === metric)!;
  const maxVal = Math.max(1, ...ranking.map((x) => x.cur[metric]));
  const card = 'rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] shadow-sm';

  const kpis: Array<{ key: keyof Totals; label: string; icon: typeof Database; tab: string; monthlyOnly?: boolean; tint: string }> = [
    { key: 'data', label: 'الداتا', icon: Database, tab: 'team_follow_up', monthlyOnly: true, tint: 'text-[#9c7d1d] dark:text-[#D4AF37]' },
    { key: 'clients', label: 'عملاء في الريبورتات', icon: Users, tab: 'sales_reports', tint: 'text-sky-600 dark:text-sky-400' },
    { key: 'visits', label: 'المعاينات', icon: ClipboardCheck, tab: 'team_follow_up', tint: 'text-emerald-600 dark:text-emerald-400' },
    { key: 'presentations', label: 'البريزنتيشن', icon: Presentation, tab: 'presentation_booking', tint: 'text-violet-600 dark:text-violet-400' },
    { key: 'distributed', label: 'ليدز اتوزعت', icon: Share2, tab: 'leads', tint: 'text-rose-600 dark:text-rose-400' },
    { key: 'own_leads', label: 'ليدز شخصية', icon: Sparkles, tab: 'leads', tint: 'text-amber-600 dark:text-amber-400' },
  ];

  const Delta = ({ a, b }: { a: number; b: number }) => {
    if (!b && !a) return <span className="text-[11px] text-slate-400">—</span>;
    if (!b) return <span className="text-[11px] font-bold text-emerald-600">جديد</span>;
    const d = Math.round(((a - b) / b) * 100);
    if (d === 0) return <span className="inline-flex items-center text-[11px] text-slate-400"><Minus className="w-3 h-3" />0%</span>;
    return (
      <span className={`inline-flex items-center text-[11px] font-bold ${d > 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}`}>
        {d > 0 ? <ArrowUpRight className="w-3 h-3" /> : <ArrowDownRight className="w-3 h-3" />}
        {Math.abs(d)}%
      </span>
    );
  };

  return (
    <section className="space-y-4 mb-5">
      {/* Header + period / team */}
      <div className={`${card} p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-3`}>
        <div>
          <h1 className="text-base sm:text-lg font-black text-slate-900 dark:text-white flex items-center gap-2">
            <Lightbulb className="w-5 h-5 text-[#D4AF37]" /> ملخص التطبيق — Insights
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            أرقام كل الصفحات في مكان واحد: الريبورتات، المعاينات، البريزنتيشن، توزيع الليدز، والمخزون — مقارنة بـ {prev.label}.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-xl border border-slate-200 dark:border-slate-700 overflow-hidden text-xs font-bold">
            {(
              [
                ['today', 'النهارده'],
                ['week', '7 أيام'],
                ['month', 'الشهر ده'],
                ['prev_month', 'الشهر اللي فات'],
              ] as const
            ).map(([k, label]) => (
              <button
                key={k}
                type="button"
                onClick={() => setPeriodKey(k)}
                className={`min-h-[38px] px-3 cursor-pointer ${periodKey === k ? 'bg-slate-900 text-white dark:bg-[#D4AF37] dark:text-slate-900' : 'text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'}`}
              >
                {label}
              </button>
            ))}
          </div>
          <select
            aria-label="الفريق"
            value={team}
            onChange={(e) => setTeam(e.target.value as TeamId | 'all')}
            className="min-h-[38px] px-3 text-xs font-bold rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#1E293B] text-slate-800 dark:text-slate-100"
          >
            <option value="all">كل الفرق</option>
            {(['abdo', 'farah', 'independent'] as TeamId[]).map((t) => (
              <option key={t} value={t}>
                {TEAM_LABELS_AR[t]}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* KPI strip — each card opens the page it comes from */}
      <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-6 gap-3">
        {kpis.map((k) => {
          const Icon = k.icon;
          const na = k.monthlyOnly && !monthly;
          return (
            <button
              key={k.key}
              type="button"
              onClick={() => props.onNavigate(k.tab)}
              className={`${card} p-3.5 text-right hover:border-[#D4AF37] transition-colors cursor-pointer`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400">{k.label}</span>
                <Icon className={`w-4 h-4 ${k.tint}`} />
              </div>
              <div className={`text-2xl font-black font-mono-tabular mt-1 ${k.tint}`}>{na ? '—' : totals[k.key].toLocaleString('en-US')}</div>
              <div className="mt-0.5 flex items-center gap-1.5">
                {na ? <span className="text-[11px] text-slate-400">شهري بس</span> : <Delta a={totals[k.key]} b={prevTotals[k.key]} />}
                {!na && <span className="text-[10px] text-slate-400">vs {prevTotals[k.key]}</span>}
              </div>
            </button>
          );
        })}
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-5 gap-4">
        {/* Interactive ranking */}
        <div className={`${card} xl:col-span-3 p-4`}>
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
            <h2 className="text-sm font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
              <Award className="w-4 h-4 text-[#D4AF37]" /> ترتيب السيلز — {cur.label}
            </h2>
            <div className="flex flex-wrap gap-1">
              {METRICS.map((m) => (
                <button
                  key={m.key}
                  type="button"
                  disabled={m.monthlyOnly && !monthly}
                  onClick={() => setMetric(m.key)}
                  className={`min-h-[32px] px-2.5 rounded-lg border text-[11px] font-bold cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                    metric === m.key
                      ? 'border-[#D4AF37] bg-[#D4AF37]/15 text-[#7a5f10] dark:text-[#D4AF37]'
                      : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-[#D4AF37]'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>
          </div>
          {metricInfo.monthlyOnly && !monthly ? (
            <div className="text-xs text-slate-500 py-8 text-center">الرقم ده بيتسجل شهري في الشيت — اختار «الشهر ده» أو «الشهر اللي فات».</div>
          ) : (
            <ol className="space-y-1.5">
              {ranking.map((x, i) => {
                const v = x.cur[metric];
                const open = openRep === x.rep.key;
                return (
                  <li key={x.rep.key}>
                    <button
                      type="button"
                      onClick={() => setOpenRep(open ? null : x.rep.key)}
                      className="w-full text-right group cursor-pointer"
                    >
                      <div className="flex items-center gap-2">
                        <span
                          className={`w-6 h-6 shrink-0 rounded-full text-[11px] font-black inline-flex items-center justify-center ${
                            i === 0 && v > 0
                              ? 'bg-[#D4AF37] text-slate-900'
                              : i < 3 && v > 0
                                ? 'bg-slate-200 dark:bg-slate-700 text-slate-800 dark:text-slate-100'
                                : 'text-slate-400'
                          }`}
                        >
                          {i + 1}
                        </span>
                        <span className="w-28 sm:w-36 shrink-0 truncate text-xs font-bold text-slate-800 dark:text-slate-100 group-hover:text-[#9c7d1d]">
                          {x.rep.name}
                          <span className="block text-[10px] font-normal text-slate-400">{TEAM_LABELS_AR[x.rep.team]}</span>
                        </span>
                        <div className="flex-1 h-5 rounded-md bg-slate-100 dark:bg-slate-800 overflow-hidden">
                          <div
                            className={`h-full rounded-md ${i === 0 ? 'bg-[#D4AF37]' : 'bg-emerald-500/80'}`}
                            style={{ width: `${Math.max(v > 0 ? 3 : 0, (v / maxVal) * 100)}%` }}
                          />
                        </div>
                        <span className="w-12 shrink-0 text-left text-xs font-black font-mono-tabular text-slate-900 dark:text-white">{v}</span>
                        <span className="w-12 shrink-0 text-left">
                          <Delta a={v} b={x.prev[metric]} />
                        </span>
                      </div>
                    </button>
                    {open && (
                      <div className="mt-1.5 mr-8 grid grid-cols-3 sm:grid-cols-6 gap-1.5">
                        {[...METRICS.map((m) => [m.label, m.monthlyOnly && !monthly ? '—' : x.cur[m.key]] as const), ['ليدز موزعة عليه', x.cur.distributed] as const].map(([label, val]) => (
                          <div key={label} className="rounded-lg bg-slate-50 dark:bg-slate-800/60 px-2 py-1.5">
                            <div className="text-[10px] text-slate-500">{label}</div>
                            <div className="text-sm font-black font-mono-tabular text-slate-900 dark:text-white">{val}</div>
                          </div>
                        ))}
                        <div className="rounded-lg bg-emerald-50 dark:bg-emerald-950/30 px-2 py-1.5">
                          <div className="text-[10px] text-emerald-700 dark:text-emerald-400">عملاء ← معاينة</div>
                          <div className="text-sm font-black font-mono-tabular text-emerald-700 dark:text-emerald-300">
                            {x.cur.clients ? `${Math.round((x.cur.visits / x.cur.clients) * 100)}%` : '—'}
                          </div>
                        </div>
                      </div>
                    )}
                  </li>
                );
              })}
            </ol>
          )}
          <p className="text-[10px] text-slate-400 mt-3">دوس على اسم السيلز تشوف كل أرقامه.</p>
        </div>

        {/* Insights */}
        <div className={`${card} xl:col-span-2 p-4`}>
          <h2 className="text-sm font-extrabold text-slate-900 dark:text-white flex items-center gap-2 mb-3">
            <Lightbulb className="w-4 h-4 text-[#D4AF37]" /> Insights — {cur.label}
          </h2>
          {insights.length === 0 ? (
            <div className="text-xs text-slate-500 py-6 text-center">مفيش أرقام كفاية في الفترة دي.</div>
          ) : (
            <ul className="space-y-2">
              {insights.map((x, i) => (
                <li
                  key={i}
                  className={`text-xs leading-relaxed rounded-xl px-3 py-2 border ${
                    x.tone === 'good'
                      ? 'border-emerald-200 dark:border-emerald-900 bg-emerald-50/70 dark:bg-emerald-950/20 text-emerald-900 dark:text-emerald-200'
                      : x.tone === 'warn'
                        ? 'border-amber-200 dark:border-amber-900 bg-amber-50/70 dark:bg-amber-950/20 text-amber-900 dark:text-amber-200'
                        : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/50 text-slate-700 dark:text-slate-200'
                  }`}
                >
                  {x.text}
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      {/* Presentations: booked vs uploaded to the marketing Drive folder */}
      <PresentationSummaryCard
        className={card}
        from={cur.from}
        to={cur.to}
        label={cur.label}
        onOpen={() => props.onNavigate('presentation_booking')}
      />

      {/* Monthly points — admin / CEO / sales manager only (this whole board is) */}
      <div className={`${card} p-4`}>
        <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
          <h2 className="text-sm font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
            <Coins className="w-4 h-4 text-[#D4AF37]" /> البوينتس — {points.label}
          </h2>
          <div className="inline-flex rounded-xl border border-slate-200 dark:border-slate-700 overflow-hidden text-xs font-bold">
            {(
              [
                ['month', 'الشهر ده'],
                ['prev_month', 'الشهر اللي فات'],
              ] as const
            ).map(([k, label]) => (
              <button
                key={k}
                type="button"
                onClick={() => setPointsMonthKey(k)}
                className={`min-h-[34px] px-3 cursor-pointer ${pointsMonthKey === k ? 'bg-slate-900 text-white dark:bg-[#D4AF37] dark:text-slate-900' : 'text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'}`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
        <p className="text-[11px] text-slate-500 dark:text-slate-400 mb-3">
          كل بند لوحده — مفيش بوينت غير لما يحقق الحد الأدنى في الشهر:{' '}
          {POINTS_RULES.map((r) => `${r.label} ${r.threshold}+ (${r.points} بوينت ${POINTS_MODE === 'all' ? 'لكل واحدة' : 'لكل واحدة فوق الحد'})`).join(' · ')}
          {' · '}البوينت = {EGP_PER_POINT} ج.م
          {' · '}الإجمالي: <b className="text-slate-800 dark:text-slate-100">{pointsTotal.toLocaleString('en-US')} بوينت = {(pointsTotal * EGP_PER_POINT).toLocaleString('en-US')} ج.م</b> لـ {pointsEarners} سيلز
        </p>
        <div className="overflow-x-auto">
          <table className="w-full text-right text-xs border-collapse">
            <thead>
              <tr className="text-[11px] font-bold text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-slate-700">
                <th className="py-2 px-2">#</th>
                <th className="py-2 px-2">السيلز</th>
                {POINTS_RULES.map((r) => (
                  <th key={r.key} className="py-2 px-2 whitespace-nowrap">
                    {r.label} <span className="font-normal text-slate-400">(≥{r.threshold})</span>
                  </th>
                ))}
                <th className="py-2 px-2 whitespace-nowrap">الإجمالي</th>
                <th className="py-2 px-2 whitespace-nowrap">المكافأة</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {points.rows.map((row, i) => (
                <tr key={row.rep.key} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30">
                  <td className="py-2 px-2 text-slate-400 font-mono-tabular">{i + 1}</td>
                  <td className="py-2 px-2 font-bold text-slate-800 dark:text-slate-100 whitespace-nowrap">
                    {row.rep.name}
                    <span className="block text-[10px] font-normal text-slate-400">
                      {TEAM_LABELS_AR[row.rep.team]} · {row.source}
                    </span>
                  </td>
                  {row.lines.map((l) => {
                    const pct = Math.min(100, Math.round((l.value / l.rule.threshold) * 100));
                    return (
                      <td key={l.rule.key} className="py-2 px-2 min-w-[120px]">
                        <div className="flex items-center gap-1.5">
                          {l.satisfied ? (
                            <BadgeCheck className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                          ) : (
                            <span className="w-3.5 h-3.5 shrink-0 rounded-full border border-slate-300 dark:border-slate-600" />
                          )}
                          <span className="font-mono-tabular font-bold text-slate-800 dark:text-slate-100">{l.value}</span>
                          <span className={`font-mono-tabular text-[11px] ${l.satisfied ? 'text-emerald-700 dark:text-emerald-400 font-bold' : 'text-slate-400'}`}>
                            {l.satisfied ? `+${l.points.toLocaleString('en-US')}` : `ناقص ${l.rule.threshold - l.value}`}
                          </span>
                        </div>
                        <div className="mt-1 h-1.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                          <div className={`h-full ${l.satisfied ? 'bg-emerald-500' : 'bg-slate-300 dark:bg-slate-600'}`} style={{ width: `${pct}%` }} />
                        </div>
                      </td>
                    );
                  })}
                  <td className="py-2 px-2">
                    <span className={`text-sm font-black font-mono-tabular ${row.total > 0 ? 'text-[#9c7d1d] dark:text-[#D4AF37]' : 'text-slate-400'}`}>
                      {row.total.toLocaleString('en-US')}
                    </span>
                  </td>
                  <td className="py-2 px-2 whitespace-nowrap">
                    <span className={`text-sm font-black font-mono-tabular ${row.total > 0 ? 'text-emerald-700 dark:text-emerald-400' : 'text-slate-400'}`}>
                      {(row.total * EGP_PER_POINT).toLocaleString('en-US')} ج.م
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* Lead distribution */}
        <div className={`${card} p-4`}>
          <h2 className="text-sm font-extrabold text-slate-900 dark:text-white flex items-center gap-2 mb-1">
            <Share2 className="w-4 h-4 text-rose-500" /> توزيع الليدز — {cur.label}
          </h2>
          <p className="text-[11px] text-slate-500 dark:text-slate-400 mb-3">
            {distribution.total ? `${distribution.total} ليد اتوزعوا على ${distribution.reps.length} سيلز` : 'مفيش ليدز اتوزعت في الفترة دي'}
            {distribution.byWho.length > 0 && ` · وزّعهم: ${distribution.byWho.map(([w, n]) => `${w} (${n})`).join('، ')}`}
          </p>
          <ul className="space-y-1.5">
            {distribution.reps.slice(0, 8).map((r) => (
              <li key={r.name} className="flex items-center gap-2 text-xs">
                <span className="w-24 truncate font-bold text-slate-700 dark:text-slate-200">{r.name}</span>
                <div className="flex-1 h-4 rounded bg-slate-100 dark:bg-slate-800 overflow-hidden">
                  <div className="h-full bg-rose-500/70" style={{ width: `${(r.n / Math.max(1, distribution.reps[0]?.n || 1)) * 100}%` }} />
                </div>
                <span className="w-8 text-left font-black font-mono-tabular">{r.n}</span>
                {r.open > 0 && <span className="text-[10px] text-amber-600" title="لسه حالتهم جديد">{r.open} جديد</span>}
              </li>
            ))}
          </ul>
        </div>

        {/* Team funnel */}
        <div className={`${card} p-4`}>
          <h2 className="text-sm font-extrabold text-slate-900 dark:text-white flex items-center gap-2 mb-3">
            <CalendarCheck className="w-4 h-4 text-emerald-500" /> الفرق: عملاء ← معاينات ← بريزنتيشن
          </h2>
          <div className="space-y-3">
            {funnel.map((f) => {
              const conv = f.clients ? Math.round((f.visits / f.clients) * 100) : 0;
              return (
                <div key={f.team}>
                  <div className="flex items-center justify-between text-xs mb-1">
                    <span className="font-bold text-slate-800 dark:text-slate-100">{TEAM_LABELS_AR[f.team]}</span>
                    <span className="text-[11px] text-slate-500">
                      {monthly ? `${f.data} داتا · ` : ''}
                      {f.clients} عميل · {f.visits} معاينة · {f.presentations} بريزنتيشن
                    </span>
                  </div>
                  <div className="h-2.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                    <div className="h-full bg-emerald-500" style={{ width: `${Math.min(100, conv)}%` }} />
                  </div>
                  <div className="text-[10px] text-slate-400 mt-0.5">{f.clients ? `${conv}% من العملاء نزلوا معاينة` : 'مفيش عملاء'}</div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Inventory + waiting decisions */}
        <div className={`${card} p-4 space-y-4`}>
          <div>
            <h2 className="text-sm font-extrabold text-slate-900 dark:text-white flex items-center gap-2 mb-2">
              <Building2 className="w-4 h-4 text-sky-500" /> المخزون الآن
            </h2>
            <div className="grid grid-cols-3 gap-2 text-center">
              {[
                ['متاح', inventory.byStatus['متاح'] || 0, 'text-emerald-600 dark:text-emerald-400'],
                ['إيقاف بيع', inventory.byStatus['إيقاف بيع'] || 0, 'text-amber-600 dark:text-amber-400'],
                ['مميزة ⭐', inventory.featured, 'text-[#9c7d1d] dark:text-[#D4AF37]'],
              ].map(([label, n, tint]) => (
                <div key={String(label)} className="rounded-xl bg-slate-50 dark:bg-slate-800/60 py-2">
                  <div className={`text-lg font-black font-mono-tabular ${tint}`}>{Number(n).toLocaleString('en-US')}</div>
                  <div className="text-[10px] text-slate-500">{label}</div>
                </div>
              ))}
            </div>
            {inventory.topTypes.length > 0 && (
              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-2">
                أكتر المتاح: {inventory.topTypes.map(([t, n]) => `${t} (${n})`).join(' · ')}
              </p>
            )}
          </div>
          <div>
            <h2 className="text-sm font-extrabold text-slate-900 dark:text-white flex items-center gap-2 mb-2">
              <ShieldAlert className="w-4 h-4 text-rose-500" /> مستني قرارك
            </h2>
            <div className="grid grid-cols-2 gap-2">
              {[
                ['طلبات أرقام', pending.phones, 'phone_requests', ShieldAlert],
                ['ترشيحات مميزة', pending.nominations, 'featured', Star],
                ['مهام متأخرة', pending.overdueTasks, 'team_follow_up', ClipboardCheck],
                ['بريزنتيشن النهارده', pending.presentationsToday, 'presentation_booking', Presentation],
              ].map(([label, n, tab, Icon]) => {
                const I = Icon as typeof Star;
                return (
                  <button
                    key={String(label)}
                    type="button"
                    onClick={() => props.onNavigate(String(tab))}
                    className={`rounded-xl border px-2.5 py-2 text-right cursor-pointer transition-colors ${
                      Number(n) > 0
                        ? 'border-rose-200 dark:border-rose-900 bg-rose-50/70 dark:bg-rose-950/20 hover:border-rose-400'
                        : 'border-slate-200 dark:border-slate-700 hover:border-slate-400'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-bold text-slate-600 dark:text-slate-300">{String(label)}</span>
                      <I className="w-3.5 h-3.5 text-slate-400" />
                    </div>
                    <div className={`text-lg font-black font-mono-tabular ${Number(n) > 0 ? 'text-rose-600 dark:text-rose-400' : 'text-slate-400'}`}>{Number(n)}</div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
