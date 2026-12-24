import { useMemo, useState } from 'react';
import {
  Calendar,
  CalendarPlus,
  Check,
  ChevronDown,
  ChevronUp,
  Clock,
  Copy,
  Flame,
  History,
  Lock,
  MessageCircle,
  MessageSquarePlus,
  Phone,
  Plus,
  Search,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import {
  TEAM_LABELS_AR,
  type DemoUserProfile,
  type Lead,
  type LeadOrigin,
  type LeadStatus,
  type TeamId,
} from '../types';
import { formatEgp } from '../utils/format';
import { getLeadOrigin } from '../utils/leadOrigin';
import { matchesAnyField } from '../utils/searchNormalize';

export interface LeadFeedbackSubmitPayload {
  text: string;
  status: LeadStatus;
  is_hot: boolean;
  next_followup_at: string | null;
  next_followup_type: string | null;
}

interface LeadsTabProps {
  leads: Lead[];
  currentUser: DemoUserProfile;
  teamUsers: DemoUserProfile[];
  loading: boolean;
  onUpdateStatus: (leadId: number, status: LeadStatus) => Promise<void>;
  onSubmitFeedback: (leadId: number, payload: LeadFeedbackSubmitPayload) => Promise<void>;
  onReassignLead: (leadId: number, targetUser: DemoUserProfile) => Promise<void>;
  onRequestLeadPhone: (leadRef: string, reason: string) => Promise<void>;
  onOpenBuyerModal: () => void;
  onToast: (message: string, tone?: 'success' | 'info' | 'error') => void;
  /**
   * The leads come from the sales manager's distribution sheet (already scoped per user by the
   * server): no own/distributed split, and assignment uses the sheet's own names.
   */
  distributedMode?: boolean;
  /** names the current user may assign to (distributed mode) */
  assignOptions?: Array<{ value: string; label: string }>;
  canAssignLead?: (lead: Lead) => boolean;
  /** current assignee value of a lead (distributed mode) */
  assignValueOf?: (lead: Lead) => string;
  onAssignOption?: (leadId: number, value: string) => void;
  /** show the green "add lead" button (default: yes) */
  canAdd?: boolean;
}

const ALL_LEAD_STATUSES: LeadStatus[] = [
  'جديد',
  'متابعة',
  'معاينة',
  'تفاوض',
  'تم البيع',
  'غير مهتم',
  'ميزانية قليلة',
];

const QUICK_FEEDBACK_CHIPS = [
  'ماردش',
  'كلمته ومهتم',
  'طلب معاينة',
  'هيفكر',
  'الميزانية قليلة',
  'مش مهتم',
];

const FOLLOWUP_TYPES = ['متابعة', 'معاينة', 'مكالمة', 'تفاوض'];

function formatFollowUpArabic(isoLocal: string | null | undefined): string {
  if (!isoLocal) return '—';
  const m = isoLocal.match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/);
  if (m) {
    return `${m[3]}/${m[2]}/${m[1]} ${m[4]}:${m[5]}`;
  }
  const d = new Date(isoLocal);
  if (Number.isNaN(d.getTime())) return isoLocal;
  const dd = String(d.getDate()).padStart(2, '0');
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const yy = d.getFullYear();
  const hh = String(d.getHours()).padStart(2, '0');
  const mi = String(d.getMinutes()).padStart(2, '0');
  return `${dd}/${mm}/${yy} ${hh}:${mi}`;
}

function formatFeedbackTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const hh = String(d.getHours()).padStart(2, '0');
  const mi = String(d.getMinutes()).padStart(2, '0');
  return `${d.getDate()}/${d.getMonth() + 1} ${hh}:${mi}`;
}

function buildGoogleCalendarUrl(params: {
  clientName: string;
  phone: string;
  district: string;
  type: string;
  dateStr: string;
  timeStr: string;
  notes: string;
}): string | null {
  if (!params.dateStr) return null;
  const time = params.timeStr || '15:00';
  const [y, m, d] = params.dateStr.split('-').map(Number);
  const [hh, mm] = time.split(':').map(Number);
  if (!y || !m || !d) return null;
  const start = new Date(y, m - 1, d, hh || 15, mm || 0, 0);
  const end = new Date(start.getTime() + 45 * 60 * 1000);
  const fmt = (dt: Date) =>
    `${dt.getFullYear()}${String(dt.getMonth() + 1).padStart(2, '0')}${String(
      dt.getDate()
    ).padStart(2, '0')}T${String(dt.getHours()).padStart(2, '0')}${String(
      dt.getMinutes()
    ).padStart(2, '0')}00`;
  const title = encodeURIComponent(`توب ديل: ${params.type} — ${params.clientName}`);
  const details = encodeURIComponent(
    `العميل: ${params.clientName}\nالهاتف: ${params.phone}\nالمنطقة: ${params.district}\nملاحظات: ${params.notes}`
  );
  return `https://calendar.google.com/calendar/render?action=TEMPLATE&text=${title}&dates=${fmt(
    start
  )}/${fmt(end)}&details=${details}&ctz=Africa/Cairo`;
}

