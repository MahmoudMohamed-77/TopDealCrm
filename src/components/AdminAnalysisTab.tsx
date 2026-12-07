import { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  BellRing,
  Building2,
  CameraOff,
  CheckCircle2,
  CopyCheck,
  Database,
  Download,
  ExternalLink,
  FileSpreadsheet,
  FileWarning,
  Filter,
  FolderOpen,
  ImageOff,
  Layers,
  MapPin,
  Search,
  Share2,
  ShieldAlert,
  Upload,
  UserCheck,
  Users,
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
import type { Lead, PropertyUnit, SalesRangeAllocation } from '../types';
import { computeAdminAnalysis, type AnalysisTableId } from '../utils/adminAnalysisEngine';
import type {
  AdminMotherSnapshot,
  MatrixSection,
  RealPriceSqmMatrix,
} from '../utils/adminMotherCsvParser';
import {
  buildAdminSheetDataset,
  findSheetTabIdForMatrixLabel,
  getAdminSheetTabMeta,
  type AdminSheetTabId,
  type DuplicatePairGroup,
} from '../utils/adminSheetData';
import { formatEgp } from '../utils/format';
import { DuplicateComparisonModal } from './DuplicateComparisonModal';

interface AdminAnalysisTabProps {
  units: PropertyUnit[];
  driveSyncedUnits?: PropertyUnit[] | null;
  allocations: SalesRangeAllocation[];
  leads: Lead[];
  loading: boolean;
  motherSnapshot: AdminMotherSnapshot | null;
  onUploadMotherCsv?: (file: File) => Promise<void>;
  onSelectUnit: (unit: PropertyUnit) => void;
  onOpenSheetView?: () => void;
  onToast: (message: string, tone?: 'success' | 'info' | 'error') => void;
}

interface IndexTileMeta {
  id: AnalysisTableId;
  label: string;
  count: number | string;
  tone: 'pink' | 'red' | 'danger' | 'warn' | 'gold' | 'info' | 'success';
  icon: typeof CopyCheck;
}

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

function formatPriceCell(val: number | null | undefined): string {
  if (val === null || val === undefined || !Number.isFinite(val) || val <= 0) return '—';
  return Math.round(val).toLocaleString('en-US');
}

function formatNumber(val: number): string {
  return Math.round(val).toLocaleString('en-US');
}

function formatCount(val: number): string {
  if (Number.isInteger(val)) return val.toLocaleString('en-US');
  return val.toLocaleString('en-US', { maximumFractionDigits: 2 });
}

function MatrixGridBlock({
  section,
  accent = 'gold',
  searchQuery = '',
  selectedTabFilter = 'ALL',
  onCellClick,
}: {
  section: MatrixSection;
  accent?: 'pink' | 'red' | 'danger' | 'warn' | 'gold' | 'info' | 'success';
  searchQuery?: string;
  selectedTabFilter?: AdminSheetTabId | 'ALL';
  onCellClick?: (label: string, value: number) => void;
}) {
  const q = searchQuery.trim().toLowerCase();
  const filteredFlat = q
    ? section.flat.filter((c) => c.label.toLowerCase().includes(q))
    : section.flat;

  const nonZeroBg =
    accent === 'pink'
      ? 'bg-[#FAD2E1]/85 dark:bg-[#5E1E3C]/80 border-pink-400/75 text-[#880E4F] dark:text-pink-100'
      : accent === 'red'
        ? 'bg-[#FADBD8]/90 dark:bg-[#5C1A1B]/80 border-red-400/80 text-[#922B21] dark:text-red-100'
        : accent === 'danger'
          ? 'bg-rose-500/12 border-rose-500/35 text-rose-700 dark:text-rose-300'
          : accent === 'warn'
            ? 'bg-amber-500/12 border-amber-500/35 text-amber-800 dark:text-amber-300'
            : accent === 'info'
              ? 'bg-sky-500/12 border-sky-500/35 text-sky-700 dark:text-sky-300'
              : accent === 'success'
                ? 'bg-emerald-500/12 border-emerald-500/35 text-emerald-700 dark:text-emerald-300'
                : 'bg-[#D4AF37]/12 border-[#D4AF37]/40 text-[#9c7d1d] dark:text-[#D4AF37]';

  const headerBg =
    accent === 'pink'
      ? 'bg-[#AD1457]'
      : accent === 'red'
        ? 'bg-red-700'
        : accent === 'danger'
          ? 'bg-rose-700'
          : accent === 'warn'
            ? 'bg-amber-700'
            : accent === 'info'
              ? 'bg-sky-800'
              : accent === 'success'
                ? 'bg-emerald-700'
                : 'bg-[#0B5394]';

  return (
    <div className="rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden bg-white dark:bg-[#0F172A]">
      <div className={`${headerBg} text-white px-4 py-2.5 flex items-center justify-between gap-3`}>
        <span className="text-xs font-extrabold">{section.title}</span>
        <span className="px-2.5 py-0.5 rounded bg-black/25 font-mono-tabular text-xs font-extrabold">
          التوتال: {formatCount(section.total)}
        </span>
      </div>

      {filteredFlat.length === 0 ? (
        <div className="p-8 text-center text-xs text-slate-500 dark:text-slate-400">
          لا توجد فئات مطابقة لبحثك.
        </div>
      ) : (
        <div className="p-3 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
          {filteredFlat.map((cell, idx) => {
            const hasVal = cell.value > 0;
            const isInteractive = Boolean(onCellClick && hasVal);
            const cellTabId = isInteractive ? findSheetTabIdForMatrixLabel(cell.label) : null;
            const isSelected = Boolean(isInteractive && cellTabId && selectedTabFilter === cellTabId);

            if (isInteractive && onCellClick) {
              return (
                <button
                  key={`${cell.label}-${idx}`}
                  type="button"
                  onClick={() => onCellClick(cell.label, cell.value)}
                  className={`rounded-lg border p-3 flex flex-col justify-between gap-2 text-right transition-all cursor-pointer ${nonZeroBg} ${
                    isSelected
                      ? 'ring-2 ring-offset-1 ring-[#D4AF37] dark:ring-offset-[#0F172A] shadow-sm'
                      : 'hover:brightness-95'
                  }`}
                >
                  <div className="text-[11px] font-extrabold leading-snug">{cell.label}</div>
                  <div className="flex items-center justify-between w-full">
                    <span className="text-[10px] font-bold opacity-85">
                      {isSelected ? 'معروض بالأسفل ✓' : 'اضغط للعرض'}
                    </span>
                    <span className="font-mono-tabular text-base font-extrabold">
                      {formatCount(cell.value)}
                    </span>
                  </div>
                </button>
              );
            }

            return (
              <div
                key={`${cell.label}-${idx}`}
                className={`rounded-lg border p-3 flex flex-col justify-between gap-2 transition-colors ${
                  hasVal
                    ? nonZeroBg
                    : 'border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#1E293B]/50 text-slate-600 dark:text-slate-400'
                }`}
              >
                <div className="text-[11px] font-bold leading-snug">{cell.label}</div>
                <div className="flex items-center justify-between">
                  <span className="text-[10px] opacity-75">العدد</span>
                  <span
                    className={`font-mono-tabular text-base font-extrabold ${
                      hasVal ? '' : 'text-slate-400 dark:text-slate-500'
                    }`}
                  >
                    {formatCount(cell.value)}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

function PriceSqmMatrixView({
  matrix,
  searchQuery,
}: {
  matrix: RealPriceSqmMatrix;
  searchQuery: string;
}) {
  const q = searchQuery.trim().toLowerCase();
  const rows = q
    ? matrix.rows.filter(
        (r) =>
          r.areaName.toLowerCase().includes(q) ||
          r.aptFloor.toLowerCase().includes(q) ||
          r.duplexFloor.toLowerCase().includes(q)
      )
    : matrix.rows;

  return (
    <div className="rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden bg-white dark:bg-[#0F172A]">
      <div className="bg-[#0B5394] text-white px-4 py-2.5 flex items-center justify-between gap-2">
        <span className="text-xs font-extrabold">{matrix.title}</span>
        <span className="text-[11px] font-mono-tabular opacity-90">
          {rows.length} صف (ج.م / م²)
        </span>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-right border-collapse text-xs">
          <thead>
            <tr className="bg-slate-900 text-white border-b border-slate-700">
              <th className="py-2.5 px-3 font-bold sticky right-0 bg-slate-900">المكان</th>
              <th className="py-2.5 px-3 font-bold">الدور</th>
              <th className="py-2.5 px-3 text-center font-bold">{matrix.aptColLabels[0]}</th>
              <th className="py-2.5 px-3 text-center font-bold">{matrix.aptColLabels[1]}</th>
              <th className="py-2.5 px-3 font-bold border-r border-slate-700">دور الدوبلكس</th>
              <th className="py-2.5 px-3 text-center font-bold">{matrix.duplexColLabels[0]}</th>
              <th className="py-2.5 px-3 text-center font-bold">{matrix.duplexColLabels[1]}</th>
              <th className="py-2.5 px-3 text-center font-bold">{matrix.duplexColLabels[2]}</th>
              <th className="py-2.5 px-3 text-center font-bold">{matrix.duplexColLabels[3]}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
            {rows.map((row, idx) => {
              const showArea = idx === 0 || rows[idx - 1].areaName !== row.areaName;
              return (
                <tr
                  key={`${row.areaName}-${row.aptFloor}-${idx}`}
                  className={`hover:bg-slate-50 dark:hover:bg-slate-800/40 ${
                    showArea && idx > 0 ? 'border-t-2 border-slate-300 dark:border-slate-700' : ''
                  }`}
                >
                  <td className="py-2 px-3 font-extrabold text-slate-900 dark:text-white whitespace-nowrap sticky right-0 bg-white dark:bg-[#0F172A]">
                    {showArea ? row.areaName : ''}
                  </td>
                  <td className="py-2 px-3 font-semibold text-slate-600 dark:text-slate-300 whitespace-nowrap">
                    {row.aptFloor}
                  </td>
                  <td className="py-2 px-3 text-center font-mono-tabular font-bold text-[#9c7d1d] dark:text-[#D4AF37]">
                    {formatPriceCell(row.aptFinishedFront)}
                  </td>
                  <td className="py-2 px-3 text-center font-mono-tabular font-semibold text-slate-700 dark:text-slate-300">
                    {formatPriceCell(row.aptHalfFront)}
                  </td>
                  <td className="py-2 px-3 font-semibold text-slate-500 dark:text-slate-400 border-r border-slate-200 dark:border-slate-800 whitespace-nowrap">
                    {row.duplexFloor || '—'}
                  </td>
                  <td className="py-2 px-3 text-center font-mono-tabular font-semibold text-sky-700 dark:text-sky-400">
                    {formatPriceCell(row.duplexFinishedFront)}
                  </td>
                  <td className="py-2 px-3 text-center font-mono-tabular text-slate-600 dark:text-slate-300">
                    {formatPriceCell(row.duplexFinishedBack)}
                  </td>
                  <td className="py-2 px-3 text-center font-mono-tabular text-slate-600 dark:text-slate-300">
                    {formatPriceCell(row.duplexHalfFront)}
                  </td>
                  <td className="py-2 px-3 text-center font-mono-tabular text-slate-600 dark:text-slate-300">
                    {formatPriceCell(row.duplexHalfBack)}
                  </td>
                </tr>
              );
            })}
          </tbody>
          {matrix.summary.avg.length > 0 && (
            <tfoot className="border-t-2 border-slate-300 dark:border-slate-700 font-mono-tabular text-xs font-extrabold">
              <tr className="bg-emerald-500/10 text-emerald-800 dark:text-emerald-300">
                <td className="py-2 px-3" colSpan={2}>
                  Maximum (أعلى سعر متر)
                </td>
                <td className="py-2 px-3 text-center">{formatPriceCell(matrix.summary.max[0])}</td>
                <td className="py-2 px-3 text-center">{formatPriceCell(matrix.summary.max[1])}</td>
                <td className="py-2 px-3 border-r border-slate-200 dark:border-slate-800">—</td>
                <td className="py-2 px-3 text-center">{formatPriceCell(matrix.summary.max[2])}</td>
                <td className="py-2 px-3 text-center">{formatPriceCell(matrix.summary.max[3])}</td>
                <td className="py-2 px-3 text-center">{formatPriceCell(matrix.summary.max[4])}</td>
                <td className="py-2 px-3 text-center">{formatPriceCell(matrix.summary.max[5])}</td>
              </tr>
              <tr className="bg-amber-500/10 text-amber-800 dark:text-amber-300">
                <td className="py-2 px-3" colSpan={2}>
                  Minimum (أقل سعر متر)
                </td>
                <td className="py-2 px-3 text-center">{formatPriceCell(matrix.summary.min[0])}</td>
                <td className="py-2 px-3 text-center">{formatPriceCell(matrix.summary.min[1])}</td>
                <td className="py-2 px-3 border-r border-slate-200 dark:border-slate-800">—</td>
                <td className="py-2 px-3 text-center">{formatPriceCell(matrix.summary.min[2])}</td>
                <td className="py-2 px-3 text-center">{formatPriceCell(matrix.summary.min[3])}</td>
                <td className="py-2 px-3 text-center">{formatPriceCell(matrix.summary.min[4])}</td>
                <td className="py-2 px-3 text-center">{formatPriceCell(matrix.summary.min[5])}</td>
              </tr>
              <tr className="bg-[#D4AF37]/15 text-slate-900 dark:text-[#D4AF37]">
                <td className="py-2.5 px-3" colSpan={2}>
                  Average (المتوسط العام)
                </td>
                <td className="py-2.5 px-3 text-center">{formatPriceCell(matrix.summary.avg[0])}</td>
                <td className="py-2.5 px-3 text-center">{formatPriceCell(matrix.summary.avg[1])}</td>
                <td className="py-2.5 px-3 border-r border-slate-200 dark:border-slate-800">—</td>
                <td className="py-2.5 px-3 text-center">{formatPriceCell(matrix.summary.avg[2])}</td>
                <td className="py-2.5 px-3 text-center">{formatPriceCell(matrix.summary.avg[3])}</td>
                <td className="py-2.5 px-3 text-center">{formatPriceCell(matrix.summary.avg[4])}</td>
                <td className="py-2.5 px-3 text-center">{formatPriceCell(matrix.summary.avg[5])}</td>
              </tr>
            </tfoot>
          )}
        </table>
      </div>
    </div>
  );
}

export function AdminAnalysisTab({
  units,
  driveSyncedUnits,
  allocations,
  leads,
  loading,
  motherSnapshot,
  onUploadMotherCsv,
  onSelectUnit,
  onOpenSheetView,
  onToast,
}: AdminAnalysisTabProps) {
  const [selectedSales, setSelectedSales] = useState<string>('ALL');
  const [activeTable, setActiveTable] = useState<AnalysisTableId>('company_totals');
  const [activeTabFilter, setActiveTabFilter] = useState<AdminSheetTabId | 'ALL'>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [detailedMatrixMode, setDetailedMatrixMode] = useState<'withdrawal' | 'followup'>(
    'withdrawal'
  );
  const [uploadingCsv, setUploadingCsv] = useState(false);
  const [activeDuplicateGroup, setActiveDuplicateGroup] = useState<DuplicatePairGroup | null>(
    null
  );
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const fallbackAnalysis = useMemo(
    () => computeAdminAnalysis(units, allocations, leads, selectedSales),
    [units, allocations, leads, selectedSales]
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

  const filteredDuplicateGroups = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return sheetDataset.duplicateGroups.filter((grp) => {
      if (
        activeTabFilter !== 'ALL' &&
        activeTabFilter !== 'all_sheets' &&
        !grp.sheetTabIds.includes(activeTabFilter)
      ) {
        return false;
      }
      if (selectedSales !== 'ALL') {
        const target = selectedSales.toLowerCase();
        if (!grp.rows.some((r) => r.salesName.toLowerCase().includes(target))) return false;
      }
      if (!q) return true;
      return `${grp.matchLabel} ${grp.matchedValue} ${grp.sheetTabLabels.join(' ')} ${grp.rows.map((r) => `${r.code} ${r.location} ${r.ownerName} ${r.ownerPhone} ${r.salesName}`).join(' ')}`
        .toLowerCase()
        .includes(q);
    });
  }, [sheetDataset.duplicateGroups, activeTabFilter, selectedSales, searchQuery]);

  const filteredErrorRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return sheetDataset.errorRows.filter((row) => {
      if (
        activeTabFilter !== 'ALL' &&
        activeTabFilter !== 'all_sheets' &&
        row.sheetTabId !== activeTabFilter
      ) {
        return false;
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
  }, [sheetDataset.errorRows, activeTabFilter, selectedSales, searchQuery]);

  const availableSalesNames = useMemo(() => {
    if (motherSnapshot && motherSnapshot.salesCounts.length > 0) {
      return motherSnapshot.salesCounts.map((s) => s.salesName);
    }
    return fallbackAnalysis.availableSalesNames;
  }, [motherSnapshot, fallbackAnalysis.availableSalesNames]);

  const matchesSales = (name: string) => {
    if (selectedSales === 'ALL') return true;
    const norm = (s: string) =>
      s
        .toLowerCase()
        .replace(/أ|إ|آ/g, 'ا')
        .replace(/ة/g, 'ه')
        .replace(/ى/g, 'ي')
        .trim();
    const a = norm(name);
    const b = norm(selectedSales);
    return a === b || a.includes(b) || b.includes(a);
  };

  const filteredSalesCounts = useMemo(() => {
    if (!motherSnapshot) return [];
    const q = searchQuery.trim().toLowerCase();
    return motherSnapshot.salesCounts.filter((s) => {
      if (!matchesSales(s.salesName)) return false;
      if (!q) return true;
      return s.salesName.toLowerCase().includes(q);
    });
  }, [motherSnapshot, selectedSales, searchQuery]);

  const filteredSharedRecords = useMemo(() => {
    if (!motherSnapshot) return [];
    const q = searchQuery.trim().toLowerCase();
    return motherSnapshot.sharedAndFlaggedRecords.filter((r) => {
      if (!matchesSales(r.salesName) && !matchesSales(r.action) && !matchesSales(r.comment)) {
        return false;
      }
      if (!q) return true;
      return `${r.code} ${r.location} ${r.ownerName} ${r.ownerPhone} ${r.salesName} ${r.action} ${r.reason} ${r.comment}`
        .toLowerCase()
        .includes(q);
    });
  }, [motherSnapshot, selectedSales, searchQuery]);

  const filteredMissingPhotoCodes = useMemo(() => {
    if (!motherSnapshot) return [];
    const q = searchQuery.trim().toLowerCase();
    return motherSnapshot.missingPhotoCodes.filter((r) => {
      if (!matchesSales(r.salesName)) return false;
      if (!q) return true;
      return `${r.code} ${r.phone} ${r.salesName}`.toLowerCase().includes(q);
    });
  }, [motherSnapshot, selectedSales, searchQuery]);

  const activeDetailedMatrix = useMemo(() => {
    if (!motherSnapshot) return null;
    const src =
      detailedMatrixMode === 'withdrawal'
        ? motherSnapshot.withdrawalDetailedMatrix
        : motherSnapshot.followUpDetailedMatrix;
    const q = searchQuery.trim().toLowerCase();
    const rows = src.rows.filter((r) => {
      if (!matchesSales(r.salesName)) return false;
      if (!q) return true;
      return r.salesName.toLowerCase().includes(q);
    });
    return { ...src, rows };
  }, [motherSnapshot, detailedMatrixMode, selectedSales, searchQuery]);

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

  // Exact 5-Row Index Summary Table Layout matching the real Admin Master Mother Database
  const indexRows: IndexTileMeta[][] = useMemo(() => {
    const m = motherSnapshot;
    const totalWithdrawalsAndFollowUps = m
      ? m.withdrawalDetailedMatrix.grandTotal + m.followUpDetailedMatrix.grandTotal
      : fallbackAnalysis.withdrawalDetailed.length;

    return [
      [
        {
          id: 'duplicates',
          label: 'جدول الدوبلكيت (وردي)',
          count: `${formatCount(sheetDataset.tableAnalysis.totalDuplicateScore)} · ${sheetDataset.tableAnalysis.totalDuplicateRows} صف`,
          tone: 'pink',
          icon: CopyCheck,
        },
        {
          id: 'data_errors',
          label: 'جدول الأخطاء في البيانات (أحمر)',
          count: `${sheetDataset.tableAnalysis.totalErrorRows} صف`,
          tone: 'red',
          icon: FileWarning,
        },
        {
          id: 'withdrawal_summary',
          label: 'جدول إنذارات السحب والمتابعة',
          count: totalWithdrawalsAndFollowUps,
          tone: 'danger',
          icon: BellRing,
        },
      ],
      [
        {
          id: 'sold_units',
          label: 'جدول الوحدات المتباعة',
          count: m ? formatCount(m.soldUnitsMatrix.total) : fallbackAnalysis.soldUnits.length,
          tone: 'success',
          icon: CheckCircle2,
        },
        {
          id: 'missing_photos_sales',
          label: 'جدول الصور الناقصة لكل سيلز',
          count: m
            ? m.missingPhotoCodes.length
            : fallbackAnalysis.missingPhotosBySales.reduce((s, r) => s + r.missingPhotos, 0),
          tone: 'warn',
          icon: CameraOff,
        },
      ],
      [
        {
          id: 'units_per_sales',
          label: 'جدول تحليلي بعدد وحدات كل سيلز',
          count: m ? m.salesCounts.length : fallbackAnalysis.unitsPerSales.length,
          tone: 'gold',
          icon: Users,
        },
        {
          id: 'company_totals',
          label: 'جدول إجمالي عدد الوحدات في الشركة',
          count: m
            ? formatNumber(m.totalCompanyUnits)
            : fallbackAnalysis.companyTotals.totalUnits,
          tone: 'gold',
          icon: Building2,
        },
        {
          id: 'brokers',
          label: 'جدول البروكر',
          count: m ? formatCount(m.brokersMatrix.total) : fallbackAnalysis.brokers.length,
          tone: 'info',
          icon: UserCheck,
        },
      ],
      [
        {
          id: 'units_without_photos',
          label: 'جدول الوحدات من غير صور',
          count: m
            ? formatCount(m.missingPhotosMatrix.total)
            : fallbackAnalysis.unitsWithoutPhotos.length,
          tone: 'warn',
          icon: ImageOff,
        },
        {
          id: 'shared_data',
          label: 'جدول الداتا المشتركة',
          count: m ? m.sharedAndFlaggedRecords.length : fallbackAnalysis.sharedData.length,
          tone: 'info',
          icon: Share2,
        },
      ],
      [
        {
          id: 'price_sqm_districts',
          label: 'جدول تحليل سعر المتر لأحياء',
          count: m ? m.districtsPriceMatrix.rows.length : fallbackAnalysis.priceSqmDistricts.length,
          tone: 'gold',
          icon: MapPin,
        },
        {
          id: 'price_sqm_zones',
          label: 'جدول تحليل سعر المتر لمناطق',
          count: m ? m.zonesPriceMatrix.rows.length : fallbackAnalysis.priceSqmZones.length,
          tone: 'gold',
          icon: Layers,
        },
        {
          id: 'withdrawal_detailed',
          label: 'جدول إنذارات السحب التفصيلي',
          count: m
            ? formatCount(m.withdrawalDetailedMatrix.grandTotal)
            : fallbackAnalysis.withdrawalDetailed.length,
          tone: 'danger',
          icon: AlertTriangle,
        },
      ],
    ];
  }, [motherSnapshot, fallbackAnalysis, sheetDataset.tableAnalysis]);

  const activeTileMeta =
    indexRows.flat().find((t) => t.id === activeTable) || indexRows[2][1];

  const handleExportActiveTable = () => {
    if (!motherSnapshot) {
      onToast('لا توجد بيانات للتصدير حالياً', 'error');
      return;
    }
    const stamp = new Date().toISOString().slice(0, 10);

    const exportMatrix = (name: string, m: MatrixSection) => {
      downloadCsv(
        `topdeal_${name}_${stamp}.csv`,
        ['الفئة العقارية (تبويب الشيت)', 'العدد'],
        [...m.flat.map((c) => [c.label, c.value]), ['الإجمالي', m.total]]
      );
    };

    switch (activeTable) {
      case 'company_totals':
        exportMatrix('company_totals', motherSnapshot.companyUnitsMatrix);
        break;
      case 'duplicates':
        exportMatrix('duplicates', motherSnapshot.duplicatesMatrix);
        break;
      case 'data_errors':
        downloadCsv(
          `topdeal_data_errors_${stamp}.csv`,
          ['القسم', 'الفئة', 'العدد'],
          [
            ...motherSnapshot.dataErrorsMatrix.flat.map((c) => ['الأخطاء في البيانات', c.label, c.value]),
            ...motherSnapshot.floorReviewMatrix.flat.map((c) => ['مراجعة الأدوار', c.label, c.value]),
          ]
        );
        break;
      case 'brokers':
        exportMatrix('brokers', motherSnapshot.brokersMatrix);
        break;
      case 'sold_units':
        exportMatrix('sold_units', motherSnapshot.soldUnitsMatrix);
        break;
      case 'units_without_photos':
        exportMatrix('units_without_photos', motherSnapshot.missingPhotosMatrix);
        break;
      case 'missing_photos_sales':
        downloadCsv(
          `topdeal_missing_photos_sales_${stamp}.csv`,
          ['أكواد ليس لها صور', 'رقم التواصل', 'اسم السيلز'],
          filteredMissingPhotoCodes.map((r) => [r.code, r.phone, r.salesName])
        );
        break;
      case 'units_per_sales':
      case 'withdrawal_summary':
        downloadCsv(
          `topdeal_${activeTable}_${stamp}.csv`,
          ['اسم السيلز', 'عدد الداتا', 'الإجمالي بالشير', 'النسبة %', 'إنذارات السحب', 'المتابعة'],
          filteredSalesCounts.map((s) => [
            s.salesName,
            s.activeUnits,
            s.totalWithShare,
            `${s.sharePct}%`,
            s.withdrawalWarnings,
            s.followUps,
          ])
        );
        break;
      case 'shared_data':
        downloadCsv(
          `topdeal_shared_data_${stamp}.csv`,
          [
            'الكود',
            'المكان',
            'الدور',
            'المساحة',
            'السعر',
            'سعر المتر',
            'المالك',
            'رقم الهاتف',
            'رابط الصور',
            'الحالة',
            'السيلز',
            'آخر تحديث',
            'Alert',
            'التصرف',
            'السبب',
            'Comment',
          ],
          filteredSharedRecords.map((r) => [
            r.code,
            r.location,
            r.floor,
            r.areaSqm,
            r.priceEgp,
            r.pricePerSqm,
            r.ownerName,
            r.ownerPhone,
            r.photosUrl,
            r.status,
            r.salesName,
            r.lastUpdate,
            r.alert,
            r.action,
            r.reason,
            r.comment,
          ])
        );
        break;
      case 'price_sqm_districts':
        downloadCsv(
          `topdeal_price_sqm_districts_${stamp}.csv`,
          [
            'المكان',
            'الدور',
            ...motherSnapshot.districtsPriceMatrix.aptColLabels,
            'دور الدوبلكس',
            ...motherSnapshot.districtsPriceMatrix.duplexColLabels,
          ],
          motherSnapshot.districtsPriceMatrix.rows.map((r) => [
            r.areaName,
            r.aptFloor,
            r.aptFinishedFront,
            r.aptHalfFront,
            r.duplexFloor,
            r.duplexFinishedFront,
            r.duplexFinishedBack,
            r.duplexHalfFront,
            r.duplexHalfBack,
          ])
        );
        break;
      case 'price_sqm_zones':
        downloadCsv(
          `topdeal_price_sqm_zones_${stamp}.csv`,
          [
            'المكان',
            'الدور',
            ...motherSnapshot.zonesPriceMatrix.aptColLabels,
            'دور الدوبلكس',
            ...motherSnapshot.zonesPriceMatrix.duplexColLabels,
          ],
          motherSnapshot.zonesPriceMatrix.rows.map((r) => [
            r.areaName,
            r.aptFloor,
            r.aptFinishedFront,
            r.aptHalfFront,
            r.duplexFloor,
            r.duplexFinishedFront,
            r.duplexFinishedBack,
            r.duplexHalfFront,
            r.duplexHalfBack,
          ])
        );
        break;
      case 'withdrawal_detailed':
        if (activeDetailedMatrix) {
          downloadCsv(
            `topdeal_${detailedMatrixMode}_detailed_${stamp}.csv`,
            ['اسم السيلز', ...activeDetailedMatrix.categories, 'الإجمالي'],
            [
              ...activeDetailedMatrix.rows.map((r) => [r.salesName, ...r.values, r.total]),
              ['الإجمالي العام', ...activeDetailedMatrix.totals, activeDetailedMatrix.grandTotal],
            ]
          );
        }
        break;
    }

    onToast(`تم تصدير "${activeTileMeta.label}" من بيانات Admin Mother بنجاح`, 'success');
  };

  if (loading && !motherSnapshot) {
    return (
      <div className="space-y-4">
        <div className="h-24 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#1E293B] animate-pulse" />
        <div className="h-64 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#1E293B] animate-pulse" />
      </div>
    );
  }

  const topCompanyCatsChart = motherSnapshot
    ? [...motherSnapshot.companyUnitsMatrix.flat]
        .filter((c) => c.value > 0)
        .sort((a, b) => b.value - a.value)
        .slice(0, 10)
        .map((c) => ({
          name: c.label.length > 22 ? `${c.label.slice(0, 22)}…` : c.label,
          fullName: c.label,
          value: c.value,
        }))
    : [];

  return (
    <div className="space-y-6">
      {/* Executive Header matching Admin Master Mother Database */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#1E293B] p-5 flex flex-col xl:flex-row xl:items-center justify-between gap-4">
        <div>
          <p className="text-xs font-bold text-[#9c7d1d] dark:text-[#D4AF37] flex items-center gap-1.5 mb-1">
            <ShieldAlert className="w-3.5 h-3.5" />
            <span>
              Admin Only · مطابق 100% لشيت Admin Master Mother Database — Analysis Control
            </span>
          </p>
          <h1 className="text-2xl font-extrabold text-slate-900 dark:text-white tracking-tight">
            التحليلات الإدارية — Index Summary Table
          </h1>
          <div className="mt-1.5 flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
            <span className="inline-flex items-center gap-1 font-bold text-emerald-600 dark:text-emerald-400">
              <Database className="w-3.5 h-3.5" />
              <span>
                المصدر الحي:{' '}
                {motherSnapshot ? motherSnapshot.sourceName : 'جاري تحميل شيت Admin Mother...'}
              </span>
            </span>
            {motherSnapshot && (
              <>
                <span>·</span>
                <span className="font-mono-tabular">
                  {formatNumber(motherSnapshot.totalCompanyUnits)} وحدة حقيقية
                </span>
              </>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {/* عدد الكلي للوحدات */}
          {motherSnapshot && (
            <div className="inline-flex items-center gap-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0F172A] px-3 py-1.5">
              <span className="text-xs font-bold text-slate-500 dark:text-slate-400">
                العدد الكلي للوحدات:
              </span>
              <span className="font-mono-tabular text-sm font-extrabold text-[#9c7d1d] dark:text-[#D4AF37]">
                {formatNumber(motherSnapshot.totalCompanyUnits)}
              </span>
            </div>
          )}

          {/* اسم السيلز dropdown */}
          <div className="inline-flex items-center gap-2 rounded-lg border border-[#D4AF37]/40 bg-[#D4AF37]/10 px-3 py-1.5">
            <Filter className="w-4 h-4 text-[#9c7d1d] dark:text-[#D4AF37] shrink-0" />
            <label
              htmlFor="admin-analysis-sales-select"
              className="text-xs font-extrabold text-slate-700 dark:text-amber-100 whitespace-nowrap"
            >
              اسم السيلز:
            </label>
            <select
              id="admin-analysis-sales-select"
              value={selectedSales}
              onChange={(e) => setSelectedSales(e.target.value)}
              className="bg-white dark:bg-[#0F172A] border border-slate-300 dark:border-slate-700 rounded-md px-2.5 py-1 text-xs font-extrabold text-slate-900 dark:text-white focus:outline-none focus:border-[#D4AF37]"
            >
              <option value="ALL">كل السيلز ({availableSalesNames.length})</option>
              {availableSalesNames.map((name) => (
                <option key={name} value={name}>
                  {name}
                </option>
              ))}
            </select>
          </div>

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

          {/* 1-Click CSV Refresh from Admin Master Mother Database */}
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
        </div>
      </div>

      {/* 4 Real Executive KPI Cards */}
      {motherSnapshot && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#1E293B] p-4">
            <div className="text-xs font-semibold text-slate-500 dark:text-slate-400">
              إجمالي الوحدات في الشركة
            </div>
            <div className="text-2xl font-extrabold font-mono-tabular text-slate-900 dark:text-white mt-1">
              {formatNumber(motherSnapshot.totalCompanyUnits)}
            </div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
              موزعة على {motherSnapshot.companyUnitsMatrix.flat.length} تبويب ·{' '}
              {motherSnapshot.salesCounts.length} سيلز
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#1E293B] p-4">
            <div className="text-xs font-semibold text-slate-500 dark:text-slate-400">
              الدوبلكيت (وردي) · الأخطاء (أحمر)
            </div>
            <div className="text-2xl font-extrabold font-mono-tabular mt-1 flex items-center gap-2">
              <span className="px-2 py-0.5 rounded bg-[#FAD2E1] dark:bg-[#5E1E3C] text-[#880E4F] dark:text-pink-100">
                {formatCount(motherSnapshot.duplicatesMatrix.total)}
              </span>
              <span className="text-slate-400 text-base">/</span>
              <span className="px-2 py-0.5 rounded bg-[#FADBD8] dark:bg-[#5C1A1B] text-[#922B21] dark:text-red-100">
                {formatCount(motherSnapshot.dataErrorsMatrix.total)}
              </span>
            </div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-1.5">
              <span className="font-bold text-[#AD1457] dark:text-pink-300">
                {sheetDataset.tableAnalysis.totalDuplicateRows} صف وردي
              </span>
              {' · '}
              <span className="font-bold text-red-600 dark:text-red-400">
                {sheetDataset.tableAnalysis.totalErrorRows} صف أحمر
              </span>
              {' · '}
              {formatCount(motherSnapshot.floorReviewMatrix.total)} أدوار
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#1E293B] p-4">
            <div className="text-xs font-semibold text-slate-500 dark:text-slate-400">
              إنذارات السحب والمتابعة
            </div>
            <div className="text-2xl font-extrabold font-mono-tabular text-amber-600 dark:text-[#D4AF37] mt-1">
              {formatCount(motherSnapshot.withdrawalDetailedMatrix.grandTotal)}
            </div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
              {formatCount(motherSnapshot.withdrawalDetailedMatrix.grandTotal)} إنذار سحب ·{' '}
              {formatCount(motherSnapshot.followUpDetailedMatrix.grandTotal)} وحدة متابعة
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#1E293B] p-4">
            <div className="text-xs font-semibold text-slate-500 dark:text-slate-400">
              بدون صور · بروكر · شير
            </div>
            <div className="text-2xl font-extrabold font-mono-tabular text-sky-600 dark:text-sky-400 mt-1">
              {formatCount(motherSnapshot.missingPhotosMatrix.total)}
            </div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
              {formatCount(motherSnapshot.missingPhotosMatrix.total)} بدون صور ·{' '}
              {formatCount(motherSnapshot.brokersMatrix.total)} بروكر ·{' '}
              {motherSnapshot.sharedAndFlaggedRecords.length} داتا مشتركة
            </div>
          </div>
        </div>
      )}

      {/* Exact 5-Row Index Summary Table (Mirrors Google Sheets Index Summary Table 1-to-1) */}
      <section className="rounded-xl border-2 border-slate-300 dark:border-slate-700 bg-white dark:bg-[#1E293B] overflow-hidden shadow-sm">
        <div className="bg-[#0B5394] text-white px-5 py-3 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <FileSpreadsheet className="w-4 h-4 text-amber-300" />
            <h2 className="text-sm sm:text-base font-extrabold tracking-wide underline underline-offset-4">
              Index Summary Table
            </h2>
          </div>
          <span className="text-[11px] font-semibold text-sky-100 hidden sm:inline">
            اضغط على أي جدول من الـ 13 لعرض الأرقام الحقيقية من Admin Master Mother Database
          </span>
        </div>

        <div className="p-4 sm:p-5 space-y-3 bg-slate-50/70 dark:bg-[#0F172A]/60">
          {indexRows.map((row, rowIdx) => (
            <div
              key={rowIdx}
              className={`grid gap-3 ${
                row.length === 3
                  ? 'grid-cols-1 md:grid-cols-3'
                  : 'grid-cols-1 md:grid-cols-2 md:max-w-4xl md:mx-auto'
              }`}
            >
              {row.map((tile) => {
                const Icon = tile.icon;
                const isActive = activeTable === tile.id;
                const badgeClass =
                  tile.tone === 'pink'
                    ? 'bg-[#FAD2E1] dark:bg-[#7A274D] text-[#880E4F] dark:text-pink-100'
                    : tile.tone === 'red'
                      ? 'bg-[#FADBD8] dark:bg-red-900/90 text-[#922B21] dark:text-red-100'
                      : tile.tone === 'danger'
                        ? 'bg-rose-500/15 text-rose-700 dark:text-rose-300'
                        : tile.tone === 'warn'
                          ? 'bg-amber-500/15 text-amber-800 dark:text-amber-300'
                          : tile.tone === 'success'
                            ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                            : tile.tone === 'info'
                              ? 'bg-sky-500/15 text-sky-700 dark:text-sky-300'
                              : 'bg-[#D4AF37]/20 text-[#8a6c11] dark:text-[#D4AF37]';

                return (
                  <button
                    key={tile.id}
                    type="button"
                    onClick={() => {
                      setActiveTable(tile.id);
                      setActiveTabFilter('ALL');
                      setSearchQuery('');
                    }}
                    className={`group flex items-center justify-between gap-2 px-4 py-3 rounded-lg border-2 text-right transition-all cursor-pointer ${
                      isActive
                        ? 'bg-[#0B5394] border-[#D4AF37] text-white shadow-md'
                        : 'bg-[#CFE2F3]/80 dark:bg-[#1E293B] border-slate-300 dark:border-slate-700 text-[#0B5394] dark:text-sky-200 hover:border-[#D4AF37] hover:bg-[#CFE2F3] dark:hover:bg-slate-800'
                    }`}
                  >
                    <span className="flex items-center gap-2.5 min-w-0">
                      <Icon
                        className={`w-4 h-4 shrink-0 ${
                          isActive ? 'text-[#D4AF37]' : 'text-[#0B5394] dark:text-[#D4AF37]'
                        }`}
                      />
                      <span
                        className={`text-xs sm:text-sm font-extrabold truncate ${
                          isActive ? 'text-white' : 'underline decoration-1 underline-offset-2'
                        }`}
                      >
                        {tile.label}
                      </span>
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded font-mono-tabular text-[11px] font-extrabold shrink-0 ${
                        isActive ? 'bg-white/20 text-white' : badgeClass
                      }`}
                    >
                      {tile.count}
                    </span>
                  </button>
                );
              })}
            </div>
          ))}
        </div>
      </section>

      {/* Active Detailed Table Panel */}
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#1E293B] overflow-hidden">
        <div className="p-4 sm:p-5 border-b border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 className="text-base sm:text-lg font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
              <BarChart3 className="w-4 h-4 text-[#D4AF37]" />
              <span>{activeTileMeta.label}</span>
              <span className="px-2 py-0.5 rounded bg-[#D4AF37]/15 text-[#9c7d1d] dark:text-[#D4AF37] text-xs font-mono-tabular">
                {activeTileMeta.count}
              </span>
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {selectedSales === 'ALL'
                ? 'أرقام حقيقية مباشرة من شيت Admin Master Mother Database — Analysis Control'
                : `مفلتر حالياً حسب السيلز: ${selectedSales}`}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative flex-1 sm:flex-initial">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="بحث داخل الجدول..."
                className="w-full sm:w-56 pr-9 pl-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0F172A] text-slate-900 dark:text-white focus:outline-none focus:border-[#D4AF37]"
              />
            </div>

            <button
              type="button"
              onClick={handleExportActiveTable}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[#D4AF37] hover:bg-[#c5a02e] text-[#0F172A] text-xs font-extrabold transition-colors cursor-pointer whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              <span>تصدير CSV</span>
            </button>
          </div>
        </div>

        <div className="p-4 sm:p-5 space-y-5">
          {!motherSnapshot ? (
            <div className="p-10 text-center text-sm font-bold text-slate-500 dark:text-slate-400">
              جاري قراءة ملف Admin Master Mother Database...
            </div>
          ) : (
            <>
              {/* 1. إجمالي عدد الوحدات في الشركة (1,010 across 28 categories) */}
              {activeTable === 'company_totals' && (
                <div className="space-y-5">
                  {topCompanyCatsChart.length > 0 && (
                    <div className="h-64 rounded-xl border border-slate-200 dark:border-slate-800 p-4 bg-slate-50/50 dark:bg-[#0F172A]/60">
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart data={topCompanyCatsChart} margin={{ top: 8, right: 12, left: 4, bottom: 20 }}>
                          <CartesianGrid strokeDasharray="3 3" stroke="#334155" opacity={0.2} />
                          <XAxis dataKey="name" tick={{ fontSize: 10 }} angle={-12} textAnchor="end" height={45} />
                          <YAxis tick={{ fontSize: 11 }} />
                          <Tooltip
                            formatter={(val) => [`${val ?? 0} وحدة`, 'العدد']}
                            labelFormatter={(_, payload) =>
                              (payload?.[0]?.payload as { fullName?: string })?.fullName || ''
                            }
                          />
                          <Bar dataKey="value" fill="#D4AF37" radius={[4, 4, 0, 0]} />
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                  )}
                  <MatrixGridBlock
                    section={motherSnapshot.companyUnitsMatrix}
                    accent="gold"
                    searchQuery={searchQuery}
                  />
                </div>
              )}

              {/* 2. جدول الدوبلكيت (PINK — 4.5 across 28 categories + Clickable 2-Row Full Details) */}
              {activeTable === 'duplicates' && (
                <div className="space-y-5">
                  <MatrixGridBlock
                    section={motherSnapshot.duplicatesMatrix}
                    accent="pink"
                    searchQuery={searchQuery}
                    selectedTabFilter={activeTabFilter}
                    onCellClick={(label) => {
                      const targetTab = findSheetTabIdForMatrixLabel(label);
                      setActiveTabFilter((prev) => (prev === targetTab ? 'ALL' : targetTab));
                    }}
                  />
                  <div className="rounded-lg border border-pink-400/60 bg-[#FCE4EC]/75 dark:bg-[#4A1930]/55 p-4 text-xs text-slate-700 dark:text-pink-100">
                    <div className="font-extrabold text-[#880E4F] dark:text-pink-200 mb-1">
                      التبويبات التي تحتوي على دوبلكيت فعلي (وردي · التوتال {formatCount(sheetDataset.tableAnalysis.totalDuplicateScore)} = {sheetDataset.tableAnalysis.totalDuplicateRows} صف وردي) — اضغط على أي تبويب لتصفية صفوفه الوردية أو عرض الصفّين كاملين:
                    </div>
                    <div className="flex flex-wrap gap-2 mt-2">
                      {activeTabFilter !== 'ALL' && (
                        <button
                          type="button"
                          onClick={() => setActiveTabFilter('ALL')}
                          className="px-2.5 py-1 rounded-md border border-pink-500/60 bg-white dark:bg-[#0F172A] text-[#880E4F] dark:text-pink-200 font-extrabold cursor-pointer transition-colors"
                        >
                          عرض كل التبويبات ({sheetDataset.duplicateGroups.length})
                        </button>
                      )}
                      {motherSnapshot.duplicatesMatrix.flat
                        .filter((c) => c.value > 0)
                        .map((c) => {
                          const targetTab = findSheetTabIdForMatrixLabel(c.label);
                          const isSelected = activeTabFilter === targetTab;
                          const matchedGroup = sheetDataset.duplicateGroups.find((g) =>
                            g.sheetTabIds.includes(targetTab as Exclude<AdminSheetTabId, 'all_sheets'>)
                          );
                          return (
                            <button
                              key={c.label}
                              type="button"
                              onClick={() => {
                                setActiveTabFilter(targetTab);
                                if (matchedGroup) setActiveDuplicateGroup(matchedGroup);
                              }}
                              className={`px-2.5 py-1 rounded-md font-extrabold cursor-pointer transition-colors ${
                                isSelected
                                  ? 'bg-[#D81B60] text-white'
                                  : 'bg-[#FAD2E1] hover:bg-[#F7BDD3] dark:bg-[#7A274D] dark:hover:bg-[#8E2B59] text-[#880E4F] dark:text-pink-50'
                              }`}
                            >
                              {c.label}: {formatCount(c.value)} ({sheetDataset.duplicateCountByTab[targetTab] || 0} صف وردي)
                            </button>
                          );
                        })}
                    </div>
                  </div>

                  {/* Clickable Duplicate Pairs Table — Pink Highlight (Same Owner Phone + Different Sales) */}
                  <div className="rounded-xl border border-pink-400/60 bg-white dark:bg-[#0F172A] overflow-hidden">
                    <div className="px-4 py-3 bg-[#AD1457] text-white flex flex-wrap items-center justify-between gap-2 text-xs font-extrabold">
                      <span className="flex items-center gap-2">
                        <CopyCheck className="w-4 h-4" />
                        <span>
                          الدوبلكيت الفعلي (وردي · نفس رقم المالك مع سيلز مختلف · {filteredDuplicateGroups.length} مجموعات / {filteredDuplicateGroups.reduce((s, g) => s + g.rows.length, 0)} صف)
                          {activeTabFilter !== 'ALL' ? ` — ${getAdminSheetTabMeta(activeTabFilter).label}` : ''}
                        </span>
                      </span>
                      {activeTabFilter !== 'ALL' && (
                        <button
                          type="button"
                          onClick={() => setActiveTabFilter('ALL')}
                          className="px-2.5 py-0.5 rounded bg-white/20 hover:bg-white/30 text-white text-[11px] font-extrabold cursor-pointer"
                        >
                          عرض الكل
                        </button>
                      )}
                    </div>
                    {filteredDuplicateGroups.length === 0 ? (
                      <div className="p-8 text-center text-xs text-slate-500 dark:text-slate-400">
                        لا توجد حالات تكرار لنفس رقم المالك مع سيلز مختلف مطابقة للبحث الحالي.
                      </div>
                    ) : (
                      <div className="overflow-x-auto">
                        <table className="w-full text-right border-collapse text-xs">
                          <thead>
                            <tr className="bg-slate-900 text-white">
                              <th className="py-2.5 px-4 font-bold">الأكواد المكررة (صف 1 ⇄ صف 2)</th>
                              <th className="py-2.5 px-3 font-bold">نفس رقم المالك</th>
                              <th className="py-2.5 px-3 font-bold">السيلز المختلفين</th>
                              <th className="py-2.5 px-3 font-bold">التبويب</th>
                              <th className="py-2.5 px-3 font-bold">الاختلافات</th>
                              <th className="py-2.5 px-4 text-left font-bold">إجراء</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-pink-300/60 dark:divide-pink-900/60">
                            {filteredDuplicateGroups.map((grp) => (
                              <tr
                                key={grp.id}
                                onClick={() => setActiveDuplicateGroup(grp)}
                                className="bg-[#FAD2E1]/80 hover:bg-[#F7BDD3] dark:bg-[#5E1E3C]/75 dark:hover:bg-[#702448] cursor-pointer transition-colors"
                              >
                                <td className="py-3 px-4 font-mono-tabular font-extrabold text-[#7A103D] dark:text-pink-100 whitespace-nowrap">
                                  {grp.rows.map((r) => r.code).join(' ⇄ ')}
                                </td>
                                <td className="py-3 px-3 font-mono-tabular font-extrabold text-[#880E4F] dark:text-white whitespace-nowrap" dir="ltr">
                                  {grp.matchedValue}
                                </td>
                                <td className="py-3 px-3 font-extrabold text-[#5C082C] dark:text-pink-100">
                                  {grp.salesAgents.join(' ⇄ ')}
                                </td>
                                <td className="py-3 px-3 text-[#4A0D25] dark:text-pink-100/90 font-semibold">
                                  {grp.sheetTabLabels.join(' · ')}
                                </td>
                                <td className="py-3 px-3 font-mono-tabular text-[#880E4F] dark:text-amber-300 font-bold">
                                  {grp.diffFieldKeys.length} حقول مختلفة
                                </td>
                                <td className="py-3 px-4 text-left whitespace-nowrap">
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      setActiveDuplicateGroup(grp);
                                    }}
                                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-md bg-[#D81B60] hover:bg-[#B81450] text-white text-[11px] font-extrabold cursor-pointer"
                                  >
                                    <CopyCheck className="w-3.5 h-3.5" />
                                    <span>عرض الصفّين ({grp.rows.length})</span>
                                  </button>
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* 3. جدول الأخطاء في البيانات (RED — 4 + مراجعة الأدوار 22 + صفوف الأخطاء الحمراء) */}
              {activeTable === 'data_errors' && (
                <div className="space-y-5">
                  <MatrixGridBlock
                    section={motherSnapshot.dataErrorsMatrix}
                    accent="red"
                    searchQuery={searchQuery}
                    selectedTabFilter={activeTabFilter}
                    onCellClick={(label) => {
                      const targetTab = findSheetTabIdForMatrixLabel(label);
                      setActiveTabFilter((prev) => (prev === targetTab ? 'ALL' : targetTab));
                    }}
                  />

                  <div className="rounded-lg border border-red-400/70 bg-[#FADBD8]/75 dark:bg-[#5C1A1B]/55 p-4 text-xs text-[#641E16] dark:text-red-100">
                    <div className="font-extrabold text-[#922B21] dark:text-red-200 mb-1">
                      التبويبات التي تحتوي على أخطاء بيانات فعلية (أحمر · التوتال {sheetDataset.tableAnalysis.totalErrorRows} صف أحمر) — اضغط على أي تبويب لتصفية صفوفه الحمراء:
                    </div>
                    <div className="flex flex-wrap gap-2 mt-2">
                      {activeTabFilter !== 'ALL' && (
                        <button
                          type="button"
                          onClick={() => setActiveTabFilter('ALL')}
                          className="px-2.5 py-1 rounded-md border border-red-500/60 bg-white dark:bg-[#0F172A] text-[#922B21] dark:text-red-200 font-extrabold cursor-pointer transition-colors"
                        >
                          عرض كل الأخطاء ({sheetDataset.errorRows.length})
                        </button>
                      )}
                      {motherSnapshot.dataErrorsMatrix.flat
                        .filter((c) => c.value > 0)
                        .map((c) => {
                          const targetTab = findSheetTabIdForMatrixLabel(c.label);
                          const isSelected = activeTabFilter === targetTab;
                          return (
                            <button
                              key={c.label}
                              type="button"
                              onClick={() =>
                                setActiveTabFilter((prev) => (prev === targetTab ? 'ALL' : targetTab))
                              }
                              className={`px-2.5 py-1 rounded-md font-extrabold cursor-pointer transition-colors ${
                                isSelected
                                  ? 'bg-red-600 text-white'
                                  : 'bg-[#F5B7B1] hover:bg-[#F1948A] dark:bg-red-900/90 dark:hover:bg-red-800 text-[#7B241C] dark:text-red-50'
                              }`}
                            >
                              {c.label}: {formatCount(c.value)} ({sheetDataset.errorCountByTab[targetTab] || 0} صف أحمر)
                            </button>
                          );
                        })}
                    </div>
                  </div>

                  {/* All RED-Highlighted Error Rows from Live Sheet Table Analysis */}
                  <div className="rounded-xl border border-red-400/70 bg-white dark:bg-[#0F172A] overflow-hidden">
                    <div className="px-4 py-3 bg-red-700 text-white flex flex-wrap items-center justify-between gap-2 text-xs font-extrabold">
                      <span className="flex items-center gap-2">
                        <FileWarning className="w-4 h-4" />
                        <span>
                          صفوف أخطاء البيانات الفعلية المظلّلة بالأحمر ({filteredErrorRows.length} صف)
                          {activeTabFilter !== 'ALL' ? ` — ${getAdminSheetTabMeta(activeTabFilter).label}` : ''}
                        </span>
                      </span>
                      {activeTabFilter !== 'ALL' && (
                        <button
                          type="button"
                          onClick={() => setActiveTabFilter('ALL')}
                          className="px-2.5 py-0.5 rounded bg-white/20 hover:bg-white/30 text-white text-[11px] font-extrabold cursor-pointer"
                        >
                          عرض الكل
                        </button>
                      )}
                    </div>
                    {filteredErrorRows.length === 0 ? (
                      <div className="p-8 text-center text-xs text-slate-500 dark:text-slate-400">
                        لا توجد صفوف أخطاء بيانات مطابقة للفلتر الحالي.
                      </div>
                    ) : (
                      <div className="overflow-x-auto">
                        <table className="w-full text-right border-collapse text-xs">
                          <thead>
                            <tr className="bg-slate-900 text-white">
                              <th className="py-2.5 px-3 font-bold">الكود</th>
                              <th className="py-2.5 px-3 font-bold">تبويب الشيت</th>
                              <th className="py-2.5 px-3 font-bold">المكان والدور</th>
                              <th className="py-2.5 px-3 font-bold">المساحة والسعر</th>
                              <th className="py-2.5 px-3 font-bold">السيلز</th>
                              <th className="py-2.5 px-3 font-bold">المالك والهاتف</th>
                              <th className="py-2.5 px-3 font-bold">تفاصيل الخطأ (أحمر)</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-red-300/60 dark:divide-red-900/60">
                            {filteredErrorRows.map((errRow) => {
                              const errFields = new Set(errRow.errorFields);
                              return (
                                <tr
                                  key={errRow.rowKey}
                                  onClick={() => {
                                    if (errRow.sourceUnit) onSelectUnit(errRow.sourceUnit);
                                  }}
                                  className={`bg-[#FADBD8]/85 hover:bg-[#F5B7B1] dark:bg-[#5C1A1B]/75 dark:hover:bg-[#702022] transition-colors ${
                                    errRow.sourceUnit ? 'cursor-pointer' : ''
                                  }`}
                                >
                                  <td className="py-2.5 px-3 font-mono-tabular font-extrabold text-[#7B241C] dark:text-red-100 whitespace-nowrap">
                                    {errRow.code}
                                  </td>
                                  <td className="py-2.5 px-3 font-bold text-[#641E16] dark:text-red-100 whitespace-nowrap">
                                    {errRow.sheetTabLabel}
                                  </td>
                                  <td className="py-2.5 px-3 font-bold text-[#641E16] dark:text-red-50 whitespace-nowrap">
                                    <div>{errRow.location}</div>
                                    <div
                                      className={`text-[11px] ${
                                        errFields.has('floor')
                                          ? 'inline-block mt-0.5 px-1.5 py-0.5 rounded bg-red-600 text-white font-extrabold'
                                          : 'text-[#7B241C] dark:text-red-200'
                                      }`}
                                    >
                                      الدور: {errRow.floor}
                                    </div>
                                  </td>
                                  <td className="py-2.5 px-3 font-mono-tabular whitespace-nowrap">
                                    <div className="font-bold text-[#641E16] dark:text-red-50">
                                      {errRow.areaSqm > 0 ? `${errRow.areaSqm} م²` : '—'}
                                    </div>
                                    <div
                                      className={`text-[11px] ${
                                        errFields.has('priceEgp')
                                          ? 'inline-block mt-0.5 px-1.5 py-0.5 rounded bg-red-600 text-white font-extrabold'
                                          : 'text-[#7B241C] dark:text-red-200 font-bold'
                                      }`}
                                    >
                                      {errRow.priceEgp > 0 ? formatEgp(errRow.priceEgp) : '—'}
                                    </div>
                                  </td>
                                  <td className="py-2.5 px-3 font-bold text-[#7B241C] dark:text-red-100 whitespace-nowrap">
                                    {errRow.salesName}
                                  </td>
                                  <td className="py-2.5 px-3 whitespace-nowrap">
                                    <div
                                      className={`font-bold ${
                                        errFields.has('ownerName')
                                          ? 'inline-block px-1.5 py-0.5 rounded bg-red-600 text-white'
                                          : 'text-[#641E16] dark:text-red-50'
                                      }`}
                                    >
                                      {errRow.ownerName}
                                    </div>
                                    <div
                                      className={`font-mono-tabular text-[11px] font-bold mt-0.5 ${
                                        errFields.has('ownerPhone')
                                          ? 'inline-block px-1.5 py-0.5 rounded bg-red-600 text-white'
                                          : 'text-[#922B21] dark:text-red-200'
                                      }`}
                                      dir="ltr"
                                    >
                                      {errRow.ownerPhone}
                                    </div>
                                  </td>
                                  <td className="py-2.5 px-3">
                                    <div className="flex flex-wrap gap-1">
                                      {errRow.errors.map((e, i) => (
                                        <span
                                          key={i}
                                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-red-600 text-white text-[11px] font-extrabold"
                                        >
                                          {e}
                                        </span>
                                      ))}
                                    </div>
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>

                  <MatrixGridBlock
                    section={motherSnapshot.floorReviewMatrix}
                    accent="red"
                    searchQuery={searchQuery}
                  />
                </div>
              )}

              {/* 4. جدول البروكر (14) */}
              {activeTable === 'brokers' && (
                <MatrixGridBlock
                  section={motherSnapshot.brokersMatrix}
                  accent="info"
                  searchQuery={searchQuery}
                />
              )}

              {/* 5. جدول الوحدات المتباعة (0) */}
              {activeTable === 'sold_units' && (
                <MatrixGridBlock
                  section={motherSnapshot.soldUnitsMatrix}
                  accent="success"
                  searchQuery={searchQuery}
                />
              )}

              {/* 6. جدول الوحدات من غير صور (142) */}
              {activeTable === 'units_without_photos' && (
                <MatrixGridBlock
                  section={motherSnapshot.missingPhotosMatrix}
                  accent="warn"
                  searchQuery={searchQuery}
                />
              )}

              {/* 7. جدول الصور الناقصة لكل سيلز */}
              {activeTable === 'missing_photos_sales' && (
                <div className="space-y-5">
                  <div className="rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
                    <div className="bg-amber-700 text-white px-4 py-2.5 flex items-center justify-between text-xs font-extrabold">
                      <span>أكواد ليس لها صور حسب السيلز (جدول Analysis Control)</span>
                      <span className="font-mono-tabular">{filteredMissingPhotoCodes.length} كود</span>
                    </div>
                    <div className="overflow-x-auto">
                      <table className="w-full text-right border-collapse text-xs">
                        <thead>
                          <tr className="bg-slate-900 text-white">
                            <th className="py-2.5 px-4 font-bold">أكواد ليس لها صور</th>
                            <th className="py-2.5 px-4 font-bold">رقم التواصل</th>
                            <th className="py-2.5 px-4 font-bold">اسم السيلز</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                          {filteredMissingPhotoCodes.length === 0 ? (
                            <tr>
                              <td colSpan={3} className="py-8 text-center text-slate-500">
                                لا توجد أكواد ناقصة الصور للسيلز المختار.
                              </td>
                            </tr>
                          ) : (
                            filteredMissingPhotoCodes.map((row) => (
                              <tr key={row.code} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                                <td className="py-2.5 px-4 font-mono-tabular font-extrabold text-[#9c7d1d] dark:text-[#D4AF37]">
                                  {row.code}
                                </td>
                                <td className="py-2.5 px-4 font-mono-tabular font-bold" dir="ltr">
                                  {row.phone}
                                </td>
                                <td className="py-2.5 px-4 font-bold text-slate-900 dark:text-white">
                                  {row.salesName}
                                </td>
                              </tr>
                            ))
                          )}
                        </tbody>
                      </table>
                    </div>
                  </div>

                  <MatrixGridBlock
                    section={motherSnapshot.missingPhotosMatrix}
                    accent="warn"
                    searchQuery={searchQuery}
                  />
                </div>
              )}

              {/* 8. جدول تحليلي بعدد وحدات كل سيلز (23 سيلز حقيقي) */}
              {activeTable === 'units_per_sales' && (
                <div className="space-y-5">
                  <div className="h-72 rounded-xl border border-slate-200 dark:border-slate-800 p-4 bg-slate-50/50 dark:bg-[#0F172A]/60">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart
                        data={filteredSalesCounts.slice(0, 14)}
                        margin={{ top: 8, right: 12, left: 4, bottom: 20 }}
                      >
                        <CartesianGrid strokeDasharray="3 3" stroke="#334155" opacity={0.2} />
                        <XAxis dataKey="salesName" tick={{ fontSize: 10 }} angle={-15} textAnchor="end" height={45} />
                        <YAxis tick={{ fontSize: 11 }} />
                        <Tooltip />
                        <Bar dataKey="totalWithShare" name="الإجمالي بالشير" fill="#D4AF37" radius={[4, 4, 0, 0]} />
                        <Bar dataKey="activeUnits" name="عدد الداتا" fill="#0B5394" radius={[4, 4, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>

                  <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
                    <table className="w-full text-right border-collapse text-xs">
                      <thead>
                        <tr className="bg-slate-900 text-white">
                          <th className="py-3 px-4 font-bold">#</th>
                          <th className="py-3 px-4 font-bold">إسم السيلز</th>
                          <th className="py-3 px-4 text-center font-bold">عدد الداتا</th>
                          <th className="py-3 px-4 text-center font-bold">الإجمالي بالشير</th>
                          <th className="py-3 px-4 text-center font-bold">النسبة %</th>
                          <th className="py-3 px-4 text-center font-bold">إنذارات السحب</th>
                          <th className="py-3 px-4 text-center font-bold">المتابعة</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                        {filteredSalesCounts.map((row, idx) => (
                          <tr key={row.salesName} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                            <td className="py-2.5 px-4 font-mono-tabular text-slate-400">{idx + 1}</td>
                            <td className="py-2.5 px-4 font-extrabold text-slate-900 dark:text-white">
                              {row.salesName}
                            </td>
                            <td className="py-2.5 px-4 text-center font-mono-tabular font-bold text-slate-800 dark:text-slate-200">
                              {row.activeUnits}
                            </td>
                            <td className="py-2.5 px-4 text-center font-mono-tabular font-extrabold text-[#9c7d1d] dark:text-[#D4AF37]">
                              {row.totalWithShare}
                            </td>
                            <td className="py-2.5 px-4 text-center font-mono-tabular font-bold">
                              <div className="inline-flex items-center gap-2">
                                <div className="w-16 h-1.5 rounded-full bg-slate-200 dark:bg-slate-700 overflow-hidden hidden sm:block">
                                  <div
                                    className="h-full bg-[#D4AF37]"
                                    style={{ width: `${Math.min(100, row.sharePct * 3)}%` }}
                                  />
                                </div>
                                <span>{row.sharePct.toFixed(2)}%</span>
                              </div>
                            </td>
                            <td className="py-2.5 px-4 text-center font-mono-tabular font-bold text-rose-600 dark:text-rose-400">
                              {row.withdrawalWarnings}
                            </td>
                            <td className="py-2.5 px-4 text-center font-mono-tabular font-bold text-amber-600 dark:text-amber-400">
                              {row.followUps}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                      <tfoot className="bg-slate-100 dark:bg-[#0F172A] font-extrabold border-t-2 border-slate-300 dark:border-slate-700">
                        <tr>
                          <td className="py-2.5 px-4" colSpan={2}>
                            الإجمالي ({filteredSalesCounts.length} سيلز)
                          </td>
                          <td className="py-2.5 px-4 text-center font-mono-tabular">
                            {filteredSalesCounts.reduce((s, r) => s + r.activeUnits, 0)}
                          </td>
                          <td className="py-2.5 px-4 text-center font-mono-tabular text-[#9c7d1d] dark:text-[#D4AF37]">
                            {filteredSalesCounts.reduce((s, r) => s + r.totalWithShare, 0)}
                          </td>
                          <td className="py-2.5 px-4 text-center font-mono-tabular">100%</td>
                          <td className="py-2.5 px-4 text-center font-mono-tabular text-rose-600 dark:text-rose-400">
                            {filteredSalesCounts.reduce((s, r) => s + r.withdrawalWarnings, 0)}
                          </td>
                          <td className="py-2.5 px-4 text-center font-mono-tabular text-amber-600 dark:text-amber-400">
                            {filteredSalesCounts.reduce((s, r) => s + r.followUps, 0)}
                          </td>
                        </tr>
                      </tfoot>
                    </table>
                  </div>
                </div>
              )}

              {/* 9. جدول الداتا المشتركة (24 سجل حقيقي بروابط Drive وقرارات الشير) */}
              {activeTable === 'shared_data' && (
                <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
                  <table className="w-full text-right border-collapse text-xs">
                    <thead>
                      <tr className="bg-slate-900 text-white">
                        <th className="py-3 px-3 font-bold">الكود</th>
                        <th className="py-3 px-3 font-bold">المكان والمواصفات</th>
                        <th className="py-3 px-3 font-bold">السعر / المتر</th>
                        <th className="py-3 px-3 font-bold">المالك والهاتف</th>
                        <th className="py-3 px-3 font-bold">الصور</th>
                        <th className="py-3 px-3 font-bold">السيلز والحالة</th>
                        <th className="py-3 px-3 font-bold">التصرف والسبب</th>
                        <th className="py-3 px-3 font-bold">Comment (قرار الإدارة)</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                      {filteredSharedRecords.map((rec, idx) => (
                        <tr
                          key={`${rec.code}-${idx}`}
                          className={`hover:bg-slate-50 dark:hover:bg-slate-800/40 ${
                            rec.reason.includes('خطا') ? 'bg-rose-500/[0.04]' : ''
                          }`}
                        >
                          <td className="py-3 px-3 align-top whitespace-nowrap">
                            <div className="font-mono-tabular font-extrabold text-[#9c7d1d] dark:text-[#D4AF37]">
                              {rec.code}
                            </div>
                            {rec.alert && (
                              <span className="mt-1 inline-block px-1.5 py-0.5 rounded bg-rose-500/15 text-rose-600 dark:text-rose-400 text-[10px] font-extrabold">
                                {rec.alert}
                              </span>
                            )}
                          </td>
                          <td className="py-3 px-3 align-top">
                            <div className="font-bold text-slate-900 dark:text-white">{rec.location}</div>
                            <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                              الدور: {rec.floor || '—'} · {rec.areaSqm > 0 ? `${rec.areaSqm} م²` : '—'} ·{' '}
                              {rec.rooms || '—'} غ / {rec.baths || '—'} ح
                            </div>
                          </td>
                          <td className="py-3 px-3 align-top whitespace-nowrap">
                            <div className="font-mono-tabular font-bold text-slate-900 dark:text-white">
                              {rec.priceEgp > 0 ? formatEgp(rec.priceEgp) : '—'}
                            </div>
                            <div className="font-mono-tabular text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                              {rec.pricePerSqm > 0 ? `${formatNumber(rec.pricePerSqm)} ج.م/م²` : '—'}
                            </div>
                          </td>
                          <td className="py-3 px-3 align-top whitespace-nowrap">
                            <div className="font-bold text-slate-900 dark:text-white">{rec.ownerName}</div>
                            <div className="font-mono-tabular text-[11px] text-slate-500 dark:text-slate-400 mt-0.5" dir="ltr">
                              {rec.ownerPhone}
                            </div>
                          </td>
                          <td className="py-3 px-3 align-top whitespace-nowrap">
                            {rec.photosUrl.startsWith('http') ? (
                              <a
                                href={rec.photosUrl}
                                target="_blank"
                                rel="noreferrer"
                                className="inline-flex items-center gap-1 px-2 py-1 rounded bg-sky-500/15 text-sky-700 dark:text-sky-300 font-bold hover:underline"
                              >
                                <FolderOpen className="w-3 h-3" />
                                <span>Drive</span>
                                <ExternalLink className="w-3 h-3" />
                              </a>
                            ) : (
                              <span className="text-[11px] text-amber-600 dark:text-amber-400 font-semibold">
                                {rec.photosUrl || 'بدون صور'}
                              </span>
                            )}
                          </td>
                          <td className="py-3 px-3 align-top whitespace-nowrap">
                            <div className="font-bold text-slate-800 dark:text-slate-200">
                              {rec.salesName}
                            </div>
                            <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                              {rec.status} {rec.lastUpdate ? `· ${rec.lastUpdate}` : ''}
                            </div>
                          </td>
                          <td className="py-3 px-3 align-top min-w-[160px]">
                            <span
                              className={`inline-block px-2 py-0.5 rounded text-[10px] font-extrabold ${
                                rec.reason.includes('خطا')
                                  ? 'bg-rose-500/15 text-rose-600 dark:text-rose-400'
                                  : 'bg-sky-500/15 text-sky-700 dark:text-sky-300'
                              }`}
                            >
                              {rec.reason}
                            </span>
                            {rec.action && (
                              <div className="text-[11px] font-bold text-slate-800 dark:text-slate-200 mt-1">
                                {rec.action}
                              </div>
                            )}
                          </td>
                          <td className="py-3 px-3 align-top max-w-xs text-[11px] text-slate-600 dark:text-slate-300 leading-relaxed">
                            {rec.comment || '—'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              {/* 10. جدول تحليل سعر المتر لأحياء */}
              {activeTable === 'price_sqm_districts' && (
                <PriceSqmMatrixView
                  matrix={motherSnapshot.districtsPriceMatrix}
                  searchQuery={searchQuery}
                />
              )}

              {/* 11. جدول تحليل سعر المتر لمناطق + الكمبوندات/الفيلات/العمارات/الأراضي */}
              {activeTable === 'price_sqm_zones' && (
                <div className="space-y-6">
                  <PriceSqmMatrixView
                    matrix={motherSnapshot.zonesPriceMatrix}
                    searchQuery={searchQuery}
                  />

                  {motherSnapshot.otherCategoriesPriceTables.map((tbl) => (
                    <div
                      key={tbl.title}
                      className="rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden bg-white dark:bg-[#0F172A]"
                    >
                      <div className="bg-slate-800 text-white px-4 py-2.5 text-xs font-extrabold">
                        {tbl.title}
                      </div>
                      <div className="overflow-x-auto">
                        <table className="w-full text-right border-collapse text-xs">
                          <thead>
                            <tr className="bg-slate-900 text-white">
                              <th className="py-2.5 px-3 font-bold">الدور / الفئة</th>
                              {tbl.headers.map((h) => (
                                <th key={h} className="py-2.5 px-3 text-center font-bold">
                                  {h}
                                </th>
                              ))}
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                            {tbl.rows.map((r) => (
                              <tr key={r.floor} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                                <td className="py-2 px-3 font-bold text-slate-900 dark:text-white">
                                  {r.floor}
                                </td>
                                {r.values.map((v, i) => (
                                  <td
                                    key={i}
                                    className="py-2 px-3 text-center font-mono-tabular font-bold text-[#9c7d1d] dark:text-[#D4AF37]"
                                  >
                                    {formatPriceCell(v)}
                                  </td>
                                ))}
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {/* 12. جدول إنذارات السحب والمتابعة (ملخص لكل سيلز) */}
              {activeTable === 'withdrawal_summary' && (
                <div className="space-y-5">
                  <div className="h-64 rounded-xl border border-slate-200 dark:border-slate-800 p-4 bg-slate-50/50 dark:bg-[#0F172A]/60">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart
                        data={filteredSalesCounts.filter((s) => s.withdrawalWarnings > 0 || s.followUps > 0)}
                        margin={{ top: 8, right: 12, left: 4, bottom: 20 }}
                      >
                        <CartesianGrid strokeDasharray="3 3" stroke="#334155" opacity={0.2} />
                        <XAxis dataKey="salesName" tick={{ fontSize: 10 }} angle={-15} textAnchor="end" height={45} />
                        <YAxis tick={{ fontSize: 11 }} />
                        <Tooltip />
                        <Bar dataKey="withdrawalWarnings" name="إنذار سحب" fill="#E11D48" radius={[4, 4, 0, 0]} />
                        <Bar dataKey="followUps" name="متابعة" fill="#D4AF37" radius={[4, 4, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>

                  <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
                    <table className="w-full text-right border-collapse text-xs">
                      <thead>
                        <tr className="bg-slate-900 text-white">
                          <th className="py-3 px-4 font-bold">إسم السيلز</th>
                          <th className="py-3 px-4 text-center font-bold">إجمالي إنذارات السحب</th>
                          <th className="py-3 px-4 text-center font-bold">إجمالي المتابعة</th>
                          <th className="py-3 px-4 text-center font-bold">المجموع</th>
                          <th className="py-3 px-4 text-center font-bold">إجمالي وحدات السيلز</th>
                          <th className="py-3 px-4 text-left font-bold">التفاصيل</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                        {filteredSalesCounts.map((s) => (
                          <tr key={s.salesName} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                            <td className="py-2.5 px-4 font-extrabold text-slate-900 dark:text-white">
                              {s.salesName}
                            </td>
                            <td className="py-2.5 px-4 text-center font-mono-tabular font-extrabold text-rose-600 dark:text-rose-400">
                              {s.withdrawalWarnings}
                            </td>
                            <td className="py-2.5 px-4 text-center font-mono-tabular font-extrabold text-amber-600 dark:text-[#D4AF37]">
                              {s.followUps}
                            </td>
                            <td className="py-2.5 px-4 text-center font-mono-tabular font-extrabold">
                              {s.withdrawalWarnings + s.followUps}
                            </td>
                            <td className="py-2.5 px-4 text-center font-mono-tabular text-slate-500">
                              {s.totalWithShare}
                            </td>
                            <td className="py-2.5 px-4 text-left">
                              <button
                                type="button"
                                onClick={() => {
                                  setSelectedSales(s.salesName);
                                  setActiveTable('withdrawal_detailed');
                                }}
                                className="text-xs font-extrabold text-[#9c7d1d] dark:text-[#D4AF37] hover:underline cursor-pointer"
                              >
                                عرض التفصيلي
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {/* 13. جدول إنذارات السحب والمتابعة التفصيلي (23 سيلز × 13 فئة) */}
              {activeTable === 'withdrawal_detailed' && activeDetailedMatrix && (
                <div className="space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="inline-flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800">
                      <button
                        type="button"
                        onClick={() => setDetailedMatrixMode('withdrawal')}
                        className={`px-3 py-1.5 rounded-md text-xs font-extrabold cursor-pointer transition-colors ${
                          detailedMatrixMode === 'withdrawal'
                            ? 'bg-rose-600 text-white'
                            : 'text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        تقرير إنذار السحب تفصيلي ({motherSnapshot.withdrawalDetailedMatrix.grandTotal})
                      </button>
                      <button
                        type="button"
                        onClick={() => setDetailedMatrixMode('followup')}
                        className={`px-3 py-1.5 rounded-md text-xs font-extrabold cursor-pointer transition-colors ${
                          detailedMatrixMode === 'followup'
                            ? 'bg-[#D4AF37] text-[#0F172A]'
                            : 'text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        تقرير المتابعة تفصيلي ({motherSnapshot.followUpDetailedMatrix.grandTotal})
                      </button>
                    </div>
                  </div>

                  <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
                    <table className="w-full text-right border-collapse text-xs">
                      <thead>
                        <tr className="bg-slate-900 text-white">
                          <th className="py-3 px-3 font-bold sticky right-0 bg-slate-900">
                            اسم السيلز
                          </th>
                          {activeDetailedMatrix.categories.map((cat) => (
                            <th
                              key={cat}
                              className="py-2.5 px-2.5 text-center font-bold min-w-[96px] text-[11px]"
                            >
                              {cat}
                            </th>
                          ))}
                          <th className="py-3 px-3 text-center font-extrabold bg-[#0B5394]">
                            الإجمالي
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                        {activeDetailedMatrix.rows.map((row) => (
                          <tr key={row.salesName} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                            <td className="py-2.5 px-3 font-extrabold text-slate-900 dark:text-white whitespace-nowrap sticky right-0 bg-white dark:bg-[#1E293B]">
                              {row.salesName}
                            </td>
                            {row.values.map((val, idx) => (
                              <td
                                key={idx}
                                className={`py-2.5 px-2.5 text-center font-mono-tabular ${
                                  val > 0
                                    ? detailedMatrixMode === 'withdrawal'
                                      ? 'font-extrabold text-rose-600 dark:text-rose-400 bg-rose-500/10'
                                      : 'font-extrabold text-amber-700 dark:text-[#D4AF37] bg-amber-500/10'
                                    : 'text-slate-400 dark:text-slate-600'
                                }`}
                              >
                                {val}
                              </td>
                            ))}
                            <td className="py-2.5 px-3 text-center font-mono-tabular font-extrabold bg-slate-100 dark:bg-[#0F172A] text-slate-900 dark:text-white">
                              {row.total}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                      <tfoot className="bg-slate-900 text-white font-mono-tabular font-extrabold">
                        <tr>
                          <td className="py-3 px-3 sticky right-0 bg-slate-900">الإجمالي العام</td>
                          {activeDetailedMatrix.totals.map((t, idx) => (
                            <td key={idx} className="py-3 px-2.5 text-center">
                              {t}
                            </td>
                          ))}
                          <td className="py-3 px-3 text-center bg-[#D4AF37] text-[#0F172A]">
                            {activeDetailedMatrix.grandTotal}
                          </td>
                        </tr>
                      </tfoot>
                    </table>
                  </div>
                </div>
              )}
            </>
          )}
        </div>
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
