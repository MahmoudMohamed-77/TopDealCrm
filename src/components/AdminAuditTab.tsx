import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  CopyCheck,
  Download,
  ExternalLink,
  FileSpreadsheet,
  FileWarning,
  Filter,
  Layers,
  Phone,
  Search,
  ShieldAlert,
} from 'lucide-react';
import type { PropertyUnit, SalesRangeAllocation } from '../types';
import {
  computeSheetAuditReport,
  MASTER_SHEET_TABS,
  type MasterSheetTabId,
} from '../utils/adminAnalysisEngine';
import { formatEgp } from '../utils/format';

interface AdminAuditTabProps {
  units: PropertyUnit[];
  allocations: SalesRangeAllocation[];
  loading: boolean;
  onSelectUnit: (unit: PropertyUnit) => void;
  onOpenIndexAnalysis?: () => void;
  onToast: (message: string, tone?: 'success' | 'info' | 'error') => void;
}

type AuditFilterMode = 'issues' | 'duplicates' | 'errors' | 'all';

function downloadCsv(filename: string, headers: string[], rows: Array<Array<string | number>>) {
  const escape = (cell: string | number) => {
    const s = String(cell ?? '');
    if (s.includes(',') || s.includes('"') || s.includes('\n')) {
      return `"${s.replace(/"/g, '""')}"`;
    }
    return s;
  };
  const csvBody = [
    headers.map(escape).join(','),
    ...rows.map((r) => r.map(escape).join(',')),
  ].join('\n');
  const blob = new Blob(['\uFEFF' + csvBody], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

export function AdminAuditTab({
  units,
  allocations,
  loading,
  onSelectUnit,
  onOpenIndexAnalysis,
  onToast,
}: AdminAuditTabProps) {
  const [selectedSheetTab, setSelectedSheetTab] = useState<MasterSheetTabId>('analysis_control');
  const [selectedSales, setSelectedSales] = useState<string>('ALL');
  const [filterMode, setFilterMode] = useState<AuditFilterMode>('issues');
  const [searchQuery, setSearchQuery] = useState('');

  const audit = useMemo(
    () => computeSheetAuditReport(units, allocations, selectedSales),
    [units, allocations, selectedSales]
  );

  const activeTabMeta =
    MASTER_SHEET_TABS.find((t) => t.id === selectedSheetTab) || MASTER_SHEET_TABS[0];

  const tabScopedItems = useMemo(() => {
    if (selectedSheetTab === 'analysis_control') return audit.items;
    return audit.items.filter((item) => item.sheetTabId === selectedSheetTab);
  }, [audit.items, selectedSheetTab]);

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return tabScopedItems.filter((item) => {
      if (filterMode === 'issues' && !item.hasAnyIssue) return false;
      if (filterMode === 'duplicates' && !item.isDuplicate) return false;
      if (filterMode === 'errors' && !item.hasErrors) return false;
      if (!q) return true;
      const haystack = [
        item.unit.code,
        item.unit.district,
        item.unit.owner_name || '',
        item.unit.owner_phone || '',
        item.unit.assigned_sales_name,
        item.sheetTabLabel,
        ...item.duplicateReasons,
        ...item.errors,
      ]
        .join(' ')
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [tabScopedItems, filterMode, searchQuery]);

  const filteredDuplicateGroups = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const scopedUnitIds = new Set(tabScopedItems.map((i) => i.unit.id));
    return audit.duplicateGroups.filter((g) => {
      if (
        selectedSheetTab !== 'analysis_control' &&
        !g.units.some((u) => scopedUnitIds.has(u.id))
      ) {
        return false;
      }
      if (!q) return true;
      return `${g.matchReason} ${g.ownerPhone} ${g.ownerName} ${g.codes.join(' ')} ${g.salesAgents.join(' ')} ${g.districts.join(' ')}`
        .toLowerCase()
        .includes(q);
    });
  }, [audit.duplicateGroups, selectedSheetTab, tabScopedItems, searchQuery]);

  const tabsWithIssuesCount = useMemo(
    () =>
      MASTER_SHEET_TABS.filter(
        (t) => !t.isControl && (audit.tabStats[t.id]?.issues ?? 0) > 0
      ).length,
    [audit.tabStats]
  );

  const activeStats = audit.tabStats[selectedSheetTab] || audit.totals;

  const handleExportCsv = () => {
    const stamp = new Date().toISOString().slice(0, 10);
    downloadCsv(
      `topdeal_audit_${selectedSheetTab}_${stamp}.csv`,
      [
        'كود الوحدة',
        'التبويب (الشيت)',
        'حالة الفحص',
        'أسباب الدوبلكيت',
        'الأكواد المكررة المرتبطة',
        'الأخطاء في البيانات',
        'اسم المالك',
        'رقم المالك',
        'المنطقة',
        'المساحة',
        'السعر',
        'السيلز',
      ],
      filteredItems.map((item) => [
        item.unit.code,
        item.sheetTabLabel,
        item.statusTag,
        item.duplicateReasons.join(' | ') || '—',
        item.duplicateLinkedUnits.map((u) => u.code).join(' | ') || '—',
        item.errors.join(' | ') || '—',
        item.unit.owner_name || 'غير مسجل',
        item.unit.owner_phone || 'غير مسجل',
        item.unit.district,
        item.unit.area_sqm,
        item.unit.price_egp,
        item.unit.assigned_sales_name,
      ])
    );
    onToast(`تم تصدير تقرير الفحص (${filteredItems.length} وحدة) بصيغة CSV`, 'success');
  };

  if (loading) {
    return (
      <div className="space-y-4">
        <div className="h-24 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#1E293B] animate-pulse" />
        <div className="h-14 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#1E293B] animate-pulse" />
        <div className="h-96 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#1E293B] animate-pulse" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Admin-Only Header + Sales Filter */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#1E293B] p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <p className="text-xs font-bold text-rose-600 dark:text-rose-400 flex items-center gap-1.5 mb-1">
            <ShieldAlert className="w-3.5 h-3.5" />
            <span>Admin Only · شاشة Analysis Control لفحص التكرارات وأخطاء الداتا</span>
          </p>
          <h1 className="text-2xl font-extrabold text-slate-900 dark:text-white tracking-tight">
            مراجعة الدوبلكيت والأخطاء في البيانات
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            فحص فوري لكل تبويبات شيت Master Mother Database لاكتشاف الأكواد أو أرقام الملاك
            المكررة والأخطاء قبل النشر.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="inline-flex items-center gap-2 rounded-lg border border-[#D4AF37]/40 bg-[#D4AF37]/10 px-3 py-1.5">
            <Filter className="w-4 h-4 text-[#9c7d1d] dark:text-[#D4AF37] shrink-0" />
            <label
              htmlFor="audit-sales-filter"
              className="text-xs font-extrabold text-slate-700 dark:text-amber-100 whitespace-nowrap"
            >
              اسم السيلز:
            </label>
            <select
              id="audit-sales-filter"
              value={selectedSales}
              onChange={(e) => setSelectedSales(e.target.value)}
              className="bg-white dark:bg-[#0F172A] border border-slate-300 dark:border-slate-700 rounded-md px-2.5 py-1 text-xs font-extrabold text-slate-900 dark:text-white focus:outline-none focus:border-[#D4AF37]"
            >
              <option value="ALL">جميع فريق المبيعات ({audit.availableSalesNames.length})</option>
              {audit.availableSalesNames.map((name) => (
                <option key={name} value={name}>
                  {name}
                </option>
              ))}
            </select>
          </div>

          {onOpenIndexAnalysis && (
            <button
              type="button"
              onClick={onOpenIndexAnalysis}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 hover:border-[#D4AF37] text-xs font-bold text-slate-700 dark:text-slate-200 transition-colors cursor-pointer whitespace-nowrap"
            >
              <Layers className="w-3.5 h-3.5 text-[#D4AF37]" />
              <span>فتح Index (13 جدول)</span>
            </button>
          )}
        </div>
      </div>

      {/* 4 Audit KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#1E293B] p-4">
          <div className="text-xs font-semibold text-slate-500 dark:text-slate-400">
            حالات الدوبلكيت (التكرار)
          </div>
          <div className="text-2xl font-extrabold font-mono-tabular text-rose-600 dark:text-rose-400 mt-1">
            {audit.totals.duplicates}
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
            في {audit.duplicateGroups.length} مجموعة تكرار (كود / هاتف / مواصفات)
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#1E293B] p-4">
          <div className="text-xs font-semibold text-slate-500 dark:text-slate-400">
            وحدات بها أخطاء بيانات
          </div>
          <div className="text-2xl font-extrabold font-mono-tabular text-amber-600 dark:text-[#D4AF37] mt-1">
            {audit.totals.errors}
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
            أرقام ناقصة، أسعار غير منطقية، نطاق كود، أو صور ناقصة
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#1E293B] p-4">
          <div className="text-xs font-semibold text-slate-500 dark:text-slate-400">
            وحدات سليمة 100%
          </div>
          <div className="text-2xl font-extrabold font-mono-tabular text-emerald-600 dark:text-emerald-400 mt-1">
            {audit.totals.clean}
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
            من إجمالي {audit.totals.total} وحدة في قاعدة البيانات
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#1E293B] p-4">
          <div className="text-xs font-semibold text-slate-500 dark:text-slate-400">
            تبويبات الشيت التي تحتاج مراجعة
          </div>
          <div className="text-2xl font-extrabold font-mono-tabular text-sky-600 dark:text-sky-400 mt-1">
            {tabsWithIssuesCount} / {MASTER_SHEET_TABS.length - 1}
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
            اختر أي تبويب من شريط الشيتات أدناه للفحص
          </div>
        </div>
      </div>

      {/* Exact Master Mother Sheet Tabs Strip (Mirrors Google Sheets Bottom Bar) */}
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#1E293B] overflow-hidden">
        <div className="px-4 py-2.5 bg-slate-100/90 dark:bg-[#0B1120] border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-extrabold text-slate-700 dark:text-slate-200">
            <FileSpreadsheet className="w-4 h-4 text-[#D4AF37]" />
            <span>تبويبات شيت Master Mother Database (اضغط على التبويب لفحص الدوبلكيت والأخطاء)</span>
          </div>
          <span className="text-[11px] font-mono-tabular text-slate-500 dark:text-slate-400 hidden sm:inline">
            التبويب النشط: {activeTabMeta.label} ({activeStats.total})
          </span>
        </div>

        <div
          className="flex items-stretch overflow-x-auto border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0F172A] px-2 pt-2 gap-1"
          role="tablist"
          aria-label="تبويبات شيت الداتا الأم"
        >
          {MASTER_SHEET_TABS.map((tab) => {
            const stats = audit.tabStats[tab.id];
            const isActive = selectedSheetTab === tab.id;
            const hasAlerts = stats.issues > 0;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={isActive}
                onClick={() => setSelectedSheetTab(tab.id)}
                className={`inline-flex items-center gap-2 px-3.5 py-2.5 rounded-t-lg text-xs font-extrabold border-t border-x transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  isActive
                    ? 'bg-white dark:bg-[#1E293B] border-slate-300 dark:border-slate-700 text-sky-700 dark:text-[#D4AF37] -mb-px'
                    : 'bg-transparent border-transparent text-slate-600 dark:text-slate-400 hover:bg-white/60 dark:hover:bg-slate-800/60 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {tab.isControl && (
                  <span className="w-4 h-4 rounded bg-slate-200 dark:bg-slate-700 text-[10px] font-mono-tabular flex items-center justify-center text-slate-700 dark:text-slate-200">
                    1
                  </span>
                )}
                <span>{tab.shortLabel}</span>
                {hasAlerts ? (
                  <span className="px-1.5 py-0.5 rounded bg-rose-500/15 text-rose-600 dark:text-rose-400 font-mono-tabular text-[10px] font-extrabold">
                    {stats.issues}
                  </span>
                ) : (
                  <span className="text-[10px] font-mono-tabular text-slate-400">
                    ({stats.total})
                  </span>
                )}
              </button>
            );
          })}

          {onOpenIndexAnalysis && (
            <button
              type="button"
              onClick={onOpenIndexAnalysis}
              className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-t-lg text-xs font-extrabold border-t border-x border-transparent text-[#9c7d1d] dark:text-[#D4AF37] hover:bg-white/60 dark:hover:bg-slate-800/60 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <span>Index</span>
              <ExternalLink className="w-3 h-3" />
            </button>
          )}
        </div>

        {/* Toolbar inside active sheet tab */}
        <div className="p-4 border-b border-slate-200 dark:border-slate-800 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          {/* Segmented Audit Mode Buttons */}
          <div className="inline-flex flex-wrap items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800">
            {(
              [
                {
                  id: 'issues' as AuditFilterMode,
                  label: `الدوبلكيت والأخطاء (${activeStats.issues})`,
                },
                {
                  id: 'duplicates' as AuditFilterMode,
                  label: `الدوبلكيت فقط (${activeStats.duplicates})`,
                },
                {
                  id: 'errors' as AuditFilterMode,
                  label: `الأخطاء فقط (${activeStats.errors})`,
                },
                {
                  id: 'all' as AuditFilterMode,
                  label: `كل الوحدات (${activeStats.total})`,
                },
              ] as const
            ).map((btn) => (
              <button
                key={btn.id}
                type="button"
                onClick={() => setFilterMode(btn.id)}
                className={`px-3 py-1.5 rounded-md text-xs font-extrabold transition-colors whitespace-nowrap cursor-pointer ${
                  filterMode === btn.id
                    ? 'bg-[#D4AF37] text-[#0F172A]'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {btn.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative flex-1 sm:flex-initial">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="بحث بالكود، رقم المالك، السيلز، أو الخطأ..."
                className="w-full sm:w-64 pr-9 pl-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0F172A] text-slate-900 dark:text-white focus:outline-none focus:border-[#D4AF37]"
              />
            </div>

            <button
              type="button"
              onClick={handleExportCsv}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[#D4AF37] hover:bg-[#c5a02e] text-[#0F172A] text-xs font-extrabold transition-colors cursor-pointer whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              <span>تصدير CSV</span>
            </button>
          </div>
        </div>

        {/* Grouped Duplicates Summary Banner when Duplicates exist in this view */}
        {(filterMode === 'duplicates' || filterMode === 'issues') &&
          filteredDuplicateGroups.length > 0 && (
            <div className="p-4 border-b border-slate-200 dark:border-slate-800 bg-rose-500/5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-xs font-extrabold text-rose-700 dark:text-rose-400 flex items-center gap-1.5">
                  <CopyCheck className="w-4 h-4" />
                  <span>
                    مجموعات الدوبلكيت المكتشفة ({filteredDuplicateGroups.length} مجموعة — اضغط على
                    أي كود لمقارنة الوحدة)
                  </span>
                </h2>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {filteredDuplicateGroups.map((group) => (
                  <div
                    key={group.groupKey}
                    className="rounded-lg border border-rose-500/30 bg-white dark:bg-[#0F172A] p-3.5 space-y-2"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-extrabold text-rose-600 dark:text-rose-400">
                        {group.matchReason}
                      </span>
                      <span className="px-2 py-0.5 rounded bg-rose-500/15 text-rose-600 dark:text-rose-400 text-[11px] font-extrabold font-mono-tabular">
                        {group.unitCount} وحدات مكررة
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-3 text-xs text-slate-600 dark:text-slate-300">
                      <span className="inline-flex items-center gap-1 font-mono-tabular font-bold" dir="ltr">
                        <Phone className="w-3 h-3 text-[#D4AF37]" />
                        {group.ownerPhone}
                      </span>
                      <span>·</span>
                      <span className="font-semibold">{group.ownerName}</span>
                      <span>·</span>
                      <span className="text-slate-500 dark:text-slate-400">
                        السيلز: {group.salesAgents.join(' ، ')}
                      </span>
                    </div>

                    <div className="flex flex-wrap gap-1.5 pt-1">
                      {group.units.map((u) => (
                        <button
                          key={u.id}
                          type="button"
                          onClick={() => onSelectUnit(u)}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#1E293B] hover:border-[#D4AF37] text-[11px] font-bold text-slate-800 dark:text-slate-100 cursor-pointer"
                        >
                          <span className="font-mono-tabular text-[#9c7d1d] dark:text-[#D4AF37]">
                            {u.code}
                          </span>
                          <span className="text-slate-400">·</span>
                          <span>{u.district}</span>
                          <span className="text-slate-400">·</span>
                          <span className="font-mono-tabular">{u.area_sqm}م²</span>
                        </button>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

        {/* Per-Unit Audit Table */}
        <div className="overflow-x-auto">
          {filteredItems.length === 0 ? (
            <div className="p-12 text-center space-y-2">
              <CheckCircle2 className="w-8 h-8 text-emerald-500 mx-auto" />
              <div className="text-sm font-extrabold text-slate-900 dark:text-white">
                {filterMode === 'all'
                  ? `لا توجد وحدات مسجلة في تبويب "${activeTabMeta.label}" حالياً.`
                  : `ممتاز! لا توجد حالات دوبلكيت أو أخطاء في تبويب "${activeTabMeta.label}".`}
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                يمكنك التبديل إلى تبويب آخر من الشريط أعلاه أو عرض "كل الوحدات" للمراجعة الشاملة.
              </p>
            </div>
          ) : (
            <table className="w-full text-right border-collapse text-xs">
              <thead>
                <tr className="bg-slate-900 text-white border-b border-slate-800">
                  <th className="py-3 px-4 font-bold">كود الوحدة</th>
                  {selectedSheetTab === 'analysis_control' && (
                    <th className="py-3 px-3 font-bold">تبويب الشيت</th>
                  )}
                  <th className="py-3 px-3 text-center font-bold">حالة الفحص</th>
                  <th className="py-3 px-4 font-bold">الدوبلكيت / الأخطاء المكتشفة</th>
                  <th className="py-3 px-3 font-bold">المالك والهاتف (أدمن)</th>
                  <th className="py-3 px-3 font-bold">المنطقة والسعر</th>
                  <th className="py-3 px-3 font-bold">السيلز</th>
                  <th className="py-3 px-4 text-left font-bold">إجراء</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {filteredItems.map((item) => (
                  <tr
                    key={item.unit.id}
                    className={`hover:bg-slate-50 dark:hover:bg-slate-800/40 ${
                      item.isDuplicate ? 'bg-rose-500/[0.03]' : ''
                    }`}
                  >
                    <td className="py-3 px-4 align-top">
                      <button
                        type="button"
                        onClick={() => onSelectUnit(item.unit)}
                        className="font-mono-tabular font-extrabold text-slate-900 dark:text-[#D4AF37] hover:underline cursor-pointer"
                      >
                        {item.unit.code}
                      </button>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                        {item.unit.unit_type} · {item.unit.finishing}
                      </div>
                    </td>

                    {selectedSheetTab === 'analysis_control' && (
                      <td className="py-3 px-3 align-top">
                        <button
                          type="button"
                          onClick={() => setSelectedSheetTab(item.sheetTabId)}
                          className="text-[11px] font-bold text-sky-700 dark:text-sky-400 hover:underline text-right cursor-pointer"
                        >
                          {item.sheetTabLabel}
                        </button>
                      </td>
                    )}

                    <td className="py-3 px-3 text-center align-top whitespace-nowrap">
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded font-extrabold text-[11px] ${
                          item.statusTag === 'دوبلكيت + خطأ'
                            ? 'bg-rose-600 text-white'
                            : item.statusTag === 'دوبلكيت'
                              ? 'bg-rose-500/15 text-rose-600 dark:text-rose-400'
                              : item.statusTag === 'خطأ بيانات'
                                ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                                : 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                        }`}
                      >
                        {item.statusTag === 'سليم' ? (
                          <CheckCircle2 className="w-3 h-3" />
                        ) : item.isDuplicate ? (
                          <CopyCheck className="w-3 h-3" />
                        ) : (
                          <FileWarning className="w-3 h-3" />
                        )}
                        <span>{item.statusTag}</span>
                      </span>
                    </td>

                    <td className="py-3 px-4 align-top max-w-md space-y-1.5">
                      {item.duplicateReasons.map((reason, idx) => (
                        <div
                          key={`dup-${idx}`}
                          className="flex items-start gap-1.5 text-rose-600 dark:text-rose-400 font-bold"
                        >
                          <CopyCheck className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                          <span>{reason}</span>
                        </div>
                      ))}

                      {item.duplicateLinkedUnits.length > 0 && (
                        <div className="flex flex-wrap items-center gap-1 pt-0.5">
                          <span className="text-[11px] text-slate-500 dark:text-slate-400">
                            مكرر مع:
                          </span>
                          {item.duplicateLinkedUnits.map((linked) => (
                            <button
                              key={linked.id}
                              type="button"
                              onClick={() => onSelectUnit(linked)}
                              className="px-1.5 py-0.5 rounded bg-rose-500/10 hover:bg-rose-500/20 text-rose-700 dark:text-rose-300 font-mono-tabular font-bold text-[11px] cursor-pointer"
                            >
                              {linked.code}
                            </button>
                          ))}
                        </div>
                      )}

                      {item.errors.map((err, idx) => (
                        <div
                          key={`err-${idx}`}
                          className="flex items-start gap-1.5 text-amber-700 dark:text-amber-300 font-semibold"
                        >
                          <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                          <span>{err}</span>
                        </div>
                      ))}

                      {!item.hasAnyIssue && (
                        <span className="text-emerald-600 dark:text-emerald-400 font-semibold">
                          البيانات مكتملة ولا توجد أي أخطاء أو تكرارات
                        </span>
                      )}
                    </td>

                    <td className="py-3 px-3 align-top whitespace-nowrap">
                      <div className="font-bold text-slate-900 dark:text-white">
                        {item.unit.owner_name || 'غير مسجل'}
                      </div>
                      <div
                        className="font-mono-tabular text-[11px] text-slate-500 dark:text-slate-400 mt-0.5"
                        dir="ltr"
                      >
                        {item.unit.owner_phone || '—'}
                      </div>
                    </td>

                    <td className="py-3 px-3 align-top whitespace-nowrap">
                      <div className="font-bold text-slate-900 dark:text-white">
                        {item.unit.district}
                      </div>
                      <div className="font-mono-tabular text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                        {item.unit.area_sqm} م² · {formatEgp(item.unit.price_egp)}
                      </div>
                    </td>

                    <td className="py-3 px-3 align-top font-semibold text-slate-700 dark:text-slate-300 whitespace-nowrap">
                      {item.unit.assigned_sales_name}
                    </td>

                    <td className="py-3 px-4 align-top text-left whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => onSelectUnit(item.unit)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-slate-300 dark:border-slate-700 hover:border-[#D4AF37] text-[#9c7d1d] dark:text-[#D4AF37] font-extrabold cursor-pointer"
                      >
                        <span>مراجعة</span>
                        <ExternalLink className="w-3 h-3" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </section>
    </div>
  );
}