export function LeadsTab({
  leads,
  currentUser,
  teamUsers,
  loading,
  onUpdateStatus,
  onSubmitFeedback,
  onReassignLead,
  onRequestLeadPhone,
  onOpenBuyerModal,
  onToast,
  distributedMode = false,
  assignOptions = [],
  canAssignLead,
  assignValueOf,
  onAssignOption,
  canAdd = true,
}: LeadsTabProps) {
  const [search, setSearch] = useState('');
  const [filterMode, setFilterMode] = useState<'ALL' | 'HOT' | 'SCHEDULED' | LeadStatus>('ALL');
  const [teamFilter, setTeamFilter] = useState<'ALL' | TeamId>('ALL');
  const [salesFilter, setSalesFilter] = useState<string>('ALL');
  const [originFilter, setOriginFilter] = useState<'ALL' | LeadOrigin>('ALL');
  const [channelFilter, setChannelFilter] = useState<string>('ALL');
  const [expandedHistoryIds, setExpandedHistoryIds] = useState<Record<number, boolean>>({});
  const [copiedId, setCopiedId] = useState<number | null>(null);

  // Phone Request Bottom Sheet
  const [requestTarget, setRequestTarget] = useState<Lead | null>(null);
  const [reason, setReason] = useState('');
  const [submittingReq, setSubmittingReq] = useState(false);

  // Feedback & Next Follow-Up Bottom Sheet
  const [feedbackTarget, setFeedbackTarget] = useState<Lead | null>(null);
  const [fbText, setFbText] = useState('');
  const [fbStatus, setFbStatus] = useState<LeadStatus>('متابعة');
  const [fbIsHot, setFbIsHot] = useState(false);
  const [fbDate, setFbDate] = useState('');
  const [fbTime, setFbTime] = useState('');
  const [fbType, setFbType] = useState('متابعة');
  const [fbCancelFollowup, setFbCancelFollowup] = useState(false);
  const [submittingFb, setSubmittingFb] = useState(false);

  const isManagerOrExec =
    currentUser.role === 'CEO' ||
    currentUser.role === 'ADMIN' ||
    currentUser.org_role === 'SALES_MANAGER';
  const isTeamLeader = currentUser.org_role === 'TEAM_LEADER';
  const canManageTeam = isManagerOrExec || isTeamLeader;

  // Scope leads based on role:
  // - Manager / Exec sees all
  // - Team Leader sees their team + self
  // - Regular Sales Rep sees their assigned leads
  const scopedLeads = useMemo(() => {
    if (distributedMode || isManagerOrExec) return leads;
    if (isTeamLeader && currentUser.team_id) {
      return leads.filter(
        (l) =>
          l.team_id === currentUser.team_id ||
          l.assigned_sales_id === currentUser.id ||
          l.assigned_sales_name.toLowerCase() === currentUser.display_name.toLowerCase()
      );
    }
    return leads.filter(
      (l) =>
        l.assigned_sales_id === currentUser.id ||
        l.assigned_sales_name.toLowerCase() === currentUser.display_name.toLowerCase() ||
        l.assigned_sales_name.toLowerCase() === currentUser.sales_alias.toLowerCase()
    );
  }, [leads, distributedMode, isManagerOrExec, isTeamLeader, currentUser]);

  // Only the sales manager (or admin / CEO) distributes leads — straight to the reps.
  // Team leaders follow up with their team; they don't redistribute.
  const assignableReps = useMemo(() => {
    if (!isManagerOrExec) return [];
    return teamUsers.filter((u) => u.is_active && u.role !== 'VIEWER');
  }, [teamUsers, isManagerOrExec]);

  // Lead origin: brought by the rep himself vs distributed by the sales manager.
  const originCounts = useMemo(() => {
    let own = 0;
    let dist = 0;
    for (const l of scopedLeads) {
      if (getLeadOrigin(l) === 'OWN') own += 1;
      else dist += 1;
    }
    return { ALL: scopedLeads.length, OWN: own, DISTRIBUTED: dist };
  }, [scopedLeads]);

  /** Sub-filter: who distributed it, or which channel an own lead came from. */
  const channelOf = (l: Lead) =>
    getLeadOrigin(l) === 'DISTRIBUTED'
      ? l.assigned_by_name || 'السيلز مانجر'
      : l.origin_channel || 'غير محدد';

  const channelOptions = useMemo(() => {
    if (originFilter === 'ALL') return [];
    const map = new Map<string, number>();
    for (const l of scopedLeads) {
      if (getLeadOrigin(l) !== originFilter) continue;
      const c = channelOf(l);
      map.set(c, (map.get(c) || 0) + 1);
    }
    return Array.from(map.entries()).sort((a, b) => b[1] - a[1]);
  }, [scopedLeads, originFilter]);

  const originScoped = useMemo(
    () =>
      scopedLeads.filter((l) => {
        if (originFilter !== 'ALL' && getLeadOrigin(l) !== originFilter) return false;
        if (originFilter !== 'ALL' && channelFilter !== 'ALL' && channelOf(l) !== channelFilter) return false;
        return true;
      }),
    [scopedLeads, originFilter, channelFilter]
  );

  const filtered = useMemo(() => {
    return originScoped.filter((l) => {
      if (filterMode === 'HOT' && !l.is_hot) return false;
      else if (filterMode === 'SCHEDULED' && !l.next_followup_at) return false;
      else if (
        filterMode !== 'ALL' &&
        filterMode !== 'HOT' &&
        filterMode !== 'SCHEDULED' &&
        l.status !== filterMode
      ) {
        return false;
      }

      if (teamFilter !== 'ALL' && (l.team_id || 'independent') !== teamFilter) return false;
      if (salesFilter !== 'ALL' && l.assigned_sales_name !== salesFilter) return false;

      return matchesAnyField(
        [
          l.ref_code,
          l.client_name,
          l.interest_district,
          l.unit_summary,
          l.notes,
          l.client_phone,
          l.assigned_sales_name,
          l.status,
        ],
        search
      );
    });
  }, [originScoped, filterMode, teamFilter, salesFilter, search]);

  const openCount = useMemo(
    () =>
      scopedLeads.filter((l) => l.status !== 'تم البيع' && l.status !== 'غير مهتم').length,
    [scopedLeads]
  );

  const counts = useMemo(() => {
    const map = {
      ALL: originScoped.length,
      HOT: originScoped.filter((l) => l.is_hot).length,
      SCHEDULED: originScoped.filter((l) => Boolean(l.next_followup_at)).length,
    };
    const byStatus: Record<LeadStatus, number> = {
      جديد: 0,
      متابعة: 0,
      معاينة: 0,
      تفاوض: 0,
      'تم البيع': 0,
      'غير مهتم': 0,
      'ميزانية قليلة': 0,
    };
    for (const l of originScoped) {
      if (l.status in byStatus) byStatus[l.status] += 1;
    }
    return { ...map, ...byStatus };
  }, [originScoped]);

  const isRep = !canManageTeam;
  const originCards: Array<{
    key: 'ALL' | LeadOrigin;
    label: string;
    hint: string;
    mark: string;
    iconCls: string;
  }> = [
    {
      key: 'ALL',
      label: 'كل الليدز',
      hint: isRep ? 'كل اللي في الريبورت بتاعك' : 'في كل الفرق',
      mark: '∑',
      iconCls: 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200',
    },
    {
      key: 'DISTRIBUTED',
      label: isRep ? 'موزّعة عليّ' : 'موزّعة',
      hint: isRep ? 'وزّعها السيلز مانجر عليك' : 'وزّعها السيلز مانجر على السيلز',
      mark: '↓',
      iconCls: 'bg-blue-100 text-blue-800 dark:bg-blue-500/20 dark:text-blue-200',
    },
    {
      key: 'OWN',
      label: isRep ? 'ليدز بتاعتي' : 'ليدز شخصية للسيلز',
      hint: isRep
        ? 'فيسبوك، واتساب، أو اتواصلوا معاك وسجّلتهم'
        : 'جابها السيلز بنفسه — مش بتتوزع',
      mark: '+',
      iconCls: 'bg-amber-100 text-amber-800 dark:bg-amber-500/20 dark:text-amber-200',
    },
  ];

  const openFeedbackModal = (lead: Lead) => {
    setFeedbackTarget(lead);
    setFbText('');
    setFbStatus(lead.status);
    setFbIsHot(Boolean(lead.is_hot));
    if (lead.next_followup_at && lead.next_followup_at.includes('T')) {
      const [d, t] = lead.next_followup_at.split('T');
      setFbDate(d || '');
      setFbTime((t || '').slice(0, 5));
    } else {
      setFbDate('');
      setFbTime('');
    }
    setFbType(lead.next_followup_type || 'متابعة');
    setFbCancelFollowup(false);
  };

  const handleFeedbackSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!feedbackTarget) return;
    const text = fbText.trim();
    if (!text && fbStatus === feedbackTarget.status && fbIsHot === Boolean(feedbackTarget.is_hot) && !fbDate && !fbCancelFollowup) {
      onToast('اكتب الفيدباك أو اختر إجراء متابعة قبل الإرسال', 'error');
      return;
    }

    let nextFollowupAt: string | null = feedbackTarget.next_followup_at ?? null;
    let nextFollowupType: string | null = feedbackTarget.next_followup_type ?? null;
    if (fbCancelFollowup) {
      nextFollowupAt = null;
      nextFollowupType = null;
    } else if (fbDate) {
      const cleanTime = fbTime || '15:00';
      nextFollowupAt = `${fbDate}T${cleanTime}`;
      nextFollowupType = fbType;
    }

    setSubmittingFb(true);
    try {
      await onSubmitFeedback(feedbackTarget.id, {
        text: text || `تحديث الحالة إلى ${fbStatus}`,
        status: fbStatus,
        is_hot: fbIsHot,
        next_followup_at: nextFollowupAt,
        next_followup_type: nextFollowupType,
      });
      setFeedbackTarget(null);
    } finally {
      setSubmittingFb(false);
    }
  };

  const handleCopyPhone = async (lead: Lead) => {
    if (!lead.client_phone) return;
    try {
      await navigator.clipboard.writeText(lead.client_phone);
      setCopiedId(lead.id);
      onToast(`تم نسخ رقم العميل ${lead.client_name}`, 'success');
      setTimeout(() => setCopiedId(null), 1800);
    } catch {
      onToast('تعذر النسخ', 'error');
    }
  };

  const handleRequestSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!requestTarget) return;
    if (reason.trim().length < 4) {
      onToast('يرجى كتابة سبب الطلب أولاً', 'error');
      return;
    }
    setSubmittingReq(true);
    try {
      await onRequestLeadPhone(requestTarget.ref_code, reason.trim());
      setRequestTarget(null);
      setReason('');
    } finally {
      setSubmittingReq(false);
    }
  };

  const toggleHistory = (id: number) => {
    setExpandedHistoryIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const salesFilterOptions = useMemo(() => {
    const names = Array.from(new Set(scopedLeads.map((l) => l.assigned_sales_name).filter(Boolean)));
    return names.sort();
  }, [scopedLeads]);

  return (
    <div className="space-y-4 sm:space-y-5">
      {/* Personalized Greeting Header (matches mobile Sales Follow-Up app) */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-lg sm:text-2xl font-extrabold text-slate-900 dark:text-white tracking-tight">
            أهلاً {currentUser.display_name} — عندك{' '}
            <span className="font-mono-tabular text-[#D4AF37]">{openCount}</span> عميل مفتوح
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-0.5">
            {canManageTeam
              ? 'إدارة وتوزيع العملاء المسندين لكل سيلز ومتابعة الفيدباك ومواعيد المعاينات'
              : 'عملاؤك المسندون إليك — اتصال مباشر، واتساب، وتسجيل الفيدباك ومواعيد المتابعة'}
          </p>
        </div>

        {canAdd && (
        <button
          type="button"
          onClick={onOpenBuyerModal}
          className="inline-flex items-center justify-center gap-2 px-4 min-h-[44px] rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-bold transition-colors whitespace-nowrap shrink-0 cursor-pointer w-full sm:w-auto"
        >
          <Plus className="w-4 h-4" />
          <span>إضافة / إسناد عميل جديد</span>
        </button>
        )}
      </div>

      {/* Compact Stats Bar */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 sm:gap-3">
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#1E293B] p-3.5">
          <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">عملاء مفتوحون</div>
          <div className="text-xl font-extrabold font-mono-tabular text-slate-900 dark:text-white mt-0.5">
            {openCount}
          </div>
        </div>
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#1E293B] p-3.5">
          <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">عملاء Hot</div>
          <div className="text-xl font-extrabold font-mono-tabular text-orange-600 dark:text-orange-400 mt-0.5">
            {counts.HOT}
          </div>
        </div>
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#1E293B] p-3.5">
          <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">معاينات</div>
          <div className="text-xl font-extrabold font-mono-tabular text-sky-600 dark:text-sky-400 mt-0.5">
            {counts['معاينة']}
          </div>
        </div>
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#1E293B] p-3.5">
          <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">مواعيد متابعة</div>
          <div className="text-xl font-extrabold font-mono-tabular text-[#D4AF37] mt-0.5">
            {counts.SCHEDULED}
          </div>
        </div>
      </div>

      {/* Search, Leader Team/Rep Filters & Status Filter Bar */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#1E293B] p-3 sm:p-4 space-y-3">
        <div className="flex flex-col lg:flex-row gap-2.5">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="ابحث بالاسم، الرقم، الكود (#2)، المنطقة، أو الفيدباك..."
              className="w-full min-h-[44px] pr-10 pl-9 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0F172A] text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:border-[#D4AF37]"
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch('')}
                aria-label="مسح البحث"
                className="absolute left-2 top-1/2 -translate-y-1/2 w-8 h-8 flex items-center justify-center rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          {canManageTeam && (
            <div className="flex flex-wrap items-center gap-2">
              {isManagerOrExec && (
                <select
                  aria-label="تصفية حسب الفريق"
                  value={teamFilter}
                  onChange={(e) => setTeamFilter(e.target.value as 'ALL' | TeamId)}
                  className="min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0F172A] text-xs font-bold text-slate-800 dark:text-slate-100 focus:outline-none focus:border-[#D4AF37]"
                >
                  <option value="ALL">كل الفرق</option>
                  <option value="abdo">فريق عبده</option>
                  <option value="farah">فريق فرح</option>
                  <option value="independent">بدون فريق</option>
                </select>
              )}

              <select
                aria-label="تصفية حسب السيلز"
                value={salesFilter}
                onChange={(e) => setSalesFilter(e.target.value)}
                className="min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0F172A] text-xs font-bold text-slate-800 dark:text-slate-100 focus:outline-none focus:border-[#D4AF37]"
              >
                <option value="ALL">كل السيلز ({scopedLeads.length})</option>
                {salesFilterOptions.map((name) => (
                  <option key={name} value={name}>
                    {name}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>

        {/* Lead origin: distributed by the sales manager vs brought by the rep */}
        {!distributedMode && (
        <div className="space-y-2">
          <span className="text-xs font-bold text-slate-500 dark:text-slate-400">مصدر الليد</span>
          <div role="group" aria-label="مصدر الليد" className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            {originCards.map((c) => {
              const on = originFilter === c.key;
              return (
                <button
                  key={c.key}
                  type="button"
                  aria-pressed={on}
                  onClick={() => {
                    setOriginFilter(c.key);
                    setChannelFilter('ALL');
                  }}
                  className={`flex items-center gap-3 text-right min-h-[64px] px-3 py-2.5 rounded-2xl border transition-colors cursor-pointer ${
                    on
                      ? 'border-slate-900 bg-slate-50 ring-1 ring-slate-900 dark:border-[#D4AF37] dark:ring-[#D4AF37] dark:bg-[#0F172A]'
                      : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0F172A] hover:border-[#D4AF37]'
                  }`}
                >
                  <span
                    aria-hidden="true"
                    className={`w-10 h-10 shrink-0 rounded-xl flex items-center justify-center text-base font-extrabold ${c.iconCls}`}
                  >
                    {c.mark}
                  </span>
                  <span className="flex-1 min-w-0">
                    <span className="block text-sm font-extrabold text-slate-900 dark:text-white">{c.label}</span>
                    <span className="block text-[11px] text-slate-500 dark:text-slate-400 truncate">{c.hint}</span>
                  </span>
                  <span className="text-lg font-extrabold font-mono-tabular text-slate-900 dark:text-white">
                    {originCounts[c.key]}
                  </span>
                </button>
              );
            })}
          </div>
          {channelOptions.length > 1 && (
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400">
                {originFilter === 'DISTRIBUTED' ? 'وزّعها:' : 'جات منين:'}
              </span>
              {[['ALL', originCounts[originFilter as LeadOrigin]] as [string, number], ...channelOptions].map(
                ([name, n]) => (
                  <button
                    key={name}
                    type="button"
                    aria-pressed={channelFilter === name}
                    onClick={() => setChannelFilter(name)}
                    className={`px-3 min-h-[34px] rounded-xl text-xs font-bold whitespace-nowrap cursor-pointer ${
                      channelFilter === name
                        ? 'bg-slate-900 text-white dark:bg-[#D4AF37] dark:text-[#0F172A]'
                        : 'bg-slate-100 dark:bg-[#0F172A] text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    {name === 'ALL' ? 'الكل' : name} ({n})
                  </button>
                )
              )}
            </div>
          )}
        </div>

        )}

        {/* Horizontal Filter Tabs */}
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
          <button
            type="button"
            onClick={() => setFilterMode('ALL')}
            className={`px-3 min-h-[38px] rounded-xl text-xs font-bold whitespace-nowrap transition-colors cursor-pointer ${
              filterMode === 'ALL'
                ? 'bg-slate-900 text-white dark:bg-[#D4AF37] dark:text-[#0F172A]'
                : 'bg-slate-100 dark:bg-[#0F172A] text-slate-600 dark:text-slate-300'
            }`}
          >
            الكل ({counts.ALL})
          </button>
          <button
            type="button"
            onClick={() => setFilterMode('HOT')}
            className={`inline-flex items-center gap-1 px-3 min-h-[38px] rounded-xl text-xs font-bold whitespace-nowrap transition-colors cursor-pointer ${
              filterMode === 'HOT'
                ? 'bg-orange-600 text-white'
                : 'bg-orange-500/10 text-orange-700 dark:text-orange-300'
            }`}
          >
            <Flame className="w-3.5 h-3.5" />
            <span>Hot ({counts.HOT})</span>
          </button>
          <button
            type="button"
            onClick={() => setFilterMode('SCHEDULED')}
            className={`inline-flex items-center gap-1 px-3 min-h-[38px] rounded-xl text-xs font-bold whitespace-nowrap transition-colors cursor-pointer ${
              filterMode === 'SCHEDULED'
                ? 'bg-sky-600 text-white'
                : 'bg-sky-500/10 text-sky-700 dark:text-sky-300'
            }`}
          >
            <Calendar className="w-3.5 h-3.5" />
            <span>بموعد متابعة ({counts.SCHEDULED})</span>
          </button>
          {ALL_LEAD_STATUSES.map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setFilterMode(st)}
              className={`px-3 min-h-[38px] rounded-xl text-xs font-bold whitespace-nowrap transition-colors cursor-pointer ${
                filterMode === st
                  ? 'bg-slate-900 text-white dark:bg-[#D4AF37] dark:text-[#0F172A]'
                  : 'bg-slate-100 dark:bg-[#0F172A] text-slate-600 dark:text-slate-300'
              }`}
            >
              {st} ({counts[st]})
            </button>
          ))}
        </div>
      </div>

      {/* Mobile-First Lead Cards Grid (Single column on mobile, clean 2-col on wide desktop) */}
      {loading ? (
        <div className="space-y-3">
          {[1, 2, 3].map((n) => (
            <div
              key={n}
              className="h-44 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#1E293B] animate-pulse"
            />
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#1E293B] p-10 text-center space-y-2.5">
          <Users className="w-10 h-10 text-slate-400 mx-auto" />
          <div className="text-base font-bold text-slate-900 dark:text-white">
            لا يوجد عملاء مطابقون للتصفية الحالية
          </div>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            جرب مسح الفلاتر أو أضف/أسند عميلاً جديداً للسيلز.
          </p>
          <button
            type="button"
            onClick={() => {
              setSearch('');
              setFilterMode('ALL');
              setTeamFilter('ALL');
              setSalesFilter('ALL');
              setOriginFilter('ALL');
              setChannelFilter('ALL');
            }}
            className="px-4 min-h-[44px] rounded-xl bg-[#D4AF37] hover:bg-[#c5a02e] text-[#0F172A] text-xs font-extrabold cursor-pointer"
          >
            عرض كل العملاء
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5 sm:gap-4">
          {filtered.map((lead) => {
            const cleanPhone = lead.client_phone?.replace(/\D/g, '') || '';
            const waPhone = cleanPhone.startsWith('2') ? cleanPhone : `2${cleanPhone}`;
            const history = lead.feedback_history || [];
            const latestFb = history[0];
            const isExpanded = Boolean(expandedHistoryIds[lead.id]);
            const teamLabel = TEAM_LABELS_AR[lead.team_id || 'independent'];
            const origin = getLeadOrigin(lead);
            const isOwnLead = origin === 'OWN';
            const bandTitle = isOwnLead
              ? canManageTeam
                ? `ليد شخصي لـ ${lead.assigned_sales_name}`
                : 'ليد بتاعك'
              : canManageTeam
                ? `موزّع على ${lead.assigned_sales_name}`
                : 'موزّع عليك';
            const bandMeta = [
              isOwnLead ? lead.origin_channel : `من ${lead.assigned_by_name || 'السيلز مانجر'}`,
              lead.lead_date,
              isOwnLead && canManageTeam ? 'مش بيتوزع' : '',
            ]
              .filter(Boolean)
              .join(' · ');

            return (
              <article
                key={lead.id}
                className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#1E293B] p-4 sm:p-5 space-y-3 shadow-xs overflow-hidden"
              >
                <div
                  className={`-mx-4 sm:-mx-5 -mt-4 sm:-mt-5 px-4 sm:px-5 py-2 flex items-center gap-2 text-xs ${
                    isOwnLead
                      ? 'bg-amber-50 text-amber-900 dark:bg-amber-500/10 dark:text-amber-200'
                      : 'bg-blue-50 text-blue-900 dark:bg-blue-500/10 dark:text-blue-200'
                  }`}
                >
                  <span
                    aria-hidden="true"
                    className={`w-6 h-6 shrink-0 rounded-lg flex items-center justify-center text-white text-xs font-extrabold ${
                      isOwnLead ? 'bg-amber-700' : 'bg-blue-800'
                    }`}
                  >
                    {isOwnLead ? '+' : '↓'}
                  </span>
                  <span className="font-extrabold">{bandTitle}</span>
                  {bandMeta && <span className="opacity-80 truncate">{bandMeta}</span>}
                </div>
                {/* Top Row: #Ref + Client Name + Status Badges */}
                <div className="flex items-start justify-between gap-2.5">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-mono-tabular text-sm font-extrabold text-[#9c7d1d] dark:text-[#D4AF37]">
                        {lead.ref_code}
                      </span>
                      <h2 className="text-base sm:text-lg font-extrabold text-slate-900 dark:text-white truncate">
                        {lead.client_name}
                      </h2>
                    </div>

                    {/* Phone number inline copy */}
                    <div className="mt-1 flex flex-wrap items-center gap-2 text-xs">
                      {lead.phone_unlocked && lead.client_phone ? (
                        <button
                          type="button"
                          onClick={() => handleCopyPhone(lead)}
                          className="inline-flex items-center gap-1.5 font-mono-tabular font-bold text-sky-700 dark:text-sky-300 hover:underline cursor-pointer"
                        >
                          <Phone className="w-3.5 h-3.5" />
                          <span>رقم العميل:</span>
                          <span dir="ltr">{lead.client_phone}</span>
                          {copiedId === lead.id ? (
                            <Check className="w-3.5 h-3.5 text-emerald-500" />
                          ) : (
                            <Copy className="w-3 h-3 opacity-60" />
                          )}
                        </button>
                      ) : lead.phone_request_status === 'PENDING' ? (
                        <span className="inline-flex items-center gap-1 text-amber-600 dark:text-amber-300 font-bold">
                          <Clock className="w-3.5 h-3.5" />
                          <span>بانتظار موافقة الأدمن على الرقم</span>
                        </span>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            setRequestTarget(lead);
                            setReason('');
                          }}
                          className="inline-flex items-center gap-1 text-[#9c7d1d] dark:text-[#D4AF37] font-bold hover:underline cursor-pointer"
                        >
                          <Lock className="w-3.5 h-3.5" />
                          <span>اطلب الرقم من الأدمن</span>
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Interactive State / Urgency Markers */}
                  <div className="flex flex-wrap items-center justify-end gap-1.5 shrink-0">
                    {lead.is_hot && (
                      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-orange-500/15 text-orange-700 dark:text-orange-300 text-[11px] font-extrabold">
                        <Flame className="w-3.5 h-3.5" />
                        <span>Hot</span>
                      </span>
                    )}
                    {lead.is_near && (
                      <span className="px-2.5 py-1 rounded-full bg-amber-500/15 text-amber-800 dark:text-amber-300 text-[11px] font-extrabold">
                        قريب
                      </span>
                    )}
                    {!lead.next_followup_at && (
                      <button
                        type="button"
                        onClick={() => openFeedbackModal(lead)}
                        className="px-2.5 py-1 rounded-full bg-sky-500/15 text-sky-700 dark:text-sky-300 hover:bg-sky-500/25 text-[11px] font-bold cursor-pointer"
                      >
                        حدد موعد متابعة
                      </button>
                    )}
                  </div>
                </div>

                {/* Unit / Requirement Summary + Budget + Status + Scheduled Follow-Up */}
                <div className="space-y-1 text-xs text-slate-600 dark:text-slate-300">
                  <div className="font-semibold text-slate-800 dark:text-slate-200">
                    {lead.unit_summary ||
                      `${lead.interest_district} • ${formatEgp(lead.budget_egp)}`}
                  </div>
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                    <span>
                      الحالة:{' '}
                      <strong className="text-slate-900 dark:text-white">{lead.status}</strong>
                    </span>
                    <span aria-hidden="true">•</span>
                    <span>
                      متابعة:{' '}
                      <strong className="font-mono-tabular text-slate-900 dark:text-white" dir="ltr">
                        {formatFollowUpArabic(lead.next_followup_at)}
                      </strong>
                    </span>
                    {canManageTeam && (
                      <>
                        <span aria-hidden="true">•</span>
                        <span className="text-slate-500 dark:text-slate-400">
                          {teamLabel} — {lead.assigned_sales_name}
                        </span>
                      </>
                    )}
                  </div>
                </div>

                {/* Latest Feedback Box (matches screenshot clean neutral strip) */}
                <div className="rounded-xl bg-slate-50 dark:bg-[#0F172A] border border-slate-200/70 dark:border-slate-800 px-3 py-2.5 text-xs text-slate-700 dark:text-slate-200 leading-relaxed">
                  <span className="font-bold text-slate-500 dark:text-slate-400">آخر فيدباك: </span>
                  {latestFb ? (
                    <>
                      <span className="font-mono-tabular text-slate-500 dark:text-slate-400">
                        {formatFeedbackTime(latestFb.created_at)}
                      </span>
                      {' — '}
                      <span>{latestFb.text}</span>
                    </>
                  ) : (
                    <span>{lead.notes || 'لا يوجد فيدباك مسجل بعد'}</span>
                  )}
                </div>

                {/* Leader / Manager Assignment Bar */}
                {distributedMode && canAssignLead?.(lead) && assignOptions.length > 0 && (
                  <div className="flex flex-wrap items-center gap-2 pt-0.5">
                    <label className="inline-flex items-center gap-1 text-[11px] font-bold text-slate-500 dark:text-slate-400 shrink-0">
                      <UserCheck className="w-3.5 h-3.5 text-[#D4AF37]" />
                      <span>وزّع على:</span>
                    </label>
                    <select
                      aria-label={`توزيع العميل ${lead.client_name}`}
                      value={assignValueOf?.(lead) || ''}
                      onChange={(e) => onAssignOption?.(lead.id, e.target.value)}
                      className="flex-1 min-w-[160px] min-h-[38px] px-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0F172A] text-xs font-bold text-slate-800 dark:text-slate-100 focus:outline-none focus:border-[#D4AF37]"
                    >
                      {!assignOptions.some((o) => o.value === (assignValueOf?.(lead) || '')) && (
                        <option value={assignValueOf?.(lead) || ''}>{lead.assigned_sales_name}</option>
                      )}
                      {assignOptions.map((o) => (
                        <option key={o.value} value={o.value}>
                          {o.label}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
                {canManageTeam && (
                  <div className="flex flex-wrap items-center gap-2 pt-0.5">
                    {!distributedMode && assignableReps.length > 0 && !isOwnLead && (
                    <>
                    <label className="inline-flex items-center gap-1 text-[11px] font-bold text-slate-500 dark:text-slate-400 shrink-0">
                      <UserCheck className="w-3.5 h-3.5 text-[#D4AF37]" />
                      <span>إسناد للسيلز:</span>
                    </label>
                    <select
                      aria-label={`إسناد العميل ${lead.client_name} إلى سيلز`}
                      value={lead.assigned_sales_id}
                      onChange={(e) => {
                        const target = assignableReps.find((u) => u.id === e.target.value);
                        if (target) onReassignLead(lead.id, target);
                      }}
                      className="flex-1 min-w-[160px] min-h-[38px] px-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0F172A] text-xs font-bold text-slate-800 dark:text-slate-100 focus:outline-none focus:border-[#D4AF37]"
                    >
                      {!assignableReps.some((u) => u.id === lead.assigned_sales_id) && (
                        <option value={lead.assigned_sales_id}>{lead.assigned_sales_name}</option>
                      )}
                      {assignableReps.map((rep) => (
                        <option key={rep.id} value={rep.id}>
                          {rep.display_name} ({TEAM_LABELS_AR[rep.team_id || 'independent']})
                        </option>
                      ))}
                    </select>
                    </>
                    )}

                    <select
                      aria-label={`تغيير سريع لحالة ${lead.client_name}`}
                      value={lead.status}
                      onChange={(e) => onUpdateStatus(lead.id, e.target.value as LeadStatus)}
                      className="min-h-[38px] px-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0F172A] text-xs font-bold text-slate-800 dark:text-slate-100 focus:outline-none focus:border-[#D4AF37]"
                    >
                      {ALL_LEAD_STATUSES.map((st) => (
                        <option key={st} value={st}>
                          {st}
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                {/* 3 Primary Thumb Action Buttons: Call | WhatsApp | Feedback (matches screenshot) */}
                <div className="grid grid-cols-3 gap-2 pt-0.5">
                  <a
                    href={lead.client_phone ? `tel:${lead.client_phone}` : undefined}
                    onClick={(e) => {
                      if (!lead.client_phone) {
                        e.preventDefault();
                        setRequestTarget(lead);
                      }
                    }}
                    className="inline-flex items-center justify-center gap-1.5 min-h-[44px] rounded-xl bg-[#0F3556] hover:bg-[#154670] text-white text-xs sm:text-sm font-extrabold transition-colors"
                  >
                    <Phone className="w-4 h-4 shrink-0" />
                    <span>كول</span>
                  </a>

                  <a
                    href={cleanPhone ? `https://wa.me/${waPhone}` : undefined}
                    target="_blank"
                    rel="noreferrer"
                    onClick={(e) => {
                      if (!cleanPhone) {
                        e.preventDefault();
                        onToast('لا يوجد رقم هاتف متاح للواتساب', 'error');
                      }
                    }}
                    className="inline-flex items-center justify-center gap-1.5 min-h-[44px] rounded-xl bg-[#18C75A] hover:bg-[#14ad4d] text-white text-xs sm:text-sm font-extrabold transition-colors"
                  >
                    <MessageCircle className="w-4 h-4 shrink-0" />
                    <span>واتساب</span>
                  </a>

                  <button
                    type="button"
                    onClick={() => openFeedbackModal(lead)}
                    className="inline-flex items-center justify-center gap-1.5 min-h-[44px] rounded-xl bg-[#C25A0D] hover:bg-[#a64c09] text-white text-xs sm:text-sm font-extrabold transition-colors cursor-pointer"
                  >
                    <MessageSquarePlus className="w-4 h-4 shrink-0" />
                    <span>فيدباك</span>
                  </button>
                </div>

                {/* Expandable Feedback History Bar */}
                <button
                  type="button"
                  onClick={() => toggleHistory(lead.id)}
                  className="w-full min-h-[40px] px-3 rounded-xl bg-slate-100 hover:bg-slate-200/80 dark:bg-[#0F172A] dark:hover:bg-slate-800/80 text-xs font-extrabold text-[#0F3556] dark:text-[#D4AF37] flex items-center justify-center gap-2 transition-colors cursor-pointer"
                >
                  <History className="w-4 h-4" />
                  <span>سجل الفيدباك ({history.length})</span>
                  {isExpanded ? (
                    <ChevronUp className="w-4 h-4" />
                  ) : (
                    <ChevronDown className="w-4 h-4" />
                  )}
                </button>

                {isExpanded && (
                  <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-[#0F172A]/80 p-3 space-y-2">
                    {history.length === 0 ? (
                      <div className="text-xs text-slate-500 dark:text-slate-400 text-center py-2">
                        لا يوجد سجل فيدباك سابق لهذا العميل.
                      </div>
                    ) : (
                      history.map((item) => (
                        <div
                          key={item.id}
                          className="pb-2 last:pb-0 border-b last:border-b-0 border-slate-200 dark:border-slate-800 text-xs space-y-0.5"
                        >
                          <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                            <span className="font-bold text-slate-700 dark:text-slate-300">
                              {item.author_name} · {item.status}
                            </span>
                            <span className="font-mono-tabular" dir="ltr">
                              {formatFeedbackTime(item.created_at)}
                            </span>
                          </div>
                          <p className="text-slate-800 dark:text-slate-200 leading-relaxed">
                            {item.text}
                          </p>
                        </div>
                      ))
                    )}
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}

      {/* Feedback & Next Follow-Up Bottom Sheet Modal (matches screenshots 2 & 3) */}
      {feedbackTarget && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/75 backdrop-blur-sm p-0 sm:p-4"
          onClick={() => setFeedbackTarget(null)}
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={handleFeedbackSubmit}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg rounded-t-3xl sm:rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] shadow-2xl overflow-hidden max-h-[92dvh] flex flex-col"
          >
            <div className="sm:hidden flex justify-center pt-2.5 pb-1 shrink-0">
              <div className="w-10 h-1 rounded-full bg-slate-300 dark:bg-slate-700" />
            </div>

            <div className="px-5 py-3 border-b border-slate-200 dark:border-slate-800 flex items-start justify-between gap-3 shrink-0">
              <div>
                <h3 className="text-base sm:text-lg font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
                  <span>فيدباك: {feedbackTarget.ref_code} {feedbackTarget.client_name}</span>
                </h3>
                {feedbackTarget.client_phone && (
                  <div className="text-xs font-mono-tabular font-bold text-sky-700 dark:text-sky-300 mt-0.5" dir="ltr">
                    {feedbackTarget.client_phone}
                  </div>
                )}
              </div>
              <button
                type="button"
                onClick={() => setFeedbackTarget(null)}
                aria-label="إغلاق"
                className="w-10 h-10 flex items-center justify-center rounded-xl text-slate-400 hover:text-slate-800 dark:hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-4 sm:p-5 overflow-y-auto overscroll-y-contain space-y-4">
              {/* Quick Reply Chips */}
              <div className="flex flex-wrap gap-1.5">
                {QUICK_FEEDBACK_CHIPS.map((chip) => (
                  <button
                    key={chip}
                    type="button"
                    onClick={() => {
                      setFbText((prev) => (prev ? `${prev} — ${chip}` : chip));
                      if (chip === 'طلب معاينة') setFbStatus('معاينة');
                      if (chip === 'مش مهتم') setFbStatus('غير مهتم');
                      if (chip === 'الميزانية قليلة') setFbStatus('ميزانية قليلة');
                    }}
                    className="px-3 min-h-[34px] rounded-full bg-slate-100 hover:bg-slate-200 dark:bg-[#1E293B] dark:hover:bg-slate-700 text-xs font-bold text-slate-700 dark:text-slate-200 transition-colors cursor-pointer"
                  >
                    {chip}
                  </button>
                ))}
              </div>

              {/* Action Notes */}
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-slate-800 dark:text-slate-200">
                  عملت إيه مع العميل؟
                </label>
                <textarea
                  rows={3}
                  value={fbText}
                  onChange={(e) => setFbText(e.target.value)}
                  placeholder="اكتب اللي حصل..."
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#1E293B] px-3 py-2.5 text-sm text-slate-900 dark:text-white focus:outline-none focus:border-[#D4AF37]"
                />
              </div>

              {/* Client Status Select */}
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-slate-800 dark:text-slate-200">
                  حالة العميل
                </label>
                <select
                  value={fbStatus}
                  onChange={(e) => setFbStatus(e.target.value as LeadStatus)}
                  className="w-full min-h-[44px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#1E293B] text-sm font-bold text-slate-900 dark:text-white focus:outline-none focus:border-[#D4AF37]"
                >
                  {ALL_LEAD_STATUSES.map((st) => (
                    <option key={st} value={st}>
                      {st}
                    </option>
                  ))}
                </select>
              </div>

              {/* Hot Lead Toggle */}
              <div className="space-y-1.5">
                <div className="text-xs font-bold text-slate-800 dark:text-slate-200">
                  تصنيف العميل (يتسجل رقمه في شيت الـ Hot)
                </div>
                <button
                  type="button"
                  onClick={() => setFbIsHot((prev) => !prev)}
                  className={`w-full min-h-[46px] rounded-xl font-extrabold text-sm flex items-center justify-center gap-2 transition-colors cursor-pointer ${
                    fbIsHot
                      ? 'bg-[#C25A0D] text-white'
                      : 'border border-orange-500/40 bg-orange-500/10 text-orange-700 dark:text-orange-300'
                  }`}
                >
                  <Flame className="w-4 h-4" />
                  <span>
                    {fbIsHot ? 'العميل مسجّل Hot (اضغط للإلغاء)' : 'تسجيل العميل كـ Hot Case'}
                  </span>
                </button>
              </div>

              {/* Next Follow-Up Scheduler Box */}
              <div className="rounded-2xl border border-sky-200 dark:border-sky-900/60 bg-sky-50/70 dark:bg-sky-950/20 p-3.5 space-y-3">
                <div>
                  <div className="text-xs font-extrabold text-slate-900 dark:text-white flex items-center gap-1.5">
                    <Calendar className="w-4 h-4 text-sky-600 dark:text-sky-400" />
                    <span>موعد المتابعة الجاية</span>
                  </div>
                  {feedbackTarget.next_followup_at && (
                    <div className="text-[11px] font-bold text-sky-700 dark:text-sky-300 mt-1">
                      الموعد المسجل: {feedbackTarget.next_followup_type || 'متابعة'} —{' '}
                      <span className="font-mono-tabular" dir="ltr">
                        {formatFollowUpArabic(feedbackTarget.next_followup_at)}
                      </span>
                    </div>
                  )}
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  <div className="space-y-1">
                    <label className="text-[11px] font-bold text-slate-700 dark:text-slate-300">
                      التاريخ
                    </label>
                    <input
                      type="date"
                      value={fbDate}
                      onChange={(e) => {
                        setFbDate(e.target.value);
                        if (e.target.value) setFbCancelFollowup(false);
                      }}
                      className="w-full min-h-[42px] px-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#1E293B] text-xs font-mono-tabular text-slate-900 dark:text-white focus:outline-none focus:border-[#D4AF37]"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[11px] font-bold text-slate-700 dark:text-slate-300">
                      الساعة (بتوقيت القاهرة)
                    </label>
                    <input
                      type="time"
                      value={fbTime}
                      onChange={(e) => setFbTime(e.target.value)}
                      className="w-full min-h-[42px] px-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#1E293B] text-xs font-mono-tabular text-slate-900 dark:text-white focus:outline-none focus:border-[#D4AF37]"
                    />
                  </div>
                </div>

                <div className="space-y-1">
                  <label className="text-[11px] font-bold text-slate-700 dark:text-slate-300">
                    نوع المتابعة
                  </label>
                  <select
                    value={fbType}
                    onChange={(e) => setFbType(e.target.value)}
                    className="w-full min-h-[42px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#1E293B] text-xs font-bold text-slate-900 dark:text-white focus:outline-none focus:border-[#D4AF37]"
                  >
                    {FOLLOWUP_TYPES.map((t) => (
                      <option key={t} value={t}>
                        {t}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-sky-700 dark:text-sky-300">
                  <span>سيب التاريخ والوقت فاضيين لو مش عايز تغيّر الموعد الحالي.</span>
                  {fbDate && (
                    <a
                      href={
                        buildGoogleCalendarUrl({
                          clientName: feedbackTarget.client_name,
                          phone: feedbackTarget.client_phone || '',
                          district: feedbackTarget.interest_district,
                          type: fbType,
                          dateStr: fbDate,
                          timeStr: fbTime,
                          notes: fbText || feedbackTarget.notes,
                        }) || '#'
                      }
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 font-extrabold text-sky-800 dark:text-sky-200 hover:underline"
                    >
                      <CalendarPlus className="w-3.5 h-3.5" />
                      <span>إضافة إلى Google Calendar</span>
                    </a>
                  )}
                </div>

                {feedbackTarget.next_followup_at && (
                  <label className="flex items-center gap-2 text-xs font-bold text-slate-700 dark:text-slate-300 cursor-pointer pt-1">
                    <input
                      type="checkbox"
                      checked={fbCancelFollowup}
                      onChange={(e) => setFbCancelFollowup(e.target.checked)}
                      className="accent-rose-600 w-4 h-4 rounded"
                    />
                    <span>إلغاء موعد المتابعة الحالي</span>
                  </label>
                )}
              </div>
            </div>

            <div className="shrink-0 px-4 sm:px-5 pt-3 pb-[max(0.875rem,env(safe-area-inset-bottom))] border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#1E293B]/60 grid grid-cols-2 gap-2.5">
              <button
                type="submit"
                disabled={submittingFb}
                className="min-h-[46px] rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-extrabold disabled:opacity-60 cursor-pointer"
              >
                {submittingFb ? 'جاري الحفظ...' : 'إرسال'}
              </button>
              <button
                type="button"
                onClick={() => setFeedbackTarget(null)}
                className="min-h-[46px] rounded-xl bg-slate-200 hover:bg-slate-300 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 text-sm font-bold cursor-pointer"
              >
                إلغاء
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Inline Phone Request Modal / Bottom Sheet */}
      {requestTarget && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/75 backdrop-blur-sm p-0 sm:p-4"
          onClick={() => setRequestTarget(null)}
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={handleRequestSubmit}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-t-3xl sm:rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] px-5 pt-3 pb-[max(1.25rem,env(safe-area-inset-bottom))] sm:p-6 space-y-4 shadow-2xl"
          >
            <div className="sm:hidden flex justify-center pb-1">
              <div className="w-10 h-1 rounded-full bg-slate-300 dark:bg-slate-700" />
            </div>

            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="text-xs font-mono-tabular font-bold text-[#D4AF37]">
                  {requestTarget.ref_code}
                </div>
                <h3 className="text-base sm:text-lg font-extrabold text-slate-900 dark:text-white">
                  طلب رقم العميل {requestTarget.client_name}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setRequestTarget(null)}
                aria-label="إغلاق"
                className="w-11 h-11 flex items-center justify-center rounded-xl text-slate-400 hover:text-slate-700 dark:hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-bold text-slate-700 dark:text-slate-300">
                سبب طلب الرقم للأدمن
              </label>
              <textarea
                rows={3}
                required
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="مثال: مكالمة تأهيل وإرسال عروض كمبوند البروج وتحديد موعد معاينة..."
                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#1E293B] px-3 py-2.5 text-sm text-slate-900 dark:text-white focus:outline-none focus:border-[#D4AF37]"
              />
            </div>

            <div className="grid grid-cols-2 sm:flex sm:items-center sm:justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setRequestTarget(null)}
                className="px-4 min-h-[44px] rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-bold text-slate-700 dark:text-slate-300 cursor-pointer"
              >
                إلغاء
              </button>
              <button
                type="submit"
                disabled={submittingReq}
                className="inline-flex items-center justify-center gap-1.5 px-5 min-h-[44px] rounded-xl bg-[#D4AF37] hover:bg-[#c5a02e] text-[#0F172A] text-xs font-extrabold disabled:opacity-60 cursor-pointer"
              >
                <Lock className="w-3.5 h-3.5" />
                <span>{submittingReq ? 'جاري الإرسال...' : 'إرسال الطلب الآن'}</span>
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
