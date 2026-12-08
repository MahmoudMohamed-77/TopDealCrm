import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  ChevronLeft,
  ChevronRight,
  CopyCheck,
  Download,
  ExternalLink,
  Eye,
  FileSpreadsheet,
  Filter,
  FolderOpen,
  List,
  RefreshCw,
  Search,
} from 'lucide-react';
import type { PropertyUnit } from '../types';
import type { AdminMotherSnapshot } from '../utils/adminMotherCsvParser';
import {
  ADMIN_SHEET_TABS,
  buildAdminSheetDataset,
  getAdminSheetTabMeta,
  SHEET_FIELD_DEFINITIONS,
  type AdminSheetRow,
  type AdminSheetTabId,
  type DuplicatePairGroup,
} from '../utils/adminSheetData';
import { formatEgp } from '../utils/format';
import { matchesAnyField, matchesSalesAgent } from '../utils/searchNormalize';
import { DuplicateComparisonModal } from './DuplicateComparisonModal';

interface AdminSheetTabProps {
  units: PropertyUnit[];
  driveSyncedUnits?: PropertyUnit[] | null;
  motherSnapshot: AdminMotherSnapshot | null;
  syncingDrive?: boolean;
  onRefreshDrive?: () => void;
  onSelectUnit: (unit: PropertyUnit) => void;
  onToast: (message: string, tone?: 'success' | 'info' | 'error') => void;
}

type SheetRowFilter = 'all' | 'duplicates' | 'errors' | 'available';

const ROWS_PER_PAGE = 60;

function formatGridCell(row: AdminSheetRow, key: keyof AdminSheetRow): string {
  const val = row[key];
  if (key === 'priceEgp') {
    const n = Number(val || 0);
    return n > 0 ? formatEgp(n) : '—';
  }
  if (key === 'pricePerSqm') {
    const n = Number(val || 0);
    return n > 0 ? Math.round(n).toLocaleString('en-US') : '—';
  }
  if (key === 'areaSqm') {
    const n = Number(val || 0);
    return n > 0 ? `${n}` : '—';
  }
  const s = String(val ?? '').trim();
  return s || '—';
}

