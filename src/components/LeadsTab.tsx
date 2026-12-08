import { useMemo, useState } from 'react';
import {
  Check,
  Clock,
  Copy,
  Lock,
  MessageCircle,
  Phone,
  Plus,
  Search,
  Users,
  X,
} from 'lucide-react';
import type { Lead, LeadStatus, UserRole } from '../types';
import { formatEgp } from '../utils/format';
import { matchesAnyField } from '../utils/searchNormalize';

interface LeadsTabProps {
  leads: Lead[];
  activeRole: UserRole;
  loading: boolean;
  onUpdateStatus: (leadId: number, status: LeadStatus) => Promise<void>;
  onRequestLeadPhone: (leadRef: string, reason: string) => Promise<void>;
  onOpenBuyerModal: () => void;
  onToast: (message: string, tone?: 'success' | 'info' | 'error') => void;
}

const STATUS_OPTIONS: LeadStatus[] = ['جديد', 'متابعة', 'معاينة', 'تم البيع'];

export function LeadsTab({
  leads,
  activeRole,
  loading,
  onUpdateStatus,
  onRequestLeadPhone,
  onOpenBuyerModal,
  onToast,
}: LeadsTabProps) {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | LeadStatus>('ALL');
  const [requestTarget, setRequestTarget] = useState<Lead | null>(null);
  const [reason, setReason] = useState('');
  const [submittingReq, setSubmittingReq] = useState(false);
  const [copiedId, setCopiedId] = useState<number | null>(null);

  const filtered = useMemo(() => {
    return leads.filter((l) => {
      if (statusFilter !== 'ALL' && l.status !== statusFilter) return false;
      return matchesAnyField(
        [
          l.ref_code,
          l.client_name,
          l.interest_district,
          l.notes,
          l.client_phone,
          l.assigned_sales_name,
          l.status,
        ],
        search
      );
    });
  }, [leads, search, statusFilter]);

  const statusCounts = useMemo(() => {
    const counts: Record<'ALL' | LeadStatus, number> = {
      ALL: leads.length,
      جديد: 0,
      متابعة: 0,
      معاينة: 0,
      'تم البيع': 0,
    };
    for (const l of leads) {
      if (l.status in counts) counts[l.status] += 1;
    }
    return counts;
  }, [leads]);

  const hasActiveFilters = search.trim() !== '' || statusFilter !== 'ALL';

  const stats = useMemo(
    () => ({
      total: leads.length,
      active: leads.filter((l) => l.status !== 'تم البيع').length,
      visits: leads.filter((l) => l.status === 'معاينة').length,
      closed: leads.filter((l) => l.status === 'تم البيع').length,
    }),
    [leads]
  );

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

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900 dark:text-white tracking-tight">
            {activeRole === 'SALES' ? 'عملائي في الشروق (CRM)' : 'الليدز وقاعدة بيانات العملاء (CRM)'}
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
            {activeRole === 'SALES'
              ? 'العملاء المسندون إليك فقط — أرقام الهواتف متاحة لك مباشرة للتواصل والمتابعة'
              : 'متابعة وتوزيع جميع عملاء مدينة الشروق — يرى كل عضو مبيعات أرقام عملائه المسندين إليه فقط'}
          </p>
        </div>
        <button
          type="button"
          onClick={onOpenBuyerModal}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-bold transition-colors whitespace-nowrap shrink-0 cursor-pointer self-start md:self-auto"
        >
          <Plus className="w-4 h-4" />
          <span>إضافة عميل جديد</span>
        </button>
      </div>

      {/* KPI Summary Row */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#1E293B] p-4">
          <div className="text-xs text-slate-500 dark:text-slate-400 font-semibold">إجمالي العملاء</div>
          <div className="text-2xl font-extrabold text-slate-900 dark:text-white font-mono-tabular mt-1">
            {stats.total}
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#1E293B] p-4">
          <div className="text-xs text-slate-500 dark:text-slate-400 font-semibold">الطلبات النشطة</div>
          <div className="text-2xl font-extrabold text-[#D4AF37] font-mono-tabular mt-1">
            {stats.active}
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#1E293B] p-4">
          <div className="text-xs text-slate-500 dark:text-slate-400 font-semibold">مرحلة المعاينة</div>
          <div className="text-2xl font-extrabold text-sky-600 dark:text-sky-400 font-mono-tabular mt-1">
            {stats.visits}
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#1E293B] p-4">
          <div className="text-xs text-slate-500 dark:text-slate-400 font-semibold">تم البيع</div>
          <div className="text-2xl font-extrabold text-emerald-600 dark:text-emerald-400 font-mono-tabular mt-1">
            {stats.closed}
          </div>
        </div>
      </div>

      {/* Search & Status Filter */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#1E293B] p-4 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="بحث باسم العميل، الكود (TD-9041)، أو المنطقة..."
            className="w-full pr-10 pl-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0F172A] text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:border-[#D4AF37]"
          />
        </div>
        <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-[#0F172A] overflow-x-auto">
          {(['ALL', ...STATUS_OPTIONS] as const).map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setStatusFilter(st)}
              className={`px-3 py-1.5 rounded-md text-xs font-bold whitespace-nowrap transition-colors cursor-pointer ${
                statusFilter === st
                  ? 'bg-white dark:bg-[#1E293B] text-slate-900 dark:text-[#D4AF37] shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {st === 'ALL' ? `الكل (${statusCounts.ALL})` : `${st} (${statusCounts[st]})`}
            </button>
          ))}
        </div>
      </div>

      {/* Leads Data Table */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#1E293B] overflow-hidden">
        {loading ? (
          <div className="p-8 space-y-3">
            {[1, 2, 3, 4].map((n) => (
              <div key={n} className="h-14 rounded-lg bg-slate-100 dark:bg-slate-800 animate-pulse" />
            ))}
          </div>
        ) : filtered.length === 0 ? (
          <div className="p-12 text-center space-y-2.5">
            <Users className="w-9 h-9 text-slate-400 mx-auto" />
            <div className="text-base font-bold text-slate-900 dark:text-white">
              لا يوجد عملاء مطابقون للبحث
            </div>
            <p className="text-sm text-slate-500 dark:text-slate-400">
              جرب تعديل البحث أو أضف طلب عميل جديد في مدينة الشروق.
            </p>
            {hasActiveFilters && (
              <button
                type="button"
                onClick={() => {
                  setSearch('');
                  setStatusFilter('ALL');
                }}
                className="px-4 py-1.5 rounded-lg bg-[#D4AF37] hover:bg-[#c5a02e] text-[#0F172A] text-xs font-extrabold cursor-pointer"
              >
                مسح الفلاتر
              </button>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-right border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-500 dark:text-slate-400 bg-slate-50/70 dark:bg-slate-900/40">
                  <th className="py-3.5 px-5">كود العميل</th>
                  <th className="py-3.5 px-4">اسم العميل</th>
                  <th className="py-3.5 px-4">رقم الهاتف</th>
                  <th className="py-3.5 px-4">المنطقة المطلوبة</th>
                  <th className="py-3.5 px-4">الميزانية</th>
                  <th className="py-3.5 px-4">الحالة</th>
                  {activeRole !== 'SALES' && <th className="py-3.5 px-4">الاستشاري</th>}
                  <th className="py-3.5 px-5">ملاحظات</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80 text-sm">
                {filtered.map((lead) => (
                  <tr
                    key={lead.id}
                    className="hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors"
                  >
                    <td className="py-3.5 px-5 font-mono-tabular text-xs font-bold text-slate-700 dark:text-slate-300 whitespace-nowrap">
                      {lead.ref_code}
                    </td>
                    <td className="py-3.5 px-4 font-bold text-slate-900 dark:text-white whitespace-nowrap">
                      {lead.client_name}
                    </td>
                    <td className="py-3.5 px-4 whitespace-nowrap">
                      {lead.phone_unlocked && lead.client_phone ? (
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleCopyPhone(lead)}
                            className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold font-mono-tabular transition-colors cursor-pointer"
                            title="اضغط لنسخ الرقم"
                          >
                            <Phone className="w-3.5 h-3.5" />
                            <span dir="ltr">{lead.client_phone}</span>
                            {copiedId === lead.id ? (
                              <Check className="w-3.5 h-3.5" />
                            ) : (
                              <Copy className="w-3 h-3 opacity-80" />
                            )}
                          </button>
                          <a
                            href={`https://wa.me/2${lead.client_phone.replace(/\D/g, '')}`}
                            target="_blank"
                            rel="noreferrer"
                            aria-label="تواصل واتساب"
                            className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-emerald-600 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/50 transition-colors"
                          >
                            <MessageCircle className="w-4 h-4" />
                          </a>
                        </div>
                      ) : lead.phone_request_status === 'PENDING' ? (
                        <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300 text-xs font-bold">
                          <Clock className="w-3.5 h-3.5" />
                          <span>بانتظار موافقة الأدمن</span>
                        </span>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            setRequestTarget(lead);
                            setReason('');
                          }}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#D4AF37] hover:bg-[#c5a02e] text-[#0F172A] text-xs font-extrabold transition-colors cursor-pointer"
                        >
                          <Lock className="w-3.5 h-3.5" />
                          <span>اطلب الرقم من الأدمن</span>
                        </button>
                      )}
                    </td>
                    <td className="py-3.5 px-4 text-slate-700 dark:text-slate-200 whitespace-nowrap font-medium">
                      {lead.interest_district}
                    </td>
                    <td className="py-3.5 px-4 font-mono-tabular font-bold text-slate-900 dark:text-white whitespace-nowrap">
                      {formatEgp(lead.budget_egp)}
                    </td>
                    <td className="py-3.5 px-4 whitespace-nowrap">
                      <select
                        aria-label={`تغيير حالة العميل ${lead.client_name}`}
                        value={lead.status}
                        onChange={(e) => onUpdateStatus(lead.id, e.target.value as LeadStatus)}
                        className={`px-2.5 py-1.5 rounded-lg text-xs font-bold border focus:outline-none focus:border-[#D4AF37] cursor-pointer ${
                          lead.status === 'تم البيع'
                            ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-700 dark:text-emerald-300'
                            : lead.status === 'معاينة'
                              ? 'bg-sky-500/15 border-sky-500/40 text-sky-700 dark:text-sky-300'
                              : lead.status === 'متابعة'
                                ? 'bg-amber-500/15 border-amber-500/40 text-amber-700 dark:text-amber-300'
                                : 'bg-slate-100 dark:bg-slate-800 border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200'
                        }`}
                      >
                        {STATUS_OPTIONS.map((opt) => (
                          <option
                            key={opt}
                            value={opt}
                            className="bg-white dark:bg-[#0F172A] text-slate-900 dark:text-white"
                          >
                            {opt}
                          </option>
                        ))}
                      </select>
                    </td>
                    {activeRole !== 'SALES' && (
                      <td className="py-3.5 px-4 text-xs text-slate-600 dark:text-slate-300 whitespace-nowrap">
                        {lead.assigned_sales_name}
                      </td>
                    )}
                    <td className="py-3.5 px-5 text-xs text-slate-600 dark:text-slate-300 max-w-xs">
                      <p className="line-clamp-2">{lead.notes}</p>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Inline Phone Request Modal for Leads */}
      {requestTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 backdrop-blur-sm p-4"
          onClick={() => setRequestTarget(null)}
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={handleRequestSubmit}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] p-6 space-y-4 shadow-2xl"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="text-xs font-mono-tabular font-bold text-[#D4AF37]">
                  {requestTarget.ref_code}
                </div>
                <h3 className="text-lg font-extrabold text-slate-900 dark:text-white">
                  طلب رقم العميل {requestTarget.client_name}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setRequestTarget(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-white cursor-pointer"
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
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#1E293B] px-3 py-2.5 text-sm text-slate-900 dark:text-white focus:outline-none focus:border-[#D4AF37]"
              />
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setRequestTarget(null)}
                className="px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-bold text-slate-700 dark:text-slate-300 cursor-pointer"
              >
                إلغاء
              </button>
              <button
                type="submit"
                disabled={submittingReq}
                className="inline-flex items-center gap-1.5 px-5 py-2 rounded-lg bg-[#D4AF37] hover:bg-[#c5a02e] text-[#0F172A] text-xs font-extrabold disabled:opacity-60 cursor-pointer"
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
