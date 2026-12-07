import { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  CopyCheck,
  Database,
  Download,
  ExternalLink,
  FileSpreadsheet,
  FileWarning,
  Filter,
  FolderOpen,
  Layers,
  Phone,
  Search,
  ShieldAlert,
  Upload,
} from 'lucide-react';
import type { PropertyUnit, SalesRangeAllocation } from '../types';
import {
  computeSheetAuditReport,
  MASTER_SHEET_TABS,
  type MasterSheetTabId,
} from '../utils/adminAnalysisEngine';
import type { AdminMotherSnapshot, MatrixSection } from '../utils/adminMotherCsvParser';
import {
  buildAdminSheetDataset,
  findSheetTabIdForMatrixLabel,
  type DuplicatePairGroup,
} from '../utils/adminSheetData';
import { formatEgp } from '../utils/format';
import { DuplicateComparisonModal } from './DuplicateComparisonModal';

const AUDIT_TAB_DOT_COLORS: Partial<Record<MasterSheetTabId, string>> = {
  ahyaa_finished_front: '#F4C7C3',
  manateq_finished_front: '#D9EAD3',
  manateq_half_front: '#B6D7A8',
  ahyaa_half_front: '#EA9999',
  villa_finished: '#781F0B',
  villa_half: '#A61C00',
  compounds_finished: '#C9DAF8',
  compounds_half: '#A4C2F4',
  compounds_duplex_finished: '#D9D2E9',
  compounds_duplex_half: '#B4A7D6',
  duplex_manateq_half_front: '#FCE5CD',
  other_back_tabs: '#FFF2CC',
};

function formatNumber(val: number): string {
  return Math.round(val).toLocaleString('en-US');
}

