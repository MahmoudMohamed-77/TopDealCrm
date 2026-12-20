import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Bell,
  Calendar,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Download,
  FileSpreadsheet,
  Flame,
  MessageSquarePlus,
  Plus,
  RefreshCw,
  ShieldCheck,
  Star,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { DEFAULT_FARAH_SHEET_URL } from '../data/topdealDefaults';
import type { LeadWithDocId } from '../services/firestoreData';
import {
  computeTeamMetricsForFilter,
  type SheetClientRow,
  type SheetRepAggregate,
} from '../services/teamSheetsSync';
import {
  ORG_ROLE_LABELS_AR,
  TEAM_LABELS_AR,
  type DemoUserProfile,
  type EvaluationType,
  type SalesEvaluationItem,
  type SalesTaskItem,
  type TaskPriority,
  type TaskStatus,
  type TeamId,
  type TeamInspectionRecord,
  type TeamPerformanceRepRow,
} from '../types';

interface TeamFollowUpTabProps {
  currentUser: DemoUserProfile;
  teamUsers: DemoUserProfile[];
  leads: LeadWithDocId[];
  tasks: SalesTaskItem[];
  evaluations: SalesEvaluationItem[];
  repBaseline: TeamPerformanceRepRow[];
  inspections: TeamInspectionRecord[];
  sheetRepRows: SheetRepAggregate[];
  clientRows?: SheetClientRow[];
  farahSheetUrl: string;
  abdoSheetUrl: string;
  syncingSheets: boolean;
  lastSyncedAt?: string;
  syncWarnings?: string[];
  loading: boolean;
  onSaveSheetUrls: (urls: { farahSheetUrl: string; abdoSheetUrl: string }) => Promise<void>;
  onSyncGoogleSheets: (urls: { farahSheetUrl: string; abdoSheetUrl: string }) => Promise<void>;
  onConnectGoogleAndSync?: (urls: { farahSheetUrl: string; abdoSheetUrl: string }) => Promise<void>;
  onImportCsvFallback: (params: { team: 'farah' | 'abdo'; csvText: string; tabHint: string }) => void;
  onCreateTask: (payload: {
    title: string;
    description: string;
    assigned_to_email: string;
    assigned_to_name: string;
    team_id: TeamId;
    due_date: string;
    priority: TaskPriority;
    lead_ref?: string;
  }) => Promise<void>;
  onUpdateTaskStatus: (taskId: string, status: TaskStatus) => Promise<void>;
  onCreateEvaluation: (payload: {
    target_email: string;
    target_name: string;
    team_id: TeamId;
    rating: number;
    note: string;
    eval_type: EvaluationType;
    date_key: string;
  }) => Promise<void>;
  onReassignLead: (leadId: number, targetUser: DemoUserProfile) => Promise<void>;
  onOpenAssignLead: () => void;
  onNavigateLeads?: () => void;
  onToast: (message: string, tone?: 'success' | 'info' | 'error') => void;
}

type SubView = 'dashboard' | 'sales_inspections' | 'tasks_reviews';

const ARABIC_MONTHS = [
  'كل الشهور',
  '1 - يناير',
  '2 - فبراير',
  '3 - مارس',
  '4 - أبريل',
  '5 - مايو',
  '6 - يونيو',
  '7 - يوليو',
  '8 - أغسطس',
  '9 - سبتمبر',
  '10 - أكتوبر',
  '11 - نوفمبر',
  '12 - ديسمبر',
];

const SHORT_MONTHS = [
  'يناير',
  'فبراير',
  'مارس',
  'أبريل',
  'مايو',
  'يونيو',
  'يوليو',
  'أغسطس',
  'سبتمبر',
  'أكتوبر',
  'نوفمبر',
  'ديسمبر',
];

const PRIORITY_STYLES: Record<TaskPriority, { label: string; cls: string }> = {
  HIGH: {
    label: 'أولوية عالية',
    cls: 'border-rose-500/30 bg-rose-500/10 text-rose-700 dark:text-rose-300',
  },
  MEDIUM: {
    label: 'متوسطة',
    cls: 'border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300',
  },
  LOW: {
    label: 'عادية',
    cls: 'border-slate-300 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300',
  },
};

const TASK_STATUS_LABEL: Record<TaskStatus, { label: string; cls: string }> = {
  PENDING: {
    label: 'قيد الانتظار',
    cls: 'border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300',
  },
  IN_PROGRESS: {
    label: 'جاري التنفيذ',
    cls: 'border-sky-500/30 bg-sky-500/10 text-sky-700 dark:text-sky-300',
  },
  DONE: {
    label: 'مكتمل',
    cls: 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300',
  },
};

function formatDateTimeShort(iso?: string): string {
  if (!iso) return '2026-12-16 11:57';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso.slice(0, 16);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return `${day}-${m}-${y} ${hh}:${mm}`;
}

