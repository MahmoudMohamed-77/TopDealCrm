import { useEffect, useMemo, useState } from 'react';
import {
  Archive,
  ArrowLeftRight,
  BarChart3,
  BookOpen,
  Building2,
  Calendar,
  Car,
  CheckCircle2,
  ClipboardCheck,
  ExternalLink,
  FileSpreadsheet,
  Flame,
  Lock,
  Plus,
  RefreshCw,
  Save,
  Search,
  Settings2,
  Sparkles,
  Users,
  X,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  TOP_DEAL_PREFIX_LEGEND,
  toGoogleFormEditUrl,
  toGoogleFormViewUrl,
} from '../data/topdealDefaults';
import type { LeadWithDocId } from '../services/firestoreData';
import type { SheetClientRow } from '../services/teamSheetsSync';
import { isLoginEmailForSalesEmail } from '../data/repReportSheets';
import {
  canAddSalesLeadsToReport,
  canViewSalesReport,
  EL_SHOROUK_DISTRICTS,
  TEAM_LABELS_AR,
  type BuyerRequestPayload,
  type CreateSalesInspectionPayload,
  type DemoUserProfile,
  type LeadStatus,
  type PropertyUnit,
  type SalesInspectionEntry,
  type SalesInspectionStatus,
  type SalesReportFixedConfig,
  type TeamId,
  type TeamInspectionRecord,
  type TeamPerformanceRepRow,
  type TransportMode,
} from '../types';
import { formatEgp } from '../utils/format';
import { MAIN_REPORT_OPTIONS, MainReportSheetGrid } from './MainReportSheetGrid';
import { RepSheetMirror } from './RepSheetMirror';
import { matchesAnyField } from '../utils/searchNormalize';
import { computeNextSalesSequence, computeTopDealCodePreview } from '../utils/topdealCodePreview';

const LEADER_REPORT_EMAILS = ['abdo@topdeal.investments', 'farah@topdeal.investments'];

interface SalesReportsTabProps {
  currentUser: DemoUserProfile;
  teamUsers: DemoUserProfile[];
  reportConfigs: SalesReportFixedConfig[];
  inspections: SalesInspectionEntry[];
  teamInspections?: TeamInspectionRecord[];
  /** One record per lead-tab row (date + rep) for exact daily / monthly client counts. */
  clientRows?: SheetClientRow[];
  leads: LeadWithDocId[];
  units: PropertyUnit[];
  repPerformanceRows: TeamPerformanceRepRow[];
  lastSyncedAt?: string;
  onCreateInspection: (payload: CreateSalesInspectionPayload) => Promise<void>;
  onUpdateInspectionStatus: (
    inspectionId: string,
    status: SalesInspectionStatus
  ) => Promise<void>;
  onAddLeadForSales: (
    payload: BuyerRequestPayload & {
      assigned_sales_email?: string;
      assigned_sales_name?: string;
      team_id?: TeamId;
    }
  ) => Promise<void>;
  onUpdateLeadStatus: (leadId: number, status: LeadStatus) => Promise<void>;
  onReassignLead: (
    leadId: number,
    targetUser: { email: string; display_name: string; team_id: TeamId }
  ) => Promise<void>;
  onSaveFixedReportConfig?: (config: SalesReportFixedConfig) => Promise<void>;
  onToast: (message: string, tone?: 'success' | 'info' | 'error') => void;
}

type WorkbookTabKey =
  | 'inspections'
  | 'sales_guide'
  | 'sales_lead'
  | 'main_report'
  | 'main_leads'
  | 'face_swap'
  | 'analysis'
  | 'archived';

const WORKBOOK_TABS: Array<{ key: WorkbookTabKey; label: string }> = [
  { key: 'inspections', label: 'معاينات' },
  { key: 'sales_guide', label: 'دليل السيلز' },
  { key: 'sales_lead', label: 'Sales Lead' },
  { key: 'main_report', label: 'Main Report' },
  { key: 'main_leads', label: 'Main Leads' },
  { key: 'face_swap', label: 'تغيير وش' },
  { key: 'analysis', label: 'Analysis' },
  { key: 'archived', label: 'Archived' },
];

const TRANSPORT_OPTIONS: TransportMode[] = [
  'العميل',
  'اوبر',
  'مره مع العميل ومره مع الاوبر',
];

const INSPECTION_STATUS_LABELS: Record<SalesInspectionStatus, { label: string; cls: string }> = {
  CONFIRMED: {
    label: 'معاينة مؤكدة',
    cls: 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300',
  },
  PENDING_REVIEW: {
    label: 'قيد المراجعة',
    cls: 'border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300',
  },
  COMPLETED: {
    label: 'مكتملة',
    cls: 'border-sky-500/30 bg-sky-500/10 text-sky-700 dark:text-sky-300',
  },
};

function normalizeMatch(v: string): string {
  return (v || '')
    .trim()
    .toLowerCase()
    .replace(/[أإآ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/\s+/g, ' ');
}

function getCairoTodayKey(): string {
  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Africa/Cairo',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(new Date());
    const y = parts.find((p) => p.type === 'year')?.value ?? '2026';
    const m = parts.find((p) => p.type === 'month')?.value ?? '12';
    const d = parts.find((p) => p.type === 'day')?.value ?? '16';
    return `${y}-${m}-${d}`;
  } catch {
    return '2026-12-16';
  }
}