interface AdminAuditTabProps {
  units: PropertyUnit[];
  driveSyncedUnits?: PropertyUnit[] | null;
  allocations: SalesRangeAllocation[];
  loading: boolean;
  motherSnapshot: AdminMotherSnapshot | null;
  onUploadMotherCsv?: (file: File) => Promise<void>;
  onSelectUnit: (unit: PropertyUnit) => void;
  onOpenIndexAnalysis?: () => void;
  onOpenSheetView?: () => void;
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

function formatCount(val: number): string {
  if (Number.isInteger(val)) return val.toLocaleString('en-US');
  return val.toLocaleString('en-US', { maximumFractionDigits: 2 });
}

function normTabKey(s: string): string {
  return s
    .toLowerCase()
    .replace(/أ|إ|آ/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/[-–—_\s]+/g, ' ')
    .trim();
}

function lookupMatrixForTab(matrix: MatrixSection | undefined, tabId: MasterSheetTabId): number {
  if (!matrix) return 0;
  if (tabId === 'analysis_control') return matrix.total;

  const matchMap: Record<MasterSheetTabId, string[]> = {
    analysis_control: [],
    ahyaa_finished_front: ['احياء متشطب امامي'],
    manateq_finished_front: ['مناطق متشطب امامي'],
    manateq_half_front: ['مناطق نصف تشطيب امامي'],
    ahyaa_half_front: ['احياء نصف تشطيب امامي'],
    villa_finished: ['فيلا متشطب'],
    villa_half: ['فيلا نصف تشطيب'],
    compounds_finished: ['كمبوند متشطب'],
    compounds_half: ['كمبوند نصف تشطيب'],
    compounds_duplex_finished: ['كمبوند دوبلكس متشطب'],
    compounds_duplex_half: ['كمبوند دوبلكس نصف تشطيب'],
    duplex_manateq_half_front: ['دوبلكس مناطق نصف تشطيب امامي', 'دوبلكس نصف تشطيب امامي'],
    other_back_tabs: [
      'دوبلكس مناطق متشطب امامي',
      'تجاري',
      'اسكان',
      'اراضي',
      'عمارات',
      'خلفي',
    ],
  };

  const targets = matchMap[tabId] || [];
  let sum = 0;
  for (const cell of matrix.flat) {
    const key = normTabKey(cell.label);
    if (targets.some((t) => key === t || (tabId === 'other_back_tabs' && key.includes(t)))) {
      sum += cell.value;
    }
  }
  return Math.round(sum * 100) / 100;
}

export function AdminAuditTab({
  units,
  driveSyncedUnits,
  allocations,
  loading,
  motherSnapshot,
  onUploadMotherCsv,
  onSelectUnit,
  onOpenIndexAnalysis,
  onOpenSheetView,
  onToast,
}: AdminAuditTabProps) {
  const [selectedSheetTab, setSelectedSheetTab] = useState<MasterSheetTabId>('analysis_control');
  const [selectedSales, setSelectedSales] = useState<string>('ALL');
  const [filterMode, setFilterMode] = useState<AuditFilterMode>('issues');
  const [searchQuery, setSearchQuery] = useState('');
  const [uploadingCsv, setUploadingCsv] = useState(false);
  const [activeDuplicateGroup, setActiveDuplicateGroup] = useState<DuplicatePairGroup | null>(
    null
  );
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const audit = useMemo(
    () => computeSheetAuditReport(units, allocations, selectedSales),
    [units, allocations, selectedSales]
  );

  const sheetDataset = useMemo(
    () =>
      buildAdminSheetDataset({
        units,
        driveSyncedUnits,
        motherSnapshot,
      }),
    [units, driveSyncedUnits, motherSnapshot]
  );

  const duplicateGroupByCode = useMemo(() => {
    const map = new Map<string, DuplicatePairGroup>();
    for (const grp of sheetDataset.duplicateGroups) {
      for (const r of grp.rows) {
        const key = r.code.trim().toUpperCase();
        if (key && !map.has(key)) map.set(key, grp);
      }
    }
    return map;
  }, [sheetDataset.duplicateGroups]);

  const filteredDuplicateGroups = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return sheetDataset.duplicateGroups.filter((grp) => {
      if (selectedSheetTab !== 'analysis_control') {
        const matchesTab =
          selectedSheetTab === 'other_back_tabs'
            ? grp.sheetTabIds.some((id) => id === 'back_facing' || id === 'other_categories' || id === 'duplex_ahyaa_manateq')
            : grp.sheetTabIds.includes(selectedSheetTab as typeof grp.sheetTabIds[number]);
        if (!matchesTab) return false;
      }
      if (selectedSales !== 'ALL') {
        const target = selectedSales.toLowerCase();
        if (!grp.rows.some((r) => r.salesName.toLowerCase().includes(target))) return false;
      }
      if (!q) return true;
      return `${grp.matchLabel} ${grp.matchedValue} ${grp.rows.map((r) => `${r.code} ${r.location} ${r.ownerName} ${r.ownerPhone} ${r.salesName}`).join(' ')}`
        .toLowerCase()
        .includes(q);
    });
  }, [sheetDataset.duplicateGroups, selectedSheetTab, selectedSales, searchQuery]);

  const filteredSheetErrorRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return sheetDataset.errorRows.filter((row) => {
      if (selectedSheetTab !== 'analysis_control') {
        const matchesTab =
          selectedSheetTab === 'other_back_tabs'
            ? row.sheetTabId === 'back_facing' || row.sheetTabId === 'other_categories' || row.sheetTabId === 'duplex_ahyaa_manateq'
            : row.sheetTabId === selectedSheetTab;
        if (!matchesTab) return false;
      }
      if (selectedSales !== 'ALL') {
        const target = selectedSales.toLowerCase();
        if (!row.salesName.toLowerCase().includes(target)) return false;
      }
      if (!q) return true;
      return `${row.code} ${row.location} ${row.ownerName} ${row.ownerPhone} ${row.salesName} ${row.sheetTabLabel} ${row.errors.join(' ')}`
        .toLowerCase()
        .includes(q);
    });
  }, [sheetDataset.errorRows, selectedSheetTab, selectedSales, searchQuery]);

  const availableSalesNames = useMemo(() => {
    if (motherSnapshot && motherSnapshot.salesCounts.length > 0) {
      return motherSnapshot.salesCounts.map((s) => s.salesName);
    }
    return audit.availableSalesNames;
  }, [motherSnapshot, audit.availableSalesNames]);

  const activeTabMeta =
    MASTER_SHEET_TABS.find((t) => t.id === selectedSheetTab) || MASTER_SHEET_TABS[0];

  // Real Admin Mother stats per sheet tab
  const realTabStats = useMemo(() => {
    const map: Record<
      MasterSheetTabId,
      { total: number; duplicates: number; errors: number; floorReview: number; issues: number }
    > = {} as Record<
      MasterSheetTabId,
      { total: number; duplicates: number; errors: number; floorReview: number; issues: number }
    >;

    for (const tab of MASTER_SHEET_TABS) {
      if (motherSnapshot) {
        const total = lookupMatrixForTab(motherSnapshot.companyUnitsMatrix, tab.id);
        const duplicates = lookupMatrixForTab(motherSnapshot.duplicatesMatrix, tab.id);
        const errors = lookupMatrixForTab(motherSnapshot.dataErrorsMatrix, tab.id);
        const floorReview = lookupMatrixForTab(motherSnapshot.floorReviewMatrix, tab.id);
        const issues = Math.round((duplicates + errors + floorReview) * 100) / 100;
        map[tab.id] = { total, duplicates, errors, floorReview, issues };
      } else {
        const fallback = audit.tabStats[tab.id];
        map[tab.id] = {
          total: fallback.total,
          duplicates: fallback.duplicates,
          errors: fallback.errors,
          floorReview: 0,
          issues: fallback.issues,
        };
      }
    }
    return map;
  }, [motherSnapshot, audit.tabStats]);

  const activeRealStats = realTabStats[selectedSheetTab];

  // Real flagged records from Admin Mother CSV (`جدول الداتا المشتركة` & `داتا خطاء`)
  const filteredMotherRecords = useMemo(() => {
    if (!motherSnapshot) return [];
    const q = searchQuery.trim().toLowerCase();
    const norm = (s: string) =>
      s
        .toLowerCase()
        .replace(/أ|إ|آ/g, 'ا')
        .replace(/ة/g, 'ه')
        .replace(/ى/g, 'ي')
        .trim();

    return motherSnapshot.sharedAndFlaggedRecords.filter((rec) => {
      const isError = `${rec.reason} ${rec.comment} ${rec.action}`.includes('خطا');
      const isShared = rec.reason.includes('مشتركة') || rec.action.includes('شير');

      if (filterMode === 'errors' && !isError) return false;
      if (filterMode === 'duplicates' && !isShared) return false;

      if (selectedSales !== 'ALL') {
        const target = norm(selectedSales);
        const hit =
          norm(rec.salesName).includes(target) ||
          norm(rec.action).includes(target) ||
          norm(rec.comment).includes(target);
        if (!hit) return false;
      }

      if (selectedSheetTab !== 'analysis_control') {
        const loc = norm(rec.location);
        const code = rec.code.toUpperCase();
        if (selectedSheetTab === 'ahyaa_finished_front' || selectedSheetTab === 'ahyaa_half_front') {
          if (!loc.includes('حي') && !code.startsWith('FA') && !code.startsWith('A')) return false;
        } else if (selectedSheetTab === 'manateq_finished_front' || selectedSheetTab === 'manateq_half_front') {
          if (!loc.includes('منطقه') && !/^F?[12]00/.test(code)) return false;
        } else if (
          selectedSheetTab === 'compounds_finished' ||
          selectedSheetTab === 'compounds_half' ||
          selectedSheetTab === 'compounds_duplex_finished' ||
          selectedSheetTab === 'compounds_duplex_half'
        ) {
          if (!code.includes('K') && !loc.includes('باتيو') && !loc.includes('بروج') && !loc.includes('كمبوند')) {
            return false;
          }
        } else if (selectedSheetTab === 'villa_finished' || selectedSheetTab === 'villa_half') {
          if (!code.startsWith('V') && !loc.includes('فيلا')) return false;
        } else if (selectedSheetTab === 'duplex_manateq_half_front') {
          if (!code.startsWith('D700') && !loc.includes('دوبلكس')) return false;
        }
      }

      if (!q) return true;
      return `${rec.code} ${rec.location} ${rec.ownerName} ${rec.ownerPhone} ${rec.salesName} ${rec.action} ${rec.reason} ${rec.comment}`
        .toLowerCase()
        .includes(q);
    });
  }, [motherSnapshot, filterMode, selectedSales, selectedSheetTab, searchQuery]);

  // All non-zero duplicate/error/floor-review category alerts from Admin Mother
  const realCategoryAlerts = useMemo(() => {
    if (!motherSnapshot) return [];
    const list: Array<{
      kind: 'دوبلكيت' | 'خطأ بيانات' | 'مراجعة أدوار';
      category: string;
      count: number;
    }> = [];
    for (const c of motherSnapshot.duplicatesMatrix.flat) {
      if (c.value > 0) list.push({ kind: 'دوبلكيت', category: c.label, count: c.value });
    }
    for (const c of motherSnapshot.dataErrorsMatrix.flat) {
      if (c.value > 0) list.push({ kind: 'خطأ بيانات', category: c.label, count: c.value });
    }
    for (const c of motherSnapshot.floorReviewMatrix.flat) {
      if (c.value > 0) list.push({ kind: 'مراجعة أدوار', category: c.label, count: c.value });
    }
    return list;
  }, [motherSnapshot]);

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
      return `${item.unit.code} ${item.unit.district} ${item.unit.owner_name || ''} ${item.unit.owner_phone || ''} ${item.unit.assigned_sales_name} ${item.duplicateReasons.join(' ')} ${item.errors.join(' ')}`
        .toLowerCase()
        .includes(q);
    });
  }, [tabScopedItems, filterMode, searchQuery]);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !onUploadMotherCsv) return;
    setUploadingCsv(true);
    try {
      await onUploadMotherCsv(file);
    } finally {
      setUploadingCsv(false);
      e.target.value = '';
    }
  };

  const handleExportCsv = () => {
    const stamp = new Date().toISOString().slice(0, 10);
    if (motherSnapshot) {
      downloadCsv(
        `topdeal_admin_mother_audit_${stamp}.csv`,
        [
          'الكود',
          'المكان',
          'الدور',
          'المساحة',
          'السعر',
          'المالك',
          'الهاتف',
          'السيلز',
          'السبب',
          'التصرف',
          'Comment',
          'رابط الصور',
        ],
        filteredMotherRecords.map((r) => [
          r.code,
          r.location,
          r.floor,
          r.areaSqm,
          r.priceEgp,
          r.ownerName,
          r.ownerPhone,
          r.salesName,
          r.reason,
          r.action,
          r.comment,
          r.photosUrl,
        ])
      );
      onToast(`تم تصدير ${filteredMotherRecords.length} سجل من Admin Mother بنجاح`, 'success');
      return;
    }

    downloadCsv(
      `topdeal_audit_${selectedSheetTab}_${stamp}.csv`,
      ['كود الوحدة', 'التبويب', 'حالة الفحص', 'الدوبلكيت', 'الأخطاء', 'المالك', 'الهاتف', 'السيلز'],
      filteredItems.map((i) => [
        i.unit.code,
        i.sheetTabLabel,
        i.statusTag,
        i.duplicateReasons.join(' | ') || '—',
        i.errors.join(' | ') || '—',
        i.unit.owner_name || '—',
        i.unit.owner_phone || '—',
        i.unit.assigned_sales_name,
      ])
    );
    onToast(`تم تصدير تقرير الفحص (${filteredItems.length} وحدة) بصيغة CSV`, 'success');
  };

  if (loading && !motherSnapshot) {
    return (
      <div className="space-y-4">
        <div className="h-24 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#1E293B] animate-pulse" />
        <div className="h-96 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#1E293B] animate-pulse" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Admin-Only Header + Sales Filter + CSV Upload */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#1E293B] p-5 flex flex-col xl:flex-row xl:items-center justify-between gap-4">
        <div>
          <p className="text-xs font-bold text-rose-600 dark:text-rose-400 flex items-center gap-1.5 mb-1">
            <ShieldAlert className="w-3.5 h-3.5" />
            <span>Admin Only · شاشة Analysis Control الحقيقية لفحص الدوبلكيت والأخطاء</span>
          </p>
          <h1 className="text-2xl font-extrabold text-slate-900 dark:text-white tracking-tight">
            مراجعة الدوبلكيت والأخطاء — Admin Master Mother
          </h1>
          <div className="mt-1.5 flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
            <span className="inline-flex items-center gap-1 font-bold text-emerald-600 dark:text-emerald-400">
              <Database className="w-3.5 h-3.5" />
              <span>
                {motherSnapshot
                  ? `متصل ببيانات ${motherSnapshot.sourceName} (${formatNumber(motherSnapshot.totalCompanyUnits)} وحدة)`
                  : 'فحص وحدات النظام'}
              </span>
            </span>
          </div>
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
              <option value="ALL">جميع فريق المبيعات ({availableSalesNames.length})</option>
              {availableSalesNames.map((name) => (
                <option key={name} value={name}>
                  {name}
                </option>
              ))}
            </select>
          </div>

          {onUploadMotherCsv && (
            <>
              <input
                ref={fileInputRef}
                type="file"
                accept=".csv,text/csv"
                onChange={handleFileChange}
                className="hidden"
              />
              <button
                type="button"
                disabled={uploadingCsv}
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#D4AF37] hover:bg-[#c5a02e] text-[#0F172A] text-xs font-extrabold transition-colors cursor-pointer whitespace-nowrap disabled:opacity-60"
              >
                <Upload className="w-3.5 h-3.5" />
                <span>{uploadingCsv ? 'جاري التحديث...' : 'تحديث ملف CSV من Admin Mother'}</span>
              </button>
            </>
          )}

          {onOpenSheetView && (
            <button
              type="button"
              onClick={onOpenSheetView}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-emerald-500/40 bg-emerald-500/10 hover:bg-emerald-500/20 text-xs font-extrabold text-emerald-700 dark:text-emerald-300 transition-colors cursor-pointer whitespace-nowrap"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              <span>فتح بستايل Google Sheet</span>
            </button>
          )}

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

      {/* 4 Real Admin Mother Audit KPIs (PINK = Duplicates, RED = Errors) */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-xl border border-pink-400/60 bg-[#FCE4EC]/50 dark:bg-[#4A1930]/40 p-4">
          <div className="text-xs font-extrabold text-[#880E4F] dark:text-pink-200 flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-[#D81B60] shrink-0" aria-hidden="true" />
            <span>حالات الدوبلكيت (وردي · Table Analysis)</span>
          </div>
          <div className="text-2xl font-extrabold font-mono-tabular text-[#AD1457] dark:text-pink-200 mt-1">
            {formatCount(sheetDataset.tableAnalysis.totalDuplicateScore)}
          </div>
          <div className="text-[11px] font-bold text-[#7A103D] dark:text-pink-200/80 mt-1">
            {sheetDataset.tableAnalysis.totalDuplicateRows} صف وردي ({sheetDataset.tableAnalysis.totalDuplicateGroups} مجموعات نفس الرقم وسيلز مختلف)
          </div>
        </div>

        <div className="rounded-xl border border-red-400/70 bg-[#FADBD8]/55 dark:bg-[#5C1A1B]/45 p-4">
          <div className="text-xs font-extrabold text-[#922B21] dark:text-red-200 flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-red-600 shrink-0" aria-hidden="true" />
            <span>أخطاء البيانات (أحمر · Table Analysis)</span>
          </div>
          <div className="text-2xl font-extrabold font-mono-tabular text-red-700 dark:text-red-200 mt-1">
            {sheetDataset.tableAnalysis.totalErrorRows}
          </div>
          <div className="text-[11px] font-bold text-[#7B241C] dark:text-red-200/80 mt-1">
            {motherSnapshot
              ? `${sheetDataset.tableAnalysis.totalErrorRows} صفوف حمراء في 3 تبويبات · ${formatCount(motherSnapshot.floorReviewMatrix.total)} مراجعة أدوار`
              : 'صفوف مظلّلة بالأحمر تحتاج تصحيح'}
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#1E293B] p-4">
          <div className="text-xs font-semibold text-slate-500 dark:text-slate-400">
            بدون صور · بروكر
          </div>
          <div className="text-2xl font-extrabold font-mono-tabular text-sky-600 dark:text-sky-400 mt-1">
            {motherSnapshot
              ? `${formatCount(motherSnapshot.missingPhotosMatrix.total)} / ${formatCount(motherSnapshot.brokersMatrix.total)}`
              : audit.totals.clean}
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
            {motherSnapshot
              ? `${formatCount(motherSnapshot.missingPhotosMatrix.total)} وحدة بدون صور · ${formatCount(motherSnapshot.brokersMatrix.total)} بروكر`
              : `من إجمالي ${audit.totals.total} وحدة`}
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#1E293B] p-4">
          <div className="text-xs font-semibold text-slate-500 dark:text-slate-400">
            إجمالي وحدات الشركة
          </div>
          <div className="text-2xl font-extrabold font-mono-tabular text-emerald-600 dark:text-emerald-400 mt-1">
            {motherSnapshot ? formatNumber(motherSnapshot.totalCompanyUnits) : audit.totals.total}
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
            {motherSnapshot
              ? `${motherSnapshot.sharedAndFlaggedRecords.length} سجل داتا مشتركة/مراجعة · ${formatCount(motherSnapshot.withdrawalDetailedMatrix.grandTotal)} إنذار سحب`
              : 'موزعة على تبويبات الشيت'}
          </div>
        </div>
      </div>

      {/* Exact Master Mother Sheet Tabs Strip */}
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#1E293B] overflow-hidden">
        <div className="px-4 py-2.5 bg-slate-100/90 dark:bg-[#0B1120] border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-extrabold text-slate-700 dark:text-slate-200">
            <FileSpreadsheet className="w-4 h-4 text-[#D4AF37]" />
            <span>تبويبات شيت Admin Master Mother Database (أرقام حقيقية من الشيت)</span>
          </div>
          <span className="text-[11px] font-mono-tabular text-slate-500 dark:text-slate-400 hidden sm:inline">
            التبويب النشط: {activeTabMeta.label} ({formatCount(activeRealStats.total)} وحدة)
          </span>
        </div>

        <div
          className="flex items-stretch overflow-x-auto border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0F172A] px-2 pt-2 gap-1"
          role="tablist"
          aria-label="تبويبات شيت الداتا الأم"
        >
          {MASTER_SHEET_TABS.map((tab) => {
            const stats = realTabStats[tab.id];
            const isActive = selectedSheetTab === tab.id;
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
                {tab.isControl ? (
                  <span className="w-4 h-4 rounded bg-slate-200 dark:bg-slate-700 text-[10px] font-mono-tabular flex items-center justify-center text-slate-700 dark:text-slate-200">
                    1
                  </span>
                ) : (
                  AUDIT_TAB_DOT_COLORS[tab.id] && (
                    <span
                      className="w-2.5 h-2.5 rounded-full shrink-0 border border-black/15"
                      style={{ backgroundColor: AUDIT_TAB_DOT_COLORS[tab.id] }}
                    />
                  )
                )}
                <span>{tab.shortLabel}</span>
                <span className="text-[10px] font-mono-tabular text-slate-400">
                  ({formatCount(stats.total)})
                </span>
                {stats.duplicates > 0 && (
                  <span
                    title="الدوبلكيت (وردي)"
                    className="px-1.5 py-0.5 rounded bg-[#FAD2E1] dark:bg-[#7A274D] text-[#880E4F] dark:text-pink-100 font-mono-tabular text-[10px] font-extrabold"
                  >
                    {formatCount(stats.duplicates)}
                  </span>
                )}
                {stats.errors > 0 && (
                  <span
                    title="الأخطاء (أحمر)"
                    className="px-1.5 py-0.5 rounded bg-[#FADBD8] dark:bg-red-900/90 text-[#922B21] dark:text-red-100 font-mono-tabular text-[10px] font-extrabold"
                  >
                    {formatCount(stats.errors)}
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

        {/* Real Category Alerts Breakdown Banner from Admin Master Mother (PINK = Duplicates, RED = Errors) */}
        {motherSnapshot && realCategoryAlerts.length > 0 && (
          <div className="p-4 border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#0F172A]/60 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-xs font-extrabold text-slate-800 dark:text-slate-100 flex items-center gap-1.5">
                <AlertTriangle className="w-4 h-4 text-red-600 dark:text-red-400" />
                <span>
                  التوزيع الحقيقي من Table Analysis —{' '}
                  <span className="text-[#AD1457] dark:text-pink-300">
                    الدوبلكيت الوردي ({formatCount(motherSnapshot.duplicatesMatrix.total)})
                  </span>
                  {' · '}
                  <span className="text-red-600 dark:text-red-400">
                    الأخطاء الحمراء ({formatCount(motherSnapshot.dataErrorsMatrix.total)})
                  </span>
                  {' · '}
                  مراجعة الأدوار ({formatCount(motherSnapshot.floorReviewMatrix.total)}):
                </span>
              </h2>
            </div>
            <div className="flex flex-wrap gap-2">
              {realCategoryAlerts.map((alert, idx) => {
                const mappedSheetTab = findSheetTabIdForMatrixLabel(alert.category);
                const mappedMasterTab: MasterSheetTabId =
                  mappedSheetTab === 'back_facing' ||
                  mappedSheetTab === 'other_categories' ||
                  mappedSheetTab === 'duplex_ahyaa_manateq' ||
                  mappedSheetTab === 'all_sheets'
                    ? 'other_back_tabs'
                    : (mappedSheetTab as MasterSheetTabId);

                return (
                  <button
                    key={`${alert.kind}-${alert.category}-${idx}`}
                    type="button"
                    onClick={() => {
                      setSelectedSheetTab(mappedMasterTab);
                      if (alert.kind === 'دوبلكيت') setFilterMode('duplicates');
                      else if (alert.kind === 'خطأ بيانات') setFilterMode('errors');
                    }}
                    className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border text-xs font-bold cursor-pointer transition-all hover:brightness-95 ${
                      alert.kind === 'دوبلكيت'
                        ? 'border-pink-400/70 bg-[#FAD2E1]/80 dark:bg-[#5E1E3C]/80 text-[#880E4F] dark:text-pink-100'
                        : alert.kind === 'خطأ بيانات'
                          ? 'border-red-400/80 bg-[#FADBD8]/85 dark:bg-[#5C1A1B]/80 text-[#922B21] dark:text-red-100'
                          : 'border-sky-500/35 bg-sky-500/10 text-sky-700 dark:text-sky-300'
                    }`}
                  >
                    <span className="font-extrabold">{alert.kind}:</span>
                    <span>{alert.category}</span>
                    <span className="px-1.5 py-0.5 rounded bg-black/10 dark:bg-white/10 font-mono-tabular font-extrabold">
                      {formatCount(alert.count)}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Interactive Clickable Duplicate Pairs Panel — Pink Highlight (Same Owner Phone + Different Sales) */}
        {filterMode !== 'errors' && filteredDuplicateGroups.length > 0 && (
          <div className="p-4 border-b border-pink-300/60 dark:border-pink-900/60 bg-[#FCE4EC]/60 dark:bg-[#3B1528]/60 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-xs sm:text-sm font-extrabold text-[#880E4F] dark:text-pink-200 flex items-center gap-2">
                <CopyCheck className="w-4 h-4 text-[#D81B60] dark:text-pink-300" />
                <span>
                  صفوف الدوبلكيت الفعلية (وردي · نفس رقم المالك مع سيلز مختلف · {filteredDuplicateGroups.length} مجموعات / {filteredDuplicateGroups.reduce((s, g) => s + g.rows.length, 0)} صف) — اضغط لعرض الصفّين كاملين:
                </span>
              </h2>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
              {filteredDuplicateGroups.map((grp) => (
                <button
                  key={grp.id}
                  type="button"
                  onClick={() => setActiveDuplicateGroup(grp)}
                  className="text-right rounded-lg border border-pink-400/70 bg-[#FAD2E1]/85 hover:bg-[#F7BDD3] dark:bg-[#5E1E3C]/80 dark:hover:bg-[#702448] p-3.5 transition-colors cursor-pointer space-y-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono-tabular text-xs font-extrabold text-[#7A103D] dark:text-pink-100">
                      {grp.rows.map((r) => r.code).join(' ⇄ ')}
                    </span>
                    <span className="text-[11px] font-extrabold text-white bg-[#D81B60] px-2 py-0.5 rounded">
                      عرض الـ {grp.rows.length} صفوف
                    </span>
                  </div>
                  <div className="text-[11px] font-bold text-[#7A103D] dark:text-pink-200">
                    التبويب: {grp.sheetTabLabels.join(' · ')}
                  </div>
                  <div className="text-xs font-bold text-[#4A0D25] dark:text-pink-100">
                    نفس الرقم:{' '}
                    <span className="font-mono-tabular font-extrabold text-[#880E4F] dark:text-white" dir="ltr">
                      {grp.matchedValue}
                    </span>{' '}
                    · سيلز مختلف: <span className="font-extrabold">{grp.salesAgents.join(' ⇄ ')}</span>
                  </div>
                  <div className="space-y-1 text-[11px] text-[#5C082C] dark:text-pink-100/90 border-t border-pink-400/40 pt-2">
                    {grp.rows.slice(0, 3).map((r, idx) => (
                      <div key={r.rowKey} className="flex items-center justify-between gap-2">
                        <span className="truncate">
                          <strong className="font-mono-tabular">
                            صف {idx + 1}: {r.code}
                          </strong>{' '}
                          · {r.location} ({r.salesName})
                        </span>
                        <span className="font-mono-tabular shrink-0 font-bold">
                          {r.priceEgp > 0 ? formatEgp(r.priceEgp) : '—'}
                        </span>
                      </div>
                    ))}
                  </div>
                </button>
              ))}
            </div>
          </div>
        )}

        {/* RED Data Errors Panel — Actual Red-Highlighted Error Rows from Live Sheet Table Analysis */}
        {filterMode !== 'duplicates' && filteredSheetErrorRows.length > 0 && (
          <div className="p-4 border-b border-red-400/70 dark:border-red-900/60 bg-[#FADBD8]/65 dark:bg-[#4A1416]/60 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-xs sm:text-sm font-extrabold text-[#922B21] dark:text-red-200 flex items-center gap-2">
                <FileWarning className="w-4 h-4 text-red-600 dark:text-red-300" />
                <span>
                  أخطاء البيانات الفعلية (أحمر · {filteredSheetErrorRows.length} صف) — الصفوف المظلّلة بالأحمر في التبويبات المعنية:
                </span>
              </h2>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {filteredSheetErrorRows.map((errRow) => (
                <div
                  key={errRow.rowKey}
                  className="rounded-lg border border-red-400/80 bg-[#FADBD8]/90 dark:bg-[#5C1A1B]/85 p-3.5 space-y-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono-tabular text-xs font-extrabold text-[#7B241C] dark:text-red-100">
                      {errRow.code} · {errRow.sheetTabLabel}
                    </span>
                    <span className="text-[11px] font-extrabold text-white bg-red-600 px-2 py-0.5 rounded">
                      {errRow.errors.length} خطأ أحمر
                    </span>
                  </div>
                  <div className="text-xs font-bold text-[#641E16] dark:text-red-50 flex flex-wrap items-center gap-x-3 gap-y-1">
                    <span>{errRow.location}</span>
                    <span>الدور: {errRow.floor}</span>
                    <span className="font-mono-tabular">
                      {errRow.areaSqm} م² · {formatEgp(errRow.priceEgp)}
                    </span>
                  </div>
                  <div className="text-[11px] font-bold text-[#7B241C] dark:text-red-100 flex flex-wrap items-center justify-between gap-2 border-t border-red-400/40 pt-2">
                    <span>
                      المالك: {errRow.ownerName} ·{' '}
                      <span className="font-mono-tabular" dir="ltr">
                        {errRow.ownerPhone}
                      </span>{' '}
                      · السيلز: {errRow.salesName}
                    </span>
                    {errRow.photosUrl.startsWith('http') && (
                      <a
                        href={errRow.photosUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 text-red-800 dark:text-red-200 underline font-extrabold"
                      >
                        <FolderOpen className="w-3 h-3" />
                        <span>Drive</span>
                      </a>
                    )}
                  </div>
                  <div className="flex flex-wrap gap-1.5 pt-0.5">
                    {errRow.errors.map((e, idx) => (
                      <span
                        key={idx}
                        className="inline-flex items-center px-2 py-0.5 rounded bg-red-600 text-white text-[11px] font-extrabold"
                      >
                        {e}
                      </span>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Filter & Search Toolbar */}
        <div className="p-4 border-b border-slate-200 dark:border-slate-800 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="inline-flex flex-wrap items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800">
            {(
              [
                {
                  id: 'issues' as AuditFilterMode,
                  label: `الدوبلكيت والأخطاء (${formatCount(activeRealStats.issues)})`,
                },
                {
                  id: 'duplicates' as AuditFilterMode,
                  label: `الدوبلكيت والمشتركة (${formatCount(activeRealStats.duplicates)})`,
                },
                {
                  id: 'errors' as AuditFilterMode,
                  label: `الأخطاء ومراجعة الأدوار (${formatCount(activeRealStats.errors + activeRealStats.floorReview)})`,
                },
                {
                  id: 'all' as AuditFilterMode,
                  label: `كل السجلات (${motherSnapshot ? motherSnapshot.sharedAndFlaggedRecords.length : activeRealStats.total})`,
                },
              ] as const
            ).map((btn) => (
              <button
                key={btn.id}
                type="button"
                onClick={() => setFilterMode(btn.id)}
                className={`px-3 py-1.5 rounded-md text-xs font-extrabold transition-colors whitespace-nowrap cursor-pointer ${
                  filterMode === btn.id
                    ? btn.id === 'duplicates'
                      ? 'bg-[#D81B60] text-white'
                      : btn.id === 'errors'
                        ? 'bg-red-600 text-white'
                        : 'bg-[#D4AF37] text-[#0F172A]'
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
                placeholder="بحث بالكود، رقم المالك، السيلز، أو السبب..."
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

        {/* Real Admin Mother Flagged & Shared Records Table */}
        {motherSnapshot ? (
          <div className="overflow-x-auto">
            {filteredMotherRecords.length === 0 ? (
              <div className="p-10 text-center space-y-2">
                <CheckCircle2 className="w-8 h-8 text-emerald-500 mx-auto" />
                <div className="text-sm font-extrabold text-slate-900 dark:text-white">
                  لا توجد سجلات مراجعة مفردة مطابقة لهذا الفلتر في تبويب "{activeTabMeta.label}".
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  اختر تبويب "Analysis Control" لعرض كل الـ {motherSnapshot.sharedAndFlaggedRecords.length} سجل المرصودين في الشيت الأم.
                </p>
              </div>
            ) : (
              <table className="w-full text-right border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-900 text-white border-b border-slate-800">
                    <th className="py-3 px-4 font-bold">الكود</th>
                    <th className="py-3 px-3 text-center font-bold">التصنيف / السبب</th>
                    <th className="py-3 px-4 font-bold">التصرف وقرار الإدارة (Comment)</th>
                    <th className="py-3 px-3 font-bold">المالك والهاتف (أدمن)</th>
                    <th className="py-3 px-3 font-bold">المكان والسعر</th>
                    <th className="py-3 px-3 font-bold">السيلز والحالة</th>
                    <th className="py-3 px-4 text-left font-bold">الصور</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                  {filteredMotherRecords.map((rec, idx) => {
                    const isError = `${rec.reason} ${rec.comment} ${rec.action}`.includes('خطا');
                    const matchedDupGroup = duplicateGroupByCode.get(rec.code.trim().toUpperCase());
                    return (
                      <tr
                        key={`${rec.code}-${idx}`}
                        onClick={() => {
                          if (matchedDupGroup) setActiveDuplicateGroup(matchedDupGroup);
                        }}
                        className={`${
                          matchedDupGroup
                            ? 'bg-[#FAD2E1]/80 hover:bg-[#F7BDD3] dark:bg-[#5E1E3C]/75 dark:hover:bg-[#702448] cursor-pointer'
                            : isError
                              ? 'bg-[#FADBD8]/85 hover:bg-[#F5B7B1] dark:bg-[#5C1A1B]/75 dark:hover:bg-[#702022]'
                              : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
                        }`}
                      >
                        <td className="py-3 px-4 align-top whitespace-nowrap">
                          <div
                            className={`font-mono-tabular font-extrabold ${
                              matchedDupGroup
                                ? 'text-[#7A103D] dark:text-pink-100'
                                : isError
                                  ? 'text-[#7B241C] dark:text-red-100'
                                  : 'text-slate-900 dark:text-[#D4AF37]'
                            }`}
                          >
                            {rec.code}
                          </div>
                          {matchedDupGroup && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setActiveDuplicateGroup(matchedDupGroup);
                              }}
                              className="mt-1 inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#D81B60] hover:bg-[#B81450] text-white text-[10px] font-extrabold cursor-pointer"
                            >
                              <CopyCheck className="w-3 h-3" />
                              <span>عرض الصفّين ({matchedDupGroup.rows.length})</span>
                            </button>
                          )}
                          {rec.alert && (
                            <span className="mt-1 inline-block px-1.5 py-0.5 rounded bg-red-600/15 text-red-700 dark:text-red-300 text-[10px] font-extrabold">
                              {rec.alert}
                            </span>
                          )}
                        </td>

                        <td className="py-3 px-3 text-center align-top whitespace-nowrap">
                          <span
                            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded font-extrabold text-[11px] ${
                              isError
                                ? 'bg-red-600 text-white'
                                : matchedDupGroup
                                  ? 'bg-[#D81B60] text-white'
                                  : 'bg-sky-500/15 text-sky-700 dark:text-sky-300'
                            }`}
                          >
                            {isError ? (
                              <FileWarning className="w-3 h-3" />
                            ) : (
                              <CopyCheck className="w-3 h-3" />
                            )}
                            <span>{rec.reason}</span>
                          </span>
                        </td>

                        <td className="py-3 px-4 align-top max-w-md space-y-1">
                          {rec.action && (
                            <div className="font-extrabold text-slate-900 dark:text-white">
                              {rec.action}
                            </div>
                          )}
                          {rec.comment && (
                            <div className="text-[11px] text-amber-800 dark:text-amber-300 font-semibold leading-relaxed">
                              {rec.comment}
                            </div>
                          )}
                          {!rec.action && !rec.comment && (
                            <span className="text-slate-400">—</span>
                          )}
                        </td>

                        <td className="py-3 px-3 align-top whitespace-nowrap">
                          <div className="font-bold text-slate-900 dark:text-white">
                            {rec.ownerName}
                          </div>
                          <div
                            className="inline-flex items-center gap-1 font-mono-tabular text-[11px] text-slate-500 dark:text-slate-400 mt-0.5"
                            dir="ltr"
                          >
                            <Phone className="w-3 h-3 text-[#D4AF37]" />
                            <span>{rec.ownerPhone}</span>
                          </div>
                        </td>

                        <td className="py-3 px-3 align-top whitespace-nowrap">
                          <div className="font-bold text-slate-900 dark:text-white">
                            {rec.location}
                          </div>
                          <div className="font-mono-tabular text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                            {rec.areaSqm > 0 ? `${rec.areaSqm} م²` : '—'} ·{' '}
                            {rec.priceEgp > 0 ? formatEgp(rec.priceEgp) : '—'}
                          </div>
                        </td>

                        <td className="py-3 px-3 align-top whitespace-nowrap">
                          <div className="font-bold text-slate-700 dark:text-slate-200">
                            {rec.salesName}
                          </div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                            {rec.status} {rec.lastUpdate ? `· ${rec.lastUpdate}` : ''}
                          </div>
                        </td>

                        <td className="py-3 px-4 align-top text-left whitespace-nowrap">
                          {rec.photosUrl.startsWith('http') ? (
                            <a
                              href={rec.photosUrl}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-slate-300 dark:border-slate-700 hover:border-[#D4AF37] text-sky-700 dark:text-sky-400 font-extrabold"
                            >
                              <FolderOpen className="w-3 h-3" />
                              <span>Drive</span>
                              <ExternalLink className="w-3 h-3" />
                            </a>
                          ) : (
                            <span className="text-[11px] font-bold text-amber-600 dark:text-amber-400">
                              {rec.photosUrl || 'بدون صور'}
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>
        ) : (
          /* Fallback live units audit table when motherSnapshot is unavailable */
          <div className="overflow-x-auto">
            <table className="w-full text-right border-collapse text-xs">
              <thead>
                <tr className="bg-slate-900 text-white">
                  <th className="py-3 px-4 font-bold">كود الوحدة</th>
                  <th className="py-3 px-3 text-center font-bold">حالة الفحص</th>
                  <th className="py-3 px-4 font-bold">الدوبلكيت / الأخطاء</th>
                  <th className="py-3 px-3 font-bold">السيلز</th>
                  <th className="py-3 px-4 text-left font-bold">إجراء</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {filteredItems.map((item) => {
                  const rowCls = item.isDuplicate
                    ? 'bg-[#FAD2E1]/80 hover:bg-[#F7BDD3] dark:bg-[#5E1E3C]/75 dark:hover:bg-[#702448]'
                    : item.hasErrors
                      ? 'bg-[#FADBD8]/85 hover:bg-[#F5B7B1] dark:bg-[#5C1A1B]/75 dark:hover:bg-[#702022]'
                      : 'hover:bg-slate-50 dark:hover:bg-slate-800/40';
                  return (
                    <tr key={item.unit.id} className={rowCls}>
                      <td className="py-3 px-4 font-mono-tabular font-extrabold text-slate-900 dark:text-white">
                        {item.unit.code}
                      </td>
                      <td className="py-3 px-3 text-center font-extrabold">
                        <span
                          className={`inline-block px-2 py-0.5 rounded text-[11px] ${
                            item.isDuplicate
                              ? 'bg-[#D81B60] text-white'
                              : item.hasErrors
                                ? 'bg-red-600 text-white'
                                : 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                          }`}
                        >
                          {item.statusTag}
                        </span>
                      </td>
                      <td className="py-3 px-4 font-semibold">
                        {[...item.duplicateReasons, ...item.errors].join(' · ') || 'سليم'}
                      </td>
                      <td className="py-3 px-3 font-bold">{item.unit.assigned_sales_name}</td>
                      <td className="py-3 px-4 text-left">
                        <button
                          type="button"
                          onClick={() => onSelectUnit(item.unit)}
                          className="text-xs font-extrabold text-slate-900 dark:text-[#D4AF37] hover:underline cursor-pointer"
                        >
                          مراجعة
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <DuplicateComparisonModal
        group={activeDuplicateGroup}
        onClose={() => setActiveDuplicateGroup(null)}
        onSelectUnit={onSelectUnit}
        onToast={onToast}
      />
    </div>
  );
}
