import { useMemo, useState } from 'react';
import {
  Building2,
  CheckCircle2,
  Clock,
  KeyRound,
  UserCheck,
  XCircle,
} from 'lucide-react';
import type { PhoneAccessRequest, UserRole } from '../types';
import { formatArabicDateTime } from '../utils/format';

interface PhoneRequestsTabProps {
  requests: PhoneAccessRequest[];
  activeRole: UserRole;
  loading: boolean;
  onApprove: (id: number) => Promise<void>;
  onReject: (id: number) => Promise<void>;
}

export function PhoneRequestsTab({
  requests,
  activeRole,
  loading,
  onApprove,
  onReject,
}: PhoneRequestsTabProps) {
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'PENDING' | 'APPROVED' | 'REJECTED'>('ALL');
  const [busyId, setBusyId] = useState<number | null>(null);

  const canDecide = activeRole === 'CEO' || activeRole === 'ADMIN';

  const filtered = useMemo(() => {
    if (statusFilter === 'ALL') return requests;
    return requests.filter((r) => r.status === statusFilter);
  }, [requests, statusFilter]);

  const counts = useMemo(
    () => ({
      all: requests.length,
      pending: requests.filter((r) => r.status === 'PENDING').length,
      approved: requests.filter((r) => r.status === 'APPROVED').length,
      rejected: requests.filter((r) => r.status === 'REJECTED').length,
    }),
    [requests]
  );

  const handleDecision = async (id: number, action: 'approve' | 'reject') => {
    setBusyId(id);
    try {
      if (action === 'approve') {
        await onApprove(id);
      } else {
        await onReject(id);
      }
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-4 sm:space-y-6">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-3 sm:gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-extrabold text-slate-900 dark:text-white tracking-tight">
            {canDecide ? 'قائمة موافقات إظهار الأرقام' : 'سجل طلباتي لإظهار الأرقام'}
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-1">
            {canDecide
              ? 'التحكم الكامل في كشف أرقام الملاك والعملاء لمندوبي المبيعات مع سجل توثيق فوري'
              : 'تابع حالة طلباتك لإظهار أرقام الملاك والعملاء — يتم فتح الرقم تلقائياً فور موافقة الإدارة'}
          </p>
        </div>

        {/* Filter Segmented Control */}
        <div className="inline-flex items-center gap-1 p-1 rounded-xl sm:rounded-lg bg-slate-200/70 dark:bg-[#1E293B] border border-slate-200 dark:border-slate-800 max-w-full overflow-x-auto no-scrollbar self-start">
          {(
            [
              { id: 'ALL', label: `الكل (${counts.all})` },
              { id: 'PENDING', label: `بانتظار القرار (${counts.pending})` },
              { id: 'APPROVED', label: `تمت الموافقة (${counts.approved})` },
              { id: 'REJECTED', label: `مرفوض (${counts.rejected})` },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setStatusFilter(tab.id)}
              className={`px-3 min-h-[40px] rounded-lg sm:rounded-md text-xs font-bold transition-colors whitespace-nowrap cursor-pointer ${
                statusFilter === tab.id
                  ? 'bg-white dark:bg-[#0F172A] text-slate-900 dark:text-[#D4AF37] shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Requests Container */}
      <div className="rounded-2xl sm:rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#1E293B] overflow-hidden">
        {loading ? (
          <div className="p-4 sm:p-8 space-y-3">
            {[1, 2, 3].map((n) => (
              <div key={n} className="h-24 sm:h-14 rounded-xl sm:rounded-lg bg-slate-100 dark:bg-slate-800 animate-pulse" />
            ))}
          </div>
        ) : filtered.length === 0 ? (
          <div className="p-10 sm:p-12 text-center space-y-2">
            <KeyRound className="w-9 h-9 text-slate-400 mx-auto" />
            <div className="text-base font-bold text-slate-900 dark:text-white">
              لا توجد طلبات في هذا التصنيف حالياً
            </div>
            <p className="text-sm text-slate-500 dark:text-slate-400">
              عند إرسال أي طلب إظهار رقم من المبيعات سيظهر هنا فوراً للمراجعة والقرار.
            </p>
          </div>
        ) : (
          <>
            {/* Mobile Cards */}
            <div className="md:hidden divide-y divide-slate-100 dark:divide-slate-800/80">
              {filtered.map((req) => (
                <div key={req.id} className="p-4 space-y-3">
                  <div className="flex items-start justify-between gap-2.5">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 text-[11px] font-mono-tabular">
                        <span className="font-bold text-slate-700 dark:text-slate-300">
                          {req.request_code}
                        </span>
                        <span className="text-slate-400">·</span>
                        <span className="text-slate-500 dark:text-slate-400 font-sans truncate">
                          {formatArabicDateTime(req.created_at)}
                        </span>
                      </div>
                      <div className="text-sm font-extrabold text-slate-900 dark:text-white mt-0.5 truncate">
                        {req.requested_by_name}
                      </div>
                    </div>

                    <div className="shrink-0">
                      {req.status === 'PENDING' ? (
                        <span className="inline-flex items-center gap-1 text-xs font-bold text-amber-600 dark:text-amber-400">
                          <Clock className="w-3.5 h-3.5" />
                          <span>قيد الانتظار</span>
                        </span>
                      ) : req.status === 'APPROVED' ? (
                        <span className="inline-flex items-center gap-1 text-xs font-bold text-emerald-600 dark:text-emerald-400">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>تمت الموافقة</span>
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-xs font-bold text-rose-600 dark:text-rose-400">
                          <XCircle className="w-3.5 h-3.5" />
                          <span>مرفوض</span>
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="rounded-xl bg-slate-50 dark:bg-[#0F172A]/70 border border-slate-200/80 dark:border-slate-800 p-3 space-y-1.5">
                    <div className="flex items-center gap-1.5 text-xs font-bold text-[#9c7d1d] dark:text-[#D4AF37] font-mono-tabular">
                      {req.target_type === 'UNIT' ? (
                        <Building2 className="w-3.5 h-3.5 shrink-0" />
                      ) : (
                        <UserCheck className="w-3.5 h-3.5 shrink-0" />
                      )}
                      <span>{req.target_ref}</span>
                      <span className="text-slate-500 dark:text-slate-400 font-sans font-normal">
                        · {req.target_type === 'UNIT' ? 'وحدة عقارية' : 'عميل CRM'}
                      </span>
                    </div>
                    <div className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                      {req.target_label}
                    </div>
                    <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                      {req.reason}
                    </p>
                  </div>

                  {req.decided_by_name && req.status !== 'PENDING' && (
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">
                      القرار بواسطة {req.decided_by_name}
                    </div>
                  )}

                  {canDecide && req.status === 'PENDING' && (
                    <div className="grid grid-cols-2 gap-2.5 pt-0.5">
                      <button
                        type="button"
                        disabled={busyId === req.id}
                        onClick={() => handleDecision(req.id, 'approve')}
                        className="inline-flex items-center justify-center gap-1.5 px-3 min-h-[44px] rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold transition-colors disabled:opacity-60 cursor-pointer"
                      >
                        <CheckCircle2 className="w-4 h-4 shrink-0" />
                        <span>موافقة وإظهار</span>
                      </button>
                      <button
                        type="button"
                        disabled={busyId === req.id}
                        onClick={() => handleDecision(req.id, 'reject')}
                        className="inline-flex items-center justify-center gap-1.5 px-3 min-h-[44px] rounded-xl border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-rose-500 hover:text-rose-600 dark:hover:text-rose-400 text-xs font-bold transition-colors disabled:opacity-60 cursor-pointer"
                      >
                        <XCircle className="w-4 h-4 shrink-0" />
                        <span>رفض</span>
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>

            {/* Desktop Table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-right border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-500 dark:text-slate-400 bg-slate-50/70 dark:bg-slate-900/40">
                    <th className="py-3.5 px-5">رقم الطلب</th>
                    <th className="py-3.5 px-4">مندوب المبيعات</th>
                    <th className="py-3.5 px-4">الوحدة / العميل</th>
                    <th className="py-3.5 px-4">سبب الطلب</th>
                    <th className="py-3.5 px-4">التوقيت</th>
                    <th className="py-3.5 px-4">الحالة</th>
                    {canDecide && <th className="py-3.5 px-5 text-left">القرار</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80 text-sm">
                  {filtered.map((req) => (
                    <tr
                      key={req.id}
                      className="hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors align-top"
                    >
                      <td className="py-4 px-5 font-mono-tabular text-xs font-bold text-slate-700 dark:text-slate-300 whitespace-nowrap">
                        {req.request_code}
                      </td>
                      <td className="py-4 px-4 whitespace-nowrap">
                        <div className="font-bold text-slate-900 dark:text-white">
                          {req.requested_by_name}
                        </div>
                      </td>
                      <td className="py-4 px-4">
                        <div className="flex items-center gap-1.5 text-xs font-bold text-[#D4AF37] font-mono-tabular">
                          {req.target_type === 'UNIT' ? (
                            <Building2 className="w-3.5 h-3.5 shrink-0" />
                          ) : (
                            <UserCheck className="w-3.5 h-3.5 shrink-0" />
                          )}
                          <span>{req.target_ref}</span>
                          <span className="text-slate-400 font-sans font-normal">
                            ({req.target_type === 'UNIT' ? 'وحدة عقارية' : 'عميل CRM'})
                          </span>
                        </div>
                        <div className="text-xs text-slate-600 dark:text-slate-300 mt-1">
                          {req.target_label}
                        </div>
                      </td>
                      <td className="py-4 px-4 max-w-xs">
                        <p className="text-xs leading-relaxed text-slate-700 dark:text-slate-200">
                          {req.reason}
                        </p>
                      </td>
                      <td className="py-4 px-4 text-xs text-slate-500 dark:text-slate-400 whitespace-nowrap">
                        {formatArabicDateTime(req.created_at)}
                      </td>
                      <td className="py-4 px-4 whitespace-nowrap">
                        {req.status === 'PENDING' ? (
                          <span className="inline-flex items-center gap-1.5 text-xs font-bold text-amber-600 dark:text-amber-400">
                            <Clock className="w-3.5 h-3.5" />
                            <span>قيد الانتظار</span>
                          </span>
                        ) : req.status === 'APPROVED' ? (
                          <div className="space-y-0.5">
                            <span className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-600 dark:text-emerald-400">
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              <span>تمت الموافقة</span>
                            </span>
                            {req.decided_by_name && (
                              <div className="text-[11px] text-slate-500 dark:text-slate-400">
                                بواسطة {req.decided_by_name}
                              </div>
                            )}
                          </div>
                        ) : (
                          <div className="space-y-0.5">
                            <span className="inline-flex items-center gap-1.5 text-xs font-bold text-rose-600 dark:text-rose-400">
                              <XCircle className="w-3.5 h-3.5" />
                              <span>مرفوض</span>
                            </span>
                            {req.decided_by_name && (
                              <div className="text-[11px] text-slate-500 dark:text-slate-400">
                                بواسطة {req.decided_by_name}
                              </div>
                            )}
                          </div>
                        )}
                      </td>

                      {canDecide && (
                        <td className="py-4 px-5 text-left whitespace-nowrap">
                          {req.status === 'PENDING' ? (
                            <div className="inline-flex items-center gap-2">
                              <button
                                type="button"
                                disabled={busyId === req.id}
                                onClick={() => handleDecision(req.id, 'approve')}
                                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold transition-colors disabled:opacity-60 cursor-pointer"
                              >
                                <CheckCircle2 className="w-3.5 h-3.5" />
                                <span>موافقة وإظهار الرقم</span>
                              </button>
                              <button
                                type="button"
                                disabled={busyId === req.id}
                                onClick={() => handleDecision(req.id, 'reject')}
                                className="inline-flex items-center gap-1 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:border-rose-500 hover:text-rose-600 dark:hover:text-rose-400 text-xs font-bold transition-colors disabled:opacity-60 cursor-pointer"
                              >
                                <XCircle className="w-3.5 h-3.5" />
                                <span>رفض</span>
                              </button>
                            </div>
                          ) : (
                            <span className="text-xs text-slate-400">تم الحسم</span>
                          )}
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