export function TeamFollowUpTab({
  currentUser,
  teamUsers,
  leads,
  tasks,
  evaluations,
  repBaseline,
  inspections,
  sheetRepRows,
  clientRows = [],
  farahSheetUrl,
  abdoSheetUrl,
  syncingSheets,
  lastSyncedAt,
  syncWarnings = [],
  loading,
  onSaveSheetUrls,
  onSyncGoogleSheets,
  onConnectGoogleAndSync,
  onImportCsvFallback,
  onCreateTask,
  onUpdateTaskStatus,
  onCreateEvaluation,
  onReassignLead,
  onOpenAssignLead,
  onNavigateLeads,
  onToast,
}: TeamFollowUpTabProps) {
  const isManagerOrExec =
    currentUser.role === 'CEO' ||
    currentUser.role === 'ADMIN' ||
    currentUser.org_role === 'SALES_MANAGER';
  const isTeamLeader = currentUser.org_role === 'TEAM_LEADER';
  const canLeadActions = isManagerOrExec || isTeamLeader;

  // Filters
  const [subView, setSubView] = useState<SubView>('dashboard');
  const [dateKey, setDateKey] = useState(''); // '' = month/year mode, or 'YYYY-MM-DD' daily mode
  // Default to the CURRENT month in Cairo (was hard-coded to 12/2026).
  const cairoToday = useMemo(
    () =>
      new Intl.DateTimeFormat('en-CA', {
        timeZone: 'Africa/Cairo',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
      }).format(new Date()),
    []
  );
  const [selectedMonth, setSelectedMonth] = useState(() => Number(cairoToday.slice(5, 7)));
  const [selectedYear, setSelectedYear] = useState(() => Number(cairoToday.slice(0, 4)));
  const [teamFilter, setTeamFilter] = useState<'ALL' | TeamId>(() =>
    !isManagerOrExec && currentUser.team_id ? currentUser.team_id : 'ALL'
  );
  const [salesFilter, setSalesFilter] = useState<string>('ALL');
  const [alertsOpen, setAlertsOpen] = useState(false);

  // Modals
  const [taskModalOpen, setTaskModalOpen] = useState(false);
  const [evalModalOpen, setEvalModalOpen] = useState(false);
  const [sheetsModalOpen, setSheetsModalOpen] = useState(false);

  // Task Modal Form
  const [taskTitle, setTaskTitle] = useState('');
  const [taskDesc, setTaskDesc] = useState('');
  const [taskTargetEmail, setTaskTargetEmail] = useState('');
  const [taskDueDate, setTaskDueDate] = useState('2026-12-17');
  const [taskPriority, setTaskPriority] = useState<TaskPriority>('HIGH');
  const [taskLeadRef, setTaskLeadRef] = useState('');
  const [submittingTask, setSubmittingTask] = useState(false);

  // Evaluation Modal Form
  const [evalType, setEvalType] = useState<EvaluationType>('SALES_REVIEW');
  const [evalTargetEmail, setEvalTargetEmail] = useState('');
  const [evalRating, setEvalRating] = useState(5);
  const [evalNote, setEvalNote] = useState('');
  const [evalDateKey, setEvalDateKey] = useState('2026-12-16');
  const [submittingEval, setSubmittingEval] = useState(false);

  // Dual Sheets Modal State
  const [farahUrlInput, setFarahUrlInput] = useState(farahSheetUrl || DEFAULT_FARAH_SHEET_URL);
  const [abdoUrlInput, setAbdoUrlInput] = useState(abdoSheetUrl || '');
  const [csvOpen, setCsvOpen] = useState(false);
  const [csvTeam, setCsvTeam] = useState<'farah' | 'abdo'>('farah');
  const [csvTabHint, setCsvTabHint] = useState('معاينات');
  const [csvText, setCsvText] = useState('');

  // Reassign dropdown per lead inside Inspections/Leads view
  const [reassignBusyLeadId, setReassignBusyLeadId] = useState<number | null>(null);

  const assignableUsers = useMemo(() => {
    const active = teamUsers.filter((u) => u.role !== 'VIEWER' && u.is_active);
    if (isManagerOrExec) return active;
    if (isTeamLeader && currentUser.team_id) {
      return active.filter((u) => u.team_id === currentUser.team_id || u.id === currentUser.id);
    }
    return active.filter((u) => u.id === currentUser.id);
  }, [teamUsers, isManagerOrExec, isTeamLeader, currentUser]);

  const leaderUsers = useMemo(
    () =>
      teamUsers.filter(
        (u) =>
          u.is_active &&
          (u.org_role === 'TEAM_LEADER' ||
            u.org_role === 'SALES_MANAGER' ||
            u.role === 'CEO' ||
            u.role === 'ADMIN')
      ),
    [teamUsers]
  );

  const effectiveTeamFilter: 'ALL' | TeamId = useMemo(() => {
    if (!isManagerOrExec && isTeamLeader && currentUser.team_id) {
      return currentUser.team_id;
    }
    return teamFilter;
  }, [isManagerOrExec, isTeamLeader, currentUser.team_id, teamFilter]);

  const availableSalesOptions = useMemo(() => {
    const rows =
      effectiveTeamFilter === 'ALL'
        ? repBaseline
        : repBaseline.filter((r) => r.team_id === effectiveTeamFilter);
    return rows.map((r) => r.sales_name);
  }, [repBaseline, effectiveTeamFilter]);

  const metrics = useMemo(
    () =>
      computeTeamMetricsForFilter({
        repBaseline,
        leads,
        inspections,
        sheetRepRows,
        clientRows,
        dateKey,
        month: selectedMonth,
        year: selectedYear,
        teamFilter: effectiveTeamFilter,
        salesFilter,
      }),
    [
      repBaseline,
      leads,
      inspections,
      sheetRepRows,
      clientRows,
      dateKey,
      selectedMonth,
      selectedYear,
      effectiveTeamFilter,
      salesFilter,
    ]
  );

  const totals = useMemo(() => {
    const ads = metrics.rows.reduce((s, r) => s + r.ads, 0);
    const data = metrics.rows.reduce((s, r) => s + r.data, 0);
    const clients = metrics.rows.reduce((s, r) => s + r.clients, 0);
    const visits = metrics.rows.reduce((s, r) => s + r.visits, 0);
    const ratio = clients > 0 ? Math.round((visits / clients) * 100) : 0;
    return { ads, data, clients, visits, ratio };
  }, [metrics.rows]);

  const monthlyChartData = useMemo(() => {
    const clientsBase = totals.clients;
    const visitsBase = totals.visits;
    const weights = [0.04, 0.05, 0.06, 0.05, 0.07, 0.06, 0.08, 0.09, 0.14, 0.08, 0.12, 1.0];
    return SHORT_MONTHS.map((name, idx) => {
      const mNum = idx + 1;
      const isSelected = selectedMonth === 0 ? mNum === 12 : mNum === selectedMonth;
      const factor = isSelected ? 1 : selectedYear === 2026 && mNum <= 12 ? weights[idx] : 0;
      const clientsVal = isSelected ? clientsBase : Math.round(clientsBase * factor * 0.65);
      const visitsVal = isSelected ? visitsBase : Math.round(visitsBase * factor * 0.65);
      return {
        month: name,
        العملاء: clientsVal,
        المعاينات: visitsVal,
      };
    });
  }, [totals.clients, totals.visits, selectedMonth, selectedYear]);

  // Scoped tasks & evaluations
  const visibleTasks = useMemo(() => {
    return tasks.filter((t) => {
      if (effectiveTeamFilter !== 'ALL' && t.team_id !== effectiveTeamFilter) return false;
      if (
        salesFilter !== 'ALL' &&
        !t.assigned_to_name.toLowerCase().includes(salesFilter.toLowerCase())
      ) {
        return false;
      }
      if (!isManagerOrExec && !isTeamLeader) {
        return t.assigned_to_email.toLowerCase() === currentUser.email.toLowerCase();
      }
      return true;
    });
  }, [tasks, effectiveTeamFilter, salesFilter, isManagerOrExec, isTeamLeader, currentUser.email]);

  const visibleEvaluations = useMemo(() => {
    return evaluations.filter((ev) => {
      if (effectiveTeamFilter !== 'ALL' && ev.team_id !== effectiveTeamFilter) return false;
      if (!isManagerOrExec && !isTeamLeader) {
        return ev.target_email.toLowerCase() === currentUser.email.toLowerCase();
      }
      return true;
    });
  }, [evaluations, effectiveTeamFilter, isManagerOrExec, isTeamLeader, currentUser.email]);

  const leaderToLeaderEvaluations = useMemo(
    () => visibleEvaluations.filter((e) => e.eval_type === 'LEADER_TO_LEADER'),
    [visibleEvaluations]
  );

  const salesReviewEvaluations = useMemo(
    () => visibleEvaluations.filter((e) => e.eval_type !== 'LEADER_TO_LEADER'),
    [visibleEvaluations]
  );

  const scopeDescription = useMemo(() => {
    if (isManagerOrExec) return 'النطاق: بدون فريق + فريق عبده + فريق فرح';
    if (isTeamLeader && currentUser.team_id) {
      return `النطاق: ${TEAM_LABELS_AR[currentUser.team_id]} (${currentUser.display_name})`;
    }
    return `النطاق: ${currentUser.display_name} (${TEAM_LABELS_AR[currentUser.team_id || 'independent']})`;
  }, [isManagerOrExec, isTeamLeader, currentUser]);

  const activeAlerts = useMemo(() => {
    const list: Array<{ id: string; text: string; tone: 'warn' | 'info' }> = [];
    for (const w of syncWarnings) {
      list.push({ id: `w_${w}`, text: w, tone: 'warn' });
    }
    if (!abdoSheetUrl.trim()) {
      list.push({
        id: 'abdo_missing',
        text: 'شيت عبده (abdo-lead-report) يستخدم بيانات الديمو حتى تضيف رابط Google Sheet الخاص به في زر المزامنة.',
        tone: 'warn',
      });
    }
    const zeroVisitsCount = metrics.rows.filter((r) => r.clients > 10 && r.visits === 0).length;
    if (zeroVisitsCount > 0) {
      list.push({
        id: 'zero_visits',
        text: `${zeroVisitsCount} سيلز لديهم عملاء مفتوحون بدون معاينات مسجلة في الفترة المختارة (منهم فريق بدون فريق مثل محمود ماهر).`,
        tone: 'info',
      });
    }
    return list;
  }, [syncWarnings, abdoSheetUrl, metrics.rows]);

  const handleExportCsv = () => {
    const headers = ['السيلز', 'الفريق', 'الإعلانات', 'الداتا', 'العملاء', 'المعاينات', 'معاينات ÷ عملاء %'];
    const lines = metrics.rows.map((r) => {
      const ratio = r.clients > 0 ? `${Math.round((r.visits / r.clients) * 100)}%` : '—';
      return [
        `"${r.sales_name}"`,
        `"${TEAM_LABELS_AR[r.team_id]}"`,
        r.ads,
        r.data,
        r.clients,
        r.visits,
        ratio,
      ].join(',');
    });
    lines.push(
      ['"الإجمالي"', '""', totals.ads, totals.data, totals.clients, totals.visits, `${totals.ratio}%`].join(',')
    );
    const bom = '\uFEFF';
    const blob = new Blob([bom + [headers.join(','), ...lines].join('\n')], {
      type: 'text/csv;charset=utf-8;',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `topdeal_team_report_${dateKey || `${selectedYear}_${selectedMonth}`}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    onToast('تم تصدير تقرير أداء الفريق CSV بنجاح', 'success');
  };

  const openTaskModal = (preselectedEmail?: string) => {
    const defaultTarget =
      preselectedEmail ||
      assignableUsers.find((u) => u.email !== currentUser.email)?.email ||
      assignableUsers[0]?.email ||
      '';
    setTaskTargetEmail(defaultTarget);
    setTaskTitle('');
    setTaskDesc('');
    setTaskLeadRef('');
    setTaskPriority('HIGH');
    setTaskModalOpen(true);
  };

  const openEvalModal = (type: EvaluationType, preselectedEmail?: string) => {
    setEvalType(type);
    const candidates = type === 'LEADER_TO_LEADER' ? leaderUsers : assignableUsers;
    const defaultTarget =
      preselectedEmail ||
      candidates.find((u) => u.email !== currentUser.email)?.email ||
      candidates[0]?.email ||
      '';
    setEvalTargetEmail(defaultTarget);
    setEvalRating(5);
    setEvalNote('');
    setEvalDateKey(dateKey || '2026-12-16');
    setEvalModalOpen(true);
  };

  const handleTaskSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const target = teamUsers.find((u) => u.email === taskTargetEmail);
    if (!target || !taskTitle.trim()) return;
    setSubmittingTask(true);
    try {
      await onCreateTask({
        title: taskTitle.trim(),
        description: taskDesc.trim() || 'متابعة العملاء وتحديث الفيدباك في الموعد المحدد.',
        assigned_to_email: target.email,
        assigned_to_name: target.display_name,
        team_id: target.team_id || 'independent',
        due_date: taskDueDate,
        priority: taskPriority,
        lead_ref: taskLeadRef.trim() || undefined,
      });
      setTaskModalOpen(false);
    } finally {
      setSubmittingTask(false);
    }
  };

  const handleEvalSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const target = teamUsers.find((u) => u.email === evalTargetEmail);
    if (!target || !evalNote.trim()) return;
    setSubmittingEval(true);
    try {
      await onCreateEvaluation({
        target_email: target.email,
        target_name: target.display_name,
        team_id: target.team_id || 'independent',
        rating: evalRating,
        note: evalNote.trim(),
        eval_type: evalType,
        date_key: evalDateKey,
      });
      setEvalModalOpen(false);
    } finally {
      setSubmittingEval(false);
    }
  };

  const handleReassignInline = async (leadId: number, email: string) => {
    const target = teamUsers.find((u) => u.email === email);
    if (!target) return;
    setReassignBusyLeadId(leadId);
    try {
      await onReassignLead(leadId, target);
    } finally {
      setReassignBusyLeadId(null);
    }
  };

  // Grouping helper for "جدول السيلز والمعاينات"
  const groupedReps = useMemo(() => {
    const order: TeamId[] = ['abdo', 'farah', 'independent'];
    return order
      .map((tid) => ({
        teamId: tid,
        label: TEAM_LABELS_AR[tid],
        leaderLabel:
          tid === 'abdo'
            ? 'تيم ليدر: Abdo Taha'
            : tid === 'farah'
              ? 'تيم ليدر: Farah Hammam'
              : 'متابعة مباشرة: م. سيف الدين (بدون فريق)',
        rows: metrics.rows.filter((r) => r.team_id === tid),
      }))
      .filter((g) => g.rows.length > 0);
  }, [metrics.rows]);

  return (
    <div className="space-y-4 sm:space-y-5">
      {/* Top Executive & Team Leader Header */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-4 sm:p-5 space-y-4">
        <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-lg sm:text-2xl font-extrabold text-slate-900 dark:text-white tracking-tight">
                تقرير أداء الفريق ومتابعة القادة
              </h1>
              <span className="px-2.5 py-0.5 rounded-lg text-[11px] font-bold bg-[#D4AF37]/15 text-[#9c7d1d] dark:text-[#D4AF37]">
                {ORG_ROLE_LABELS_AR[currentUser.org_role || 'SALES_REP']}
              </span>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 flex flex-wrap items-center gap-1.5">
              <span>{scopeDescription}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono-tabular">
                آخر تحديث: {formatDateTimeShort(lastSyncedAt)}
              </span>
            </p>
          </div>

          {/* Primary Action Buttons (Thumb-friendly min-h-[44px]) */}
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <button
                type="button"
                onClick={() => setAlertsOpen((v) => !v)}
                aria-label="تنبيهات مصادر البيانات"
                className="relative min-h-[44px] min-w-[44px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0F172A] text-amber-600 dark:text-amber-400 flex items-center justify-center cursor-pointer hover:border-[#D4AF37]"
              >
                <Bell className="w-4 h-4" />
                {activeAlerts.length > 0 && (
                  <span className="absolute -top-1 -left-1 min-w-4 h-4 px-1 rounded-full bg-amber-500 text-slate-950 text-[10px] font-extrabold font-mono-tabular flex items-center justify-center">
                    {activeAlerts.length}
                  </span>
                )}
              </button>
              {alertsOpen && (
                <div className="absolute left-0 sm:right-auto mt-2 w-72 sm:w-80 z-30 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0F172A] shadow-2xl p-3 space-y-2">
                  <div className="flex items-center justify-between text-xs font-extrabold text-slate-900 dark:text-white">
                    <span>تنبيهات المصادر والمتابعة</span>
                    <button
                      type="button"
                      onClick={() => setAlertsOpen(false)}
                      className="text-slate-400 hover:text-slate-700 dark:hover:text-white cursor-pointer"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                  {activeAlerts.length === 0 ? (
                    <p className="text-xs text-emerald-600 dark:text-emerald-400">
                      كل مصادر البيانات متزامنة ولا توجد تنبيهات.
                    </p>
                  ) : (
                    activeAlerts.map((a) => (
                      <div
                        key={a.id}
                        className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-2 text-[11px] text-amber-800 dark:text-amber-200 leading-relaxed"
                      >
                        {a.text}
                      </div>
                    ))
                  )}
                </div>
              )}
            </div>

            {canLeadActions && (
              <>
                <button
                  type="button"
                  onClick={() => openTaskModal()}
                  className="min-h-[44px] inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 text-xs font-extrabold cursor-pointer transition-colors whitespace-nowrap"
                >
                  <Plus className="w-4 h-4" />
                  <span>توزيع مهمة</span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    openEvalModal(isManagerOrExec ? 'LEADER_TO_LEADER' : 'SALES_REVIEW')
                  }
                  className="min-h-[44px] inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-violet-600 hover:bg-violet-700 text-white text-xs font-extrabold cursor-pointer transition-colors whitespace-nowrap"
                >
                  <MessageSquarePlus className="w-4 h-4" />
                  <span>إضافة تقييم وملاحظة</span>
                </button>
              </>
            )}

            <button
              type="button"
              onClick={() => {
                setFarahUrlInput(farahSheetUrl || DEFAULT_FARAH_SHEET_URL);
                setAbdoUrlInput(abdoSheetUrl || '');
                setSheetsModalOpen(true);
              }}
              className="min-h-[44px] inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-emerald-500/40 bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 text-xs font-extrabold cursor-pointer transition-colors whitespace-nowrap"
            >
              <FileSpreadsheet className="w-4 h-4" />
              <span>شيت فرح وعبده</span>
            </button>

            <button
              type="button"
              onClick={handleExportCsv}
              className="min-h-[44px] inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0F172A] hover:border-[#D4AF37] text-slate-700 dark:text-slate-200 text-xs font-bold cursor-pointer transition-colors whitespace-nowrap"
            >
              <Download className="w-4 h-4" />
              <span className="hidden sm:inline">تصدير CSV</span>
            </button>

            <button
              type="button"
              disabled={syncingSheets}
              onClick={() =>
                onSyncGoogleSheets({
                  farahSheetUrl: farahSheetUrl || DEFAULT_FARAH_SHEET_URL,
                  abdoSheetUrl,
                })
              }
              className="min-h-[44px] inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#D4AF37] hover:bg-[#c5a02e] text-[#0F172A] text-xs font-extrabold cursor-pointer disabled:opacity-60 transition-colors whitespace-nowrap"
            >
              <RefreshCw className={`w-4 h-4 ${syncingSheets ? 'animate-spin' : ''}`} />
              <span>{syncingSheets ? 'جاري المزامنة...' : 'تحديث البيانات'}</span>
            </button>
          </div>
        </div>

        {/* Filter Bar: Daily Date + Month + Year + Team Segmented Control + Sales Select */}
        <div className="flex flex-col lg:flex-row lg:items-center gap-2.5 pt-2 border-t border-slate-100 dark:border-slate-800/80">
          {/* Daily Filter */}
          <div className="flex items-center gap-1.5">
            <div className="relative flex-1 sm:flex-initial">
              <Calendar className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="date"
                aria-label="فلتر اليوم"
                value={dateKey}
                onChange={(e) => setDateKey(e.target.value)}
                className="w-full sm:w-44 min-h-[44px] pr-9 pl-2.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0F172A] text-xs font-bold font-mono-tabular text-slate-900 dark:text-white focus:outline-none focus:border-[#D4AF37]"
              />
            </div>
            <button
              type="button"
              onClick={() => setDateKey(dateKey ? '' : cairoToday)}
              className={`min-h-[44px] px-3 rounded-xl border text-xs font-extrabold cursor-pointer whitespace-nowrap ${
                dateKey
                  ? 'border-[#D4AF37] bg-[#D4AF37]/15 text-[#9c7d1d] dark:text-[#D4AF37]'
                  : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0F172A] text-slate-600 dark:text-slate-300'
              }`}
            >
              {dateKey ? 'مسح اليوم' : 'فلتر اليوم'}
            </button>
          </div>

          {/* Month & Year */}
          <div className="flex items-center gap-2">
            <select
              aria-label="الشهر"
              disabled={Boolean(dateKey)}
              value={selectedMonth}
              onChange={(e) => setSelectedMonth(Number(e.target.value))}
              className="flex-1 sm:flex-initial min-h-[44px] px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0F172A] text-xs font-bold text-slate-900 dark:text-white focus:outline-none focus:border-[#D4AF37] disabled:opacity-50"
            >
              {ARABIC_MONTHS.map((label, idx) => (
                <option key={label} value={idx}>
                  {label}
                </option>
              ))}
            </select>

            <select
              aria-label="السنة"
              disabled={Boolean(dateKey)}
              value={selectedYear}
              onChange={(e) => setSelectedYear(Number(e.target.value))}
              className="min-h-[44px] px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0F172A] text-xs font-bold font-mono-tabular text-slate-900 dark:text-white focus:outline-none focus:border-[#D4AF37] disabled:opacity-50"
            >
              {[2025, 2026, 2027].map((y) => (
                <option key={y} value={y}>
                  {y}
                </option>
              ))}
            </select>
          </div>

          {/* Team Segmented Filter (كل الفرق | بدون فريق | فريق عبده | فريق فرح) */}
          <div className="flex items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800 overflow-x-auto">
            {(
              [
                { id: 'ALL', label: 'كل الفرق' },
                { id: 'independent', label: 'بدون فريق' },
                { id: 'abdo', label: 'فريق عبده' },
                { id: 'farah', label: 'فريق فرح' },
              ] as const
            ).map((opt) => {
              const disabled = !isManagerOrExec && isTeamLeader && currentUser.team_id !== opt.id;
              const active = effectiveTeamFilter === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  disabled={disabled}
                  onClick={() => {
                    setTeamFilter(opt.id);
                    setSalesFilter('ALL');
                  }}
                  className={`min-h-[36px] px-3 py-1.5 rounded-lg text-xs font-extrabold whitespace-nowrap transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                    active
                      ? 'bg-slate-900 text-white dark:bg-[#D4AF37] dark:text-[#0F172A]'
                      : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>

          {/* Sales Dropdown */}
          <select
            aria-label="تصفية حسب السيلز"
            value={salesFilter}
            onChange={(e) => setSalesFilter(e.target.value)}
            className="min-h-[44px] px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0F172A] text-xs font-bold text-slate-900 dark:text-white focus:outline-none focus:border-[#D4AF37] lg:mr-auto"
          >
            <option value="ALL">كل السيلز ({availableSalesOptions.length})</option>
            {availableSalesOptions.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </div>

        {/* Sub-Tabs Navigation */}
        <div className="flex items-center gap-2 overflow-x-auto pb-0.5">
          {(
            [
              { id: 'dashboard', label: 'لوحة الأداء', icon: ClipboardCheck },
              { id: 'sales_inspections', label: 'جدول السيلز والمعاينات', icon: Users },
              {
                id: 'tasks_reviews',
                label: `المهام والتقييمات (${visibleTasks.filter((t) => t.status !== 'DONE').length})`,
                icon: ShieldCheck,
              },
            ] as const
          ).map((t) => {
            const Icon = t.icon;
            const active = subView === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setSubView(t.id)}
                className={`min-h-[44px] inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-extrabold whitespace-nowrap cursor-pointer border transition-colors ${
                  active
                    ? 'border-[#D4AF37] bg-[#D4AF37]/15 text-[#9c7d1d] dark:text-[#D4AF37]'
                    : 'border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0F172A] text-slate-600 dark:text-slate-300 hover:border-slate-300 dark:hover:border-slate-700'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span>{t.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Warning / Data Source Strip */}
      {activeAlerts.length > 0 && (
        <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-amber-800 dark:text-amber-200">
          <div className="flex items-center gap-2 font-bold">
            <AlertTriangle className="w-4 h-4 shrink-0 text-amber-600 dark:text-amber-400" />
            <span>
              {metrics.isDailyMode
                ? `وضع الفلتر اليومي نشط ليوم ${dateKey} — يعرض العملاء والمعاينات المسجلة في هذا اليوم.`
                : activeAlerts[0].text}
            </span>
          </div>
          <button
            type="button"
            onClick={() => {
              setFarahUrlInput(farahSheetUrl || DEFAULT_FARAH_SHEET_URL);
              setAbdoUrlInput(abdoSheetUrl || '');
              setSheetsModalOpen(true);
            }}
            className="text-xs font-extrabold underline hover:no-underline cursor-pointer self-start sm:self-auto whitespace-nowrap"
          >
            إعدادات شيت فرح وعبده
          </button>
        </div>
      )}

      {/* ===================================================================== */}
      {/* SUB-VIEW 1: لوحة الأداء (5 KPIs + Per-Sales Table/Cards + Monthly Bar) */}
      {/* ===================================================================== */}
      {subView === 'dashboard' && (
        <div className="space-y-4 sm:space-y-5">
          {/* 5 KPI Cards matching user layout */}
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
            {[
              { label: 'الإعلانات', value: totals.ads, accent: 'text-slate-900 dark:text-white' },
              { label: 'الداتا', value: totals.data, accent: 'text-slate-900 dark:text-white' },
              { label: 'العملاء', value: totals.clients, accent: 'text-sky-600 dark:text-sky-400' },
              { label: 'المعاينات', value: totals.visits, accent: 'text-amber-600 dark:text-amber-400' },
              {
                label: 'معاينات ÷ عملاء',
                value: `${totals.ratio}%`,
                accent: 'text-emerald-600 dark:text-emerald-400',
              },
            ].map((kpi) => (
              <div
                key={kpi.label}
                className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-4 flex flex-col justify-between gap-2"
              >
                <span className="text-xs font-bold text-slate-500 dark:text-slate-400">
                  {kpi.label}
                </span>
                <span className={`text-2xl sm:text-3xl font-extrabold font-mono-tabular ${kpi.accent}`}>
                  {kpi.value}
                </span>
              </div>
            ))}
          </div>

          {/* Per-Sales Ads & Data Performance (Mobile Cards + Desktop Table) */}
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] overflow-hidden">
            <div className="px-4 sm:px-5 py-3.5 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
              <h2 className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white">
                الإعلانات والداتا لكل سيلز
              </h2>
              <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400 font-mono-tabular">
                {metrics.rows.length} عضو
              </span>
            </div>

            {loading ? (
              <div className="p-6 text-center text-xs text-slate-500">جاري تحميل مؤشرات الفريق...</div>
            ) : metrics.rows.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-500 dark:text-slate-400">
                لا توجد بيانات مطابقة للفلاتر المختارة.
              </div>
            ) : (
              <>
                {/* Mobile Cards (< md) */}
                <div className="md:hidden divide-y divide-slate-100 dark:divide-slate-800">
                  {metrics.rows.map((row) => {
                    const ratio = row.clients > 0 ? `${Math.round((row.visits / row.clients) * 100)}%` : '—';
                    return (
                      <div key={row.id} className="p-4 space-y-2.5">
                        <div className="flex items-center justify-between gap-2">
                          <div>
                            <div className="text-sm font-extrabold text-slate-900 dark:text-white">
                              {row.sales_name}
                            </div>
                            <div className="text-[11px] font-bold text-slate-500 dark:text-slate-400">
                              {TEAM_LABELS_AR[row.team_id]}
                            </div>
                          </div>
                          <span className="px-2.5 py-1 rounded-lg bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 text-xs font-extrabold font-mono-tabular">
                            تحويل {ratio}
                          </span>
                        </div>
                        <div className="grid grid-cols-4 gap-2 text-center">
                          <div className="rounded-lg bg-slate-50 dark:bg-[#0F172A] py-1.5">
                            <div className="text-[10px] text-slate-500">إعلانات</div>
                            <div className="text-xs font-extrabold font-mono-tabular">{row.ads}</div>
                          </div>
                          <div className="rounded-lg bg-slate-50 dark:bg-[#0F172A] py-1.5">
                            <div className="text-[10px] text-slate-500">داتا</div>
                            <div className="text-xs font-extrabold font-mono-tabular">{row.data}</div>
                          </div>
                          <div className="rounded-lg bg-slate-50 dark:bg-[#0F172A] py-1.5">
                            <div className="text-[10px] text-slate-500">العملاء</div>
                            <div className="text-xs font-extrabold font-mono-tabular text-sky-600 dark:text-sky-400">
                              {row.clients || '—'}
                            </div>
                          </div>
                          <div className="rounded-lg bg-slate-50 dark:bg-[#0F172A] py-1.5">
                            <div className="text-[10px] text-slate-500">معاينات</div>
                            <div className="text-xs font-extrabold font-mono-tabular text-amber-600 dark:text-amber-400">
                              {row.visits}
                            </div>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                  <div className="p-4 bg-slate-50 dark:bg-[#0F172A] flex items-center justify-between text-xs font-extrabold">
                    <span>الإجمالي ({metrics.rows.length})</span>
                    <span className="font-mono-tabular">
                      إعلانات {totals.ads} · داتا {totals.data} · عملاء {totals.clients} · معاينات {totals.visits} ({totals.ratio}%)
                    </span>
                  </div>
                </div>

                {/* Desktop Table (md+) */}
                <div className="hidden md:block overflow-x-auto">
                  <table className="w-full text-right text-xs">
                    <thead>
                      <tr className="bg-slate-50 dark:bg-[#0F172A] text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800">
                        <th className="px-4 py-3 font-bold">السيلز</th>
                        <th className="px-4 py-3 font-bold">الفريق</th>
                        <th className="px-4 py-3 font-bold">الإعلانات</th>
                        <th className="px-4 py-3 font-bold">الداتا</th>
                        <th className="px-4 py-3 font-bold">العملاء</th>
                        <th className="px-4 py-3 font-bold">المعاينات</th>
                        <th className="px-4 py-3 font-bold">معاينات ÷ عملاء</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                      {metrics.rows.map((row) => {
                        const ratio =
                          row.clients > 0 ? `${Math.round((row.visits / row.clients) * 100)}%` : '—';
                        return (
                          <tr
                            key={row.id}
                            className="hover:bg-slate-50/80 dark:hover:bg-slate-800/30 transition-colors"
                          >
                            <td className="px-4 py-3 font-extrabold text-slate-900 dark:text-white">
                              {row.sales_name}
                            </td>
                            <td className="px-4 py-3 text-slate-600 dark:text-slate-300 font-semibold">
                              {TEAM_LABELS_AR[row.team_id]}
                            </td>
                            <td className="px-4 py-3 font-mono-tabular font-bold">{row.ads}</td>
                            <td className="px-4 py-3 font-mono-tabular font-bold">{row.data}</td>
                            <td className="px-4 py-3 font-mono-tabular font-bold text-sky-600 dark:text-sky-400">
                              {row.clients > 0 ? row.clients : '—'}
                            </td>
                            <td className="px-4 py-3 font-mono-tabular font-bold text-amber-600 dark:text-amber-400">
                              {row.visits}
                            </td>
                            <td className="px-4 py-3 font-mono-tabular font-extrabold text-emerald-600 dark:text-emerald-400">
                              {ratio}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                    <tfoot>
                      <tr className="bg-slate-100/80 dark:bg-[#0F172A] border-t border-slate-200 dark:border-slate-700 font-extrabold text-slate-900 dark:text-white">
                        <td className="px-4 py-3">الإجمالي</td>
                        <td className="px-4 py-3 text-slate-500">—</td>
                        <td className="px-4 py-3 font-mono-tabular">{totals.ads}</td>
                        <td className="px-4 py-3 font-mono-tabular">{totals.data}</td>
                        <td className="px-4 py-3 font-mono-tabular">{totals.clients}</td>
                        <td className="px-4 py-3 font-mono-tabular">{totals.visits}</td>
                        <td className="px-4 py-3 font-mono-tabular text-emerald-600 dark:text-emerald-400">
                          {totals.ratio}%
                        </td>
                      </tr>
                    </tfoot>
                  </table>
                </div>
              </>
            )}
          </div>

          {/* Month-by-Month Bar Chart (الأداء شهر بشهر) */}
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-4 sm:p-5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white">
                الأداء شهر بشهر ({selectedYear})
              </h2>
              <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400">
                العملاء مقابل المعاينات
              </span>
            </div>
            <div className="h-64 w-full" dir="ltr">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={monthlyChartData} margin={{ top: 10, right: 12, left: 0, bottom: 4 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#334155" opacity={0.2} />
                  <XAxis dataKey="month" tick={{ fontSize: 11, fill: '#94A3B8' }} />
                  <YAxis tick={{ fontSize: 11, fill: '#94A3B8' }} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#0F172A',
                      borderColor: '#334155',
                      borderRadius: '0.75rem',
                      color: '#F8FAFC',
                      fontSize: '12px',
                    }}
                  />
                  <Legend wrapperStyle={{ fontSize: '12px' }} />
                  <Bar dataKey="العملاء" fill="#2563EB" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="المعاينات" fill="#F59E0B" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* SUB-VIEW 2: جدول السيلز والمعاينات (Teams + Independent + Inspections) */}
      {/* ===================================================================== */}
      {subView === 'sales_inspections' && (
        <div className="space-y-5">
          {/* Quick Team Groups & Per-Rep Inspection Counters */}
          {groupedReps.map((group) => (
            <section
              key={group.teamId}
              className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-4 sm:p-5 space-y-3"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-100 dark:border-slate-800">
                <div>
                  <h2 className="text-base font-extrabold text-slate-900 dark:text-white">
                    {group.label}
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">{group.leaderLabel}</p>
                </div>
                {canLeadActions && (
                  <button
                    type="button"
                    onClick={onOpenAssignLead}
                    className="min-h-[40px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#D4AF37] hover:bg-[#c5a02e] text-[#0F172A] text-xs font-extrabold cursor-pointer whitespace-nowrap"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>توزيع عميل على الفريق</span>
                  </button>
                )}
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
                {group.rows.map((rep) => {
                  const repInspections = metrics.filteredInspections.filter(
                    (i) =>
                      i.sales_name.includes(rep.sales_name) ||
                      rep.sales_name.includes(i.sales_name)
                  );
                  return (
                    <div
                      key={rep.id}
                      className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#0F172A] p-3.5 space-y-2.5"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="text-sm font-extrabold text-slate-900 dark:text-white">
                            {rep.sales_name}
                          </div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400">
                            {rep.leader_name || group.label}
                          </div>
                        </div>
                        <span className="px-2 py-0.5 rounded-md bg-amber-500/15 text-amber-700 dark:text-amber-300 text-xs font-extrabold font-mono-tabular">
                          {rep.visits} معاينة
                        </span>
                      </div>

                      <div className="grid grid-cols-4 gap-1.5 text-center text-[11px]">
                        <div className="rounded-lg bg-white dark:bg-[#111827] py-1.5 border border-slate-200/70 dark:border-slate-800">
                          <div className="text-slate-400">إعلانات</div>
                          <div className="font-extrabold font-mono-tabular">{rep.ads}</div>
                        </div>
                        <div className="rounded-lg bg-white dark:bg-[#111827] py-1.5 border border-slate-200/70 dark:border-slate-800">
                          <div className="text-slate-400">عملاء</div>
                          <div className="font-extrabold font-mono-tabular text-sky-600 dark:text-sky-400">
                            {rep.clients}
                          </div>
                        </div>
                        <div className="rounded-lg bg-white dark:bg-[#111827] py-1.5 border border-slate-200/70 dark:border-slate-800">
                          <div className="text-slate-400">مفتوح</div>
                          <div className="font-extrabold font-mono-tabular">{rep.open_leads_count}</div>
                        </div>
                        <div className="rounded-lg bg-white dark:bg-[#111827] py-1.5 border border-slate-200/70 dark:border-slate-800">
                          <div className="text-slate-400">Hot</div>
                          <div className="font-extrabold font-mono-tabular text-orange-500 flex items-center justify-center gap-0.5">
                            <Flame className="w-3 h-3" />
                            <span>{rep.hot_count}</span>
                          </div>
                        </div>
                      </div>

                      {repInspections.length > 0 && (
                        <div className="text-[11px] text-slate-600 dark:text-slate-300 bg-white dark:bg-[#111827] rounded-lg p-2 border border-slate-200/70 dark:border-slate-800">
                          آخر معاينة: <strong>{repInspections[0].client_name}</strong> ({repInspections[0].district} · {repInspections[0].date_key})
                        </div>
                      )}

                      {canLeadActions && rep.email && (
                        <div className="flex items-center gap-2 pt-1">
                          <button
                            type="button"
                            onClick={() => openTaskModal(rep.email)}
                            className="flex-1 min-h-[38px] rounded-lg border border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300 text-[11px] font-extrabold cursor-pointer"
                          >
                            + مهمة
                          </button>
                          <button
                            type="button"
                            onClick={() => openEvalModal('SALES_REVIEW', rep.email)}
                            className="flex-1 min-h-[38px] rounded-lg border border-violet-500/30 bg-violet-500/10 text-violet-700 dark:text-violet-300 text-[11px] font-extrabold cursor-pointer"
                          >
                            + تقييم
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </section>
          ))}

          {/* Detailed Inspections Feed (سجل المعاينات لكل الفريق وبدون فريق) */}
          <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] overflow-hidden">
            <div className="px-4 sm:px-5 py-3.5 border-b border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white">
                  سجل المعاينات التفصيلي ({metrics.filteredInspections.length})
                </h2>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  يعرض معاينات فريق عبده وفريق فرح والسيلز بدون فريق (محمود ماهر، محمد إسماعيل، كامل علاء)
                </p>
              </div>
              {onNavigateLeads && (
                <button
                  type="button"
                  onClick={onNavigateLeads}
                  className="text-xs font-extrabold text-[#9c7d1d] dark:text-[#D4AF37] hover:underline cursor-pointer"
                >
                  فتح صفحة الليدز والعملاء ←
                </button>
              )}
            </div>

            {metrics.filteredInspections.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-500 dark:text-slate-400">
                لا توجد معاينات مسجلة في التاريخ أو الفريق المختار.
              </div>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {metrics.filteredInspections.map((insp) => (
                  <div
                    key={insp.id}
                    className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
                  >
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-extrabold text-slate-900 dark:text-white">
                          {insp.client_name}
                        </span>
                        <span className="px-2 py-0.5 rounded-md bg-amber-500/15 text-amber-700 dark:text-amber-300 text-[11px] font-bold">
                          {insp.sales_name}
                        </span>
                        <span className="px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 text-[11px] font-semibold">
                          {TEAM_LABELS_AR[insp.team_id]}
                        </span>
                        {insp.unit_code && (
                          <span className="font-mono-tabular text-[11px] font-bold text-[#9c7d1d] dark:text-[#D4AF37]">
                            {insp.unit_code}
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-slate-600 dark:text-slate-300">
                        {insp.district} — {insp.notes}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0 text-xs">
                      <span className="font-mono-tabular text-slate-500 dark:text-slate-400">
                        {insp.date_key}
                      </span>
                      <span className="px-2.5 py-1 rounded-lg bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 font-bold">
                        {insp.status}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Quick Reassignment Strip for Team Leaders & Seif */}
          {canLeadActions && metrics.filteredLeads.length > 0 && (
            <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] overflow-hidden">
              <div className="px-4 sm:px-5 py-3.5 border-b border-slate-100 dark:border-slate-800">
                <h2 className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white">
                  توزيع وإسناد العملاء السريع ({Math.min(metrics.filteredLeads.length, 15)})
                </h2>
              </div>
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {metrics.filteredLeads.slice(0, 15).map((lead) => (
                  <div
                    key={lead.doc_id}
                    className="p-3.5 sm:px-5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 text-xs font-extrabold text-slate-900 dark:text-white">
                        <span className="font-mono-tabular text-[#D4AF37]">{lead.ref_code}</span>
                        <span>{lead.client_name}</span>
                        <span className="text-slate-400 font-normal">({lead.interest_district})</span>
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                        الحالة: {lead.status} · المسؤول الحالي: {lead.assigned_sales_name}
                      </div>
                    </div>
                    <select
                      aria-label={`إسناد ${lead.client_name}`}
                      disabled={reassignBusyLeadId === lead.id}
                      value={lead.assigned_sales_email || ''}
                      onChange={(e) => handleReassignInline(lead.id, e.target.value)}
                      className="min-h-[40px] px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0F172A] text-xs font-bold text-slate-900 dark:text-white focus:outline-none focus:border-[#D4AF37]"
                    >
                      {assignableUsers.map((u) => (
                        <option key={u.id} value={u.email}>
                          {u.display_name} ({TEAM_LABELS_AR[u.team_id || 'independent']})
                        </option>
                      ))}
                    </select>
                  </div>
                ))}
              </div>
            </section>
          )}
        </div>
      )}

      {/* ===================================================================== */}
      {/* SUB-VIEW 3: المهام والتقييمات + متابعة القادة (Leader-to-Leader)     */}
      {/* ===================================================================== */}
      {subView === 'tasks_reviews' && (
        <div className="space-y-5">
          {/* 1. Leader-to-Leader Follow-Up (Seif <-> Abdo & Farah) */}
          <section className="rounded-2xl border border-[#D4AF37]/40 bg-white dark:bg-[#111827] p-4 sm:p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
                  <ShieldCheck className="w-5 h-5 text-[#D4AF37]" />
                  <span>متابعة القادة (Leader ↔ Leader) — م. سيف الدين ↔ عبده وفرح</span>
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  متابعة يومية وتقييمات مباشرة بين مدير المبيعات (م. سيف الدين) وقادة الفرق (Abdo Taha و Farah Hammam)
                </p>
              </div>
              {isManagerOrExec && (
                <button
                  type="button"
                  onClick={() => openEvalModal('LEADER_TO_LEADER')}
                  className="min-h-[40px] inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#D4AF37] hover:bg-[#c5a02e] text-[#0F172A] text-xs font-extrabold cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  <span>تسجيل متابعة قائد</span>
                </button>
              )}
            </div>

            {leaderToLeaderEvaluations.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400 py-3">
                لا توجد ملاحظات متابعة بين القادة في هذا النطاق بعد.
              </p>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {leaderToLeaderEvaluations.map((ev) => (
                  <div
                    key={ev.id}
                    className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#0F172A] p-4 space-y-2"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <div className="text-sm font-extrabold text-slate-900 dark:text-white">
                          إلى: {ev.target_name} ({TEAM_LABELS_AR[ev.team_id]})
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">
                          من: {ev.evaluator_name} ({ev.evaluator_role_label}) · {ev.date_key}
                        </div>
                      </div>
                      <div className="flex items-center gap-0.5 text-amber-500" aria-label={`تقييم ${ev.rating} من 5`}>
                        {[1, 2, 3, 4, 5].map((n) => (
                          <Star
                            key={n}
                            className={`w-4 h-4 ${n <= ev.rating ? 'fill-amber-400 text-amber-400' : 'text-slate-300 dark:text-slate-700'}`}
                          />
                        ))}
                      </div>
                    </div>
                    <p className="text-xs text-slate-700 dark:text-slate-200 leading-relaxed">
                      {ev.note}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* 2. Assigned Tasks from Leaders to Sales */}
          <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-4 sm:p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-base font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
                <Clock className="w-5 h-5 text-amber-500" />
                <span>المهام الموزعة على الفريق ({visibleTasks.length})</span>
              </h2>
              {canLeadActions && (
                <button
                  type="button"
                  onClick={() => openTaskModal()}
                  className="min-h-[40px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 text-xs font-extrabold cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  <span>توزيع مهمة جديدة</span>
                </button>
              )}
            </div>

            {visibleTasks.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400 py-4 text-center">
                لا توجد مهام مسجلة لهذا الفلتر.
              </p>
            ) : (
              <div className="space-y-2.5">
                {visibleTasks.map((task) => {
                  const pMeta = PRIORITY_STYLES[task.priority] || PRIORITY_STYLES.MEDIUM;
                  const sMeta = TASK_STATUS_LABEL[task.status] || TASK_STATUS_LABEL.PENDING;
                  const canUpdateTask =
                    canLeadActions ||
                    task.assigned_to_email.toLowerCase() === currentUser.email.toLowerCase();
                  return (
                    <div
                      key={task.id}
                      className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#0F172A] p-3.5 sm:p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    >
                      <div className="space-y-1 min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-extrabold text-slate-900 dark:text-white">
                            {task.title}
                          </span>
                          <span className={`px-2 py-0.5 rounded-md border text-[10px] font-bold ${pMeta.cls}`}>
                            {pMeta.label}
                          </span>
                          <span className={`px-2 py-0.5 rounded-md border text-[10px] font-bold ${sMeta.cls}`}>
                            {sMeta.label}
                          </span>
                          {task.lead_ref && (
                            <span className="font-mono-tabular text-[11px] font-bold text-[#D4AF37]">
                              عميل {task.lead_ref}
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                          {task.description}
                        </p>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 flex flex-wrap items-center gap-2">
                          <span>إلى: <strong className="text-slate-700 dark:text-slate-200">{task.assigned_to_name}</strong></span>
                          <span>·</span>
                          <span>من: {task.assigned_by_name}</span>
                          <span>·</span>
                          <span className="font-mono-tabular">استحقاق: {task.due_date}</span>
                        </div>
                      </div>

                      {canUpdateTask && (
                        <div className="flex items-center gap-1.5 shrink-0">
                          {(['PENDING', 'IN_PROGRESS', 'DONE'] as TaskStatus[]).map((st) => (
                            <button
                              key={st}
                              type="button"
                              onClick={() => onUpdateTaskStatus(task.id, st)}
                              className={`min-h-[38px] px-2.5 py-1.5 rounded-lg text-[11px] font-bold cursor-pointer border transition-colors ${
                                task.status === st
                                  ? 'border-emerald-500 bg-emerald-600 text-white'
                                  : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-[#111827] text-slate-600 dark:text-slate-300 hover:border-[#D4AF37]'
                              }`}
                            >
                              {st === 'PENDING' ? 'انتظار' : st === 'IN_PROGRESS' ? 'جاري' : 'تم'}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* 3. Sales Feedback & Star Ratings */}
          <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-4 sm:p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-base font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
                <Star className="w-5 h-5 text-violet-500" />
                <span>تقييمات وملاحظات السيلز ({salesReviewEvaluations.length})</span>
              </h2>
              {canLeadActions && (
                <button
                  type="button"
                  onClick={() => openEvalModal('SALES_REVIEW')}
                  className="min-h-[40px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-violet-600 hover:bg-violet-700 text-white text-xs font-extrabold cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  <span>تقييم سيلز</span>
                </button>
              )}
            </div>

            {salesReviewEvaluations.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400 py-4 text-center">
                لا توجد تقييمات سيلز في هذا النطاق بعد.
              </p>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {salesReviewEvaluations.map((ev) => (
                  <div
                    key={ev.id}
                    className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#0F172A] p-4 space-y-2"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <div className="text-sm font-extrabold text-slate-900 dark:text-white">
                          {ev.target_name}
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">
                          بواسطة: {ev.evaluator_name} · {TEAM_LABELS_AR[ev.team_id]} · {ev.date_key}
                        </div>
                      </div>
                      <div className="flex items-center gap-0.5">
                        {[1, 2, 3, 4, 5].map((n) => (
                          <Star
                            key={n}
                            className={`w-4 h-4 ${n <= ev.rating ? 'fill-amber-400 text-amber-400' : 'text-slate-300 dark:text-slate-700'}`}
                          />
                        ))}
                      </div>
                    </div>
                    <p className="text-xs text-slate-700 dark:text-slate-200 leading-relaxed">
                      {ev.note}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}

      {/* ===================================================================== */}
      {/* MODAL 1: توزيع مهمة (Bottom Sheet on Mobile)                          */}
      {/* ===================================================================== */}
      {taskModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/70 backdrop-blur-xs sm:p-4"
          onClick={() => setTaskModalOpen(false)}
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={handleTaskSubmit}
            onClick={(e) => e.stopPropagation()}
            className="w-full sm:max-w-lg rounded-t-3xl sm:rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] shadow-2xl p-5 space-y-4 max-h-[92dvh] overflow-y-auto"
          >
            <div className="flex items-center justify-between pb-2 border-b border-slate-100 dark:border-slate-800">
              <h3 className="text-base font-extrabold text-slate-900 dark:text-white">
                توزيع مهمة جديدة
              </h3>
              <button
                type="button"
                onClick={() => setTaskModalOpen(false)}
                className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-slate-400 hover:text-slate-800 dark:hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-3">
              <div className="space-y-1">
                <label className="text-xs font-bold text-slate-700 dark:text-slate-300">
                  المكلف بالمهمة (سيلز / تيم ليدر) *
                </label>
                <select
                  required
                  value={taskTargetEmail}
                  onChange={(e) => setTaskTargetEmail(e.target.value)}
                  className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#1E293B] text-sm font-bold text-slate-900 dark:text-white"
                >
                  {assignableUsers.map((u) => (
                    <option key={u.id} value={u.email}>
                      {u.display_name} ({TEAM_LABELS_AR[u.team_id || 'independent']})
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1">
                <label className="text-xs font-bold text-slate-700 dark:text-slate-300">
                  عنوان المهمة *
                </label>
                <input
                  type="text"
                  required
                  value={taskTitle}
                  onChange={(e) => setTaskTitle(e.target.value)}
                  placeholder="مثال: متابعة عملاء البروج وتحديد معاينات الغد"
                  className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#1E293B] text-sm text-slate-900 dark:text-white"
                />
              </div>

              <div className="space-y-1">
                <label className="text-xs font-bold text-slate-700 dark:text-slate-300">
                  التفاصيل والتعليمات
                </label>
                <textarea
                  rows={3}
                  value={taskDesc}
                  onChange={(e) => setTaskDesc(e.target.value)}
                  placeholder="اكتب المطلوب من السيلز..."
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#1E293B] text-sm text-slate-900 dark:text-white"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <div className="space-y-1">
                  <label className="text-xs font-bold text-slate-700 dark:text-slate-300">
                    تاريخ الاستحقاق
                  </label>
                  <input
                    type="date"
                    value={taskDueDate}
                    onChange={(e) => setTaskDueDate(e.target.value)}
                    className="w-full min-h-[44px] px-2.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#1E293B] text-xs font-mono-tabular text-slate-900 dark:text-white"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-bold text-slate-700 dark:text-slate-300">
                    الأولوية
                  </label>
                  <select
                    value={taskPriority}
                    onChange={(e) => setTaskPriority(e.target.value as TaskPriority)}
                    className="w-full min-h-[44px] px-2.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#1E293B] text-xs font-bold text-slate-900 dark:text-white"
                  >
                    <option value="HIGH">عالية</option>
                    <option value="MEDIUM">متوسطة</option>
                    <option value="LOW">عادية</option>
                  </select>
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-bold text-slate-700 dark:text-slate-300">
                    رقم العميل (اختياري)
                  </label>
                  <input
                    type="text"
                    value={taskLeadRef}
                    onChange={(e) => setTaskLeadRef(e.target.value)}
                    placeholder="#9041"
                    dir="ltr"
                    className="w-full min-h-[44px] px-2.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#1E293B] text-xs font-mono-tabular text-slate-900 dark:text-white"
                  />
                </div>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2.5 pt-2">
              <button
                type="submit"
                disabled={submittingTask}
                className="min-h-[46px] rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 text-sm font-extrabold cursor-pointer disabled:opacity-60"
              >
                {submittingTask ? 'جاري الإرسال...' : 'توزيع المهمة'}
              </button>
              <button
                type="button"
                onClick={() => setTaskModalOpen(false)}
                className="min-h-[46px] rounded-xl border border-slate-300 dark:border-slate-700 text-sm font-bold text-slate-700 dark:text-slate-200 cursor-pointer"
              >
                إلغاء
              </button>
            </div>
          </form>
        </div>
      )}

      {/* ===================================================================== */}
      {/* MODAL 2: إضافة تقييم وملاحظة (Sales OR Leader-to-Leader)             */}
      {/* ===================================================================== */}
      {evalModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/70 backdrop-blur-xs sm:p-4"
          onClick={() => setEvalModalOpen(false)}
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={handleEvalSubmit}
            onClick={(e) => e.stopPropagation()}
            className="w-full sm:max-w-lg rounded-t-3xl sm:rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] shadow-2xl p-5 space-y-4 max-h-[92dvh] overflow-y-auto"
          >
            <div className="flex items-center justify-between pb-2 border-b border-slate-100 dark:border-slate-800">
              <h3 className="text-base font-extrabold text-slate-900 dark:text-white">
                إضافة تقييم وملاحظة قيادية
              </h3>
              <button
                type="button"
                onClick={() => setEvalModalOpen(false)}
                className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-slate-400 hover:text-slate-800 dark:hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {isManagerOrExec && (
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setEvalType('LEADER_TO_LEADER');
                    const firstLeader = leaderUsers.find((u) => u.email !== currentUser.email);
                    if (firstLeader) setEvalTargetEmail(firstLeader.email);
                  }}
                  className={`min-h-[44px] rounded-xl border text-xs font-extrabold cursor-pointer ${
                    evalType === 'LEADER_TO_LEADER'
                      ? 'border-[#D4AF37] bg-[#D4AF37]/15 text-[#9c7d1d] dark:text-[#D4AF37]'
                      : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                  }`}
                >
                  متابعة قائد ↔ قائد
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setEvalType('SALES_REVIEW');
                    const firstRep = assignableUsers[0];
                    if (firstRep) setEvalTargetEmail(firstRep.email);
                  }}
                  className={`min-h-[44px] rounded-xl border text-xs font-extrabold cursor-pointer ${
                    evalType === 'SALES_REVIEW'
                      ? 'border-violet-500 bg-violet-500/15 text-violet-700 dark:text-violet-300'
                      : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                  }`}
                >
                  تقييم سيلز
                </button>
              </div>
            )}

            <div className="space-y-3">
              <div className="space-y-1">
                <label className="text-xs font-bold text-slate-700 dark:text-slate-300">
                  الشخص المستهدف *
                </label>
                <select
                  required
                  value={evalTargetEmail}
                  onChange={(e) => setEvalTargetEmail(e.target.value)}
                  className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#1E293B] text-sm font-bold text-slate-900 dark:text-white"
                >
                  {(evalType === 'LEADER_TO_LEADER' ? leaderUsers : assignableUsers).map((u) => (
                    <option key={u.id} value={u.email}>
                      {u.display_name} ({TEAM_LABELS_AR[u.team_id || 'independent']})
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex items-center justify-between gap-3">
                <div className="space-y-1">
                  <label className="text-xs font-bold text-slate-700 dark:text-slate-300">
                    التقييم (نجوم)
                  </label>
                  <div className="flex items-center gap-1.5">
                    {[1, 2, 3, 4, 5].map((n) => (
                      <button
                        key={n}
                        type="button"
                        onClick={() => setEvalRating(n)}
                        className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#1E293B] cursor-pointer"
                      >
                        <Star
                          className={`w-5 h-5 ${n <= evalRating ? 'fill-amber-400 text-amber-400' : 'text-slate-400'}`}
                        />
                      </button>
                    ))}
                  </div>
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-bold text-slate-700 dark:text-slate-300">
                    التاريخ
                  </label>
                  <input
                    type="date"
                    value={evalDateKey}
                    onChange={(e) => setEvalDateKey(e.target.value)}
                    className="min-h-[40px] px-2.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#1E293B] text-xs font-mono-tabular text-slate-900 dark:text-white"
                  />
                </div>
              </div>

              <div className="space-y-1">
                <label className="text-xs font-bold text-slate-700 dark:text-slate-300">
                  الملاحظة / التوجيه *
                </label>
                <textarea
                  rows={3}
                  required
                  value={evalNote}
                  onChange={(e) => setEvalNote(e.target.value)}
                  placeholder="اكتب الفيدباك أو نقاط التحسين والمتابعة..."
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#1E293B] text-sm text-slate-900 dark:text-white"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2.5 pt-2">
              <button
                type="submit"
                disabled={submittingEval}
                className="min-h-[46px] rounded-xl bg-violet-600 hover:bg-violet-700 text-white text-sm font-extrabold cursor-pointer disabled:opacity-60"
              >
                {submittingEval ? 'جاري الحفظ...' : 'حفظ التقييم والملاحظة'}
              </button>
              <button
                type="button"
                onClick={() => setEvalModalOpen(false)}
                className="min-h-[46px] rounded-xl border border-slate-300 dark:border-slate-700 text-sm font-bold text-slate-700 dark:text-slate-200 cursor-pointer"
              >
                إلغاء
              </button>
            </div>
          </form>
        </div>
      )}

      {/* ===================================================================== */}
      {/* MODAL 3: مزامنة شيت فرح وعبده (Google Sheets + CSV Fallback)         */}
      {/* ===================================================================== */}
      {sheetsModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/70 backdrop-blur-xs sm:p-4"
          onClick={() => setSheetsModalOpen(false)}
          role="dialog"
          aria-modal="true"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full sm:max-w-xl rounded-t-3xl sm:rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] shadow-2xl p-5 space-y-4 max-h-[92dvh] overflow-y-auto"
          >
            <div className="flex items-center justify-between pb-2 border-b border-slate-100 dark:border-slate-800">
              <div className="flex items-center gap-2">
                <FileSpreadsheet className="w-5 h-5 text-emerald-500" />
                <div>
                  <h3 className="text-base font-extrabold text-slate-900 dark:text-white">
                    ربط ومزامنة شيتات فرح وعبده (Google Sheets)
                  </h3>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    يقرأ تبويبات Dashboard و Hot Case و Interested و معاينات و Done Deal
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSheetsModalOpen(false)}
                className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-slate-400 hover:text-slate-800 dark:hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-3">
              <div className="space-y-1">
                <label className="text-xs font-bold text-slate-700 dark:text-slate-300">
                  1. رابط شيت فريق فرح (Farah_lead_report)
                </label>
                <input
                  type="url"
                  dir="ltr"
                  value={farahUrlInput}
                  onChange={(e) => setFarahUrlInput(e.target.value)}
                  placeholder={DEFAULT_FARAH_SHEET_URL}
                  className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#1E293B] text-xs font-mono-tabular text-slate-900 dark:text-white"
                />
              </div>

              <div className="space-y-1">
                <label className="text-xs font-bold text-slate-700 dark:text-slate-300">
                  2. رابط شيت فريق عبده (abdo-lead-report)
                </label>
                <input
                  type="url"
                  dir="ltr"
                  value={abdoUrlInput}
                  onChange={(e) => setAbdoUrlInput(e.target.value)}
                  placeholder="https://docs.google.com/spreadsheets/d/..."
                  className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#1E293B] text-xs font-mono-tabular text-slate-900 dark:text-white"
                />
              </div>

              {syncWarnings && syncWarnings.length > 0 && (
                <div className="rounded-xl border border-amber-500/35 bg-amber-500/10 p-3 space-y-1 text-xs text-amber-900 dark:text-amber-200">
                  <div className="font-extrabold flex items-center gap-1.5">
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                    <span>ملاحظات آخر محاولة مزامنة:</span>
                  </div>
                  {syncWarnings.map((w, idx) => (
                    <div key={idx} className="text-[11px] leading-relaxed">
                      • {w}
                    </div>
                  ))}
                </div>
              )}

              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={syncingSheets}
                  onClick={async () => {
                    await onSaveSheetUrls({
                      farahSheetUrl: farahUrlInput.trim(),
                      abdoSheetUrl: abdoUrlInput.trim(),
                    });
                    await onSyncGoogleSheets({
                      farahSheetUrl: farahUrlInput.trim(),
                      abdoSheetUrl: abdoUrlInput.trim(),
                    });
                  }}
                  className="flex-1 min-h-[46px] inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold cursor-pointer disabled:opacity-60"
                >
                  <RefreshCw className={`w-4 h-4 ${syncingSheets ? 'animate-spin' : ''}`} />
                  <span>{syncingSheets ? 'جاري قراءة الشيتين...' : 'مزامنة Google Sheets الآن'}</span>
                </button>
                {onConnectGoogleAndSync && (
                  <button
                    type="button"
                    disabled={syncingSheets}
                    onClick={async () => {
                      await onSaveSheetUrls({
                        farahSheetUrl: farahUrlInput.trim(),
                        abdoSheetUrl: abdoUrlInput.trim(),
                      });
                      await onConnectGoogleAndSync({
                        farahSheetUrl: farahUrlInput.trim(),
                        abdoSheetUrl: abdoUrlInput.trim(),
                      });
                    }}
                    className="min-h-[46px] px-4 py-2 rounded-xl bg-slate-900 dark:bg-[#D4AF37] text-white dark:text-[#0F172A] text-xs font-extrabold cursor-pointer disabled:opacity-60"
                  >
                    دخول Google للشيت الخاص
                  </button>
                )}
                <button
                  type="button"
                  onClick={async () => {
                    await onSaveSheetUrls({
                      farahSheetUrl: farahUrlInput.trim(),
                      abdoSheetUrl: abdoUrlInput.trim(),
                    });
                    onToast('تم حفظ روابط الشيتات بنجاح', 'success');
                  }}
                  className="min-h-[46px] px-4 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-bold text-slate-700 dark:text-slate-200 cursor-pointer"
                >
                  حفظ الروابط فقط
                </button>
              </div>
            </div>

            {/* Collapsible Manual CSV/TSV Paste Fallback */}
            <div className="border-t border-slate-100 dark:border-slate-800 pt-3">
              <button
                type="button"
                onClick={() => setCsvOpen((v) => !v)}
                className="text-xs font-extrabold text-[#9c7d1d] dark:text-[#D4AF37] hover:underline cursor-pointer"
              >
                {csvOpen ? 'إخفاء الاستيراد اليدوي (CSV / Copy-Paste)' : 'استيراد يدوي سريع (لصق صفوف من الشيت بدون OAuth)'}
              </button>

              {csvOpen && (
                <div className="mt-3 space-y-2.5">
                  <div className="grid grid-cols-2 gap-2">
                    <select
                      value={csvTeam}
                      onChange={(e) => setCsvTeam(e.target.value as 'farah' | 'abdo')}
                      className="min-h-[40px] px-3 py-1.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#1E293B] text-xs font-bold"
                    >
                      <option value="farah">فريق فرح (Farah_lead_report)</option>
                      <option value="abdo">فريق عبده (abdo-lead-report)</option>
                    </select>
                    <select
                      value={csvTabHint}
                      onChange={(e) => setCsvTabHint(e.target.value)}
                      className="min-h-[40px] px-3 py-1.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#1E293B] text-xs font-bold"
                    >
                      <option value="معاينات">تبويب معاينات</option>
                      <option value="Hot Case">تبويب Hot Case</option>
                      <option value="Interested">تبويب Interested</option>
                      <option value="Done Deal">تبويب Done Deal</option>
                      <option value="Not Interested">تبويب Not Interested</option>
                      <option value="Low Budget">تبويب Low Budget</option>
                    </select>
                  </div>
                  <textarea
                    rows={4}
                    value={csvText}
                    onChange={(e) => setCsvText(e.target.value)}
                    placeholder="الصق هنا الصفوف المنسوخة من Google Sheets متضمنة صف العناوين (السيلز، Date، العميل، رقم التواصل...)"
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#1E293B] text-xs font-mono-tabular"
                  />
                  <button
                    type="button"
                    disabled={!csvText.trim()}
                    onClick={() => {
                      onImportCsvFallback({ team: csvTeam, csvText, tabHint: csvTabHint });
                      setCsvText('');
                      setSheetsModalOpen(false);
                    }}
                    className="min-h-[42px] px-4 py-2 rounded-xl bg-[#D4AF37] hover:bg-[#c5a02e] text-[#0F172A] text-xs font-extrabold cursor-pointer disabled:opacity-50"
                  >
                    استيراد الصفوف الآن
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