function downloadSheetCsv(tabLabel: string, rows: AdminSheetRow[]) {
  const escape = (cell: string | number) => {
    const s = String(cell ?? '');
    if (s.includes(',') || s.includes('"') || s.includes('\n')) {
      return `"${s.replace(/"/g, '""')}"`;
    }
    return s;
  };
  const headers = ['Row', 'التبويب', ...SHEET_FIELD_DEFINITIONS.map((f) => f.label)];
  const body = rows.map((r) => [
    r.sheetRowNumber,
    r.sheetTabLabel,
    ...SHEET_FIELD_DEFINITIONS.map((f) => String(r[f.key] ?? '')),
  ]);
  const csv = [headers.map(escape).join(','), ...body.map((r) => r.map(escape).join(','))].join(
    '\n'
  );
  const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `topdeal_sheet_${tabLabel.replace(/\s+/g, '_')}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

export function AdminSheetTab({
  units,
  driveSyncedUnits,
  motherSnapshot,
  syncingDrive,
  onRefreshDrive,
  onSelectUnit,
  onToast,
}: AdminSheetTabProps) {
  const [activeSheetId, setActiveSheetId] = useState<AdminSheetTabId>('manateq_finished_front');
  const [sheetsMenuOpen, setSheetsMenuOpen] = useState(true);
  const [analysisPanelOpen, setAnalysisPanelOpen] = useState(false);
  const [rowFilter, setRowFilter] = useState<SheetRowFilter>('all');
  const [salesFilter, setSalesFilter] = useState<string>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [page, setPage] = useState(1);
  const [selectedCell, setSelectedCell] = useState<{
    rowKey: string;
    colLetter: string;
    rowNum: number;
    label: string;
    value: string;
  } | null>(null);
  const [activeDuplicateGroup, setActiveDuplicateGroup] = useState<DuplicatePairGroup | null>(
    null
  );

  const dataset = useMemo(
    () =>
      buildAdminSheetDataset({
        units,
        driveSyncedUnits,
        motherSnapshot,
      }),
    [units, driveSyncedUnits, motherSnapshot]
  );

  const activeTabMeta = getAdminSheetTabMeta(activeSheetId);

  const sheetRows = useMemo(() => {
    const base = dataset.rowsByTab[activeSheetId] || [];

    return base.filter((row) => {
      if (rowFilter === 'duplicates' && !dataset.duplicateGroupByRowKey.has(row.rowKey)) {
        return false;
      }
      if (rowFilter === 'errors' && row.errors.length === 0) {
        return false;
      }
      if (rowFilter === 'available' && row.status !== 'متاح') {
        return false;
      }
      if (salesFilter !== 'ALL' && !matchesSalesAgent(row.salesName, salesFilter)) {
        return false;
      }
      return matchesAnyField(
        [
          row.code,
          row.location,
          row.ownerName,
          row.ownerPhone,
          row.salesName,
          row.floor,
          row.unitType,
          row.finishing,
          row.orientation,
          row.sheetTabLabel,
          row.notes,
          row.comment,
          row.action,
        ],
        searchQuery
      );
    });
  }, [dataset, activeSheetId, rowFilter, salesFilter, searchQuery]);

  const hasActiveFilters =
    rowFilter !== 'all' || salesFilter !== 'ALL' || searchQuery.trim() !== '';

  const resetAllFilters = () => {
    setRowFilter('all');
    setSalesFilter('ALL');
    setSearchQuery('');
    setPage(1);
    setSelectedCell(null);
  };

  const totalPages = Math.max(1, Math.ceil(sheetRows.length / ROWS_PER_PAGE));
  const safePage = Math.min(page, totalPages);
  const pagedRows = useMemo(() => {
    const start = (safePage - 1) * ROWS_PER_PAGE;
    return sheetRows.slice(start, start + ROWS_PER_PAGE);
  }, [sheetRows, safePage]);

  const activeTabDuplicates = useMemo(() => {
    if (activeSheetId === 'all_sheets') return dataset.duplicateGroups;
    return dataset.duplicateGroups.filter((g) => g.sheetTabIds.includes(activeSheetId));
  }, [dataset.duplicateGroups, activeSheetId]);

  const activeTabErrors = useMemo(() => {
    const base = dataset.rowsByTab[activeSheetId] || [];
    return base.filter((r) => r.errors.length > 0);
  }, [dataset.rowsByTab, activeSheetId]);

  const activeTabAnalysis = dataset.tableAnalysis.byTabMap[activeSheetId];

  const switchSheet = (id: AdminSheetTabId) => {
    setActiveSheetId(id);
    setSearchQuery('');
    setPage(1);
    setSelectedCell(null);
  };

  return (
    <div className="space-y-4">
      {/* Clean Page Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-extrabold text-slate-900 dark:text-white tracking-tight flex items-center gap-2">
            <FileSpreadsheet className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0" />
            <span>شيت الداتا الأم</span>
            <span className="text-xs font-mono-tabular font-semibold text-slate-400 dark:text-slate-500">
              ({dataset.rows.length.toLocaleString('en-US')} صف)
            </span>
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* PINK Duplicates Counter from Table Analysis */}
          <button
            type="button"
            onClick={() => {
              setActiveSheetId('all_sheets');
              setRowFilter('duplicates');
              setSearchQuery('');
              setPage(1);
            }}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-bold cursor-pointer whitespace-nowrap transition-colors ${
              rowFilter === 'duplicates'
                ? 'border-[#D81B60] bg-[#D81B60] text-white'
                : 'border-pink-200 dark:border-pink-900/60 bg-white dark:bg-[#111827] hover:bg-[#FCE4EC] dark:hover:bg-[#5E1E3C]/50 text-[#9C1450] dark:text-pink-300'
            }`}
          >
            <span className="w-2 h-2 rounded-full bg-[#D81B60] shrink-0" aria-hidden="true" />
            <span>
              الدوبلكيت: {dataset.tableAnalysis.totalDuplicateScore} ({dataset.tableAnalysis.totalDuplicateRows} صف)
            </span>
          </button>

          {/* RED Errors Counter from Table Analysis */}
          <button
            type="button"
            onClick={() => {
              setActiveSheetId('all_sheets');
              setRowFilter('errors');
              setSearchQuery('');
              setPage(1);
            }}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-bold cursor-pointer whitespace-nowrap transition-colors ${
              rowFilter === 'errors'
                ? 'border-red-600 bg-red-600 text-white'
                : 'border-red-200 dark:border-red-900/60 bg-white dark:bg-[#111827] hover:bg-[#FADBD8]/60 dark:hover:bg-red-950/50 text-red-700 dark:text-red-300'
            }`}
          >
            <span className="w-2 h-2 rounded-full bg-red-600 shrink-0" aria-hidden="true" />
            <span>الأخطاء: {dataset.tableAnalysis.totalErrorRows} صف</span>
          </button>

          <button
            type="button"
            onClick={() => setAnalysisPanelOpen((v) => !v)}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-bold cursor-pointer whitespace-nowrap transition-colors ${
              analysisPanelOpen
                ? 'border-slate-900 dark:border-[#D4AF37] bg-slate-900 dark:bg-[#D4AF37] text-white dark:text-[#0F172A]'
                : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-[#111827] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
            }`}
          >
            <BarChart3 className="w-3.5 h-3.5" />
            <span>تحليل الجدول</span>
          </button>

          {onRefreshDrive && (
            <button
              type="button"
              disabled={syncingDrive}
              onClick={onRefreshDrive}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#111827] hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-bold cursor-pointer whitespace-nowrap disabled:opacity-60"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${syncingDrive ? 'animate-spin' : ''}`} />
              <span>{syncingDrive ? 'جاري التحديث...' : 'تحديث Drive'}</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              downloadSheetCsv(activeTabMeta.shortLabel, sheetRows);
              onToast(`تم تصدير تبويب "${activeTabMeta.label}" (${sheetRows.length} صف)`, 'success');
            }}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#D4AF37] hover:bg-[#c5a02e] text-[#0F172A] text-xs font-extrabold cursor-pointer whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            <span>تصدير CSV</span>
          </button>
        </div>
      </div>

      {/* Collapsible Live Table Analysis Summary Panel */}
      {analysisPanelOpen && (
        <section className="rounded-xl border border-slate-200/80 dark:border-slate-800/80 bg-white dark:bg-[#111827] overflow-hidden">
          <div className="px-4 py-2.5 bg-slate-50 dark:bg-slate-900/60 border-b border-slate-200/80 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-2 font-extrabold text-slate-800 dark:text-slate-100">
              <BarChart3 className="w-4 h-4 text-[#D4AF37]" />
              <span>تحليل الجدول — الدوبلكيت والأخطاء لكل شيت</span>
            </div>
            <div className="flex flex-wrap items-center gap-3 text-[11px] font-bold">
              <span className="inline-flex items-center gap-1.5 text-[#880E4F] dark:text-pink-300">
                <span className="w-2.5 h-2.5 rounded-sm bg-[#FAD2E1] border border-pink-400 inline-block" />
                <span>دوبلكيت (وردي):</span>
                <strong className="font-mono-tabular">
                  {dataset.tableAnalysis.totalDuplicateScore} ({dataset.tableAnalysis.totalDuplicateRows} صف)
                </strong>
              </span>
              <span className="inline-flex items-center gap-1.5 text-red-700 dark:text-red-300">
                <span className="w-2.5 h-2.5 rounded-sm bg-[#FADBD8] border border-red-400 inline-block" />
                <span>أخطاء (أحمر):</span>
                <strong className="font-mono-tabular">
                  {dataset.tableAnalysis.totalErrorRows} صف
                </strong>
              </span>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-right border-collapse text-xs">
              <thead>
                <tr className="bg-slate-100 dark:bg-[#0F172A] border-b border-slate-200 dark:border-slate-800 text-[11px] font-extrabold text-slate-600 dark:text-slate-300">
                  <th className="py-2 px-3">تبويب الشيت</th>
                  <th className="py-2 px-3 text-center">إجمالي الصفوف</th>
                  <th className="py-2 px-3 text-center bg-[#FCE4EC]/70 dark:bg-[#4A1930]/60 text-[#880E4F] dark:text-pink-200">
                    الدوبلكيت (وردي)
                  </th>
                  <th className="py-2 px-3 text-center bg-[#FADBD8]/70 dark:bg-[#5C1A1B]/60 text-[#922B21] dark:text-red-200">
                    الأخطاء (أحمر)
                  </th>
                  <th className="py-2 px-3 text-center">صفوف سليمة</th>
                  <th className="py-2 px-3 text-left">عرض سريع</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {dataset.tableAnalysis.byTab
                  .filter((r) => r.tabId !== 'all_sheets' && (r.duplicateRows > 0 || r.errorRows > 0 || r.tabId === activeSheetId))
                  .map((row) => {
                    const isCurrent = row.tabId === activeSheetId;
                    return (
                      <tr
                        key={row.tabId}
                        className={
                          isCurrent
                            ? 'bg-sky-50/70 dark:bg-sky-950/25 font-bold'
                            : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
                        }
                      >
                        <td className="py-2 px-3 whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => {
                              switchSheet(row.tabId);
                              setRowFilter('all');
                            }}
                            className="inline-flex items-center gap-2 font-extrabold text-slate-800 dark:text-slate-100 hover:text-[#D4AF37] cursor-pointer"
                          >
                            <span
                              className="w-2.5 h-2.5 rounded-full shrink-0 border border-black/15"
                              style={{ backgroundColor: row.dotColor }}
                            />
                            <span>{row.label}</span>
                          </button>
                        </td>
                        <td className="py-2 px-3 text-center font-mono-tabular font-bold text-slate-700 dark:text-slate-300">
                          {row.totalRows}
                        </td>
                        <td className="py-2 px-3 text-center font-mono-tabular bg-[#FCE4EC]/35 dark:bg-[#4A1930]/30">
                          {row.duplicateRows > 0 ? (
                            <button
                              type="button"
                              onClick={() => {
                                switchSheet(row.tabId);
                                setRowFilter('duplicates');
                              }}
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#D81B60] hover:bg-[#B81450] text-white text-[11px] font-extrabold cursor-pointer"
                            >
                              <span>{row.duplicateScore}</span>
                              <span className="opacity-85">({row.duplicateRows} صف)</span>
                            </button>
                          ) : (
                            <span className="text-slate-400">0</span>
                          )}
                        </td>
                        <td className="py-2 px-3 text-center font-mono-tabular bg-[#FADBD8]/35 dark:bg-[#5C1A1B]/30">
                          {row.errorRows > 0 ? (
                            <button
                              type="button"
                              onClick={() => {
                                switchSheet(row.tabId);
                                setRowFilter('errors');
                              }}
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-red-600 hover:bg-red-700 text-white text-[11px] font-extrabold cursor-pointer"
                            >
                              <span>{row.errorRows} خطأ</span>
                            </button>
                          ) : (
                            <span className="text-slate-400">0</span>
                          )}
                        </td>
                        <td className="py-2 px-3 text-center font-mono-tabular text-emerald-700 dark:text-emerald-400 font-bold">
                          {row.cleanRows}
                        </td>
                        <td className="py-2 px-3 text-left whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => {
                              switchSheet(row.tabId);
                              setRowFilter('all');
                            }}
                            className="text-[11px] font-extrabold text-sky-700 dark:text-sky-300 hover:underline cursor-pointer"
                          >
                            فتح الشيت
                          </button>
                        </td>
                      </tr>
                    );
                  })}
              </tbody>
              <tfoot>
                <tr className="bg-slate-100 dark:bg-[#0F172A] border-t-2 border-slate-300 dark:border-slate-700 font-extrabold text-xs">
                  <td className="py-2 px-3 text-slate-900 dark:text-white">
                    إجمالي جميع الشيتات (Table Analysis Total)
                  </td>
                  <td className="py-2 px-3 text-center font-mono-tabular text-slate-900 dark:text-white">
                    {dataset.tableAnalysis.totalRows.toLocaleString('en-US')}
                  </td>
                  <td className="py-2 px-3 text-center font-mono-tabular bg-[#FAD2E1]/80 dark:bg-[#5E1E3C]/70 text-[#7A103D] dark:text-pink-100">
                    {dataset.tableAnalysis.totalDuplicateScore} ({dataset.tableAnalysis.totalDuplicateRows} صف)
                  </td>
                  <td className="py-2 px-3 text-center font-mono-tabular bg-[#FADBD8]/85 dark:bg-[#5C1A1B]/75 text-[#7B241C] dark:text-red-100">
                    {dataset.tableAnalysis.totalErrorRows} صف خطأ
                  </td>
                  <td className="py-2 px-3 text-center font-mono-tabular text-emerald-700 dark:text-emerald-400">
                    {dataset.tableAnalysis.byTabMap.all_sheets.cleanRows.toLocaleString('en-US')}
                  </td>
                  <td className="py-2 px-3 text-left whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => {
                        switchSheet('all_sheets');
                        setRowFilter('all');
                      }}
                      className="text-[11px] font-extrabold text-[#9c7d1d] dark:text-[#D4AF37] hover:underline cursor-pointer"
                    >
                      عرض الكل
                    </button>
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        </section>
      )}

      {/* Contextual Quick Duplicate Pairs Strip — shown when Duplicates filter is active */}
      {rowFilter === 'duplicates' && activeTabDuplicates.length > 0 && (
        <div className="rounded-xl border border-pink-200 dark:border-pink-900/50 bg-white dark:bg-[#111827] p-3 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-bold text-[#880E4F] dark:text-pink-200 flex items-center gap-1.5">
              <CopyCheck className="w-4 h-4 text-[#D81B60] shrink-0" />
              <span>
                الدوبلكيت في "{activeTabMeta.label}" ({activeTabAnalysis?.duplicateScore ?? 0} · {activeTabAnalysis?.duplicateRows ?? 0} صف) — اضغط لمقارنة الصفّين:
              </span>
            </span>
          </div>
          <div className="flex flex-wrap gap-2">
            {activeTabDuplicates.map((grp) => (
              <button
                key={grp.id}
                type="button"
                onClick={() => setActiveDuplicateGroup(grp)}
                className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border border-pink-200 dark:border-pink-900/60 bg-[#FCE4EC]/50 dark:bg-[#4A1930]/40 hover:bg-[#FAD2E1] dark:hover:bg-[#5E1E3C]/80 text-xs transition-colors cursor-pointer"
              >
                <span className="font-mono-tabular font-extrabold text-[#AD1457] dark:text-pink-300">
                  {grp.rows.map((r) => r.code).join(' ⇄ ')}
                </span>
                <span aria-hidden="true" className="text-slate-400">·</span>
                <span className="font-mono-tabular font-semibold text-slate-700 dark:text-slate-200" dir="ltr">
                  {grp.matchedValue}
                </span>
                <span aria-hidden="true" className="text-slate-400">·</span>
                <span className="font-semibold text-[#880E4F] dark:text-pink-200">
                  {grp.salesAgents.join(' ⇄ ')}
                </span>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Contextual Quick Red Error Rows Strip — shown when Errors filter is active */}
      {rowFilter === 'errors' && activeTabErrors.length > 0 && (
        <div className="rounded-xl border border-red-200 dark:border-red-900/50 bg-white dark:bg-[#111827] p-3 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-bold text-[#922B21] dark:text-red-200 flex items-center gap-1.5">
              <AlertTriangle className="w-4 h-4 shrink-0 text-red-600 dark:text-red-400" />
              <span>
                أخطاء البيانات في "{activeTabMeta.label}" ({activeTabErrors.length} صف):
              </span>
            </span>
          </div>
          <div className="flex flex-wrap gap-2">
            {activeTabErrors.slice(0, 8).map((errRow) => (
              <button
                key={errRow.rowKey}
                type="button"
                onClick={() => {
                  setRowFilter('errors');
                  setSearchQuery(errRow.code);
                  setPage(1);
                  setSelectedCell({
                    rowKey: errRow.rowKey,
                    colLetter: 'A',
                    rowNum: errRow.sheetRowNumber,
                    label: `خطأ بيانات (${errRow.code})`,
                    value: errRow.errors.join(' · '),
                  });
                }}
                className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border border-red-200 dark:border-red-900/60 bg-[#FADBD8]/40 dark:bg-[#5C1A1B]/40 hover:bg-[#FADBD8] dark:hover:bg-[#7F1D1D]/70 text-xs transition-colors cursor-pointer"
              >
                <span className="font-mono-tabular font-extrabold text-red-700 dark:text-red-300">
                  {errRow.code}
                </span>
                <span aria-hidden="true" className="text-slate-400">·</span>
                <span className="text-[#7B241C] dark:text-red-200 font-semibold truncate max-w-[220px]">
                  {errRow.errors[0]}
                </span>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Main Google Sheets Shell Container */}
      <div className="rounded-xl border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-[#111827] overflow-hidden flex flex-col">
        {/* Google Sheets Top Filter Toolbar */}
        <div className="px-3 py-2.5 bg-slate-50/90 dark:bg-slate-900/60 border-b border-slate-200/80 dark:border-slate-800 flex flex-col xl:flex-row xl:items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setSheetsMenuOpen((v) => !v)}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border text-xs font-extrabold transition-colors cursor-pointer whitespace-nowrap ${
                sheetsMenuOpen
                  ? 'bg-white dark:bg-[#0F172A] border-[#D4AF37] text-slate-900 dark:text-white'
                  : 'border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-white dark:hover:bg-slate-800'
              }`}
              title="إظهار / إخفاء قائمة الشيتات"
            >
              <List className="w-3.5 h-3.5" />
              <span>قائمة الشيتات</span>
            </button>

            <div className="inline-flex items-center gap-1 p-0.5 rounded-lg bg-slate-200/80 dark:bg-[#0F172A] border border-slate-300 dark:border-slate-700">
              {(
                [
                  { id: 'all' as SheetRowFilter, label: `الكل (${(dataset.rowsByTab[activeSheetId] || []).length})` },
                  {
                    id: 'duplicates' as SheetRowFilter,
                    label: `الدوبلكيت (${activeTabAnalysis?.duplicateScore ?? 0} · ${dataset.duplicateCountByTab[activeSheetId] || 0} صف)`,
                  },
                  {
                    id: 'errors' as SheetRowFilter,
                    label: `الأخطاء (${dataset.errorCountByTab[activeSheetId] || 0})`,
                  },
                  { id: 'available' as SheetRowFilter, label: 'متاح' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => {
                    setRowFilter(tab.id);
                    setPage(1);
                  }}
                  className={`px-2.5 py-1 rounded-md text-xs font-extrabold transition-colors whitespace-nowrap cursor-pointer ${
                    rowFilter === tab.id
                      ? tab.id === 'duplicates'
                        ? 'bg-[#D81B60] text-white'
                        : tab.id === 'errors'
                          ? 'bg-red-600 text-white'
                          : 'bg-white dark:bg-[#1E293B] text-slate-900 dark:text-white shadow-sm'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0F172A] px-2 py-1">
              <Filter className="w-3.5 h-3.5 text-slate-400" />
              <select
                aria-label="تصفية حسب السيلز"
                value={salesFilter}
                onChange={(e) => {
                  setSalesFilter(e.target.value);
                  setPage(1);
                }}
                className="bg-transparent text-xs font-bold text-slate-800 dark:text-slate-200 focus:outline-none"
              >
                <option value="ALL">كل السيلز ({dataset.availableSalesNames.length})</option>
                {dataset.availableSalesNames.map((name) => (
                  <option key={name} value={name}>
                    {name}
                  </option>
                ))}
              </select>
            </div>

            <div className="relative flex-1 sm:flex-initial">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setPage(1);
                }}
                placeholder="بحث داخل الشيت (كود، رقم، مكان، سيلز)..."
                className="w-full sm:w-64 pr-8 pl-3 py-1.5 text-xs rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0F172A] text-slate-900 dark:text-white focus:outline-none focus:border-sky-500"
              />
            </div>

            {hasActiveFilters && (
              <button
                type="button"
                onClick={resetAllFilters}
                className="px-2.5 py-1.5 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0F172A] hover:border-[#D4AF37] text-xs font-extrabold text-slate-700 dark:text-slate-200 cursor-pointer whitespace-nowrap"
              >
                مسح الفلاتر
              </button>
            )}
          </div>
        </div>

        {/* Google Sheets Authentic fx Formula Bar */}
        <div className="px-3 py-1.5 bg-white dark:bg-[#0B1120] border-b border-slate-200 dark:border-slate-800 flex items-center gap-2 text-xs">
          <div className="min-w-16 px-2 py-1 rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#1E293B] font-mono-tabular font-extrabold text-center text-slate-700 dark:text-slate-200 shrink-0">
            {selectedCell ? `${selectedCell.colLetter}${selectedCell.rowNum}` : 'A1'}
          </div>
          <span className="font-serif italic font-bold text-slate-400 select-none px-1">fx</span>
          <div className="flex-1 truncate font-mono-tabular text-slate-700 dark:text-slate-300">
            {selectedCell ? (
              <span>
                <span className="text-slate-400 ml-2">[{selectedCell.label}]</span>
                {selectedCell.value}
              </span>
            ) : (
              <span className="text-slate-400">
                {activeTabMeta.label} — اضغط على أي خلية لعرض قيمتها، أو اضغط على أي صف دوبلكيت لعرض الصفّين كاملين
              </span>
            )}
          </div>
        </div>

        {/* Split Body: Google Sheets Colored-Dot All Sheets Drawer + Spreadsheet Grid */}
        <div className="flex flex-col lg:flex-row min-h-[540px] max-h-[68vh]">
          {/* Google Sheets "All Sheets" Colored-Dot Drawer (Matches user's attached screenshot!) */}
          {sheetsMenuOpen && (
            <aside
              aria-label="قائمة شيتات Admin Master Mother"
              className="w-full lg:w-64 shrink-0 border-b lg:border-b-0 lg:border-l border-slate-200 dark:border-slate-800 bg-white dark:bg-[#151E30] overflow-y-auto"
            >
              <div className="px-3 py-2 border-b border-slate-200 dark:border-slate-800 text-[11px] font-extrabold text-slate-500 dark:text-slate-400 flex items-center justify-between">
                <span>جميع تبويبات الشيت ({ADMIN_SHEET_TABS.length})</span>
                <span className="font-mono-tabular">الصفوف</span>
              </div>
              <div className="py-1">
                {ADMIN_SHEET_TABS.map((tab) => {
                  const count = (dataset.rowsByTab[tab.id] || []).length;
                  const dupCount = dataset.duplicateCountByTab[tab.id] || 0;
                  const dupScore = dataset.tableAnalysis.byTabMap[tab.id]?.duplicateScore || 0;
                  const errCount = dataset.errorCountByTab[tab.id] || 0;
                  const isActive = activeSheetId === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => switchSheet(tab.id)}
                      className={`w-full px-3.5 py-2.5 flex items-center justify-between gap-2 text-right text-xs transition-colors cursor-pointer ${
                        isActive
                          ? 'bg-slate-200/90 dark:bg-slate-700/80 text-slate-950 dark:text-white font-extrabold'
                          : 'text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800/70 font-semibold'
                      }`}
                    >
                      <span className="flex items-center gap-2.5 min-w-0">
                        <span
                          className="w-3 h-3 rounded-full shrink-0 border border-black/15"
                          style={{ backgroundColor: tab.dotColor }}
                          aria-hidden="true"
                        />
                        <span className="truncate">{tab.label}</span>
                      </span>
                      <span className="flex items-center gap-1 shrink-0 font-mono-tabular">
                        {dupCount > 0 && (
                          <span
                            title={`${dupScore} (${dupCount} صف وردي — نفس رقم المالك مع سيلز مختلف)`}
                            className="px-1.5 py-0.5 rounded bg-[#FAD2E1] dark:bg-[#7A274D] text-[#880E4F] dark:text-pink-100 text-[10px] font-extrabold"
                          >
                            {dupScore}
                          </span>
                        )}
                        {errCount > 0 && (
                          <span
                            title={`${errCount} صفوف بها أخطاء بيانات (أحمر)`}
                            className="px-1.5 py-0.5 rounded bg-[#FADBD8] dark:bg-red-900/90 text-[#922B21] dark:text-red-100 text-[10px] font-extrabold"
                          >
                            {errCount}
                          </span>
                        )}
                        <span className="text-[11px] text-slate-500 dark:text-slate-400">
                          {count}
                        </span>
                      </span>
                    </button>
                  );
                })}
              </div>
            </aside>
          )}

          {/* Scrollable Spreadsheet Grid */}
          <div className="flex-1 min-w-0 overflow-auto bg-white dark:bg-[#0F172A]">
            {pagedRows.length === 0 ? (
              <div className="h-full min-h-[320px] flex flex-col items-center justify-center p-8 text-center space-y-2.5">
                <FileSpreadsheet className="w-8 h-8 text-slate-400" />
                <div className="text-sm font-extrabold text-slate-800 dark:text-white">
                  لا توجد صفوف مطابقة في "{activeTabMeta.label}"
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  جرّب تغيير الفلتر أو اختيار شيت آخر من القائمة الجانبية الملونة.
                </p>
                {hasActiveFilters && (
                  <button
                    type="button"
                    onClick={resetAllFilters}
                    className="px-3.5 py-1.5 rounded-lg bg-[#D4AF37] hover:bg-[#c5a02e] text-[#0F172A] text-xs font-extrabold cursor-pointer"
                  >
                    مسح جميع الفلاتر
                  </button>
                )}
              </div>
            ) : (
              <table className="w-full text-right border-collapse text-xs">
                <thead className="sticky top-0 z-20">
                  {/* Column Letters Header (A, B, C...) */}
                  <tr className="bg-slate-200 dark:bg-slate-800 text-[10px] font-mono-tabular text-slate-600 dark:text-slate-400">
                    <th className="py-1 px-2 border border-slate-300 dark:border-slate-700 text-center w-12 sticky right-0 bg-slate-200 dark:bg-slate-800 z-30">
                      #
                    </th>
                    <th className="py-1 px-2 border border-slate-300 dark:border-slate-700 text-center whitespace-nowrap">
                      فحص الدوبلكيت
                    </th>
                    {SHEET_FIELD_DEFINITIONS.map((f) => (
                      <th
                        key={f.key}
                        className="py-1 px-2 border border-slate-300 dark:border-slate-700 text-center font-bold"
                      >
                        {f.colLetter}
                      </th>
                    ))}
                  </tr>

                  {/* Column Titles Header (Row 1) */}
                  <tr className="bg-slate-800 dark:bg-slate-900 text-white">
                    <th className="py-2 px-2 border border-slate-700 text-center font-mono-tabular sticky right-0 bg-slate-800 dark:bg-slate-900 z-30">
                      1
                    </th>
                    <th className="py-2 px-3 border border-slate-700 text-center whitespace-nowrap font-bold">
                      الحالة / الدوبلكيت
                    </th>
                    {SHEET_FIELD_DEFINITIONS.map((f) => (
                      <th
                        key={f.key}
                        className="py-2 px-3 border border-slate-700 whitespace-nowrap font-bold"
                      >
                        {f.label}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {pagedRows.map((row) => {
                    const dupGroup = dataset.duplicateGroupByRowKey.get(row.rowKey);
                    const hasErr = row.errors.length > 0;
                    // Authentic Google Sheets color-coding:
                    // PINK = Duplicate (same owner phone + different sales name)
                    // RED  = Data Error row
                    const rowBg = dupGroup
                      ? `bg-[#FAD2E1] hover:bg-[#F7BDD3] dark:bg-[#5E1E3C]/80 dark:hover:bg-[#702448]/90${
                          hasErr ? ' border-r-4 border-r-red-600' : ''
                        }`
                      : hasErr
                        ? 'bg-[#FADBD8] hover:bg-[#F5B7B1] dark:bg-[#5C1A1B]/80 dark:hover:bg-[#702022]/90'
                        : 'bg-white dark:bg-[#0F172A] hover:bg-sky-50/60 dark:hover:bg-slate-800/50';

                    return (
                      <tr
                        key={row.rowKey}
                        className={rowBg}
                        onDoubleClick={() => {
                          if (dupGroup) {
                            setActiveDuplicateGroup(dupGroup);
                          } else if (row.sourceUnit) {
                            onSelectUnit(row.sourceUnit);
                          }
                        }}
                      >
                        {/* Row Number Cell */}
                        <td
                          className={`py-2 px-2 border border-slate-200 dark:border-slate-800 text-center font-mono-tabular text-[11px] font-bold sticky right-0 z-10 ${
                            dupGroup
                              ? 'bg-[#F4B6CE] dark:bg-[#7A274D] text-[#7A103D] dark:text-pink-100'
                              : hasErr
                                ? 'bg-[#F1948A] dark:bg-[#7F1D1D] text-[#7B241C] dark:text-red-100'
                                : 'text-slate-500 dark:text-slate-400 bg-slate-100 dark:bg-[#1E293B]'
                          }`}
                        >
                          {row.sheetRowNumber}
                        </td>

                        {/* Duplicate (PINK) & Error (RED) Action Cell */}
                        <td className="py-1.5 px-2.5 border border-slate-200 dark:border-slate-800 whitespace-nowrap text-center">
                          <div className="inline-flex items-center gap-1.5">
                            {dupGroup && (
                              <button
                                type="button"
                                onClick={() => setActiveDuplicateGroup(dupGroup)}
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-[#D81B60] hover:bg-[#B81450] text-white text-[11px] font-extrabold cursor-pointer whitespace-nowrap shadow-xs"
                                title="نفس رقم المالك مع سيلز مختلف — اضغط لعرض الصفّين كاملين بكل التفاصيل"
                              >
                                <CopyCheck className="w-3 h-3" />
                                <span>دوبلكيت ({dupGroup.rows.length}) · عرض الصفّين</span>
                              </button>
                            )}
                            {hasErr && (
                              <button
                                type="button"
                                onClick={() => {
                                  setSelectedCell({
                                    rowKey: row.rowKey,
                                    colLetter: 'ERR',
                                    rowNum: row.sheetRowNumber,
                                    label: `خطأ بيانات (${row.code})`,
                                    value: row.errors.join(' · '),
                                  });
                                  onToast(`أخطاء ${row.code}: ${row.errors.join(' · ')}`, 'error');
                                }}
                                title={row.errors.join(' · ')}
                                className="inline-flex items-center gap-1 px-2 py-1 rounded bg-red-600 hover:bg-red-700 text-white font-extrabold text-[11px] cursor-pointer shadow-xs"
                              >
                                <AlertTriangle className="w-3 h-3 shrink-0" />
                                <span>خطأ ({row.errors.length})</span>
                              </button>
                            )}
                            {!dupGroup && !hasErr && (
                              row.sourceUnit ? (
                                <button
                                  type="button"
                                  onClick={() => onSelectUnit(row.sourceUnit!)}
                                  className="inline-flex items-center gap-1 text-slate-500 dark:text-slate-400 hover:text-[#D4AF37] font-bold text-[11px] cursor-pointer"
                                >
                                  <Eye className="w-3 h-3" />
                                  <span>عرض</span>
                                </button>
                              ) : (
                                <span className="text-[11px] text-emerald-600 dark:text-emerald-400 font-bold">
                                  سليم
                                </span>
                              )
                            )}
                          </div>
                        </td>

                        {/* All 27 Spreadsheet Columns */}
                        {SHEET_FIELD_DEFINITIONS.map((f) => {
                          const cellText = formatGridCell(row, f.key);
                          const isSelected =
                            selectedCell?.rowKey === row.rowKey &&
                            selectedCell?.colLetter === f.colLetter;
                          const rawUrl = f.isLink ? String(row[f.key] ?? '') : '';
                          const isDupKeyCell =
                            Boolean(dupGroup) && (f.key === 'ownerPhone' || f.key === 'salesName');
                          const isErrorCell = hasErr && row.errorFields.includes(f.key);

                          return (
                            <td
                              key={f.key}
                              onClick={() => {
                                setSelectedCell({
                                  rowKey: row.rowKey,
                                  colLetter: f.colLetter,
                                  rowNum: row.sheetRowNumber,
                                  label: isErrorCell
                                    ? `${f.label} — خطأ: ${row.errors.join(' · ')}`
                                    : f.label,
                                  value: cellText,
                                });
                              }}
                              className={`py-2 px-2.5 border border-slate-200 dark:border-slate-800 whitespace-nowrap max-w-[240px] truncate cursor-cell ${
                                f.numeric || f.isPhone ? 'font-mono-tabular' : ''
                              } ${
                                isErrorCell
                                  ? 'bg-[#F1948A]/85 dark:bg-red-800/85 font-extrabold text-[#641E16] dark:text-red-50'
                                  : isDupKeyCell
                                    ? 'bg-[#F4A7C5]/80 dark:bg-[#881349]/75 font-extrabold text-[#6E0D36] dark:text-pink-50'
                                    : f.key === 'code'
                                      ? dupGroup
                                        ? 'font-mono-tabular font-extrabold text-[#7A103D] dark:text-pink-100'
                                        : hasErr
                                          ? 'font-mono-tabular font-extrabold text-[#7B241C] dark:text-red-100'
                                          : 'font-mono-tabular font-extrabold text-slate-900 dark:text-[#D4AF37]'
                                      : dupGroup
                                        ? 'text-[#4A0D25] dark:text-pink-50 font-semibold'
                                        : hasErr
                                          ? 'text-[#641E16] dark:text-red-50 font-semibold'
                                          : 'text-slate-800 dark:text-slate-200'
                              } ${
                                isSelected
                                  ? 'ring-2 ring-inset ring-sky-500 bg-sky-500/10'
                                  : ''
                              }`}
                              dir={f.isPhone ? 'ltr' : undefined}
                              title={isErrorCell ? `${cellText} — ${row.errors.join(' · ')}` : cellText}
                            >
                              {f.isLink && rawUrl.startsWith('http') ? (
                                <a
                                  href={rawUrl}
                                  target="_blank"
                                  rel="noreferrer"
                                  onClick={(e) => e.stopPropagation()}
                                  className="inline-flex items-center gap-1 text-sky-700 dark:text-sky-300 hover:underline font-bold"
                                >
                                  <FolderOpen className="w-3 h-3 shrink-0" />
                                  <span>Drive</span>
                                  <ExternalLink className="w-2.5 h-2.5 shrink-0" />
                                </a>
                              ) : (
                                cellText
                              )}
                            </td>
                          );
                        })}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>
        </div>

        {/* Pagination Strip when > 60 rows */}
        {totalPages > 1 && (
          <div className="px-4 py-2 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#151E30] flex items-center justify-between gap-2 text-xs">
            <span className="font-mono-tabular text-slate-600 dark:text-slate-400">
              عرض صفوف {(safePage - 1) * ROWS_PER_PAGE + 1} –{' '}
              {Math.min(safePage * ROWS_PER_PAGE, sheetRows.length)} من أصل{' '}
              {sheetRows.length.toLocaleString('en-US')}
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={safePage <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0F172A] text-slate-700 dark:text-slate-200 font-bold disabled:opacity-40 cursor-pointer"
              >
                <ChevronRight className="w-3.5 h-3.5" />
                <span>السابق</span>
              </button>
              <span className="px-2 font-mono-tabular font-extrabold text-slate-800 dark:text-white">
                {safePage} / {totalPages}
              </span>
              <button
                type="button"
                disabled={safePage >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0F172A] text-slate-700 dark:text-slate-200 font-bold disabled:opacity-40 cursor-pointer"
              >
                <span>التالي</span>
                <ChevronLeft className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}

        {/* Authentic Google Sheets Bottom Colored Tab Strip */}
        <div className="bg-slate-100 dark:bg-[#0B1120] border-t border-slate-300 dark:border-slate-700 px-2 py-1 flex items-center gap-1 overflow-x-auto">
          <button
            type="button"
            onClick={() => setSheetsMenuOpen((v) => !v)}
            title="قائمة كل الشيتات"
            className="p-2 rounded hover:bg-slate-200 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 shrink-0 cursor-pointer"
          >
            <List className="w-4 h-4" />
          </button>

          {ADMIN_SHEET_TABS.map((tab) => {
            const isActive = activeSheetId === tab.id;
            const count = (dataset.rowsByTab[tab.id] || []).length;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => switchSheet(tab.id)}
                className={`relative inline-flex items-center gap-2 px-3 py-2 text-xs whitespace-nowrap shrink-0 transition-colors cursor-pointer rounded-t-md ${
                  isActive
                    ? 'bg-white dark:bg-[#1E293B] text-slate-950 dark:text-white font-extrabold shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:bg-slate-200/70 dark:hover:bg-slate-800/70 font-semibold'
                }`}
                style={{
                  borderBottom: `3px solid ${tab.dotColor}`,
                }}
              >
                <span
                  className="w-2.5 h-2.5 rounded-full shrink-0 border border-black/15"
                  style={{ backgroundColor: tab.dotColor }}
                />
                <span>{tab.shortLabel}</span>
                <span className="font-mono-tabular text-[10px] opacity-70">({count})</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Full 2-Rows Duplicate Comparison Modal */}
      <DuplicateComparisonModal
        group={activeDuplicateGroup}
        onClose={() => setActiveDuplicateGroup(null)}
        onSelectUnit={onSelectUnit}
        onToast={onToast}
      />
    </div>
  );
}
