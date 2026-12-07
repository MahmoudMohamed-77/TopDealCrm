import { useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Columns2,
  CopyCheck,
  Download,
  ExternalLink,
  Eye,
  FolderOpen,
  Rows2,
  X,
} from 'lucide-react';
import type { PropertyUnit } from '../types';
import {
  SHEET_FIELD_DEFINITIONS,
  type AdminSheetRow,
  type DuplicatePairGroup,
} from '../utils/adminSheetData';
import { formatEgp } from '../utils/format';

interface DuplicateComparisonModalProps {
  group: DuplicatePairGroup | null;
  onClose: () => void;
  onSelectUnit?: (unit: PropertyUnit) => void;
  onToast?: (message: string, tone?: 'success' | 'info' | 'error') => void;
}

function formatCellValue(row: AdminSheetRow, key: keyof AdminSheetRow): string {
  const val = row[key];
  if (key === 'priceEgp') {
    const n = Number(val || 0);
    return n > 0 ? formatEgp(n) : '—';
  }
  if (key === 'pricePerSqm') {
    const n = Number(val || 0);
    return n > 0 ? `${Math.round(n).toLocaleString('en-US')} ج.م/م²` : '—';
  }
  if (key === 'areaSqm') {
    const n = Number(val || 0);
    return n > 0 ? `${n} م²` : '—';
  }
  const s = String(val ?? '').trim();
  return s || '—';
}

