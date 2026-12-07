import { useState } from 'react';
import {
  Building2,
  Check,
  Copy,
  ExternalLink,
  FilePlus2,
  Link2,
  Plus,
  Users,
  X,
} from 'lucide-react';
import type {
  CreateSalesFormPayload,
  DemoUserProfile,
  SalesFormItem,
  SalesFormMode,
  SalesRangeAllocation,
} from '../types';

interface RegisterDataLauncherModalProps {
  open: boolean;
  onClose: () => void;
  currentUser: DemoUserProfile;
  forms: SalesFormItem[];
  activeAllocation?: SalesRangeAllocation;
  onOpenInternalUnit: () => void;
  onOpenInternalLead: () => void;
  onOpenAddForm?: () => void;
  onToast: (message: string, tone?: 'success' | 'info' | 'error') => void;
}

export function RegisterDataLauncherModal({
  open,
  onClose,
  currentUser,
  forms,
  activeAllocation,
  onOpenInternalUnit,
  onOpenInternalLead,
  onOpenAddForm,
  onToast,
}: RegisterDataLauncherModalProps) {
  const [copiedId, setCopiedId] = useState<string | null>(null);

  if (!open) return null;

  const canManage = currentUser.role === 'CEO' || currentUser.role === 'ADMIN';

  const handleCopy = async (id: string, url: string, title: string) => {
    try {
      await navigator.clipboard.writeText(url);
      setCopiedId(id);
      onToast(`تم نسخ رابط "${title}"`, 'success');
      setTimeout(() => setCopiedId(null), 2000);
    } catch {
      onToast('تعذر نسخ الرابط', 'error');
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 backdrop-blur-sm p-4 overflow-y-auto"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-2xl rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] shadow-2xl overflow-hidden my-auto max-h-[90vh] flex flex-col"
      >
        <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between bg-slate-50/80 dark:bg-[#1E293B]/60 shrink-0">
          <div className="flex items-center gap-2.5">
            <FilePlus2 className="w-5 h-5 text-[#D4AF37]" />
            <div>
              <h2 className="text-base font-extrabold text-slate-900 dark:text-white">
                تسجيل داتا جديدة — فورمات {currentUser.display_name}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {activeAllocation
                  ? `نطاقك الرقمي المخصص: ${activeAllocation.range_start} – ${activeAllocation.range_end} (${activeAllocation.sales_name})`
                  : 'اختر الفورم المناسب لتسجيل وحدة أو عميل جديد'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-800 dark:hover:text-white cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 overflow-y-auto space-y-3">
          {forms.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-300 dark:border-slate-700 p-8 text-center text-sm text-slate-500 dark:text-slate-400">
              لا توجد فورمات مخصصة حالياً.
            </div>
          ) : (
            forms.map((form) => {
              const isGoogle = form.mode === 'GOOGLE_FORM' && Boolean(form.form_url);
              const isUnit = form.mode === 'INTERNAL_UNIT';

              return (
                <div
                  key={form.id}
                  className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#1E293B]/70 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 hover:border-[#D4AF37]/60 transition-colors"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-bold ${
                          isGoogle
                            ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                            : isUnit
                              ? 'bg-[#D4AF37]/15 text-[#9c7d1d] dark:text-[#D4AF37]'
                              : 'bg-sky-500/15 text-sky-700 dark:text-sky-300'
                        }`}
                      >
                        {isGoogle ? (
                          <Link2 className="w-3 h-3" />
                        ) : isUnit ? (
                          <Building2 className="w-3 h-3" />
                        ) : (
                          <Users className="w-3 h-3" />
                        )}
                        <span>
                          {isGoogle
                            ? 'Google Form'
                            : isUnit
                              ? 'فورم وحدة داخل النظام'
                              : 'فورم عميل CRM'}
                        </span>
                      </span>
                      <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                        مخصص لـ: {form.assigned_user_name}
                      </span>
                    </div>
                    <h3 className="text-sm font-extrabold text-slate-900 dark:text-white">
                      {form.title}
                    </h3>
                    <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                      {form.description}
                    </p>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    {isGoogle && form.form_url ? (
                      <>
                        <button
                          type="button"
                          onClick={() => handleCopy(form.id, form.form_url!, form.title)}
                          className="inline-flex items-center gap-1 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-bold text-slate-700 dark:text-slate-200 hover:border-[#D4AF37] cursor-pointer"
                        >
                          {copiedId === form.id ? (
                            <Check className="w-3.5 h-3.5 text-emerald-500" />
                          ) : (
                            <Copy className="w-3.5 h-3.5 text-[#D4AF37]" />
                          )}
                          <span>{copiedId === form.id ? 'نُسخ' : 'نسخ'}</span>
                        </button>
                        <a
                          href={form.form_url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#D4AF37] hover:bg-[#c5a02e] text-[#0F172A] text-xs font-extrabold transition-colors whitespace-nowrap"
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                          <span>فتح الفورم</span>
                        </a>
                      </>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          onClose();
                          if (isUnit) {
                            onOpenInternalUnit();
                          } else {
                            onOpenInternalLead();
                          }
                        }}
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#D4AF37] hover:bg-[#c5a02e] text-[#0F172A] text-xs font-extrabold transition-colors cursor-pointer whitespace-nowrap"
                      >
                        <FilePlus2 className="w-3.5 h-3.5" />
                        <span>ابدأ التسجيل</span>
                      </button>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>

        <div className="px-6 py-4 border-t border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#1E293B]/40 flex flex-wrap items-center justify-between gap-2 shrink-0">
          {canManage && onOpenAddForm ? (
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenAddForm();
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-[#D4AF37]/50 bg-[#D4AF37]/10 text-[#9c7d1d] dark:text-[#D4AF37] text-xs font-extrabold hover:bg-[#D4AF37]/20 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>إضافة فورم جديد لسيلز</span>
            </button>
          ) : (
            <span className="text-xs text-slate-500 dark:text-slate-400">
              يتم ربط بياناتك تلقائياً بنطاقك الرقمي داخل قاعدة توب ديل
            </span>
          )}
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-bold text-slate-700 dark:text-slate-300 cursor-pointer"
          >
            إغلاق
          </button>
        </div>
      </div>
    </div>
  );
}

interface AddSalesFormModalProps {
  open: boolean;
  onClose: () => void;
  teamUsers: DemoUserProfile[];
  allocations: SalesRangeAllocation[];
  onSubmit: (payload: CreateSalesFormPayload) => Promise<void>;
}

export function AddSalesFormModal({
  open,
  onClose,
  teamUsers,
  allocations,
  onSubmit,
}: AddSalesFormModalProps) {
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [mode, setMode] = useState<SalesFormMode>('GOOGLE_FORM');
  const [formUrl, setFormUrl] = useState('');
  const [assignedUserId, setAssignedUserId] = useState<string>('ALL');
  const [submitting, setSubmitting] = useState(false);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      await onSubmit({
        title: title.trim(),
        description: description.trim(),
        mode,
        form_url: mode === 'GOOGLE_FORM' ? formUrl.trim() : undefined,
        assigned_user_id: assignedUserId,
      });
      setTitle('');
      setDescription('');
      setFormUrl('');
      setAssignedUserId('ALL');
      onClose();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 backdrop-blur-sm p-4 overflow-y-auto"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
    >
      <form
        onSubmit={handleSubmit}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] shadow-2xl overflow-hidden"
      >
        <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between bg-slate-50/80 dark:bg-[#1E293B]/60">
          <div className="flex items-center gap-2.5">
            <FilePlus2 className="w-5 h-5 text-[#D4AF37]" />
            <div>
              <h2 className="text-base font-extrabold text-slate-900 dark:text-white">
                إضافة فورم جديد لتسجيل الداتا
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                يظهر الفورم مباشرة عند عضو المبيعات المختار عند الضغط على "تسجيل داتا جديدة"
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-800 dark:hover:text-white cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 space-y-4">
          <div className="space-y-1">
            <label className="text-xs font-bold text-slate-700 dark:text-slate-300">
              عنوان الفورم *
            </label>
            <input
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="مثال: فورم داتا وحدات الشروق — أحمد دسوقي"
              className="w-full px-3 py-2.5 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#1E293B] text-slate-900 dark:text-white focus:outline-none focus:border-[#D4AF37]"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <label className="text-xs font-bold text-slate-700 dark:text-slate-300">
                مخصص لـ (عضو المبيعات) *
              </label>
              <select
                value={assignedUserId}
                onChange={(e) => setAssignedUserId(e.target.value)}
                className="w-full px-3 py-2.5 text-xs font-bold rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#1E293B] text-slate-900 dark:text-white focus:outline-none focus:border-[#D4AF37]"
              >
                <option value="ALL">جميع فريق المبيعات (الكل)</option>
                <optgroup label="حسابات البوابة المسجلة">
                  {teamUsers.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.display_name} ({u.role})
                    </option>
                  ))}
                </optgroup>
                <optgroup label="نطاقات السيلز (Master DB)">
                  {allocations
                    .filter((a) => !a.demo_user_id)
                    .map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.sales_name} ({a.range_start}–{a.range_end})
                      </option>
                    ))}
                </optgroup>
              </select>
            </div>

            <div className="space-y-1">
              <label className="text-xs font-bold text-slate-700 dark:text-slate-300">
                نوع الفورم *
              </label>
              <select
                value={mode}
                onChange={(e) => setMode(e.target.value as SalesFormMode)}
                className="w-full px-3 py-2.5 text-xs font-bold rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#1E293B] text-slate-900 dark:text-white focus:outline-none focus:border-[#D4AF37]"
              >
                <option value="GOOGLE_FORM">رابط Google Form (Responder Link)</option>
                <option value="INTERNAL_UNIT">نموذج وحدة داخلي بكود تلقائي</option>
                <option value="INTERNAL_LEAD">نموذج عميل / مشتري (CRM)</option>
              </select>
            </div>
          </div>

          {mode === 'GOOGLE_FORM' && (
            <div className="space-y-1">
              <label className="text-xs font-bold text-slate-700 dark:text-slate-300">
                رابط Google Form (Responder Link) *
              </label>
              <input
                type="url"
                required
                dir="ltr"
                value={formUrl}
                onChange={(e) => setFormUrl(e.target.value)}
                placeholder="https://docs.google.com/forms/d/e/.../viewform"
                className="w-full px-3 py-2.5 text-xs font-mono-tabular rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#1E293B] text-slate-900 dark:text-white focus:outline-none focus:border-[#D4AF37]"
              />
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                عند اختيار عضو مبيعات محدد، يتم أيضاً تحديث رابط الـ Responder الخاص به في جدول النطاقات تلقائياً.
              </p>
            </div>
          )}

          <div className="space-y-1">
            <label className="text-xs font-bold text-slate-700 dark:text-slate-300">
              وصف أو تعليمات للسيلز
            </label>
            <textarea
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="مثال: استخدم هذا الفورم لتسجيل وحدات الكمبوندات والشقق الجديدة يومياً..."
              className="w-full px-3 py-2.5 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#1E293B] text-slate-900 dark:text-white focus:outline-none focus:border-[#D4AF37]"
            />
          </div>

          <div className="pt-2 flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-bold text-slate-700 dark:text-slate-300 cursor-pointer"
            >
              إلغاء
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-5 py-2.5 rounded-lg bg-[#D4AF37] hover:bg-[#c5a02e] text-[#0F172A] text-xs font-extrabold disabled:opacity-60 cursor-pointer"
            >
              {submitting ? 'جاري الحفظ...' : 'حفظ وإضافة الفورم'}
            </button>
          </div>
        </div>
      </form>
    </div>
  );
}
