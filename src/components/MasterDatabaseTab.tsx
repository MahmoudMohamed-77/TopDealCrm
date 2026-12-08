import { useEffect, useMemo, useState } from 'react';
import {
  Building2,
  Check,
  CheckCircle2,
  Copy,
  Database,
  ExternalLink,
  FilePlus2,
  FileSpreadsheet,
  Hash,
  Link2,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Sparkles,
  Trash2,
  Users,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import type {
  FinishingType,
  LocationCategory,
  MasterDatabasePayload,
  OrientationType,
  SalesFormItem,
  UserRole,
} from '../types';
import { matchesAnyField } from '../utils/searchNormalize';
import { computeTopDealCodePreview } from '../utils/topdealCodePreview';

interface MasterDatabaseTabProps {
  data: MasterDatabasePayload | null;
  forms: SalesFormItem[];
  activeRole: UserRole;
  loading: boolean;
  isDatabaseInitialized: boolean;
  savedMasterMotherUrl?: string;
  onInitializeBaseline?: () => Promise<void>;
  onImportMasterMotherSheet?: (sheetUrl: string) => Promise<{
    spreadsheetTitle: string;
    allocationsSaved: number;
    unitsSaved: number;
  }>;
  onUpdateAllocation: (
    id: string,
    payload: { connection_status?: 'Connected' | 'Not Connected'; responder_form_url?: string }
  ) => Promise<void>;
  onOpenAddForm: () => void;
  onDeleteForm: (formId: string) => Promise<void>;
  onOpenInternalUnit: () => void;
  onOpenInternalLead: () => void;
  onToast: (message: string, tone?: 'success' | 'info' | 'error') => void;
}

export function MasterDatabaseTab({
  data,
  forms,
  activeRole,
  loading,
  isDatabaseInitialized,
  savedMasterMotherUrl = '',
  onInitializeBaseline,
  onImportMasterMotherSheet,
  onUpdateAllocation,
  onOpenAddForm,
  onDeleteForm,
  onOpenInternalUnit,
  onOpenInternalLead,
  onToast,
}: MasterDatabaseTabProps) {
  const [searchAgent, setSearchAgent] = useState('');
  const [connectionFilter, setConnectionFilter] = useState<'ALL' | 'Connected' | 'Not Connected'>(
    'ALL'
  );
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [togglingId, setTogglingId] = useState<string | null>(null);
  const [editingUrlId, setEditingUrlId] = useState<string | null>(null);
  const [draftUrl, setDraftUrl] = useState('');
  const [savingUrl, setSavingUrl] = useState(false);

  // Admin Master Mother Database Google Sheet Sync State
  const [motherSheetUrl, setMotherSheetUrl] = useState(savedMasterMotherUrl);
  const [importingSheet, setImportingSheet] = useState(false);
  const [seedingBaseline, setSeedingBaseline] = useState(false);
  const [lastImportSummary, setLastImportSummary] = useState<string | null>(null);

  useEffect(() => {
    if (savedMasterMotherUrl && !motherSheetUrl) {
      setMotherSheetUrl(savedMasterMotherUrl);
    }
  }, [savedMasterMotherUrl, motherSheetUrl]);

  // Interactive Live Code Calculator State
  const [calcAgentId, setCalcAgentId] = useState<string>('range_801_850');
  const [calcLocation, setCalcLocation] = useState<LocationCategory>('كمبوند');
  const [calcType, setCalcType] = useState<string>('شقة سكنية');
  const [calcFinishing, setCalcFinishing] = useState<FinishingType>('متشطب');
  const [calcOrientation, setCalcOrientation] = useState<OrientationType>('أمامي');

  const canManage = activeRole === 'CEO' || activeRole === 'ADMIN';

  const allocations = data?.allocations ?? [];

  const filteredAllocations = useMemo(() => {
    return allocations.filter((a) => {
      if (connectionFilter !== 'ALL' && a.connection_status !== connectionFilter) return false;
      return matchesAnyField(
        [a.sales_name, a.report_label, a.range_start, a.range_end, a.connection_status],
        searchAgent
      );
    });
  }, [allocations, searchAgent, connectionFilter]);

  const selectedCalcAgent = useMemo(() => {
    return (
      allocations.find((a) => a.id === calcAgentId) ||
      allocations[0] || {
        id: 'range_801_850',
        sales_name: 'Mahmoud Tawfik',
        range_start: 801,
        range_end: 850,
        used_slots: 29,
      }
    );
  }, [allocations, calcAgentId]);

  const liveCode = useMemo(() => {
    const nextSeq = Math.min(
      selectedCalcAgent.range_start + selectedCalcAgent.used_slots,
      selectedCalcAgent.range_end
    );
    return {
      ...computeTopDealCodePreview({
        locationCategory: calcLocation,
        unitType: calcType,
        finishing: calcFinishing,
        orientation: calcOrientation,
        sequenceNumber: nextSeq,
      }),
      nextSeq,
    };
  }, [selectedCalcAgent, calcLocation, calcType, calcFinishing, calcOrientation]);

  const groupedMatrix = useMemo(() => {
    const map = new Map<string, MasterDatabasePayload['code_matrix']>();
    for (const item of data?.code_matrix ?? []) {
      const list = map.get(item.group) || [];
      list.push(item);
      map.set(item.group, list);
    }
    return Array.from(map.entries());
  }, [data]);

  const handleCopyLink = async (id: string, url: string, label: string) => {
    try {
      await navigator.clipboard.writeText(url);
      setCopiedId(id);
      onToast(`تم نسخ رابط فورم الإدخال (Responder Link) الخاص بـ ${label}`, 'success');
      setTimeout(() => setCopiedId(null), 2000);
    } catch {
      onToast('تعذر نسخ الرابط', 'error');
    }
  };

  const handleToggle = async (id: string, current: 'Connected' | 'Not Connected') => {
    setTogglingId(id);
    try {
      await onUpdateAllocation(id, {
        connection_status: current === 'Connected' ? 'Not Connected' : 'Connected',
      });
    } finally {
      setTogglingId(null);
    }
  };

  const handleSaveResponderUrl = async (id: string) => {
    if (!draftUrl.trim()) return;
    setSavingUrl(true);
    try {
      await onUpdateAllocation(id, { responder_form_url: draftUrl.trim() });
      setEditingUrlId(null);
      setDraftUrl('');
    } finally {
      setSavingUrl(false);
    }
  };

  if (loading || !data) {
    return (
      <div className="space-y-4">
        <div className="h-32 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#1E293B] animate-pulse" />
        <div className="h-96 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#1E293B] animate-pulse" />
      </div>
    );
  }

  const connectedCount = allocations.filter((a) => a.connection_status === 'Connected').length;

  return (
    <div className="space-y-8">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <p className="text-xs font-semibold text-[#D4AF37] mb-1">
            Admin Master Mother Database · نظام التكويد ونطاقات السيلز وفورمات تسجيل الداتا
          </p>
          <h1 className="text-2xl font-extrabold text-slate-900 dark:text-white tracking-tight">
            {canManage
              ? 'قاعدة البيانات الأم — فورمات السيلز والنطاقات الرقمية'
              : 'نطاقي الرقمي وفورمات تسجيل الداتا'}
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2 self-start md:self-auto">
          {canManage && (
            <button
              type="button"
              onClick={onOpenAddForm}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#D4AF37] hover:bg-[#c5a02e] text-[#0F172A] text-xs font-extrabold transition-colors whitespace-nowrap cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>إضافة فورم جديد للسيلز</span>
            </button>
          )}
          <a
            href={data.default_responder_form_url}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#1E293B] hover:border-[#D4AF37] text-slate-800 dark:text-slate-100 text-xs font-bold transition-colors whitespace-nowrap"
          >
            <ExternalLink className="w-4 h-4 text-[#D4AF37]" />
            <span>الفورم الرئيسي (Google Form)</span>
          </a>
        </div>
      </div>

      {/* Admin Master Mother Database Live Google Sheet Importer + Baseline Initializer */}
      {canManage && (onImportMasterMotherSheet || onInitializeBaseline) && (
        <section className="rounded-xl border border-[#D4AF37]/40 bg-white dark:bg-[#1E293B] p-6 space-y-4">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center shrink-0">
                <FileSpreadsheet className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />
              </div>
              <div>
                <h2 className="text-base font-extrabold text-slate-900 dark:text-white">
                  مزامنة قاعدة البيانات الفعلية — Admin Master Mother Database
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 leading-relaxed">
                  الصق رابط شيت Admin Master Mother Database لاستيراد نطاقات السيلز (Index) والوحدات
                  الفعلية إلى Firestore مع عزل أرقام الملاك تلقائياً للأدمن فقط.
                </p>
              </div>
            </div>

            {onInitializeBaseline && (
              <button
                type="button"
                disabled={seedingBaseline}
                onClick={async () => {
                  setSeedingBaseline(true);
                  try {
                    await onInitializeBaseline();
                  } finally {
                    setSeedingBaseline(false);
                  }
                }}
                className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-lg text-xs font-extrabold transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60 ${
                  !isDatabaseInitialized
                    ? 'bg-[#D4AF37] hover:bg-[#c5a02e] text-[#0F172A]'
                    : 'border border-slate-300 dark:border-slate-700 hover:border-[#D4AF37] text-slate-700 dark:text-slate-200'
                }`}
              >
                <Database className="w-4 h-4" />
                <span>
                  {seedingBaseline
                    ? 'جاري تهيئة القاعدة...'
                    : !isDatabaseInitialized
                      ? 'تهيئة قاعدة بيانات الشروق المبدئية (1–1400)'
                      : 'إعادة تهيئة البيانات المبدئية'}
                </span>
              </button>
            )}
          </div>

          {onImportMasterMotherSheet && (
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (!motherSheetUrl.trim()) {
                  onToast('يرجى لصق رابط شيت Admin Master Mother Database أولاً', 'error');
                  return;
                }
                setImportingSheet(true);
                try {
                  const res = await onImportMasterMotherSheet(motherSheetUrl.trim());
                  setLastImportSummary(
                    `تم استيراد "${res.spreadsheetTitle}" بنجاح: ${res.allocationsSaved} نطاق سيلز و ${res.unitsSaved} وحدة (مع عزل أرقام الملاك في خزنة الأدمن).`
                  );
                } finally {
                  setImportingSheet(false);
                }
              }}
              className="flex flex-col sm:flex-row gap-2.5"
            >
              <input
                type="text"
                dir="ltr"
                value={motherSheetUrl}
                onChange={(e) => setMotherSheetUrl(e.target.value)}
                placeholder="https://docs.google.com/spreadsheets/d/ADMIN_MASTER_MOTHER_DB_ID/edit"
                className="flex-1 px-3.5 py-2.5 text-xs font-mono-tabular rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0F172A] text-slate-900 dark:text-white focus:outline-none focus:border-[#D4AF37]"
              />
              <button
                type="submit"
                disabled={importingSheet}
                className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold transition-colors cursor-pointer disabled:opacity-60 whitespace-nowrap"
              >
                <RefreshCw className={`w-4 h-4 ${importingSheet ? 'animate-spin' : ''}`} />
                <span>
                  {importingSheet
                    ? 'جاري الاستيراد إلى Firestore...'
                    : 'استيراد Master Mother Database'}
                </span>
              </button>
            </form>
          )}

          {lastImportSummary && (
            <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3.5 py-2.5 text-xs font-bold text-emerald-700 dark:text-emerald-300">
              {lastImportSummary}
            </div>
          )}
        </section>
      )}

      {/* Per-Sales Data Registration Forms Hub */}
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#1E293B] p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
              <FilePlus2 className="w-4 h-4 text-[#D4AF37]" />
              <span>
                {canManage
                  ? 'فورمات تسجيل الداتا المخصصة لكل سيلز'
                  : 'اضغط على الفورم الخاص بك لتسجيل داتا جديدة'}
              </span>
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {canManage
                ? 'يمكنك إضافة رابط Google Form مخصص لكل سيلز أو تفعيل نماذج الإدخال الداخلية لتظهر فوراً في زر "تسجيل داتا جديدة"'
                : 'اختر الفورم المربوط بحسابك لتسجيل الوحدات والعملاء الجدد بضغطة واحدة'}
            </p>
          </div>
          {canManage && (
            <button
              type="button"
              onClick={onOpenAddForm}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#D4AF37]/50 bg-[#D4AF37]/10 text-[#9c7d1d] dark:text-[#D4AF37] text-xs font-extrabold hover:bg-[#D4AF37]/20 cursor-pointer self-start sm:self-auto"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>ربط فورم جديد</span>
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {forms.map((form) => {
            const isGoogle = form.mode === 'GOOGLE_FORM' && Boolean(form.form_url);
            const isUnit = form.mode === 'INTERNAL_UNIT';

            return (
              <div
                key={form.id}
                className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#0F172A]/60 p-4 flex flex-col justify-between gap-4 hover:border-[#D4AF37]/60 transition-colors"
              >
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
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
                            ? 'نموذج وحدة داخلي'
                            : 'نموذج عميل CRM'}
                      </span>
                    </span>

                    {canManage && (
                      <button
                        type="button"
                        onClick={() => onDeleteForm(form.id)}
                        title="حذف الفورم"
                        className="p-1 rounded text-slate-400 hover:text-rose-500 transition-colors cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>

                  <h3 className="text-sm font-extrabold text-slate-900 dark:text-white leading-snug">
                    {form.title}
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                    {form.description}
                  </p>
                  <div className="text-[11px] font-bold text-[#9c7d1d] dark:text-[#D4AF37]">
                    المستفيد: {form.assigned_user_name}
                  </div>
                </div>

                <div className="flex items-center gap-2 pt-2 border-t border-slate-200/70 dark:border-slate-800">
                  {isGoogle && form.form_url ? (
                    <>
                      <a
                        href={form.form_url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-[#D4AF37] hover:bg-[#c5a02e] text-[#0F172A] text-xs font-extrabold transition-colors"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                        <span>فتح الفورم للتسجيل</span>
                      </a>
                      <button
                        type="button"
                        onClick={() => handleCopyLink(form.id, form.form_url!, form.title)}
                        className="inline-flex items-center justify-center p-2 rounded-lg border border-slate-300 dark:border-slate-700 hover:border-[#D4AF37] text-slate-600 dark:text-slate-300 cursor-pointer"
                        title="نسخ الرابط"
                      >
                        {copiedId === form.id ? (
                          <Check className="w-3.5 h-3.5 text-emerald-500" />
                        ) : (
                          <Copy className="w-3.5 h-3.5 text-[#D4AF37]" />
                        )}
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      onClick={isUnit ? onOpenInternalUnit : onOpenInternalLead}
                      className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-[#D4AF37] hover:bg-[#c5a02e] text-[#0F172A] text-xs font-extrabold transition-colors cursor-pointer"
                    >
                      <FilePlus2 className="w-3.5 h-3.5" />
                      <span>تسجيل داتا الآن</span>
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Live Top Deal Code Simulator */}
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#1E293B] p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-[#D4AF37]" />
              <span>مولّد كود توب ديل التلقائي (Live Code Calculator)</span>
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              يحسب الكود الرسمي فوراً بناءً على البادئة (A, F, K, CO, P, G, V, H, D) ونطاق السيلز الرقمي
            </p>
          </div>
          <div className="flex items-center gap-3 px-4 py-2.5 rounded-xl bg-slate-900 dark:bg-[#0F172A] border border-[#D4AF37]/40">
            <div className="text-right">
              <div className="text-[11px] text-slate-400">الكود التالي التلقائي</div>
              <div className="text-xl font-extrabold font-mono-tabular text-[#D4AF37] tracking-wider">
                {liveCode.code}
              </div>
            </div>
            <div className="h-8 w-px bg-slate-700" />
            <div className="text-xs text-slate-300 font-mono-tabular">
              <div>الأساس: {liveCode.baseFormula}</div>
              <div>التسلسل: #{liveCode.nextSeq}</div>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          <div className="space-y-1">
            <label className="text-xs font-bold text-slate-600 dark:text-slate-300">
              نطاق السيلز
            </label>
            <select
              value={selectedCalcAgent.id}
              onChange={(e) => setCalcAgentId(e.target.value)}
              className="w-full px-3 py-2 text-xs font-bold rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0F172A] text-slate-900 dark:text-white focus:outline-none focus:border-[#D4AF37]"
            >
              {allocations.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.sales_name} ({a.range_start}–{a.range_end})
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1">
            <label className="text-xs font-bold text-slate-600 dark:text-slate-300">الموقع</label>
            <select
              value={calcLocation}
              onChange={(e) => setCalcLocation(e.target.value as LocationCategory)}
              className="w-full px-3 py-2 text-xs font-bold rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0F172A] text-slate-900 dark:text-white focus:outline-none focus:border-[#D4AF37]"
            >
              <option value="كمبوند">كمبوند (K)</option>
              <option value="أحياء">أحياء (A)</option>
              <option value="مناطق">مناطق</option>
              <option value="إسكان">إسكان (H)</option>
            </select>
          </div>

          <div className="space-y-1">
            <label className="text-xs font-bold text-slate-600 dark:text-slate-300">
              نوع الوحدة
            </label>
            <select
              value={calcType}
              onChange={(e) => setCalcType(e.target.value)}
              className="w-full px-3 py-2 text-xs font-bold rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0F172A] text-slate-900 dark:text-white focus:outline-none focus:border-[#D4AF37]"
            >
              <option value="شقة سكنية">شقة سكنية</option>
              <option value="دوبلكس">دوبلكس (D)</option>
              <option value="فيلا مستقلة">فيلا كاملة (V)</option>
              <option value="تجاري">تجاري (CO)</option>
              <option value="عمارة كاملة">عمارات (P)</option>
              <option value="أرض">أراضي (G)</option>
            </select>
          </div>

          <div className="space-y-1">
            <label className="text-xs font-bold text-slate-600 dark:text-slate-300">التشطيب</label>
            <select
              value={calcFinishing}
              onChange={(e) => setCalcFinishing(e.target.value as FinishingType)}
              className="w-full px-3 py-2 text-xs font-bold rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0F172A] text-slate-900 dark:text-white focus:outline-none focus:border-[#D4AF37]"
            >
              <option value="متشطب">متشطب (F)</option>
              <option value="نصف تشطيب">نصف تشطيب</option>
            </select>
          </div>

          <div className="space-y-1">
            <label className="text-xs font-bold text-slate-600 dark:text-slate-300">الاتجاه</label>
            <select
              value={calcOrientation}
              onChange={(e) => setCalcOrientation(e.target.value as OrientationType)}
              className="w-full px-3 py-2 text-xs font-bold rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0F172A] text-slate-900 dark:text-white focus:outline-none focus:border-[#D4AF37]"
            >
              <option value="أمامي">أمامي (100 / 500 / 700)</option>
              <option value="خلفي">خلفي (200 / 600 / 800)</option>
            </select>
          </div>
        </div>
      </section>

      {/* Sales Numeric Range Allocation & Responder Links Table */}
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#1E293B] overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
              <Database className="w-4 h-4 text-[#D4AF37]" />
              <span>جدول توزيع نطاقات السيلز وروابط الإدخال (Responder Links)</span>
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              إجمالي النطاقات: <strong className="font-mono-tabular">{allocations.length}</strong> ·
              المتصل حالياً:{' '}
              <strong className="font-mono-tabular text-emerald-600 dark:text-emerald-400">
                {connectedCount}
              </strong>{' '}
              (كل عضو يمتلك 50 كوداً مخصصاً ورابط فورم مستقل)
            </p>
          </div>

          {canManage && (
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={searchAgent}
                  onChange={(e) => setSearchAgent(e.target.value)}
                  placeholder="بحث باسم السيلز أو النطاق (801)..."
                  className="pr-9 pl-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0F172A] text-slate-900 dark:text-white focus:outline-none focus:border-[#D4AF37]"
                />
              </div>
              <div className="inline-flex items-center gap-1 p-0.5 rounded-lg bg-slate-100 dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800">
                {(['ALL', 'Connected', 'Not Connected'] as const).map((st) => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => setConnectionFilter(st)}
                    className={`px-2.5 py-1 rounded-md text-[11px] font-bold cursor-pointer whitespace-nowrap ${
                      connectionFilter === st
                        ? 'bg-white dark:bg-[#1E293B] text-slate-900 dark:text-[#D4AF37]'
                        : 'text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    {st === 'ALL' ? 'الكل' : st}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        <div className="overflow-x-auto max-h-[460px] overflow-y-auto">
          <table className="w-full text-right border-collapse">
            <thead className="sticky top-0 z-10 bg-slate-50 dark:bg-[#0F172A] border-b border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-500 dark:text-slate-400">
              <tr>
                <th className="py-3 px-5">اسم السيلز</th>
                <th className="py-3 px-4 text-center">من</th>
                <th className="py-3 px-4 text-center">إلى</th>
                <th className="py-3 px-4">الاستهلاك (50 كود)</th>
                <th className="py-3 px-4">اختبار الاتصال</th>
                <th className="py-3 px-5 text-left">رابط الإدخال (Responder Link)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80 text-sm">
              {filteredAllocations.map((alloc) => {
                const capacity = alloc.range_end - alloc.range_start + 1;
                const pct = Math.min(Math.round((alloc.used_slots / capacity) * 100), 100);
                const isConnected = alloc.connection_status === 'Connected';

                return (
                  <tr
                    key={alloc.id}
                    className="hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors"
                  >
                    <td className="py-3 px-5 whitespace-nowrap">
                      <div className="font-bold text-slate-900 dark:text-white">
                        {alloc.sales_name}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">
                        الريبورت: {alloc.report_label}
                      </div>
                    </td>
                    <td className="py-3 px-4 text-center font-mono-tabular font-bold text-[#D4AF37]">
                      {alloc.range_start}
                    </td>
                    <td className="py-3 px-4 text-center font-mono-tabular font-bold text-slate-700 dark:text-slate-200">
                      {alloc.range_end}
                    </td>
                    <td className="py-3 px-4 min-w-[150px]">
                      <div className="flex items-center justify-between text-xs mb-1">
                        <span className="font-mono-tabular font-semibold text-slate-700 dark:text-slate-200">
                          {alloc.used_slots} / {capacity}
                        </span>
                        <span className="font-mono-tabular text-slate-400">{pct}%</span>
                      </div>
                      <div className="h-1.5 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                        <div
                          className={`h-full rounded-full ${
                            pct > 80 ? 'bg-amber-500' : 'bg-[#D4AF37]'
                          }`}
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      {canManage ? (
                        <button
                          type="button"
                          disabled={togglingId === alloc.id}
                          onClick={() => handleToggle(alloc.id, alloc.connection_status)}
                          className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-bold border transition-colors cursor-pointer ${
                            isConnected
                              ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                              : 'border-slate-300 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400'
                          }`}
                          title="اضغط لتبديل حالة الاتصال"
                        >
                          {isConnected ? (
                            <Wifi className="w-3.5 h-3.5" />
                          ) : (
                            <WifiOff className="w-3.5 h-3.5" />
                          )}
                          <span>{alloc.connection_status}</span>
                        </button>
                      ) : (
                        <span
                          className={`inline-flex items-center gap-1.5 text-xs font-bold ${
                            isConnected
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : 'text-slate-500 dark:text-slate-400'
                          }`}
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>{alloc.connection_status}</span>
                        </span>
                      )}
                    </td>
                    <td className="py-3 px-5 text-left whitespace-nowrap">
                      {editingUrlId === alloc.id ? (
                        <div className="inline-flex items-center gap-1.5">
                          <input
                            type="url"
                            dir="ltr"
                            value={draftUrl}
                            onChange={(e) => setDraftUrl(e.target.value)}
                            placeholder="https://docs.google.com/forms/..."
                            className="w-56 px-2.5 py-1.5 text-xs font-mono-tabular rounded-lg border border-[#D4AF37] bg-white dark:bg-[#0F172A] text-slate-900 dark:text-white focus:outline-none"
                          />
                          <button
                            type="button"
                            disabled={savingUrl}
                            onClick={() => handleSaveResponderUrl(alloc.id)}
                            className="px-2.5 py-1.5 rounded-lg bg-[#D4AF37] text-[#0F172A] text-xs font-extrabold cursor-pointer disabled:opacity-60"
                          >
                            حفظ
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setEditingUrlId(null);
                              setDraftUrl('');
                            }}
                            className="p-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-slate-500 cursor-pointer"
                            title="إلغاء"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ) : (
                        <div className="inline-flex items-center gap-2">
                          {canManage && (
                            <button
                              type="button"
                              onClick={() => {
                                setEditingUrlId(alloc.id);
                                setDraftUrl(alloc.responder_form_url);
                              }}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 hover:border-[#D4AF37] text-xs font-bold text-slate-600 dark:text-slate-300 transition-colors cursor-pointer"
                              title="تعديل رابط الفورم لهذا العضو"
                            >
                              <Pencil className="w-3 h-3 text-[#D4AF37]" />
                              <span>تعديل</span>
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() =>
                              handleCopyLink(alloc.id, alloc.responder_form_url, alloc.sales_name)
                            }
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 hover:border-[#D4AF37] text-xs font-bold text-slate-700 dark:text-slate-200 transition-colors cursor-pointer"
                          >
                            {copiedId === alloc.id ? (
                              <Check className="w-3.5 h-3.5 text-emerald-500" />
                            ) : (
                              <Copy className="w-3.5 h-3.5 text-[#D4AF37]" />
                            )}
                            <span>{copiedId === alloc.id ? 'تم النسخ' : 'نسخ الرابط'}</span>
                          </button>
                          <a
                            href={alloc.responder_form_url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#D4AF37]/15 hover:bg-[#D4AF37]/25 text-[#9c7d1d] dark:text-[#D4AF37] text-xs font-bold transition-colors"
                          >
                            <Link2 className="w-3.5 h-3.5" />
                            <span>فتح الفورم</span>
                          </a>
                        </div>
                      )}
                    </td>
                  </tr>
                );
              })}
              {filteredAllocations.length === 0 && (
                <tr>
                  <td colSpan={6} className="py-10 px-4 text-center space-y-2">
                    <div className="text-sm font-bold text-slate-700 dark:text-slate-200">
                      لا توجد نتائج مطابقة لهذا الفلتر في جدول النطاقات.
                    </div>
                    {(searchAgent.trim() !== '' || connectionFilter !== 'ALL') && (
                      <button
                        type="button"
                        onClick={() => {
                          setSearchAgent('');
                          setConnectionFilter('ALL');
                        }}
                        className="mt-2 px-3.5 py-1.5 rounded-lg bg-[#D4AF37] hover:bg-[#c5a02e] text-[#0F172A] text-xs font-extrabold cursor-pointer"
                      >
                        مسح الفلاتر
                      </button>
                    )}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Official Prefix Legend & Category Code Matrix */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Prefix Letters (A, F, K, CO, P, G, V, H, D) */}
        <section className="xl:col-span-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#1E293B] overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800">
            <h2 className="text-base font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
              <Hash className="w-4 h-4 text-[#D4AF37]" />
              <span>دليل الحروف والبادئات الرسمية</span>
            </h2>
          </div>
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {data.prefix_legend.map((item) => (
              <div key={item.letter} className="px-5 py-3 flex items-center gap-3.5">
                <span className="w-11 h-9 rounded-lg bg-[#D4AF37]/15 border border-[#D4AF37]/30 text-[#9c7d1d] dark:text-[#D4AF37] font-mono-tabular text-sm font-extrabold flex items-center justify-center shrink-0">
                  {item.letter}
                </span>
                <div className="min-w-0">
                  <div className="text-sm font-bold text-slate-900 dark:text-white">
                    {item.meaning_ar}
                  </div>
                  <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
                    {item.description}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* Full Category Code Matrix */}
        <section className="xl:col-span-8 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#1E293B] p-6 space-y-5">
          <div>
            <h2 className="text-base font-extrabold text-slate-900 dark:text-white">
              مصفوفة أكواد الوحدات — Master Code Matrix
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              توزيع الأكواد المعتمدة في شيت توب ديل الرئيسي مع مثال تطبيقي لنطاق Mahmoud Tawfik (801)
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {groupedMatrix.map(([groupName, entries]) => (
              <div
                key={groupName}
                className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#0F172A]/60 overflow-hidden"
              >
                <div className="px-4 py-2.5 border-b border-slate-200 dark:border-slate-800 text-xs font-extrabold text-[#9c7d1d] dark:text-[#D4AF37]">
                  {groupName}
                </div>
                <div className="divide-y divide-slate-200/60 dark:divide-slate-800/80 text-xs">
                  {entries.map((entry) => (
                    <div
                      key={entry.base_code}
                      className="px-4 py-2.5 flex items-center justify-between gap-2"
                    >
                      <span className="font-semibold text-slate-700 dark:text-slate-200">
                        {entry.label_ar}
                      </span>
                      <div className="flex items-center gap-2 font-mono-tabular shrink-0">
                        <span className="text-slate-400">{entry.base_code}</span>
                        <span aria-hidden="true" className="text-slate-600">
                          →
                        </span>
                        <span className="font-bold text-emerald-600 dark:text-emerald-400">
                          {entry.example_mahmoud}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