function exportDuplicateRowsCsv(group: DuplicatePairGroup) {
  const escape = (cell: string | number) => {
    const s = String(cell ?? '');
    if (s.includes(',') || s.includes('"') || s.includes('\n')) {
      return `"${s.replace(/"/g, '""')}"`;
    }
    return s;
  };
  const headers = [
    'رقم الصف بالشيت',
    'التبويب',
    ...SHEET_FIELD_DEFINITIONS.map((f) => f.label),
  ];
  const rows = group.rows.map((r) => [
    r.sheetRowNumber,
    r.sheetTabLabel,
    ...SHEET_FIELD_DEFINITIONS.map((f) => String(r[f.key] ?? '')),
  ]);
  const csv = [headers.map(escape).join(','), ...rows.map((r) => r.map(escape).join(','))].join(
    '\n'
  );
  const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `duplicate_pair_${group.rows.map((r) => r.code).join('_')}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

export function DuplicateComparisonModal({
  group,
  onClose,
  onSelectUnit,
  onToast,
}: DuplicateComparisonModalProps) {
  const [viewMode, setViewMode] = useState<'sheet_rows' | 'field_compare'>('sheet_rows');
  const [onlyDiffs, setOnlyDiffs] = useState(false);

  if (!group) return null;

  const diffSet = new Set(group.diffFieldKeys);
  const visibleFields = onlyDiffs
    ? SHEET_FIELD_DEFINITIONS.filter((f) => diffSet.has(String(f.key)))
    : SHEET_FIELD_DEFINITIONS;

  const isPhoneOrSalesKey = (key: keyof AdminSheetRow) =>
    key === 'ownerPhone' || key === 'salesName';

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-sm flex items-center justify-center p-3 sm:p-5"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="مقارنة الصفوف المكررة بكامل التفاصيل"
    >
      <div
        className="w-full max-w-[96vw] xl:max-w-7xl max-h-[92vh] rounded-xl border border-pink-400/60 dark:border-pink-800/80 bg-white dark:bg-[#0F172A] shadow-2xl flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Modal Header */}
        <div className="px-5 py-4 border-b border-pink-300/60 dark:border-pink-900/60 bg-[#FCE4EC] dark:bg-[#3B1528] flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2 text-xs font-extrabold text-[#AD1457] dark:text-pink-300">
              <CopyCheck className="w-4 h-4 shrink-0" />
              <span>دوبلكيت (نفس رقم المالك + سيلز مختلف)</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono-tabular" dir="ltr">
                {group.matchedValue}
              </span>
              <span aria-hidden="true">·</span>
              <span>{group.salesAgents.join(' ⇄ ')}</span>
            </div>
            <h2 className="text-lg font-extrabold text-slate-900 dark:text-white mt-1 flex flex-wrap items-center gap-2">
              <span>
                تفاصيل الـ {group.rows.length} صفوف المكررة كاملة ({group.rows.map((r) => r.code).join(' ⇄ ')})
              </span>
            </h2>
            <div className="mt-1 flex flex-wrap items-center gap-3 text-xs text-slate-500 dark:text-slate-400">
              <span>
                التبويبات:{' '}
                <strong className="text-slate-700 dark:text-slate-200">
                  {group.sheetTabLabels.join(' · ')}
                </strong>
              </span>
              <span aria-hidden="true">·</span>
              <span>
                حقول مختلفة بين الصفين:{' '}
                <strong className="font-mono-tabular text-amber-600 dark:text-[#D4AF37]">
                  {group.diffFieldKeys.length}
                </strong>{' '}
                من أصل {SHEET_FIELD_DEFINITIONS.length} عمود
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {/* View Mode Toggle */}
            <div className="inline-flex items-center p-1 rounded-lg bg-slate-200/80 dark:bg-[#0F172A] border border-slate-300 dark:border-slate-700">
              <button
                type="button"
                onClick={() => setViewMode('sheet_rows')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-extrabold transition-colors whitespace-nowrap cursor-pointer ${
                  viewMode === 'sheet_rows'
                    ? 'bg-white dark:bg-[#1E293B] text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <Rows2 className="w-3.5 h-3.5 text-[#D4AF37]" />
                <span>الصفّين بستايل الشيت</span>
              </button>
              <button
                type="button"
                onClick={() => setViewMode('field_compare')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-extrabold transition-colors whitespace-nowrap cursor-pointer ${
                  viewMode === 'field_compare'
                    ? 'bg-white dark:bg-[#1E293B] text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <Columns2 className="w-3.5 h-3.5 text-[#D4AF37]" />
                <span>مقارنة حقل بحقل</span>
              </button>
            </div>

            <button
              type="button"
              onClick={() => {
                exportDuplicateRowsCsv(group);
                onToast?.(`تم تصدير تفاصيل الـ ${group.rows.length} صفوف المكررة بصيغة CSV`, 'success');
              }}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#D4AF37] hover:bg-[#c5a02e] text-[#0F172A] text-xs font-extrabold cursor-pointer whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              <span>تصدير الصفّين CSV</span>
            </button>

            <button
              type="button"
              onClick={onClose}
              aria-label="إغلاق"
              className="p-2 rounded-lg border border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-rose-500 hover:text-rose-500 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Summary Cards for Row 1 & Row 2 */}
        <div className="px-5 py-3 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] grid grid-cols-1 md:grid-cols-2 gap-3">
          {group.rows.map((row, idx) => (
            <div
              key={row.rowKey}
              className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#1E293B]/60 p-3 flex items-center justify-between gap-3"
            >
              <div className="min-w-0">
                <div className="flex items-center gap-2 text-xs">
                  <span className="font-mono-tabular font-extrabold text-rose-600 dark:text-rose-400">
                    صف #{idx + 1} (Row {row.sheetRowNumber})
                  </span>
                  <span aria-hidden="true" className="text-slate-400">·</span>
                  <span className="inline-flex items-center gap-1.5 font-bold text-slate-700 dark:text-slate-200 truncate">
                    <span
                      className="w-2.5 h-2.5 rounded-full shrink-0 border border-black/15"
                      style={{ backgroundColor: row.sheetDotColor }}
                    />
                    <span className="truncate">{row.sheetTabLabel}</span>
                  </span>
                </div>
                <div className="mt-1 flex flex-wrap items-center gap-2 text-xs font-extrabold text-slate-900 dark:text-white">
                  <span className="font-mono-tabular text-[#9c7d1d] dark:text-[#D4AF37]">
                    {row.code}
                  </span>
                  <span aria-hidden="true" className="text-slate-400">·</span>
                  <span>{row.location}</span>
                  <span aria-hidden="true" className="text-slate-400">·</span>
                  <span className="font-mono-tabular">{row.salesName}</span>
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                {row.photosUrl.startsWith('http') && (
                  <a
                    href={row.photosUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md border border-slate-300 dark:border-slate-700 hover:border-[#D4AF37] text-xs font-bold text-sky-700 dark:text-sky-400 whitespace-nowrap"
                  >
                    <FolderOpen className="w-3.5 h-3.5" />
                    <span>Drive</span>
                  </a>
                )}
                {row.sourceUnit && onSelectUnit && (
                  <button
                    type="button"
                    onClick={() => {
                      onSelectUnit(row.sourceUnit!);
                      onClose();
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md border border-[#D4AF37]/60 bg-[#D4AF37]/10 hover:bg-[#D4AF37]/20 text-xs font-extrabold text-[#9c7d1d] dark:text-[#D4AF37] cursor-pointer whitespace-nowrap"
                  >
                    <Eye className="w-3.5 h-3.5" />
                    <span>بطاقة الوحدة</span>
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>

        {/* Legend & Filter Strip */}
        <div className="px-5 py-2.5 border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#0B1120] flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex flex-wrap items-center gap-4 text-slate-600 dark:text-slate-300">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-3 h-3 rounded-sm bg-[#F4A7C5] border border-[#D81B60]" />
              <span>نفس رقم المالك / اختلاف السيلز (تظليل وردي كما في الشيت)</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-3 h-3 rounded-sm bg-amber-500/20 border border-amber-500/60" />
              <span>حقل مختلف بين الصفّين</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-3 h-3 rounded-sm bg-emerald-500/15 border border-emerald-500/40" />
              <span>حقل متطابق بين الصفّين</span>
            </span>
          </div>

          {viewMode === 'field_compare' && (
            <label className="inline-flex items-center gap-2 font-bold text-slate-700 dark:text-slate-200 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={onlyDiffs}
                onChange={(e) => setOnlyDiffs(e.target.checked)}
                className="rounded border-slate-400 accent-[#D4AF37]"
              />
              <span>إظهار الحقول المختلفة فقط ({group.diffFieldKeys.length})</span>
            </label>
          )}
        </div>

        {/* Main Scrollable Comparison Body */}
        <div className="flex-1 overflow-auto p-4 sm:p-5">
          {viewMode === 'sheet_rows' ? (
            /* Full Horizontal Google Sheets 2-Row Grid */
            <div className="rounded-lg border border-slate-300 dark:border-slate-700 overflow-x-auto bg-white dark:bg-[#0F172A]">
              <table className="w-full text-right border-collapse text-xs">
                <thead>
                  {/* Excel / Google Sheets Column Letters Row */}
                  <tr className="bg-slate-200/80 dark:bg-slate-800/90 text-[10px] font-mono-tabular text-slate-600 dark:text-slate-400">
                    <th className="py-1 px-2 border border-slate-300 dark:border-slate-700 text-center sticky right-0 bg-slate-200 dark:bg-slate-800 z-10">
                      Row
                    </th>
                    <th className="py-1 px-2 border border-slate-300 dark:border-slate-700 text-center">
                      Sheet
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
                  {/* Arabic Master Mother Column Headers */}
                  <tr className="bg-slate-900 text-white">
                    <th className="py-2.5 px-3 border border-slate-700 text-center whitespace-nowrap sticky right-0 bg-slate-900 z-10">
                      رقم الصف
                    </th>
                    <th className="py-2.5 px-3 border border-slate-700 whitespace-nowrap">
                      التبويب
                    </th>
                    {SHEET_FIELD_DEFINITIONS.map((f) => {
                      const isDiff = diffSet.has(String(f.key));
                      const isCause = isPhoneOrSalesKey(f.key);
                      return (
                        <th
                          key={f.key}
                          className={`py-2.5 px-3 border border-slate-700 whitespace-nowrap font-bold ${
                            isCause
                              ? 'bg-[#AD1457] text-white'
                              : isDiff
                                ? 'bg-amber-900/80 text-amber-200'
                                : ''
                          }`}
                        >
                          {f.label}
                        </th>
                      );
                    })}
                  </tr>
                </thead>
                <tbody>
                  {group.rows.map((row, rIdx) => (
                    <tr
                      key={row.rowKey}
                      className={
                        rIdx % 2 === 0
                          ? 'bg-[#FCE4EC] dark:bg-[#5E1E3C]/70'
                          : 'bg-[#FAD2E1] dark:bg-[#4A1930]/80'
                      }
                    >
                      <td className="py-3 px-3 border border-pink-300/70 dark:border-pink-900/70 text-center font-mono-tabular font-extrabold text-[#880E4F] dark:text-pink-100 whitespace-nowrap sticky right-0 bg-[#F4B6CE] dark:bg-[#7A274D] z-10">
                        #{rIdx + 1} (R{row.sheetRowNumber})
                      </td>
                      <td className="py-3 px-3 border border-pink-300/60 dark:border-pink-900/60 whitespace-nowrap">
                        <span className="inline-flex items-center gap-1.5 font-bold text-[#4A0D25] dark:text-pink-50">
                          <span
                            className="w-2.5 h-2.5 rounded-full shrink-0 border border-black/15"
                            style={{ backgroundColor: row.sheetDotColor }}
                          />
                          <span>{row.sheetTabLabel}</span>
                        </span>
                      </td>
                      {SHEET_FIELD_DEFINITIONS.map((f) => {
                        const isDiff = diffSet.has(String(f.key));
                        const isCause = isPhoneOrSalesKey(f.key);
                        const textVal = formatCellValue(row, f.key);
                        const rawUrl = f.isLink ? String(row[f.key] ?? '') : '';

                        return (
                          <td
                            key={f.key}
                            className={`py-3 px-3 border border-pink-300/60 dark:border-pink-900/60 align-top max-w-xs ${
                              f.numeric || f.isPhone ? 'font-mono-tabular whitespace-nowrap' : ''
                            } ${
                              isCause
                                ? 'bg-[#F4A7C5] dark:bg-[#881349] text-[#5C082C] dark:text-white font-extrabold'
                                : isDiff
                                  ? 'bg-amber-200/70 dark:bg-amber-900/40 text-amber-950 dark:text-amber-100 font-bold'
                                  : 'text-[#4A0D25] dark:text-pink-50'
                            }`}
                            dir={f.isPhone ? 'ltr' : undefined}
                          >
                            {f.isLink && rawUrl.startsWith('http') ? (
                              <a
                                href={rawUrl}
                                target="_blank"
                                rel="noreferrer"
                                className="inline-flex items-center gap-1 text-sky-700 dark:text-sky-300 hover:underline font-bold whitespace-nowrap"
                              >
                                <FolderOpen className="w-3.5 h-3.5" />
                                <span>فتح Drive</span>
                                <ExternalLink className="w-3 h-3" />
                              </a>
                            ) : (
                              <span className="break-words">{textVal}</span>
                            )}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            /* Vertical Field-by-Field Diff Table */
            <div className="rounded-lg border border-slate-300 dark:border-slate-700 overflow-x-auto bg-white dark:bg-[#0F172A]">
              <table className="w-full text-right border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-900 text-white">
                    <th className="py-3 px-3 border border-slate-700 whitespace-nowrap">العمود</th>
                    <th className="py-3 px-4 border border-slate-700 whitespace-nowrap">اسم الحقل</th>
                    {group.rows.map((r, idx) => (
                      <th
                        key={r.rowKey}
                        className="py-3 px-4 border border-slate-700 whitespace-nowrap"
                      >
                        <div className="flex items-center gap-2">
                          <span
                            className="w-2.5 h-2.5 rounded-full shrink-0"
                            style={{ backgroundColor: r.sheetDotColor }}
                          />
                          <span>
                            الصف {idx + 1}: {r.code} (Row {r.sheetRowNumber})
                          </span>
                        </div>
                        <div className="text-[10px] font-normal text-slate-300 mt-0.5">
                          {r.sheetTabLabel} · {r.salesName}
                        </div>
                      </th>
                    ))}
                    <th className="py-3 px-3 border border-slate-700 text-center whitespace-nowrap">
                      التطابق
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {visibleFields.map((f) => {
                    const isDiff = diffSet.has(String(f.key));
                    const isCause = isPhoneOrSalesKey(f.key);
                    return (
                      <tr
                        key={f.key}
                        className={
                          isCause
                            ? 'bg-[#FCE4EC] dark:bg-[#5E1E3C]/70'
                            : isDiff
                              ? 'bg-amber-500/10'
                              : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
                        }
                      >
                        <td className="py-2.5 px-3 border border-slate-200 dark:border-slate-800 font-mono-tabular font-bold text-slate-500 text-center">
                          {f.colLetter}
                        </td>
                        <td className="py-2.5 px-4 border border-slate-200 dark:border-slate-800 font-extrabold text-slate-900 dark:text-white whitespace-nowrap">
                          {f.label}
                        </td>
                        {group.rows.map((row) => {
                          const textVal = formatCellValue(row, f.key);
                          const rawUrl = f.isLink ? String(row[f.key] ?? '') : '';
                          return (
                            <td
                              key={`${row.rowKey}-${f.key}`}
                              className={`py-2.5 px-4 border border-slate-200 dark:border-slate-800 ${
                                f.numeric || f.isPhone ? 'font-mono-tabular' : ''
                              } ${
                                isCause
                                  ? 'font-extrabold text-[#880E4F] dark:text-pink-100'
                                  : isDiff
                                    ? 'font-bold text-amber-900 dark:text-amber-200'
                                    : 'text-slate-700 dark:text-slate-300'
                              }`}
                              dir={f.isPhone ? 'ltr' : undefined}
                            >
                              {f.isLink && rawUrl.startsWith('http') ? (
                                <a
                                  href={rawUrl}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="inline-flex items-center gap-1 text-sky-600 dark:text-sky-400 hover:underline font-bold"
                                >
                                  <FolderOpen className="w-3.5 h-3.5" />
                                  <span>فتح مجلد الصور</span>
                                  <ExternalLink className="w-3 h-3" />
                                </a>
                              ) : (
                                textVal
                              )}
                            </td>
                          );
                        })}
                        <td className="py-2.5 px-3 border border-slate-200 dark:border-slate-800 text-center whitespace-nowrap">
                          {f.key === 'ownerPhone' ? (
                            <span className="inline-flex items-center gap-1 text-[#AD1457] dark:text-pink-300 font-extrabold">
                              <AlertTriangle className="w-3.5 h-3.5" />
                              <span>نفس رقم المالك</span>
                            </span>
                          ) : f.key === 'salesName' ? (
                            <span className="inline-flex items-center gap-1 text-[#AD1457] dark:text-pink-300 font-extrabold">
                              <AlertTriangle className="w-3.5 h-3.5" />
                              <span>سيلز مختلف</span>
                            </span>
                          ) : isDiff ? (
                            <span className="text-amber-700 dark:text-amber-300 font-extrabold">
                              مختلف
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400 font-bold">
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              <span>متطابق</span>
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