export function SalesReportsTab({
  currentUser,
  teamUsers,
  reportConfigs,
  inspections,
  teamInspections = [],
  clientRows = [],
  leads,
  units,
  repPerformanceRows,
  lastSyncedAt,
  onCreateInspection,
  onUpdateInspectionStatus,
  onAddLeadForSales,
  onUpdateLeadStatus,
  onReassignLead,
  onSaveFixedReportConfig,
  onToast,
}: SalesReportsTabProps) {
  const isAdminOrCeo = currentUser.role === 'CEO' || currentUser.role === 'ADMIN';
  const isManagerOrLeader =
    isAdminOrCeo ||
    currentUser.org_role === 'SALES_MANAGER' ||
    currentUser.org_role === 'TEAM_LEADER';

  const visibleConfigs = useMemo(() => {
    const allowed = reportConfigs.filter((cfg) =>
      canViewSalesReport(currentUser, cfg.sales_email, cfg.team_id)
    );
    // A team leader is a sales rep here: only his own report (his team is followed from the team page).
    if (currentUser.org_role === 'TEAM_LEADER' && currentUser.role !== 'CEO' && currentUser.role !== 'ADMIN') {
      const own = allowed.filter((cfg) => isLoginEmailForSalesEmail(currentUser.email, cfg.sales_email));
      if (own.length) return own;
    }
    // No fallback to someone else's report (it used to show the first rep, Abdo Taha).
    return allowed;
  }, [reportConfigs, currentUser]);

  const [selectedRepKey, setSelectedRepKey] = useState<string>(() => {
    const self = visibleConfigs.find((c) =>
      isLoginEmailForSalesEmail(currentUser.email, c.sales_email)
    );
    return self?.rep_key || visibleConfigs[0]?.rep_key || '';
  });
  const [activeSheetTab, setActiveSheetTab] = useState<WorkbookTabKey>('inspections');
  // The report is the rep's own sheet, mirrored (same tabs / columns / dropdowns / archive).
  // Falls back to the app-built tabs only when that sheet cannot be opened (not shared, signed out).
  const [mirrorUnavailable, setMirrorUnavailable] = useState<Record<string, string>>({});
  const [searchQuery, setSearchQuery] = useState('');

  useEffect(() => {
    if (!visibleConfigs.some((c) => c.rep_key === selectedRepKey)) {
      const self = visibleConfigs.find((c) =>
        isLoginEmailForSalesEmail(currentUser.email, c.sales_email)
      );
      setSelectedRepKey(self?.rep_key || visibleConfigs[0]?.rep_key || '');
    }
  }, [visibleConfigs, selectedRepKey, currentUser.email]);

  const activeRep = useMemo(
    () => visibleConfigs.find((c) => c.rep_key === selectedRepKey) || visibleConfigs[0],
    [visibleConfigs, selectedRepKey]
  );

  // Team leaders (Abdo / Farah) have two views: the whole team, or their own report only.
  const isLeaderReport = Boolean(
    activeRep && LEADER_REPORT_EMAILS.includes(activeRep.sales_email.toLowerCase())
  );
  const [reportScope, setReportScope] = useState<'team' | 'self'>('team');
  const teamScope = isLeaderReport && reportScope === 'team';
  /** Reports counted in this view: the leader's whole team, or just the selected report. */
  const scopeConfigs = useMemo<SalesReportFixedConfig[]>(() => {
    if (!activeRep) return [];
    if (!teamScope) return [activeRep];
    const team = reportConfigs.filter((c) => c.team_id === activeRep.team_id);
    return team.length ? team : [activeRep];
  }, [activeRep, teamScope, reportConfigs]);
  const scopeEmails = useMemo(
    () => new Set(scopeConfigs.map((c) => c.sales_email.toLowerCase())),
    [scopeConfigs]
  );
  const scopeNames = useMemo(
    () => new Set(scopeConfigs.map((c) => normalizeMatch(c.sales_name)).filter(Boolean)),
    [scopeConfigs]
  );

  const canAddLeadHere = useMemo(
    () =>
      activeRep
        ? canAddSalesLeadsToReport(currentUser, activeRep.sales_email, activeRep.team_id)
        : false,
    [currentUser, activeRep]
  );

  // In-app "معايناتك مقوية جيبك" form modal
  const [inspectionModalOpen, setInspectionModalOpen] = useState(false);
  const [inspPhone, setInspPhone] = useState('');
  const [inspUnitDetails, setInspUnitDetails] = useState('');
  const [inspTransport, setInspTransport] = useState<TransportMode>('اوبر');
  const [inspPaidAmount, setInspPaidAmount] = useState('0');
  const [inspDateKey, setInspDateKey] = useState(() => getCairoTodayKey());
  const [inspNotes, setInspNotes] = useState('');
  const [submittingInsp, setSubmittingInsp] = useState(false);

  // Per-sales quick add lead modal
  const [addLeadModalOpen, setAddLeadModalOpen] = useState(false);
  const [newLeadName, setNewLeadName] = useState('');
  const [newLeadPhone, setNewLeadPhone] = useState('');
  const [newLeadDistrict, setNewLeadDistrict] = useState<string>(EL_SHOROUK_DISTRICTS[0]);
  const [newLeadBudget, setNewLeadBudget] = useState('5500000');
  const [newLeadNotes, setNewLeadNotes] = useState('');
  // Main Report: sheet-style inline "+" row
  const EMPTY_MR_ROW = { name: '', phone: '', district: '', finishing: '', request_type: '', floor: '', budget: '', notes: '' };
  const [mrRow, setMrRow] = useState<typeof EMPTY_MR_ROW | null>(null);
  const [mrSaving, setMrSaving] = useState(false);
  const [mrSearch, setMrSearch] = useState('');
  const [mrRefresh, setMrRefresh] = useState(0);
  const [submittingLead, setSubmittingLead] = useState(false);

  // Admin-only fixed URL binder modal
  const [configModalOpen, setConfigModalOpen] = useState(false);
  const [editFormUrl, setEditFormUrl] = useState('');
  const [editSheetUrl, setEditSheetUrl] = useState('');
  const [savingConfig, setSavingConfig] = useState(false);

  // Face swap (تغيير وش) modal/selector
  const [swapLeadId, setSwapLeadId] = useState<number | null>(null);
  const [swapTargetEmail, setSwapTargetEmail] = useState('');
  const [swapping, setSwapping] = useState(false);

  const repInspections = useMemo(() => {
    if (!activeRep) return [];
    return inspections.filter((item) => {
      if (scopeEmails.has(item.sales_email.toLowerCase())) return true;
      return scopeNames.has(normalizeMatch(item.sales_name));
    });
  }, [inspections, activeRep, scopeEmails, scopeNames]);

  const repTeamInspections = useMemo(() => {
    if (!activeRep) return [];
    const targetEmail = activeRep.sales_email.toLowerCase();
    const targetNameNorm = normalizeMatch(activeRep.sales_name);
    // Arabic part of the display name, e.g. "جنى أحمد (Jana Ahmed)" → "جني احمد"
    const targetArNorm = normalizeMatch(activeRep.display_name_ar.split('(')[0] || '');
    return teamInspections.filter((item) => {
      if (item.source === 'crm') return false;
      if (teamScope && activeRep.team_id === item.team_id) return true;
      if (item.sales_email) return item.sales_email.toLowerCase() === targetEmail;
      const sn = normalizeMatch(item.sales_name);
      // Never match an empty name (it used to be counted for every rep).
      return sn !== '' && (sn === targetNameNorm || sn === targetArNorm);
    });
  }, [teamInspections, activeRep, teamScope]);

  const combinedRepInspections = useMemo<
    Array<{
      id: string;
      date_key: string;
      client_phone: string;
      unit_code_or_details: string;
      transport_mode: string;
      paid_amount_egp: number;
      status: SalesInspectionStatus;
      statusLabel?: string;
      notes: string;
      isEditable: boolean;
    }>
  >(() => {
    const appRows = repInspections.map((item) => ({
      id: item.id,
      date_key: item.date_key,
      client_phone: item.client_phone,
      unit_code_or_details: item.unit_code_or_details,
      transport_mode: item.transport_mode,
      paid_amount_egp: item.paid_amount_egp,
      status: item.status,
      notes: item.notes,
      isEditable: true,
    }));
    // Same client + same day = the CRM entry and its copy in the sheet → show once.
    const visitKey = (phone: string | undefined, date: string) =>
      `${(phone || '').replace(/\D/g, '').slice(-9)}|${date}`;
    const seenVisits = new Set(
      appRows.filter((r) => r.client_phone.replace(/\D/g, '')).map((r) => visitKey(r.client_phone, r.date_key))
    );
    const sheetRows = repTeamInspections
      .filter((t) => {
        const phone = (t.client_phone || '').replace(/\D/g, '');
        return !phone || !seenVisits.has(visitKey(t.client_phone, t.date_key));
      })
      .map((t) => ({
        id: `sheet_${t.id}`,
        date_key: t.date_key,
        client_phone: t.client_phone || '—',
        unit_code_or_details: [t.unit_code, t.district, t.client_name].filter(Boolean).join(' — '),
        transport_mode: t.source === 'abdo_sheet' ? 'شيت عبده' : 'شيت فرح',
        paid_amount_egp: 0,
        status: 'COMPLETED' as SalesInspectionStatus,
        statusLabel: t.status || 'معاينة من الشيت',
        notes: t.notes,
        isEditable: false,
      }));
    return [...appRows, ...sheetRows];
  }, [repInspections, repTeamInspections]);

  const repLeads = useMemo(() => {
    if (!activeRep) return [];
    return leads.filter((l) => {
      if (l.assigned_sales_email && scopeEmails.has(l.assigned_sales_email.toLowerCase())) return true;
      const ln = normalizeMatch(l.assigned_sales_name);
      if (!ln) return false;
      for (const n of scopeNames) if (ln === n || ln.includes(n)) return true;
      return false;
    });
  }, [leads, activeRep, scopeEmails, scopeNames]);

  const activeRepLeads = useMemo(
    () =>
      repLeads.filter(
        (l) => l.status !== 'تم البيع' && l.status !== 'غير مهتم' && l.status !== 'ميزانية قليلة'
      ),
    [repLeads]
  );

  const archivedRepLeads = useMemo(
    () =>
      repLeads.filter(
        (l) => l.status === 'تم البيع' || l.status === 'غير مهتم' || l.status === 'ميزانية قليلة'
      ),
    [repLeads]
  );

  const permittedMainLeads = useMemo(
    () =>
      leads.filter((l) =>
        canViewSalesReport(
          currentUser,
          l.assigned_sales_email || '',
          l.team_id || 'independent'
        )
      ),
    [leads, currentUser]
  );

  const repUnits = useMemo(() => {
    if (!activeRep) return [];
    return units.filter((u) => {
      const m = (u.code || '').trim().match(/(\d+)$/);
      if (!m) return false;
      const raw = Number.parseInt(m[1], 10);
      const seq = raw >= 100000 ? raw % 100000 : raw;
      return scopeConfigs.some((c) => seq >= c.range_start && seq <= c.range_end);
    });
  }, [units, activeRep, scopeConfigs]);

  const nextCodeForRep = useMemo(() => {
    if (!activeRep) return { code: 'KF300830', seq: 830 };
    const seq = computeNextSalesSequence(
      {
        range_start: activeRep.range_start,
        range_end: activeRep.range_end,
        used_slots: repUnits.length,
      },
      units
    );
    const preview = computeTopDealCodePreview({
      locationCategory: 'كمبوند',
      unitType: 'شقة سكنية',
      finishing: 'متشطب',
      orientation: 'أمامي',
      sequenceNumber: seq,
    });
    return { code: preview.code, seq };
  }, [activeRep, repUnits.length, units]);

  const repMainReportStats = useMemo(() => {
    if (!activeRep) {
      return {
        ads: 0,
        data: 0,
        clients: 0,
        visits: 0,
        hot: 0,
        uberTotal: 0,
        conversionPct: 0,
        sheetPeriod: null as null | { month: number; year: number },
      };
    }
    const perfFor = (cfg: SalesReportFixedConfig) =>
      repPerformanceRows.find((r) => (r.email || '').toLowerCase() === cfg.sales_email.toLowerCase()) ||
      repPerformanceRows.find((r) => normalizeMatch(r.sales_name) === normalizeMatch(cfg.sales_name));
    const leaderPerf = perfFor(activeRep);
    let basePerf = leaderPerf;
    if (teamScope) {
      // Team view = the sum of every team member's own report dashboard.
      const rows = scopeConfigs.map(perfFor).filter((r): r is TeamPerformanceRepRow => Boolean(r));
      basePerf = rows.length
        ? {
            ...(leaderPerf || rows[0]),
            ads: rows.reduce((a, r) => a + (r.ads || 0), 0),
            data: rows.reduce((a, r) => a + (r.data || 0), 0),
            clients: rows.reduce((a, r) => a + (r.clients || 0), 0),
            visits: rows.reduce((a, r) => a + (r.visits || 0), 0),
            hot_count: rows.reduce((a, r) => a + (r.hot_count || 0), 0),
            data_source: rows.every((r) => r.data_source === 'sheet')
              ? 'sheet'
              : (leaderPerf || rows[0]).data_source,
          }
        : undefined;
    }
    // Sheet dashboard numbers are shown exactly as in Google Sheets (no Math.max mixing
    // with a differently-counted record list, which inflated the counts).
    const fromSheet = basePerf?.data_source === 'sheet';
    const fromSeed = !basePerf || basePerf.data_source === 'seed' || !basePerf.data_source;
    const clientsCount = basePerf ? basePerf.clients : repLeads.length;
    const visitsCount = fromSheet
      ? basePerf!.visits
      : fromSeed
        ? Math.max(basePerf?.visits ?? 0, combinedRepInspections.length)
        : combinedRepInspections.length;
    const dataCount = basePerf ? basePerf.data : repUnits.length;
    const hotCount = fromSheet
      ? basePerf!.hot_count
      : Math.max(basePerf?.hot_count ?? 0, repLeads.filter((l) => l.is_hot).length);
    const uberTotal = repInspections.reduce((acc, i) => acc + (i.paid_amount_egp || 0), 0);
    const conversionPct =
      clientsCount > 0 ? Math.min(100, Math.round((visitsCount / clientsCount) * 100)) : 0;

    return {
      ads: basePerf?.ads ?? 0,
      data: dataCount,
      clients: clientsCount,
      visits: visitsCount,
      hot: hotCount,
      uberTotal,
      conversionPct,
      sheetPeriod:
        fromSheet && basePerf?.sheet_month && basePerf?.sheet_year
          ? { month: basePerf.sheet_month, year: basePerf.sheet_year }
          : null,
    };
  }, [activeRep, teamScope, scopeConfigs, repPerformanceRows, repLeads, repInspections, combinedRepInspections.length, repUnits.length]);

  // ── Period filter: sheet month (exact Dashboard numbers) / monthly / daily / all time ──
  const todayKey = getCairoTodayKey();
  const [periodMode, setPeriodMode] = useState<'sheet' | 'month' | 'day' | 'all'>('sheet');
  const [periodMonth, setPeriodMonth] = useState(() => Number(todayKey.slice(5, 7)));
  const [periodYear, setPeriodYear] = useState(() => Number(todayKey.slice(0, 4)));
  const [periodDay, setPeriodDay] = useState(todayKey);

  const sheetPeriodKey = repMainReportStats.sheetPeriod
    ? `${repMainReportStats.sheetPeriod.year}-${String(repMainReportStats.sheetPeriod.month).padStart(2, '0')}`
    : '';
  // Date prefix every record is matched against ('' = all time)
  const periodPrefix =
    periodMode === 'all'
      ? ''
      : periodMode === 'day'
        ? periodDay
        : periodMode === 'month'
          ? `${periodYear}-${String(periodMonth).padStart(2, '0')}`
          : sheetPeriodKey || todayKey.slice(0, 7);
  const periodLabel =
    periodMode === 'all'
      ? 'كل الفترة'
      : periodMode === 'day'
        ? `يوم ${periodDay}`
        : `شهر ${Number(periodPrefix.slice(5, 7))}/${periodPrefix.slice(0, 4)}`;
  // Ads & data only exist in the sheet Dashboard (from Master Data Center) for its selected month.
  const usesSheetDashboard = Boolean(sheetPeriodKey) && periodPrefix === sheetPeriodKey;

  const visibleRepInspections = useMemo(() => {
    const sorted = [...combinedRepInspections].sort((a, b) => b.date_key.localeCompare(a.date_key));
    return periodPrefix ? sorted.filter((i) => i.date_key.startsWith(periodPrefix)) : sorted;
  }, [combinedRepInspections, periodPrefix]);

  const repClientRows = useMemo(() => {
    if (!activeRep) return [];
    const email = activeRep.sales_email.toLowerCase();
    return clientRows.filter((c) =>
      teamScope ? c.team_id === activeRep.team_id : (c.sales_email || '').toLowerCase() === email
    );
  }, [clientRows, activeRep, teamScope]);

  const periodStats = useMemo(() => {
    const clients = periodPrefix
      ? repClientRows.filter((c) => c.date_key.startsWith(periodPrefix)).length
      : repClientRows.length;
    const visits = visibleRepInspections.length;
    const uberTotal = repInspections
      .filter((i) => !periodPrefix || i.date_key.startsWith(periodPrefix))
      .reduce((acc, i) => acc + (i.paid_amount_egp || 0), 0);
    if (usesSheetDashboard) {
      // Exact numbers from the sheet's Dashboard for its selected month.
      return { ...repMainReportStats, uberTotal, adsAvailable: true };
    }
    return {
      ...repMainReportStats,
      clients: clientRows.length > 0 ? clients : repMainReportStats.clients,
      visits,
      uberTotal,
      conversionPct: clients > 0 ? Math.min(100, Math.round((visits / clients) * 100)) : 0,
      adsAvailable: false,
    };
  }, [
    periodPrefix,
    repClientRows,
    visibleRepInspections.length,
    repInspections,
    usesSheetDashboard,
    repMainReportStats,
    clientRows.length,
  ]);

  const allRepsMainReportRows = useMemo(() => {
    return visibleConfigs.map((cfg) => {
      const cfgEmail = cfg.sales_email.toLowerCase();
      const cfgNorm = normalizeMatch(cfg.sales_name);
      const perf =
        repPerformanceRows.find((r) => r.email?.toLowerCase() === cfgEmail) ||
        repPerformanceRows.find((r) => normalizeMatch(r.sales_name) === cfgNorm);
      const rLeads = leads.filter(
        (l) =>
          l.assigned_sales_email?.toLowerCase() === cfgEmail ||
          normalizeMatch(l.assigned_sales_name) === cfgNorm
      );
      const rInsp = inspections.filter(
        (i) =>
          i.sales_email.toLowerCase() === cfgEmail || normalizeMatch(i.sales_name) === cfgNorm
      );
      const uber = rInsp.reduce((s, i) => s + (i.paid_amount_egp || 0), 0);
      const live = perf && perf.data_source && perf.data_source !== 'seed';
      const clients = live ? perf!.clients : Math.max(perf?.clients ?? 0, rLeads.length);
      const visits = live ? perf!.visits : Math.max(perf?.visits ?? 0, rInsp.length);
      return {
        rep_key: cfg.rep_key,
        sales_name: cfg.display_name_ar,
        team_id: cfg.team_id,
        ads: perf?.ads ?? 0,
        data: perf?.data ?? 0,
        clients,
        visits,
        uber,
        hot: perf?.data_source === 'sheet' ? perf.hot_count : rLeads.filter((l) => l.is_hot).length,
      };
    });
  }, [visibleConfigs, repPerformanceRows, leads, inspections]);

  const handleOpenConfigModal = () => {
    if (!activeRep) return;
    setEditFormUrl(activeRep.inspection_form_url);
    setEditSheetUrl(activeRep.report_sheet_url);
    setConfigModalOpen(true);
  };

  const handleSaveConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeRep || !onSaveFixedReportConfig) return;
    setSavingConfig(true);
    try {
      await onSaveFixedReportConfig({
        ...activeRep,
        inspection_form_url: editFormUrl.trim(),
        report_sheet_url: editSheetUrl.trim(),
        updated_at: new Date().toISOString(),
      });
      setConfigModalOpen(false);
    } finally {
      setSavingConfig(false);
    }
  };

  const handleCreateInspectionSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeRep) return;
    setSubmittingInsp(true);
    try {
      await onCreateInspection({
        sales_email: activeRep.sales_email,
        sales_name: activeRep.display_name_ar,
        team_id: activeRep.team_id,
        client_phone: inspPhone.trim(),
        unit_code_or_details: inspUnitDetails.trim(),
        transport_mode: inspTransport,
        paid_amount_egp: inspTransport === 'العميل' ? 0 : Math.max(0, Number(inspPaidAmount) || 0),
        date_key: inspDateKey || getCairoTodayKey(),
        notes: inspNotes.trim(),
      });
      setInspPhone('');
      setInspUnitDetails('');
      setInspPaidAmount('0');
      setInspNotes('');
      setInspectionModalOpen(false);
    } finally {
      setSubmittingInsp(false);
    }
  };

  const handleCreateLeadSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeRep) return;
    setSubmittingLead(true);
    try {
      await onAddLeadForSales({
        client_name: newLeadName.trim(),
        client_phone: newLeadPhone.trim(),
        interest_district: newLeadDistrict,
        budget_egp: Number(newLeadBudget) || 0,
        notes: newLeadNotes.trim(),
        assigned_sales_email: activeRep.sales_email,
        assigned_sales_name: activeRep.sales_name,
        team_id: activeRep.team_id,
      });
      setNewLeadName('');
      setNewLeadPhone('');
      setNewLeadNotes('');
      setAddLeadModalOpen(false);
    } finally {
      setSubmittingLead(false);
    }
  };

  const handleMainReportRowSave = async () => {
    if (!activeRep || !mrRow) return;
    if (!mrRow.name.trim() || !mrRow.phone.trim()) {
      onToast('اكتب اسم العميل ورقم التواصل على الأقل.', 'error');
      return;
    }
    setMrSaving(true);
    try {
      await onAddLeadForSales({
        client_name: mrRow.name.trim(),
        client_phone: mrRow.phone.trim(),
        interest_district: mrRow.district.trim(),
        budget_egp: Number(String(mrRow.budget).replace(/[^\d.]/g, '')) || 0,
        notes: mrRow.notes.trim(),
        finishing: mrRow.finishing.trim(),
        request_type: mrRow.request_type.trim(),
        floor: mrRow.floor.trim(),
        assigned_sales_email: activeRep.sales_email,
        assigned_sales_name: activeRep.sales_name,
        team_id: activeRep.team_id,
      });
      setMrRow({ ...EMPTY_MR_ROW }); // keep the row open for the next entry, like a sheet
      setMrRefresh((n) => n + 1); // reload the sheet grid so the new row shows
    } finally {
      setMrSaving(false);
    }
  };

  const handleFaceSwapSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!swapLeadId || !swapTargetEmail) return;
    const targetCfg = reportConfigs.find(
      (c) => c.sales_email.toLowerCase() === swapTargetEmail.toLowerCase()
    );
    const targetMember = teamUsers.find(
      (u) => u.email.toLowerCase() === swapTargetEmail.toLowerCase()
    );
    const resolvedName = targetMember?.display_name || targetCfg?.sales_name;
    const resolvedTeam = targetMember?.team_id || targetCfg?.team_id || 'independent';
    if (!resolvedName) return;

    setSwapping(true);
    try {
      await onReassignLead(swapLeadId, {
        email: swapTargetEmail.toLowerCase(),
        display_name: resolvedName,
        team_id: resolvedTeam,
      });
      setSwapLeadId(null);
      setSwapTargetEmail('');
    } finally {
      setSwapping(false);
    }
  };

  if (!activeRep) {
    return (
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] p-8 text-center text-sm text-slate-500">
        لا يوجد ريبورت مرتبط بحسابك ({currentUser.email}). اطلب من الأدمن ربط حسابك بالريبورت
        الخاص بك من صفحة المستخدمين والصلاحيات.
      </div>
    );
  }

  const useMirror = !mirrorUnavailable[activeRep.rep_key];
  const formViewUrl = toGoogleFormViewUrl(activeRep.inspection_form_url);
  const formEditUrl = toGoogleFormEditUrl(activeRep.inspection_form_url);

  return (
    <div className="space-y-4">
      {/* Top Fixed Report Selector + Sync Indicator */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] p-4 sm:p-5 space-y-4 shadow-sm">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <FileSpreadsheet className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />
              <h1 className="text-base sm:text-lg font-black text-slate-900 dark:text-white">
                تقارير السيلز الثابتة والمعاينات
              </h1>
              <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-700 dark:text-emerald-300 bg-emerald-500/10 border border-emerald-500/25 px-2.5 py-0.5 rounded-md">
                <Lock className="w-3 h-3" />
                <span>تقارير ثابتة · مزامنة لحظية</span>
              </span>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              كل تغيير في المعاينات أو الليدز أو تغيير الوش يسمع فوراً في Main Report وباقي تقارير المنظومة
              {lastSyncedAt ? ` · آخر مزامنة: ${lastSyncedAt.slice(11, 16)}` : ''}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {visibleConfigs.length > 1 && (
              <select
                aria-label="اختر السيلز"
                value={activeRep.rep_key}
                onChange={(e) => setSelectedRepKey(e.target.value)}
                className="min-h-[44px] px-3 py-2 text-xs sm:text-sm font-extrabold rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#1E293B] text-slate-900 dark:text-white focus:outline-none focus:border-[#D4AF37]"
              >
                {visibleConfigs.map((cfg) => (
                  <option key={cfg.rep_key} value={cfg.rep_key}>
                    {cfg.display_name_ar} — ({cfg.range_start}–{cfg.range_end})
                  </option>
                ))}
              </select>
            )}

            <button
              type="button"
              onClick={() => setInspectionModalOpen(true)}
              className="min-h-[44px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold inline-flex items-center gap-2 shadow-sm cursor-pointer"
            >
              <ClipboardCheck className="w-4 h-4" />
              <span>تسجيل معاينة (معايناتك مقوية جيبك)</span>
            </button>

            {canAddLeadHere && (
              <button
                type="button"
                onClick={() => setAddLeadModalOpen(true)}
                className="min-h-[44px] px-4 rounded-xl bg-[#D4AF37] hover:bg-[#c5a02e] text-[#0F172A] text-xs font-extrabold inline-flex items-center gap-2 shadow-sm cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>إضافة ليد لـ {activeRep.sales_name}</span>
              </button>
            )}
          </div>
        </div>

        {/* Quick Rep Chips for Fast Switching when permitted */}
        {visibleConfigs.length > 1 && (
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
            {visibleConfigs.map((cfg) => {
              const active = cfg.rep_key === activeRep.rep_key;
              return (
                <button
                  key={cfg.rep_key}
                  type="button"
                  onClick={() => setSelectedRepKey(cfg.rep_key)}
                  className={`shrink-0 min-h-[36px] px-3 rounded-lg border text-xs font-bold transition-colors cursor-pointer ${
                    active
                      ? 'border-emerald-600 bg-emerald-600 text-white'
                      : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#1E293B]/60 text-slate-700 dark:text-slate-200 hover:border-emerald-500'
                  }`}
                >
                  {cfg.sales_name}
                </button>
              );
            })}
          </div>
        )}

        {/* Team leader: whole team vs. the leader's own report */}
        {isLeaderReport && (
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400">عرض:</span>
            {(
              [
                ['team', `${activeRep.sales_name} تيم (أرقام الفريق)`],
                ['self', `${activeRep.sales_name} لوحده (تقريره كسيلز)`],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setReportScope(key)}
                className={`min-h-[36px] px-3 rounded-lg border text-xs font-bold transition-colors cursor-pointer ${
                  reportScope === key
                    ? 'border-[#D4AF37] bg-[#D4AF37]/15 text-[#7a5f10] dark:text-[#D4AF37]'
                    : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-[#1E293B]/60 text-slate-600 dark:text-slate-300 hover:border-[#D4AF37]'
                }`}
              >
                {label}
              </button>
            ))}
            {teamScope && (
              <span className="text-[11px] text-slate-500 dark:text-slate-400">
                {scopeConfigs.map((c) => c.sales_name).join(' · ')}
              </span>
            )}
          </div>
        )}

        {/* Fixed Google Form & Report Sheet Strip */}
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-[#1E293B]/50 p-3.5 flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2 text-xs font-extrabold text-slate-900 dark:text-white">
              <span>{activeRep.display_name_ar}</span>
              <span className="text-slate-400">·</span>
              <span className="text-emerald-700 dark:text-emerald-400">
                {TEAM_LABELS_AR[activeRep.team_id]}
              </span>
              <span className="text-slate-400">·</span>
              <span className="font-mono-tabular text-[#9c7d1d] dark:text-[#D4AF37]">
                نطاق {activeRep.range_start}–{activeRep.range_end}
              </span>
            </div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400">
              {canAddLeadHere
                ? 'صلاحية الإضافة مفعّلة: يمكنك إضافة ليدز ومعاينات وتسميعها في هذا التقرير.'
                : 'التقرير ثابت (للمعاينات والمتابعة) — إضافة الليدز متاحة فقط لمن لديه صلاحية من الأدمن.'}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {formViewUrl ? (
              <a
                href={formViewUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="min-h-[40px] px-3.5 rounded-xl border border-violet-500/35 bg-violet-500/10 text-violet-700 dark:text-violet-300 text-xs font-extrabold inline-flex items-center gap-1.5 hover:bg-violet-500/20"
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>فتح Google Form معاينات</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            ) : (
              <span className="min-h-[40px] px-3 rounded-xl border border-dashed border-slate-300 dark:border-slate-700 text-[11px] font-semibold text-slate-500 inline-flex items-center">
                لم يُربط رابط Google Form المعاينات بعد
              </span>
            )}

            {isAdminOrCeo && formEditUrl && (
              <a
                href={formEditUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="min-h-[40px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-bold text-slate-700 dark:text-slate-200 hover:border-[#D4AF37] inline-flex items-center gap-1.5"
              >
                <span>تعديل الفورم</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            )}

            {activeRep.report_sheet_url && (
              <a
                href={activeRep.report_sheet_url}
                target="_blank"
                rel="noopener noreferrer"
                className="min-h-[40px] px-3.5 rounded-xl border border-emerald-500/35 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 text-xs font-extrabold inline-flex items-center gap-1.5 hover:bg-emerald-500/20"
              >
                <FileSpreadsheet className="w-3.5 h-3.5" />
                <span>شيت التقرير</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            )}

            {isAdminOrCeo && onSaveFixedReportConfig && (
              <button
                type="button"
                onClick={handleOpenConfigModal}
                className="min-h-[40px] px-3 rounded-xl border border-[#D4AF37]/40 bg-[#D4AF37]/10 text-[#9c7d1d] dark:text-[#D4AF37] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Settings2 className="w-3.5 h-3.5" />
                <span>ضبط الروابط الثابتة</span>
              </button>
            )}
          </div>
        </div>

        {/* Workbook Sheet Tabs Strip (matching screenshot) */}
        {!useMirror && (
        <div className="flex items-center gap-1 overflow-x-auto border-b border-slate-200 dark:border-slate-800 pb-0.5">
          {WORKBOOK_TABS.map((tab) => {
            const active = activeSheetTab === tab.key;
            return (
              <button
                key={tab.key}
                type="button"
                onClick={() => setActiveSheetTab(tab.key)}
                className={`shrink-0 px-3.5 py-2.5 text-xs font-extrabold border-b-2 transition-colors cursor-pointer whitespace-nowrap ${
                  active
                    ? 'border-rose-600 text-slate-900 dark:text-white bg-slate-100/80 dark:bg-slate-800/70 rounded-t-lg'
                    : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>
        )}
      </div>

      {/* Period filter: شهر الشيت / شهري / يومي / كل الفترة */}
      <div className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] p-2.5">
        <span className="text-[11px] font-extrabold text-slate-500 px-1">الفترة:</span>
        {(
          [
            ['sheet', sheetPeriodKey ? `شهر الشيت (${Number(sheetPeriodKey.slice(5, 7))}/${sheetPeriodKey.slice(0, 4)})` : 'الشهر الحالي'],
            ['month', 'شهري'],
            ['day', 'يومي'],
            ['all', 'كل الفترة'],
          ] as const
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => setPeriodMode(key)}
            className={`min-h-[34px] px-3 rounded-lg text-xs font-extrabold border cursor-pointer transition-colors ${
              periodMode === key
                ? 'bg-slate-900 text-white border-slate-900 dark:bg-[#D4AF37] dark:text-slate-900 dark:border-[#D4AF37]'
                : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
            }`}
          >
            {label}
          </button>
        ))}
        {periodMode === 'month' && (
          <div className="flex items-center gap-1.5">
            <select
              value={periodMonth}
              onChange={(e) => setPeriodMonth(Number(e.target.value))}
              aria-label="الشهر"
              className="min-h-[34px] rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#1E293B] px-2 text-xs font-bold"
            >
              {Array.from({ length: 12 }, (_, i) => i + 1).map((m) => (
                <option key={m} value={m}>
                  شهر {m}
                </option>
              ))}
            </select>
            <select
              value={periodYear}
              onChange={(e) => setPeriodYear(Number(e.target.value))}
              aria-label="السنة"
              className="min-h-[34px] rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#1E293B] px-2 text-xs font-bold font-mono-tabular"
            >
              {[2025, 2026, 2027].map((y) => (
                <option key={y} value={y}>
                  {y}
                </option>
              ))}
            </select>
          </div>
        )}
        {periodMode === 'day' && (
          <div className="flex items-center gap-1.5">
            <input
              type="date"
              value={periodDay}
              onChange={(e) => e.target.value && setPeriodDay(e.target.value)}
              aria-label="اليوم"
              className="min-h-[34px] rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#1E293B] px-2 text-xs font-bold font-mono-tabular"
            />
            <button
              type="button"
              onClick={() => setPeriodDay(todayKey)}
              className="min-h-[34px] px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-bold hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
            >
              النهارده
            </button>
          </div>
        )}
        <span className="ms-auto text-[10px] font-bold text-slate-400">
          {usesSheetDashboard ? `${periodLabel} — أرقام لوحة الشيت` : `${periodLabel} — محسوبة من صفوف الشيت`}
        </span>
      </div>

      {/* Live Synced KPI Strip for Active Rep */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] p-3.5">
          <div className="text-[11px] font-bold text-slate-500">الإعلانات</div>
          <div className="text-xl font-black font-mono-tabular text-slate-900 dark:text-white mt-1">
            {periodStats.adsAvailable ? periodStats.ads : '—'}
          </div>
          {!periodStats.adsAvailable && (
            <div className="text-[10px] font-bold text-slate-400 mt-0.5">متاحة لشهر الشيت فقط</div>
          )}
        </div>
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] p-3.5">
          <div className="text-[11px] font-bold text-slate-500">الداتا والوحدات</div>
          <div className="text-xl font-black font-mono-tabular text-slate-900 dark:text-white mt-1">
            {periodStats.adsAvailable ? periodStats.data : '—'}
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] p-3.5">
          <div className="text-[11px] font-bold text-slate-500">العملاء (Sales Lead)</div>
          <div className="text-xl font-black font-mono-tabular text-slate-900 dark:text-white mt-1">
            {periodStats.clients}
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] p-3.5">
          <div className="text-[11px] font-bold text-slate-500">المعاينات المسجلة</div>
          <div className="text-xl font-black font-mono-tabular text-emerald-600 dark:text-emerald-400 mt-1">
            {periodStats.visits}
          </div>
          <div className="text-[10px] font-bold text-slate-400 mt-0.5">{periodLabel}</div>
        </div>
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] p-3.5">
          <div className="text-[11px] font-bold text-slate-500">مصاريف أوبر المعاينات</div>
          <div className="text-xl font-black font-mono-tabular text-amber-600 dark:text-amber-400 mt-1">
            {periodStats.uberTotal} ج.م
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] p-3.5">
          <div className="text-[11px] font-bold text-slate-500">نسبة المعاينة / العملاء</div>
          <div className="text-xl font-black font-mono-tabular text-sky-600 dark:text-sky-400 mt-1">
            {periodStats.conversionPct}%
          </div>
        </div>
      </div>

      {useMirror ? (
        <RepSheetMirror
          key={activeRep.rep_key}
          salesEmail={activeRep.sales_email}
          salesName={activeRep.sales_name}
          onToast={onToast}
          onUnavailable={(reason) => setMirrorUnavailable((m) => ({ ...m, [activeRep.rep_key]: reason }))}
        />
      ) : (
      <>
      {mirrorUnavailable[activeRep.rep_key] && (
        <div className="rounded-xl border border-amber-300 bg-amber-50 dark:bg-amber-950/30 text-amber-800 dark:text-amber-200 text-xs p-3">
          مقدرتش أفتح شيت {activeRep.sales_name} كمراية ({mirrorUnavailable[activeRep.rep_key]}) — ده العرض القديم من بيانات التطبيق.
        </div>
      )}
      {/* Workbook Tab 1: معاينات */}
      {activeSheetTab === 'inspections' && (
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] overflow-hidden shadow-sm">
          <div className="p-4 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3 bg-violet-50/50 dark:bg-violet-950/10">
            <div>
              <h2 className="text-sm sm:text-base font-black text-slate-900 dark:text-white">
                معايناتك مقوية جيبك — سجل معاينات {activeRep.sales_name}
              </h2>
              <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
                تحسب المعاينة بعد دخول العميل الشقة — يتم التسميع مباشرة في Main Report وتقرير متابعة القادة
              </p>
            </div>
            <button
              type="button"
              onClick={() => setInspectionModalOpen(true)}
              className="min-h-[42px] px-4 rounded-xl bg-violet-700 hover:bg-violet-800 text-white text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>تسجيل معاينة جديدة</span>
            </button>
          </div>

          <div className="px-4 pt-3 text-[11px] font-bold text-slate-500">
            {periodLabel} — {visibleRepInspections.length} معاينة
          </div>
          {visibleRepInspections.length === 0 ? (
            <div className="p-10 text-center text-sm text-slate-500 dark:text-slate-400">
              لا توجد معاينات مسجلة لـ {activeRep.sales_name} حتى الآن. اضغط "تسجيل معاينة جديدة" أو افتح Google Form المعاينات.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-right border-collapse">
                <thead>
                  <tr className="bg-slate-50 dark:bg-[#1E293B] border-b border-slate-200 dark:border-slate-800 text-[11px] font-bold text-slate-500 dark:text-slate-400">
                    <th className="py-3 px-4">التاريخ</th>
                    <th className="py-3 px-4">رقم العميل</th>
                    <th className="py-3 px-4">كود الشقة / تفاصيل الوحدة وتبع مين</th>
                    <th className="py-3 px-4">رايح مع مين</th>
                    <th className="py-3 px-4">دفعت كام</th>
                    <th className="py-3 px-4">الحالة</th>
                    <th className="py-3 px-4">ملاحظات</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70 text-xs">
                  {visibleRepInspections.map((item) => {
                    const st = INSPECTION_STATUS_LABELS[item.status];
                    return (
                      <tr key={item.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30">
                        <td className="py-3 px-4 font-mono-tabular font-bold text-slate-700 dark:text-slate-200 whitespace-nowrap">
                          {item.date_key}
                        </td>
                        <td dir="ltr" className="py-3 px-4 font-mono-tabular font-bold text-slate-900 dark:text-white whitespace-nowrap text-right">
                          {item.client_phone}
                        </td>
                        <td className="py-3 px-4 font-semibold text-slate-800 dark:text-slate-100">
                          {item.unit_code_or_details}
                        </td>
                        <td className="py-3 px-4">
                          <span className="inline-flex items-center gap-1 font-bold text-slate-700 dark:text-slate-200">
                            <Car className="w-3.5 h-3.5 text-violet-600 dark:text-violet-400" />
                            {item.transport_mode}
                          </span>
                        </td>
                        <td className="py-3 px-4 font-mono-tabular font-bold text-amber-700 dark:text-amber-300 whitespace-nowrap">
                          {item.paid_amount_egp > 0 ? `${item.paid_amount_egp} ج.م` : '0 ج.م'}
                        </td>
                        <td className="py-3 px-4">
                          {item.isEditable && isManagerOrLeader ? (
                            <select
                              value={item.status}
                              onChange={(e) =>
                                onUpdateInspectionStatus(
                                  item.id,
                                  e.target.value as SalesInspectionStatus
                                )
                              }
                              className="min-h-[34px] px-2 py-1 text-[11px] font-bold rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#1E293B]"
                            >
                              <option value="CONFIRMED">معاينة مؤكدة</option>
                              <option value="PENDING_REVIEW">قيد المراجعة</option>
                              <option value="COMPLETED">مكتملة</option>
                            </select>
                          ) : (
                            <span className={`inline-block px-2 py-1 rounded-md border text-[11px] font-bold ${st.cls}`}>
                              {item.statusLabel || st.label}
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-4 text-slate-600 dark:text-slate-300 max-w-xs">
                          {item.notes || '—'}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Workbook Tab 2: دليل السيلز */}
      {activeSheetTab === 'sales_guide' && (
        <div className="space-y-4">
          <div className="rounded-2xl border border-[#D4AF37]/40 bg-[#D4AF37]/10 p-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="text-xs font-bold text-[#9c7d1d] dark:text-[#D4AF37]">
                دليل السيلز الثابت — {activeRep.display_name_ar}
              </div>
              <div className="text-lg font-black text-slate-900 dark:text-white mt-0.5">
                النطاق المخصص: <span className="font-mono-tabular">{activeRep.range_start} – {activeRep.range_end}</span> · الكود الجاي:{' '}
                <span dir="ltr" className="font-mono-tabular text-emerald-700 dark:text-emerald-400">
                  {nextCodeForRep.code}
                </span>
              </div>
            </div>
            <BookOpen className="w-6 h-6 text-[#D4AF37]" />
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] p-4 space-y-2.5">
              <h3 className="text-sm font-black text-slate-900 dark:text-white">
                مفاتيح أكواد توب ديل
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {TOP_DEAL_PREFIX_LEGEND.map((item) => (
                  <div
                    key={item.letter}
                    className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#1E293B]/60 p-2.5"
                  >
                    <div className="flex items-center gap-2 text-xs font-black">
                      <span dir="ltr" className="font-mono-tabular text-[#9c7d1d] dark:text-[#D4AF37]">
                        {item.letter}
                      </span>
                      <span className="text-slate-900 dark:text-white">{item.meaning_ar}</span>
                    </div>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                      {item.description}
                    </p>
                  </div>
                ))}
              </div>
            </div>

            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] p-4 space-y-2.5">
              <h3 className="text-sm font-black text-slate-900 dark:text-white">
                الوحدات المسجلة في نطاق {activeRep.sales_name} ({repUnits.length})
              </h3>
              {repUnits.length === 0 ? (
                <div className="rounded-xl border border-dashed border-slate-300 dark:border-slate-700 p-6 text-center text-xs text-slate-500">
                  لا توجد وحدات مسجلة في النطاق {activeRep.range_start}–{activeRep.range_end} بعد.
                </div>
              ) : (
                <div className="space-y-2 max-h-72 overflow-y-auto">
                  {repUnits.map((u) => (
                    <div
                      key={u.id}
                      className="rounded-xl border border-slate-200 dark:border-slate-800 p-3 flex items-center justify-between gap-2 text-xs"
                    >
                      <div className="min-w-0">
                        <div className="font-black font-mono-tabular text-slate-900 dark:text-white">
                          {u.code} — {u.district}
                        </div>
                        <div className="text-[11px] text-slate-500 truncate">{u.title}</div>
                      </div>
                      <span className="font-bold font-mono-tabular text-emerald-700 dark:text-emerald-400 shrink-0">
                        {formatEgp(u.price_egp)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Workbook Tab 3 & 5: Sales Lead OR Main Leads */}
      {(activeSheetTab === 'sales_lead' || activeSheetTab === 'main_leads') && (
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] overflow-hidden shadow-sm">
          <div className="p-4 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-sm sm:text-base font-black text-slate-900 dark:text-white">
                {activeSheetTab === 'sales_lead'
                  ? `Sales Lead — عملاء ${activeRep.sales_name} (${activeRepLeads.length})`
                  : `Main Leads — كل الليدز المزامنة لحظياً (${permittedMainLeads.length})`}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                أي إضافة أو تعديل حالة يتزامن لحظياً في Main Leads و Main Report ومتابعة القادة
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="بحث باسم العميل أو الموبايل..."
                  className="min-h-[40px] pr-9 pl-3 text-xs rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#1E293B] text-slate-900 dark:text-white"
                />
              </div>
              {canAddLeadHere && (
                <button
                  type="button"
                  onClick={() => setAddLeadModalOpen(true)}
                  className="min-h-[40px] px-3.5 rounded-xl bg-[#D4AF37] hover:bg-[#c5a02e] text-[#0F172A] text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  <span>إضافة ليد</span>
                </button>
              )}
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-right border-collapse">
              <thead>
                <tr className="bg-slate-50 dark:bg-[#1E293B] border-b border-slate-200 dark:border-slate-800 text-[11px] font-bold text-slate-500">
                  <th className="py-3 px-4">العميل</th>
                  <th className="py-3 px-4">الهاتف</th>
                  <th className="py-3 px-4">السيلز</th>
                  <th className="py-3 px-4">المنطقة</th>
                  <th className="py-3 px-4">الميزانية</th>
                  <th className="py-3 px-4">الحالة</th>
                  <th className="py-3 px-4">تغيير وش</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70 text-xs">
                {(activeSheetTab === 'sales_lead' ? activeRepLeads : permittedMainLeads)
                  .filter((l) =>
                    !searchQuery.trim()
                      ? true
                      : matchesAnyField(
                          [l.client_name, l.client_phone || '', l.interest_district, l.assigned_sales_name],
                          searchQuery
                        )
                  )
                  .map((lead) => (
                    <tr key={lead.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30">
                      <td className="py-3 px-4 font-bold text-slate-900 dark:text-white">
                        <div className="flex items-center gap-1.5">
                          <span>{lead.ref_code} {lead.client_name}</span>
                          {lead.is_hot && <Flame className="w-3.5 h-3.5 text-orange-500" />}
                        </div>
                      </td>
                      <td dir="ltr" className="py-3 px-4 font-mono-tabular text-slate-700 dark:text-slate-200 text-right">
                        {lead.client_phone || '—'}
                      </td>
                      <td className="py-3 px-4 font-semibold text-slate-700 dark:text-slate-300">
                        {lead.assigned_sales_name}
                      </td>
                      <td className="py-3 px-4 text-slate-600 dark:text-slate-300">
                        {lead.interest_district}
                      </td>
                      <td className="py-3 px-4 font-mono-tabular font-bold text-slate-900 dark:text-white">
                        {formatEgp(lead.budget_egp)}
                      </td>
                      <td className="py-3 px-4">
                        <select
                          value={lead.status}
                          onChange={(e) => onUpdateLeadStatus(lead.id, e.target.value as LeadStatus)}
                          className="min-h-[34px] px-2 py-1 text-[11px] font-bold rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#1E293B]"
                        >
                          {(['جديد', 'متابعة', 'معاينة', 'تفاوض', 'تم البيع', 'غير مهتم', 'ميزانية قليلة'] as LeadStatus[]).map(
                            (st) => (
                              <option key={st} value={st}>
                                {st}
                              </option>
                            )
                          )}
                        </select>
                      </td>
                      <td className="py-3 px-4">
                        {isManagerOrLeader && (
                          <button
                            type="button"
                            onClick={() => {
                              setSwapLeadId(lead.id);
                              setSwapTargetEmail('');
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-300 dark:border-slate-700 text-[11px] font-bold hover:border-[#D4AF37] cursor-pointer"
                          >
                            <ArrowLeftRight className="w-3 h-3" />
                            <span>تحويل</span>
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Workbook Tab 4: Main Report */}
      {activeSheetTab === 'main_report' && (
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] overflow-hidden shadow-sm">
          <div className="p-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
            <div>
              <h2 className="text-sm sm:text-base font-black text-slate-900 dark:text-white">
                Main Report — التقرير التراكمي المزامن لحظياً
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                جدول مجمع يسمع تلقائياً مع كل معاينة جديدة أو إضافة ليد أو تحويل عميل
              </p>
            </div>
            <span className="inline-flex items-center gap-1 text-xs font-bold text-emerald-600 dark:text-emerald-400">
              <RefreshCw className="w-3.5 h-3.5" />
              <span>مزامن تلقائياً</span>
            </span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-right border-collapse">
              <thead>
                <tr className="bg-slate-50 dark:bg-[#1E293B] border-b border-slate-200 dark:border-slate-800 text-[11px] font-bold text-slate-500">
                  <th className="py-3 px-4">السيلز</th>
                  <th className="py-3 px-4">الفريق</th>
                  <th className="py-3 px-4">الإعلانات</th>
                  <th className="py-3 px-4">الداتا</th>
                  <th className="py-3 px-4">العملاء</th>
                  <th className="py-3 px-4">المعاينات</th>
                  <th className="py-3 px-4">عملاء Hot</th>
                  <th className="py-3 px-4">مصاريف أوبر</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70 text-xs">
                {allRepsMainReportRows.map((row) => (
                  <tr
                    key={row.rep_key}
                    onClick={() => setSelectedRepKey(row.rep_key)}
                    className={`cursor-pointer ${
                      row.rep_key === activeRep.rep_key
                        ? 'bg-emerald-50/70 dark:bg-emerald-950/20 font-bold'
                        : 'hover:bg-slate-50/70 dark:hover:bg-slate-800/30'
                    }`}
                  >
                    <td className="py-3 px-4 font-extrabold text-slate-900 dark:text-white">
                      {row.sales_name}
                    </td>
                    <td className="py-3 px-4 text-slate-600 dark:text-slate-300">
                      {TEAM_LABELS_AR[row.team_id]}
                    </td>
                    <td className="py-3 px-4 font-mono-tabular">{row.ads}</td>
                    <td className="py-3 px-4 font-mono-tabular">{row.data}</td>
                    <td className="py-3 px-4 font-mono-tabular">{row.clients}</td>
                    <td className="py-3 px-4 font-mono-tabular font-bold text-emerald-700 dark:text-emerald-400">
                      {row.visits}
                    </td>
                    <td className="py-3 px-4 font-mono-tabular text-orange-600 dark:text-orange-400">
                      {row.hot}
                    </td>
                    <td className="py-3 px-4 font-mono-tabular text-amber-700 dark:text-amber-300">
                      {row.uber} ج.م
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* The selected rep's own Main Report rows — like the sheet, with a "+" row */}
          <div className="border-t-4 border-slate-100 dark:border-slate-800">
            <div className="p-4 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-sm sm:text-base font-black text-slate-900 dark:text-white">
                  Main Report — {activeRep.sales_name}{' '}
                  <span className="font-mono-tabular text-slate-400">({repLeads.length} صف)</span>
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  اختار السيلز من الأزرار فوق لعرض الريبورت بتاعه · أي صف تضيفه بـ «+» يتكتب في تبويب Main Report في شيت السيلز
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {!canAddLeadHere && (
                <div className="relative">
                  <Search className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={mrSearch}
                    onChange={(e) => setMrSearch(e.target.value)}
                    placeholder="بحث بالاسم أو الرقم أو المنطقة..."
                    className="min-h-[40px] pr-9 pl-3 text-xs rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#1E293B] text-slate-900 dark:text-white"
                  />
                </div>
                )}
                {canAddLeadHere && !mrRow && (
                  <button
                    type="button"
                    onClick={() => setMrRow({ ...EMPTY_MR_ROW })}
                    className="min-h-[40px] px-3.5 rounded-xl bg-[#D4AF37] hover:bg-[#c5a02e] text-[#0F172A] text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Plus className="w-4 h-4" />
                    <span>إضافة صف</span>
                  </button>
                )}
              </div>
            </div>

            {(!canAddLeadHere || mrRow) && (
            <div className="overflow-x-auto">
              <table className="w-full text-right border-collapse min-w-[900px]">
                <thead>
                  <tr className="bg-slate-50 dark:bg-[#1E293B] border-y border-slate-200 dark:border-slate-800 text-[11px] font-bold text-slate-500">
                    <th className="py-2.5 px-3 w-10">#</th>
                    <th className="py-2.5 px-3">التاريخ</th>
                    <th className="py-2.5 px-3">الاسم</th>
                    <th className="py-2.5 px-3">رقم التواصل</th>
                    <th className="py-2.5 px-3">الموقع</th>
                    <th className="py-2.5 px-3">الطلب (النوع · التشطيب · الدور)</th>
                    <th className="py-2.5 px-3">البادجيت</th>
                    <th className="py-2.5 px-3">شرح الطلب</th>
                    <th className="py-2.5 px-3">متابعة</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70 text-xs">
                  {mrRow && (
                    <tr className="bg-amber-50/70 dark:bg-amber-950/20">
                      <td className="py-2 px-3 text-[#9c7d1d] font-black">+</td>
                      <td className="py-2 px-3 text-slate-500 font-mono-tabular">{getCairoTodayKey()}</td>
                      {(
                        [
                          ['name', 'اسم العميل *', 'text'],
                          ['phone', '01xxxxxxxxx *', 'tel'],
                          ['district', 'الموقع', 'text'],
                          [['request_type', 'شقة / فيلا / دوبلكس'], ['finishing', 'متشطب / نص تشطيب'], ['floor', 'الدور']],
                          ['budget', 'البادجيت', 'text'],
                          ['notes', 'شرح الطلب', 'text'],
                        ] as const
                      ).map((col) => {
                        if (Array.isArray(col[0])) {
                          return (
                            <td key="request" className="py-2 px-1.5">
                              <div className="flex gap-1">
                                {(col as unknown as Array<readonly ['request_type' | 'finishing' | 'floor', string]>).map(([k, ph]) => (
                                  <select
                                    key={k}
                                    value={mrRow[k]}
                                    onChange={(e) => setMrRow((r) => (r ? { ...r, [k]: e.target.value } : r))}
                                    onKeyDown={(e) => {
                                      if (e.key === 'Enter') void handleMainReportRowSave();
                                      if (e.key === 'Escape') setMrRow(null);
                                    }}
                                    title={ph}
                                    className={`min-h-[34px] px-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0F172A] text-slate-900 dark:text-white cursor-pointer ${
                                      mrRow[k] ? '' : 'text-slate-400'
                                    } ${k === 'floor' ? 'w-32' : 'w-28'}`}
                                  >
                                    <option value="">{k === 'request_type' ? 'النوع' : k === 'finishing' ? 'التشطيب' : 'الدور'}</option>
                                    {MAIN_REPORT_OPTIONS[k].map((o) => (
                                      <option key={o} value={o}>
                                        {o}
                                      </option>
                                    ))}
                                  </select>
                                ))}
                              </div>
                            </td>
                          );
                        }
                        const [key, ph, type] = col as readonly ['name' | 'phone' | 'district' | 'budget' | 'notes', string, string];
                        return (
                        <td key={key} className="py-2 px-1.5">
                          <input
                            type={type}
                            dir={key === 'phone' || key === 'budget' ? 'ltr' : undefined}
                            list={key === 'district' ? 'mr-districts' : undefined}
                            value={mrRow[key]}
                            autoFocus={key === 'name'}
                            onChange={(e) => setMrRow((r) => (r ? { ...r, [key]: e.target.value } : r))}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') void handleMainReportRowSave();
                              if (e.key === 'Escape') setMrRow(null);
                            }}
                            placeholder={ph}
                            className={`w-full min-h-[34px] px-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0F172A] text-slate-900 dark:text-white ${
                              key === 'notes' ? 'min-w-[160px]' : 'min-w-[84px]'
                            }`}
                          />
                        </td>
                        );
                      })}
                      <td className="py-2 px-2">
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            disabled={mrSaving}
                            onClick={() => void handleMainReportRowSave()}
                            className="min-h-[34px] px-3 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white text-[11px] font-extrabold cursor-pointer"
                          >
                            {mrSaving ? 'جاري الحفظ…' : 'حفظ'}
                          </button>
                          <button
                            type="button"
                            onClick={() => setMrRow(null)}
                            className="min-h-[34px] px-2 rounded-lg border border-slate-300 dark:border-slate-700 text-[11px] font-bold cursor-pointer"
                          >
                            إلغاء
                          </button>
                        </div>
                      </td>
                    </tr>
                  )}
                  {!canAddLeadHere && [...repLeads]
                    .filter((l) =>
                      !mrSearch.trim()
                        ? true
                        : matchesAnyField([l.client_name, l.client_phone || '', l.interest_district, l.notes], mrSearch)
                    )
                    .sort((a, b) =>
                      String(b.lead_date || b.created_at || '').localeCompare(String(a.lead_date || a.created_at || ''))
                    )
                    .map((lead, i) => (
                      <tr key={lead.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30">
                        <td className="py-2.5 px-3 text-slate-400 font-mono-tabular">{i + 1}</td>
                        <td className="py-2.5 px-3 text-slate-500 font-mono-tabular whitespace-nowrap">
                          {String(lead.lead_date || lead.created_at || '').slice(0, 10) || '—'}
                        </td>
                        <td className="py-2.5 px-3 font-bold text-slate-900 dark:text-white whitespace-nowrap">
                          <span className="inline-flex items-center gap-1">
                            {lead.client_name}
                            {lead.is_hot && <Flame className="w-3.5 h-3.5 text-orange-500" />}
                          </span>
                        </td>
                        <td dir="ltr" className="py-2.5 px-3 font-mono-tabular text-right text-slate-700 dark:text-slate-200">
                          {lead.client_phone || '—'}
                        </td>
                        <td className="py-2.5 px-3 text-slate-600 dark:text-slate-300">{lead.interest_district || '—'}</td>
                        <td className="py-2.5 px-3 text-slate-600 dark:text-slate-300 whitespace-nowrap">{lead.unit_summary || '—'}</td>
                        <td className="py-2.5 px-3 font-mono-tabular font-bold text-slate-900 dark:text-white whitespace-nowrap">
                          {lead.budget_egp ? formatEgp(lead.budget_egp) : '—'}
                        </td>
                        <td className="py-2.5 px-3 text-slate-600 dark:text-slate-300 max-w-[260px] truncate" title={lead.notes}>
                          {lead.notes || '—'}
                        </td>
                        <td className="py-2.5 px-3">
                          <select
                            value={lead.status}
                            onChange={(e) => onUpdateLeadStatus(lead.id, e.target.value as LeadStatus)}
                            className="min-h-[32px] px-2 py-1 text-[11px] font-bold rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#1E293B]"
                          >
                            {(['جديد', 'متابعة', 'معاينة', 'تفاوض', 'تم البيع', 'غير مهتم', 'ميزانية قليلة'] as LeadStatus[]).map(
                              (st) => (
                                <option key={st} value={st}>
                                  {st}
                                </option>
                              )
                            )}
                          </select>
                        </td>
                      </tr>
                    ))}
                  {!canAddLeadHere && repLeads.length === 0 && !mrRow && (
                    <tr>
                      <td colSpan={9} className="py-8 text-center text-slate-400">
                        لا توجد صفوف في Main Report لهذا السيلز بعد
                        {canAddLeadHere ? ' — اضغط «إضافة صف» للبدء.' : '.'}
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
              <datalist id="mr-districts">
                {EL_SHOROUK_DISTRICTS.map((d) => (
                  <option key={d} value={d} />
                ))}
              </datalist>
            </div>
            )}

            {/* Editors see the rep's real Main Report tab, editable cell by cell like the sheet. */}
            {canAddLeadHere && (
              <MainReportSheetGrid
                salesEmail={activeRep.sales_email}
                salesName={activeRep.sales_name}
                canEdit={canAddLeadHere}
                refreshKey={mrRefresh}
                onToast={onToast}
              />
            )}
          </div>
        </div>
      )}

      {/* Workbook Tab 6: تغيير وش */}
      {activeSheetTab === 'face_swap' && (
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] p-4 sm:p-5 space-y-4 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm sm:text-base font-black text-slate-900 dark:text-white flex items-center gap-2">
                <ArrowLeftRight className="w-4 h-4 text-[#D4AF37]" />
                <span>تغيير وش — تحويل عملاء بين السيلز ({activeRep.sales_name})</span>
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                أي تحويل عميل يُسجل هنا يسمع فوراً في تقرير السيلز المُحوَّل منه وتقرير السيلز المُحوَّل إليه
              </p>
            </div>
          </div>

          <div className="space-y-2">
            {repLeads.filter((l) => Boolean(l.assigned_by_name)).length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-300 dark:border-slate-700 p-6 text-center text-xs text-slate-500">
                اختر أي عميل من تبويب "Sales Lead" أو "Main Leads" واضغط تحويل لتنفيذ تغيير وش.
              </div>
            ) : (
              repLeads
                .filter((l) => Boolean(l.assigned_by_name))
                .map((lead) => (
                  <div
                    key={lead.id}
                    className="rounded-xl border border-slate-200 dark:border-slate-800 p-3 flex flex-wrap items-center justify-between gap-2 text-xs"
                  >
                    <div>
                      <span className="font-extrabold text-slate-900 dark:text-white">
                        {lead.ref_code} {lead.client_name}
                      </span>
                      <span className="text-slate-500 mx-2">·</span>
                      <span className="text-slate-600 dark:text-slate-300">
                        مُسند بواسطة: {lead.assigned_by_name}
                      </span>
                    </div>
                    <span className="font-bold text-emerald-700 dark:text-emerald-400">
                      الحالي: {lead.assigned_sales_name}
                    </span>
                  </div>
                ))
            )}
          </div>
        </div>
      )}

      {/* Workbook Tab 7: Analysis */}
      {activeSheetTab === 'analysis' && (
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] p-4 sm:p-5 space-y-4 shadow-sm">
          <div className="flex items-center gap-2">
            <BarChart3 className="w-5 h-5 text-[#D4AF37]" />
            <h2 className="text-sm sm:text-base font-black text-slate-900 dark:text-white">
              Analysis — تحليل العملاء والمعاينات ({activeRep.sales_name})
            </h2>
          </div>

          <div className="h-64 w-full" dir="ltr">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={allRepsMainReportRows.slice(0, 10)}>
                <CartesianGrid strokeDasharray="3 3" opacity={0.2} />
                <XAxis dataKey="sales_name" tick={{ fontSize: 10 }} />
                <YAxis tick={{ fontSize: 11 }} />
                <Tooltip />
                <Bar dataKey="clients" name="العملاء" fill="#0ea5e9" radius={[6, 6, 0, 0]} />
                <Bar dataKey="visits" name="المعاينات" fill="#10b981" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}

      {/* Workbook Tab 8: Archived */}
      {activeSheetTab === 'archived' && (
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] p-4 sm:p-5 space-y-3 shadow-sm">
          <div className="flex items-center gap-2">
            <Archive className="w-5 h-5 text-slate-500" />
            <h2 className="text-sm sm:text-base font-black text-slate-900 dark:text-white">
              Archived — العملاء المؤرشفون والمغلقون ({archivedRepLeads.length})
            </h2>
          </div>
          {archivedRepLeads.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-300 dark:border-slate-700 p-6 text-center text-xs text-slate-500">
              لا توجد حالات مؤرشفة (تم البيع / غير مهتم / ميزانية قليلة) لـ {activeRep.sales_name}.
            </div>
          ) : (
            <div className="space-y-2">
              {archivedRepLeads.map((l) => (
                <div
                  key={l.id}
                  className="rounded-xl border border-slate-200 dark:border-slate-800 p-3 flex items-center justify-between gap-2 text-xs"
                >
                  <div>
                    <div className="font-extrabold text-slate-900 dark:text-white">
                      {l.ref_code} {l.client_name}
                    </div>
                    <div className="text-[11px] text-slate-500">
                      {l.interest_district} · {l.notes}
                    </div>
                  </div>
                  <span className="font-bold text-slate-700 dark:text-slate-300">{l.status}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
      </>
      )}

      {/* In-App Modal: معايناتك مقوية جيبك */}
      {inspectionModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/75 backdrop-blur-sm p-0 sm:p-4"
          onClick={() => setInspectionModalOpen(false)}
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={handleCreateInspectionSubmit}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg rounded-t-3xl sm:rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] shadow-2xl overflow-hidden max-h-[94dvh] flex flex-col"
          >
            <div className="px-4 sm:px-6 py-4 border-b border-violet-200 dark:border-violet-900/50 bg-violet-50/70 dark:bg-violet-950/20 flex items-center justify-between">
              <div>
                <h3 className="text-base font-black text-slate-900 dark:text-white">
                  معايناتك مقوية جيبك — {activeRep.sales_name}
                </h3>
                <p className="text-[11px] text-slate-600 dark:text-slate-300 mt-0.5 leading-relaxed">
                  تحسب المعاينة بعد دخول العميل الشقة — ﴿ يَا أَيُّهَا الَّذِينَ آمَنُوا لَا تَخُونُوا اللَّهَ وَالرَّسُولَ وَتَخُونُوا أَمَانَاتِكُمْ وَأَنْتُمْ تَعْلَمُونَ ﴾
                </p>
              </div>
              <button
                type="button"
                onClick={() => setInspectionModalOpen(false)}
                aria-label="إغلاق"
                className="w-10 h-10 flex items-center justify-center rounded-xl text-slate-400 hover:text-slate-800 dark:hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-4 sm:p-6 overflow-y-auto space-y-4">
              <div className="space-y-1">
                <label className="text-xs font-bold text-slate-700 dark:text-slate-300">
                  رقم العميل *
                </label>
                <input
                  type="tel"
                  required
                  dir="ltr"
                  value={inspPhone}
                  onChange={(e) => setInspPhone(e.target.value)}
                  placeholder="01001234567"
                  className="w-full min-h-[44px] px-3 py-2 text-sm font-mono-tabular rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#1E293B] text-slate-900 dark:text-white"
                />
              </div>

              <div className="space-y-1">
                <label className="text-xs font-bold text-slate-700 dark:text-slate-300">
                  كود الشقة (أو تفاصيل عن الوحدة وتبع مين) *
                </label>
                <input
                  type="text"
                  required
                  list="topdeal-unit-codes-datalist"
                  value={inspUnitDetails}
                  onChange={(e) => setInspUnitDetails(e.target.value)}
                  placeholder="مثال: KF300801 — شقة البروج تبع محمود توفيق"
                  className="w-full min-h-[44px] px-3 py-2 text-sm rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#1E293B] text-slate-900 dark:text-white"
                />
                <datalist id="topdeal-unit-codes-datalist">
                  {units.slice(0, 60).map((u) => (
                    <option key={u.id} value={`${u.code} — ${u.district}`}>
                      {u.title}
                    </option>
                  ))}
                </datalist>
              </div>

              <div className="space-y-2">
                <label className="text-xs font-bold text-slate-700 dark:text-slate-300">
                  رايح مع مين *
                </label>
                <div className="space-y-2">
                  {TRANSPORT_OPTIONS.map((opt) => (
                    <label
                      key={opt}
                      className={`flex items-center gap-2.5 p-3 rounded-xl border text-xs font-bold cursor-pointer ${
                        inspTransport === opt
                          ? 'border-violet-600 bg-violet-500/10 text-violet-800 dark:text-violet-200'
                          : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                      }`}
                    >
                      <input
                        type="radio"
                        name="transport_mode"
                        checked={inspTransport === opt}
                        onChange={() => setInspTransport(opt)}
                        className="accent-violet-600"
                      />
                      <span>{opt}</span>
                    </label>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-xs font-bold text-slate-700 dark:text-slate-300">
                    دفعت كام بقا ؟ (ج.م) {inspTransport === 'العميل' ? '(0 مع العميل)' : '*'}
                  </label>
                  <input
                    type="number"
                    min={0}
                    dir="ltr"
                    required={inspTransport !== 'العميل'}
                    value={inspTransport === 'العميل' ? '0' : inspPaidAmount}
                    disabled={inspTransport === 'العميل'}
                    onChange={(e) => setInspPaidAmount(e.target.value)}
                    className="w-full min-h-[44px] px-3 py-2 text-sm font-mono-tabular rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#1E293B] text-slate-900 dark:text-white disabled:opacity-60"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-bold text-slate-700 dark:text-slate-300">
                    تاريخ المعاينة *
                  </label>
                  <input
                    type="date"
                    required
                    value={inspDateKey}
                    onChange={(e) => setInspDateKey(e.target.value)}
                    className="w-full min-h-[44px] px-3 py-2 text-sm rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#1E293B] text-slate-900 dark:text-white"
                  />
                </div>
              </div>

              <div className="space-y-1">
                <label className="text-xs font-bold text-slate-700 dark:text-slate-300">
                  ملاحظات (اختياري)
                </label>
                <textarea
                  rows={2}
                  value={inspNotes}
                  onChange={(e) => setInspNotes(e.target.value)}
                  placeholder="تفاصيل دخول الشقة أو رأي العميل..."
                  className="w-full px-3 py-2 text-sm rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#1E293B] text-slate-900 dark:text-white"
                />
              </div>
            </div>

            <div className="px-4 sm:px-6 py-3.5 border-t border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#1E293B]/60 flex items-center justify-between gap-2">
              {formViewUrl ? (
                <a
                  href={formViewUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-xs font-bold text-violet-700 dark:text-violet-300 inline-flex items-center gap-1 hover:underline"
                >
                  <span>فتح Google Form الأصلي</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              ) : (
                <span />
              )}
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setInspectionModalOpen(false)}
                  className="min-h-[44px] px-4 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-bold cursor-pointer"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  disabled={submittingInsp}
                  className="min-h-[44px] px-5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold disabled:opacity-60 cursor-pointer"
                >
                  {submittingInsp ? 'جاري التسجيل...' : 'حفظ ومزامنة المعاينة'}
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      {/* Per-Sales Lead Addition Modal (Permission Gated) */}
      {addLeadModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/75 backdrop-blur-sm p-0 sm:p-4"
          onClick={() => setAddLeadModalOpen(false)}
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={handleCreateLeadSubmit}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-t-3xl sm:rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] shadow-2xl overflow-hidden flex flex-col"
          >
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <h3 className="text-sm font-black text-slate-900 dark:text-white">
                إضافة ليد في تقرير {activeRep.display_name_ar}
              </h3>
              <button
                type="button"
                onClick={() => setAddLeadModalOpen(false)}
                className="w-9 h-9 flex items-center justify-center rounded-xl text-slate-400 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-3">
              <div className="space-y-1">
                <label className="text-xs font-bold text-slate-700 dark:text-slate-300">
                  اسم العميل *
                </label>
                <input
                  type="text"
                  required
                  value={newLeadName}
                  onChange={(e) => setNewLeadName(e.target.value)}
                  className="w-full min-h-[42px] px-3 text-sm rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#1E293B]"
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
                  value={newLeadPhone}
                  onChange={(e) => setNewLeadPhone(e.target.value)}
                  placeholder="01001234567"
                  className="w-full min-h-[42px] px-3 text-sm font-mono-tabular rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#1E293B]"
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div className="space-y-1">
                  <label className="text-xs font-bold text-slate-700 dark:text-slate-300">
                    المنطقة
                  </label>
                  <select
                    value={newLeadDistrict}
                    onChange={(e) => setNewLeadDistrict(e.target.value)}
                    className="w-full min-h-[42px] px-2 text-xs rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#1E293B]"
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
                    الميزانية
                  </label>
                  <input
                    type="number"
                    dir="ltr"
                    value={newLeadBudget}
                    onChange={(e) => setNewLeadBudget(e.target.value)}
                    className="w-full min-h-[42px] px-3 text-xs font-mono-tabular rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#1E293B]"
                  />
                </div>
              </div>
              <div className="space-y-1">
                <label className="text-xs font-bold text-slate-700 dark:text-slate-300">
                  ملاحظات
                </label>
                <textarea
                  rows={2}
                  value={newLeadNotes}
                  onChange={(e) => setNewLeadNotes(e.target.value)}
                  className="w-full px-3 py-2 text-sm rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#1E293B]"
                />
              </div>
            </div>
            <div className="px-5 py-3.5 border-t border-slate-200 dark:border-slate-800 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setAddLeadModalOpen(false)}
                className="min-h-[42px] px-4 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-bold cursor-pointer"
              >
                إلغاء
              </button>
              <button
                type="submit"
                disabled={submittingLead}
                className="min-h-[42px] px-5 rounded-xl bg-[#D4AF37] text-[#0F172A] text-xs font-extrabold cursor-pointer"
              >
                {submittingLead ? 'جاري الإضافة...' : 'حفظ ومزامنة في كل التقارير'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Face Swap Modal (تغيير وش) */}
      {swapLeadId && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 backdrop-blur-sm p-4"
          onClick={() => setSwapLeadId(null)}
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={handleFaceSwapSubmit}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] p-5 space-y-4 shadow-2xl"
          >
            <h3 className="text-sm font-black text-slate-900 dark:text-white">
              تغيير وش — تحويل العميل لسيلز آخر
            </h3>
            <select
              required
              value={swapTargetEmail}
              onChange={(e) => setSwapTargetEmail(e.target.value)}
              className="w-full min-h-[44px] px-3 text-xs font-bold rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#1E293B]"
            >
              <option value="">اختر السيلز المستلم...</option>
              {reportConfigs.map((cfg) => (
                <option key={cfg.rep_key} value={cfg.sales_email}>
                  {cfg.display_name_ar} — {TEAM_LABELS_AR[cfg.team_id]}
                </option>
              ))}
            </select>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setSwapLeadId(null)}
                className="min-h-[40px] px-4 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-bold cursor-pointer"
              >
                إلغاء
              </button>
              <button
                type="submit"
                disabled={swapping}
                className="min-h-[40px] px-4 rounded-xl bg-emerald-600 text-white text-xs font-extrabold cursor-pointer"
              >
                {swapping ? 'جاري التحويل...' : 'تأكيد التحويل'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Admin-Only Fixed Links Binder Modal */}
      {configModalOpen && isAdminOrCeo && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 backdrop-blur-sm p-4"
          onClick={() => setConfigModalOpen(false)}
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={handleSaveConfig}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] p-5 space-y-4 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-black text-slate-900 dark:text-white">
                تحديث الروابط الثابتة — {activeRep.display_name_ar}
              </h3>
              <button
                type="button"
                onClick={() => setConfigModalOpen(false)}
                className="w-8 h-8 flex items-center justify-center rounded-lg text-slate-400 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="space-y-1">
              <label className="text-xs font-bold text-slate-700 dark:text-slate-300">
                رابط Google Form المعاينات الثابت
              </label>
              <input
                type="url"
                dir="ltr"
                value={editFormUrl}
                onChange={(e) => setEditFormUrl(e.target.value)}
                placeholder="https://docs.google.com/forms/d/.../edit"
                className="w-full min-h-[42px] px-3 text-xs font-mono-tabular rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#1E293B]"
              />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-bold text-slate-700 dark:text-slate-300">
                رابط Google Sheet التقرير الثابت
              </label>
              <input
                type="url"
                dir="ltr"
                value={editSheetUrl}
                onChange={(e) => setEditSheetUrl(e.target.value)}
                placeholder="https://docs.google.com/spreadsheets/d/..."
                className="w-full min-h-[42px] px-3 text-xs font-mono-tabular rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#1E293B]"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfigModalOpen(false)}
                className="min-h-[42px] px-4 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-bold cursor-pointer"
              >
                إلغاء
              </button>
              <button
                type="submit"
                disabled={savingConfig}
                className="min-h-[42px] px-5 rounded-xl bg-[#D4AF37] text-[#0F172A] text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Save className="w-4 h-4" />
                <span>{savingConfig ? 'جاري الحفظ...' : 'حفظ ومزامنة للجميع'}</span>
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
