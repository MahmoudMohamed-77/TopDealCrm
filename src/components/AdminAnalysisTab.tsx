import { useMemo, useRef, useState } from 'react';
import {
  AlertOctagon,
  AlertTriangle,
  BarChart3,
  Building2,
  CameraOff,
  CheckCircle2,
  CopyCheck,
  Download,
  ExternalLink,
  FileWarning,
  Filter,
  ImageOff,
  Layers,
  MapPin,
  Search,
  Share2,
  ShieldAlert,
  TrendingUp,
  UserCheck,
  Users,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  LabelList,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { Lead, PropertyUnit, SalesRangeAllocation } from '../types';
import {
  computeAdminAnalysis,
  type AnalysisTableId,
  type PricePerSqmRow,
} from '../utils/adminAnalysisEngine';
import { formatEgp } from '../utils/format';

interface AdminAnalysisTabProps {
  units: PropertyUnit[];
  allocations: SalesRangeAllocation[];
  leads: Lead[];
  loading: boolean;
  onSelectUnit: (unit: PropertyUnit) => void;
  onToast: (message: string, tone?: 'success' | 'info' | 'error') => void;
}

interface IndexTileDef {
  id: AnalysisTableId;
  titleAr: string;
  subtitleAr: string;
  icon: typeof CopyCheck;
  tone: 'danger' | 'warning' | 'gold' | 'emerald' | 'sky';
}

const INDEX_ROWS: IndexTileDef[][] = [
  [
    {
      id: 'duplicates',
      titleAr: 'جدول الدوبلكيت',
      subtitleAr: 'الوحدات المكررة برقم المالك أو نفس المواصفات',
      icon: CopyCheck,
      tone: 'danger',
    },
    {
      id: 'data_errors',
      titleAr: 'جدول الأخطاء في البيانات',
      subtitleAr: 'أرقام ناقصة، أسعار غير منطقية، أو حقول مفقودة',
      icon: FileWarning,
      tone: 'danger',
    },
    {
      id: 'withdrawal_summary',
      titleAr: 'جدول إنذارات السحب والمتابعة',
      subtitleAr: 'ملخص تقييم السيلز وحالات الإنذار والمتابعة',
      icon: AlertTriangle,
      tone: 'warning',
    },
  ],
  [
    {
      id: 'sold_units',
      titleAr: 'جدول الوحدات المتباعة',
      subtitleAr: 'الوحدات المباعة أو المتوقف بيعها بالشروق',
      icon: CheckCircle2,
      tone: 'emerald',
    },
    {
      id: 'missing_photos_sales',
      titleAr: 'جدول الصور الناقصة لكل سيلز',
      subtitleAr: 'نسبة اكتمال الصور العقارية لكل عضو مبيعات',
      icon: CameraOff,
      tone: 'warning',
    },
  ],
  [
    {
      id: 'units_per_sales',
      titleAr: 'جدول تحليلي بعدد وحدات كل سيلز',
      subtitleAr: 'المتاح، المباع، التشطيب، واستهلاك النطاق الرقمي',
      icon: Users,
      tone: 'gold',
    },
    {
      id: 'company_totals',
      titleAr: 'جدول إجمالي عدد الوحدات في الشركة',
      subtitleAr: 'توزيع المخزون حسب التصنيف والقيمة الإجمالية',
      icon: Building2,
      tone: 'sky',
    },
    {
      id: 'brokers',
      titleAr: 'جدول البروكر',
      subtitleAr: 'أرقام الهواتف المتكررة على وحدتين فأكثر (سماسرة)',
      icon: UserCheck,
      tone: 'danger',
    },
  ],
  [
    {
      id: 'units_without_photos',
      titleAr: 'جدول الوحدات من غير صور',
      subtitleAr: 'قائمة الوحدات التي تحتاج استكمال معرض الصور',
      icon: ImageOff,
      tone: 'warning',
    },
    {
      id: 'shared_data',
      titleAr: 'جدول الداتا المشتركة',
      subtitleAr: 'أرقام ملاك أو وحدات مسجلة لدى أكثر من سيلز',
      icon: Share2,
      tone: 'sky',
    },
  ],
  [
    {
      id: 'price_sqm_districts',
      titleAr: 'جدول تحليل سعر المتر لأحياء',
      subtitleAr: 'أدنى وأعلى ومتوسط سعر المتر في أحياء الشروق',
      icon: TrendingUp,
      tone: 'gold',
    },
    {
      id: 'price_sqm_zones',
      titleAr: 'جدول تحليل سعر المتر لمناطق',
      subtitleAr: 'متوسط سعر المتر في المناطق والكمبوندات والإسكان',
      icon: MapPin,
      tone: 'gold',
    },
    {
      id: 'withdrawal_detailed',
      titleAr: 'جدول إنذارات السحب التفصيلي',
      subtitleAr: 'تفاصيل كل وحدة متأخرة أو ناقصة والإجراء المطلوب',
      icon: AlertOctagon,
      tone: 'danger',
    },
  ],
];

const ALL_TILES = INDEX_ROWS.flat();

function downloadCsv(filename: string, headers: string[], rows: Array<Array<string | number>>) {
  const escape = (cell: string | number) => {
    const s = String(cell ?? '');
    if (s.includes(',') || s.includes('"') || s.includes('\n')) {
      return `"${s.replace(/"/g, '""')}"`;
    }
    return s;
  };
  const csvBody = [headers.map(escape).join(','), ...rows.map((r) => r.map(escape).join(','))].join(
    '\n'
  );
  const blob = new Blob(['\uFEFF' + csvBody], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

export function AdminAnalysisTab({
  units,
  allocations,
  leads,
  loading,
  onSelectUnit,
  onToast,
}: AdminAnalysisTabProps) {
  const [selectedSales, setSelectedSales] = useState<string>('ALL');
  const [activeTable, setActiveTable] = useState<AnalysisTableId>('units_per_sales');
  const [tableSearch, setTableSearch] = useState('');
  const detailRef = useRef<HTMLDivElement | null>(null);

  const report = useMemo(
    () => computeAdminAnalysis(units, allocations, leads, selectedSales),
    [units, allocations, leads, selectedSales]
  );

  const tableCounts: Record<AnalysisTableId, number> = {
    duplicates: report.duplicates.length,
    data_errors: report.dataErrors.length,
    withdrawal_summary: report.withdrawalSummary.filter((r) => r.warningLevel !== 'طبيعي').length,
    sold_units: report.soldUnits.length,
    missing_photos_sales: report.missingPhotosBySales.filter((r) => r.missingPhotos > 0).length,
    units_per_sales: report.unitsPerSales.length,
    company_totals: report.companyTotals.totalUnits,
    brokers: report.brokers.length,
    units_without_photos: report.unitsWithoutPhotos.length,
    shared_data: report.sharedData.length,
    price_sqm_districts: report.priceSqmDistricts.length,
    price_sqm_zones: report.priceSqmZones.length,
    withdrawal_detailed: report.withdrawalDetailed.length,
  };

  const activeMeta = ALL_TILES.find((t) => t.id === activeTable) || ALL_TILES[0];

  const handleSelectTile = (id: AnalysisTableId) => {
    setActiveTable(id);
    setTableSearch('');
    setTimeout(() => {
      detailRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 60);
  };

  const q = tableSearch.trim().toLowerCase();

  const handleExportActiveCsv = () => {
    const stamp = new Date().toISOString().slice(0, 10);
    switch (activeTable) {
      case 'duplicates':
        downloadCsv(
          `topdeal_duplicates_${stamp}.csv`,
          ['سبب التكرار', 'رقم المالك', 'الاسم', 'عدد الوحدات', 'الأكواد', 'المناطق', 'السيلز'],
          report.duplicates.map((r) => [
            r.matchReason,
            r.ownerPhone,
            r.ownerName,
            r.unitCount,
            r.codes.join(' | '),
            r.districts.join(' | '),
            r.salesAgents.join(' | '),
          ])
        );
        break;
      case 'data_errors':
        downloadCsv(
          `topdeal_data_errors_${stamp}.csv`,
          ['كود الوحدة', 'المنطقة', 'السيلز', 'درجة الخطورة', 'الأخطاء المكتشفة'],
          report.dataErrors.map((r) => [
            r.unit.code,
            r.unit.district,
            r.unit.assigned_sales_name,
            r.severity,
            r.errors.join(' - '),
          ])
        );
        break;
      case 'withdrawal_summary':
        downloadCsv(
          `topdeal_withdrawal_summary_${stamp}.csv`,
          ['اسم السيلز', 'النطاق', 'إجمالي الوحدات', 'متوقفة/قديمة', 'أخطاء بيانات', 'صور ناقصة', 'الحالة', 'التفاصيل'],
          report.withdrawalSummary.map((r) => [
            r.salesName,
            r.rangeLabel,
            r.totalUnits,
            r.staleOrHaltedCount,
            r.errorUnitsCount,
            r.missingPhotosCount,
            r.warningLevel,
            r.reasonSummary,
          ])
        );
        break;
      case 'sold_units':
        downloadCsv(
          `topdeal_sold_units_${stamp}.csv`,
          ['الكود', 'الحالة', 'المنطقة', 'التشطيب', 'المساحة', 'السعر', 'السيلز'],
          report.soldUnits.map((u) => [
            u.code,
            u.status,
            u.district,
            u.finishing,
            u.area_sqm,
            u.price_egp,
            u.assigned_sales_name,
          ])
        );
        break;
      case 'missing_photos_sales':
        downloadCsv(
          `topdeal_missing_photos_sales_${stamp}.csv`,
          ['السيلز', 'إجمالي الوحدات', 'بصور مكتملة', 'صور ناقصة', 'نسبة الاكتمال %'],
          report.missingPhotosBySales.map((r) => [
            r.salesName,
            r.totalUnits,
            r.withPhotos,
            r.missingPhotos,
            `${r.completionPct}%`,
          ])
        );
        break;
      case 'units_per_sales':
        downloadCsv(
          `topdeal_units_per_sales_${stamp}.csv`,
          ['السيلز', 'النطاق', 'الإجمالي', 'متاح', 'مباع', 'إيقاف بيع', 'متشطب', 'نصف تشطيب', 'نسبة الاستهلاك %'],
          report.unitsPerSales.map((r) => [
            r.salesName,
            r.rangeLabel,
            r.totalUnits,
            r.available,
            r.sold,
            r.halted,
            r.finished,
            r.halfFinished,
            `${r.utilizationPct}%`,
          ])
        );
        break;
      case 'company_totals':
        downloadCsv(
          `topdeal_company_totals_${stamp}.csv`,
          ['التصنيف', 'الإجمالي', 'متاح', 'مباع', 'إيقاف بيع', 'متشطب', 'نصف تشطيب', 'متوسط السعر', 'إجمالي القيمة'],
          report.companyTotals.byCategory.map((r) => [
            r.category,
            r.total,
            r.available,
            r.sold,
            r.halted,
            r.finished,
            r.halfFinished,
            r.avgPriceEgp,
            r.totalValueEgp,
          ])
        );
        break;
      case 'brokers':
        downloadCsv(
          `topdeal_brokers_${stamp}.csv`,
          ['رقم الهاتف', 'الأسماء المسجلة', 'عدد الوحدات', 'الأكواد', 'المناطق', 'السيلز'],
          report.brokers.map((r) => [
            r.phone,
            r.ownerNames.join(' | '),
            r.unitCount,
            r.codes.join(' | '),
            r.districts.join(' | '),
            r.salesAgents.join(' | '),
          ])
        );
        break;
      case 'units_without_photos':
        downloadCsv(
          `topdeal_units_without_photos_${stamp}.csv`,
          ['الكود', 'المنطقة', 'التشطيب', 'السعر', 'السيلز', 'عدد الصور الحالية'],
          report.unitsWithoutPhotos.map((u) => [
            u.code,
            u.district,
            u.finishing,
            u.price_egp,
            u.assigned_sales_name,
            u.gallery_urls.length,
          ])
        );
        break;
      case 'shared_data':
        downloadCsv(
          `topdeal_shared_data_${stamp}.csv`,
          ['نوع المشاركة', 'رقم الهاتف', 'المنطقة', 'السيلز المشتركون', 'الأكواد'],
          report.sharedData.map((r) => [
            r.sharedType,
            r.ownerPhone,
            r.district,
            r.salesAgents.join(' | '),
            r.codes.join(' | '),
          ])
        );
        break;
      case 'price_sqm_districts':
      case 'price_sqm_zones': {
        const list =
          activeTable === 'price_sqm_districts'
            ? report.priceSqmDistricts
            : report.priceSqmZones;
        downloadCsv(
          `topdeal_${activeTable}_${stamp}.csv`,
          ['المنطقة / الحي', 'التصنيف', 'عدد الوحدات', 'أدنى سعر متر', 'متوسط سعر المتر', 'أعلى سعر متر', 'متوسط متشطب', 'متوسط نصف تشطيب'],
          list.map((r) => [
            r.district,
            r.locationCategory,
            r.unitCount,
            r.minPricePerSqm,
            r.avgPricePerSqm,
            r.maxPricePerSqm,
            r.finishedAvgSqm ?? '—',
            r.halfFinishedAvgSqm ?? '—',
          ])
        );
        break;
      }
      case 'withdrawal_detailed':
        downloadCsv(
          `topdeal_withdrawal_detailed_${stamp}.csv`,
          ['الكود', 'السيلز', 'المنطقة', 'نوع الإنذار', 'عمر الإدخال (يوم)', 'الملاحظات', 'الإجراء المقترح'],
          report.withdrawalDetailed.map((r) => [
            r.unit.code,
            r.salesName,
            r.unit.district,
            r.warningType,
            r.daysOld,
            r.issues.join(' - '),
            r.recommendedAction,
          ])
        );
        break;
    }
    onToast(`تم تصدير "${activeMeta.titleAr}" بصيغة CSV بنجاح`, 'success');
  };

  if (loading) {
    return (
      <div className="space-y-4">
        <div className="h-24 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#1E293B] animate-pulse" />
        <div className="h-96 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#1E293B] animate-pulse" />
      </div>
    );
  }

  const renderPriceSqmSection = (rows: PricePerSqmRow[], emptyLabel: string) => {
    const filtered = rows.filter((r) => !q || r.district.toLowerCase().includes(q));
    if (filtered.length === 0) {
      return (
        <div className="p-10 text-center text-sm text-slate-500 dark:text-slate-400">
          {emptyLabel}
        </div>
      );
    }
    const chartData = filtered.slice(0, 12).map((r) => ({
      name: r.district,
      avg: r.avgPricePerSqm,
    }));

    return (
      <div className="space-y-6 p-5">
        <div className="h-[260px] w-full" dir="ltr">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={chartData} layout="vertical" margin={{ top: 6, right: 64, left: 12, bottom: 6 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#334155" opacity={0.25} horizontal={false} />
              <XAxis
                type="number"
                tick={{ fill: '#94A3B8', fontSize: 11 }}
                tickFormatter={(v) => `${Math.round(Number(v) / 1000)}k`}
              />
              <YAxis
                type="category"
                dataKey="name"
                width={110}
                tick={{ fill: '#94A3B8', fontSize: 11, fontWeight: 700 }}
              />
              <Tooltip
                formatter={(val: unknown) => [`${Number(val).toLocaleString('en-US')} ج.م / م²`, 'متوسط سعر المتر']}
                contentStyle={{
                  backgroundColor: '#0F172A',
                  borderColor: '#334155',
                  borderRadius: '10px',
                  color: '#F8FAFC',
                  fontSize: '12px',
                }}
              />
              <Bar dataKey="avg" fill="#D4AF37" radius={[0, 6, 6, 0]} barSize={20}>
                <LabelList
                  dataKey="avg"
                  position="right"
                  formatter={(v: unknown) => `${Number(v).toLocaleString('en-US')} ج.م`}
                  style={{ fill: '#94A3B8', fontSize: 11, fontWeight: 700 }}
                />
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-right border-collapse text-xs">
            <thead>
              <tr className="bg-slate-900 text-white border-b border-slate-800">
                <th className="py-3 px-4 font-bold">المنطقة / الحي</th>
                <th className="py-3 px-3 font-bold">التصنيف</th>
                <th className="py-3 px-3 text-center font-bold">عدد الوحدات</th>
                <th className="py-3 px-3 text-center font-bold">أدنى سعر/م²</th>
                <th className="py-3 px-3 text-center font-bold">متوسط سعر/م²</th>
                <th className="py-3 px-3 text-center font-bold">أعلى سعر/م²</th>
                <th className="py-3 px-3 text-center font-bold">متوسط متشطب/م²</th>
                <th className="py-3 px-4 text-center font-bold">متوسط نصف تشطيب/م²</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
              {filtered.map((r) => (
                <tr key={r.district} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                  <td className="py-3 px-4 font-bold text-slate-900 dark:text-white whitespace-nowrap">
                    {r.district}
                  </td>
                  <td className="py-3 px-3 text-slate-500 dark:text-slate-400">{r.locationCategory}</td>
                  <td className="py-3 px-3 text-center font-mono-tabular font-bold">{r.unitCount}</td>
                  <td className="py-3 px-3 text-center font-mono-tabular text-emerald-600 dark:text-emerald-400 font-semibold">
                    {r.minPricePerSqm.toLocaleString('en-US')} ج.م
                  </td>
                  <td className="py-3 px-3 text-center font-mono-tabular text-[#9c7d1d] dark:text-[#D4AF37] font-extrabold">
                    {r.avgPricePerSqm.toLocaleString('en-US')} ج.م
                  </td>
                  <td className="py-3 px-3 text-center font-mono-tabular text-rose-600 dark:text-rose-400 font-semibold">
                    {r.maxPricePerSqm.toLocaleString('en-US')} ج.م
                  </td>
                  <td className="py-3 px-3 text-center font-mono-tabular">
                    {r.finishedAvgSqm ? `${r.finishedAvgSqm.toLocaleString('en-US')} ج.م` : '—'}
                  </td>
                  <td className="py-3 px-4 text-center font-mono-tabular">
                    {r.halfFinishedAvgSqm ? `${r.halfFinishedAvgSqm.toLocaleString('en-US')} ج.م` : '—'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-7">
      {/* Executive Admin-Only Header + Sales Filter ("اسم السيلز:") */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#1E293B] p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <p className="text-xs font-bold text-[#9c7d1d] dark:text-[#D4AF37] flex items-center gap-1.5 mb-1">
            <ShieldAlert className="w-3.5 h-3.5" />
            <span>Admin Only · التحليلات الإدارية والرقابية لقاعدة البيانات الأم</span>
          </p>
          <h1 className="text-2xl font-extrabold text-slate-900 dark:text-white tracking-tight">
            Index Summary Table — مركز تحليلات الإدارة
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="inline-flex items-center gap-2 rounded-lg border border-[#D4AF37]/40 bg-[#D4AF37]/10 px-3 py-1.5">
            <Filter className="w-4 h-4 text-[#9c7d1d] dark:text-[#D4AF37] shrink-0" />
            <label
              htmlFor="admin-sales-filter"
              className="text-xs font-extrabold text-slate-700 dark:text-amber-100 whitespace-nowrap"
            >
              اسم السيلز:
            </label>
            <select
              id="admin-sales-filter"
              value={selectedSales}
              onChange={(e) => setSelectedSales(e.target.value)}
              className="bg-white dark:bg-[#0F172A] border border-slate-300 dark:border-slate-700 rounded-md px-2.5 py-1 text-xs font-extrabold text-slate-900 dark:text-white focus:outline-none focus:border-[#D4AF37]"
            >
              <option value="ALL">جميع فريق المبيعات ({report.availableSalesNames.length})</option>
              {report.availableSalesNames.map((name) => (
                <option key={name} value={name}>
                  {name}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {/* 4 Executive Summary KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#1E293B] p-4">
          <div className="text-xs font-semibold text-slate-500 dark:text-slate-400">
            إجمالي الوحدات الخاضعة للتحليل
          </div>
          <div className="text-2xl font-extrabold font-mono-tabular text-slate-900 dark:text-white mt-1">
            {report.companyTotals.totalUnits}
          </div>
          <div className="text-[11px] text-emerald-600 dark:text-emerald-400 font-semibold mt-1">
            {report.companyTotals.availableUnits} متاح · {report.companyTotals.soldUnits} مباع
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#1E293B] p-4">
          <div className="text-xs font-semibold text-slate-500 dark:text-slate-400">
            أخطاء البيانات والدوبلكيت
          </div>
          <div className="text-2xl font-extrabold font-mono-tabular text-rose-600 dark:text-rose-400 mt-1">
            {report.dataErrors.length + report.duplicates.length}
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
            {report.duplicates.length} دوبلكيت · {report.dataErrors.length} أخطاء حقول
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#1E293B] p-4">
          <div className="text-xs font-semibold text-slate-500 dark:text-slate-400">
            أرقام البروكر والداتا المشتركة
          </div>
          <div className="text-2xl font-extrabold font-mono-tabular text-amber-600 dark:text-[#D4AF37] mt-1">
            {report.brokers.length + report.sharedData.length}
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
            {report.brokers.length} بروكر محتمل · {report.sharedData.length} داتا مشتركة
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#1E293B] p-4">
          <div className="text-xs font-semibold text-slate-500 dark:text-slate-400">
            متوسط سعر المتر في الشروق
          </div>
          <div className="text-2xl font-extrabold font-mono-tabular text-sky-600 dark:text-sky-400 mt-1">
            {report.companyTotals.avgPricePerSqmEgp > 0
              ? `${report.companyTotals.avgPricePerSqmEgp.toLocaleString('en-US')} ج.م`
              : '—'}
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
            قيمة المحفظة: {formatEgp(report.companyTotals.totalPortfolioValueEgp)}
          </div>
        </div>
      </div>

      {/* Exact 5-Row Index Summary Table Hub */}
      <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#1E293B] overflow-hidden">
        <div className="bg-slate-900 dark:bg-[#0B1120] border-b border-[#D4AF37]/40 px-6 py-3.5 flex items-center justify-between">
          <div className="flex items-center gap-2 text-white">
            <Layers className="w-4 h-4 text-[#D4AF37]" />
            <span className="text-sm font-extrabold tracking-wide">Index Summary Table</span>
          </div>
          <span className="text-xs text-slate-300">
            اضغط على أي جدول من الـ 13 جدول لعرض التفاصيل الكاملة أدناه
          </span>
        </div>

        <div className="p-5 space-y-3">
          {INDEX_ROWS.map((row, rowIdx) => (
            <div
              key={rowIdx}
              className={`grid gap-3 ${
                row.length === 2
                  ? 'grid-cols-1 md:grid-cols-2 md:max-w-3xl md:mx-auto'
                  : 'grid-cols-1 md:grid-cols-3'
              }`}
            >
              {row.map((tile) => {
                const Icon = tile.icon;
                const count = tableCounts[tile.id];
                const isSelected = activeTable === tile.id;
                const badgeColor =
                  tile.tone === 'danger' && count > 0
                    ? 'bg-rose-500/15 text-rose-600 dark:text-rose-400 border-rose-500/30'
                    : tile.tone === 'warning' && count > 0
                      ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30'
                      : tile.tone === 'emerald'
                        ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30'
                        : 'bg-[#D4AF37]/15 text-[#9c7d1d] dark:text-[#D4AF37] border-[#D4AF37]/30';

                return (
                  <button
                    key={tile.id}
                    type="button"
                    onClick={() => handleSelectTile(tile.id)}
                    className={`text-right rounded-xl border p-3.5 transition-all cursor-pointer flex items-start justify-between gap-3 ${
                      isSelected
                        ? 'border-[#D4AF37] bg-[#D4AF37]/12 dark:bg-[#D4AF37]/15 ring-1 ring-[#D4AF37]/50'
                        : 'border-slate-200 dark:border-slate-700/80 bg-slate-50/80 dark:bg-[#0F172A]/70 hover:border-[#D4AF37]/70'
                    }`}
                  >
                    <div className="flex items-start gap-2.5 min-w-0">
                      <Icon
                        className={`w-4 h-4 mt-0.5 shrink-0 ${
                          isSelected ? 'text-[#D4AF37]' : 'text-slate-400'
                        }`}
                      />
                      <div className="min-w-0">
                        <div className="text-xs font-extrabold text-slate-900 dark:text-white leading-snug">
                          {tile.titleAr}
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 line-clamp-1">
                          {tile.subtitleAr}
                        </div>
                      </div>
                    </div>
                    <span
                      className={`px-2 py-0.5 rounded-md border text-xs font-extrabold font-mono-tabular shrink-0 ${badgeColor}`}
                    >
                      {count}
                    </span>
                  </button>
                );
              })}
            </div>
          ))}
        </div>
      </section>

      {/* Active Detailed Analysis Table Viewer */}
      <section
        ref={detailRef}
        className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#1E293B] overflow-hidden"
      >
        <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
              <BarChart3 className="w-4 h-4 text-[#D4AF37]" />
              <span>{activeMeta.titleAr}</span>
              <span className="font-mono-tabular text-xs font-bold text-[#9c7d1d] dark:text-[#D4AF37]">
                ({tableCounts[activeTable]})
              </span>
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {activeMeta.subtitleAr}
              {selectedSales !== 'ALL' ? ` · مفلتر على السيلز: ${selectedSales}` : ''}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={tableSearch}
                onChange={(e) => setTableSearch(e.target.value)}
                placeholder="بحث داخل الجدول..."
                className="pr-9 pl-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0F172A] text-slate-900 dark:text-white focus:outline-none focus:border-[#D4AF37]"
              />
            </div>

            <button
              type="button"
              onClick={handleExportActiveCsv}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[#D4AF37] hover:bg-[#c5a02e] text-[#0F172A] text-xs font-extrabold transition-colors cursor-pointer whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              <span>تصدير CSV</span>
            </button>
          </div>
        </div>

        {/* Table 1: جدول الدوبلكيت */}
        {activeTable === 'duplicates' && (
          <div className="overflow-x-auto">
            {report.duplicates.length === 0 ? (
              <div className="p-10 text-center text-sm font-semibold text-emerald-600 dark:text-emerald-400">
                لا توجد وحدات مكررة (دوبلكيت) في البيانات الحالية.
              </div>
            ) : (
              <table className="w-full text-right border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-900 text-white">
                    <th className="py-3 px-4 font-bold">سبب التكرار</th>
                    <th className="py-3 px-4 font-bold">رقم المالك</th>
                    <th className="py-3 px-4 font-bold">اسم المالك</th>
                    <th className="py-3 px-3 text-center font-bold">التكرار</th>
                    <th className="py-3 px-4 font-bold">أكواد الوحدات</th>
                    <th className="py-3 px-4 font-bold">المناطق</th>
                    <th className="py-3 px-4 font-bold">السيلز</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                  {report.duplicates
                    .filter(
                      (r) =>
                        !q ||
                        `${r.ownerPhone} ${r.ownerName} ${r.codes.join(' ')} ${r.salesAgents.join(' ')}`
                          .toLowerCase()
                          .includes(q)
                    )
                    .map((r) => (
                      <tr key={r.groupKey} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                        <td className="py-3 px-4 font-bold text-rose-600 dark:text-rose-400">
                          {r.matchReason}
                        </td>
                        <td className="py-3 px-4 font-mono-tabular font-bold" dir="ltr">
                          {r.ownerPhone}
                        </td>
                        <td className="py-3 px-4 font-semibold text-slate-900 dark:text-white">
                          {r.ownerName}
                        </td>
                        <td className="py-3 px-3 text-center font-mono-tabular font-extrabold text-rose-600 dark:text-rose-400">
                          {r.unitCount}
                        </td>
                        <td className="py-3 px-4">
                          <div className="flex flex-wrap gap-1.5">
                            {r.units.map((u) => (
                              <button
                                key={u.id}
                                type="button"
                                onClick={() => onSelectUnit(u)}
                                className="px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 hover:bg-[#D4AF37]/20 font-mono-tabular font-bold text-slate-800 dark:text-[#D4AF37] cursor-pointer"
                              >
                                {u.code}
                              </button>
                            ))}
                          </div>
                        </td>
                        <td className="py-3 px-4">{r.districts.join(' ، ')}</td>
                        <td className="py-3 px-4 font-semibold">{r.salesAgents.join(' ، ')}</td>
                      </tr>
                    ))}
                </tbody>
              </table>
            )}
          </div>
        )}

        {/* Table 2: جدول الأخطاء في البيانات */}
        {activeTable === 'data_errors' && (
          <div className="overflow-x-auto">
            {report.dataErrors.length === 0 ? (
              <div className="p-10 text-center text-sm font-semibold text-emerald-600 dark:text-emerald-400">
                ممتاز — جميع الوحدات مطابقة لقواعد جودة البيانات ولا توجد أخطاء.
              </div>
            ) : (
              <table className="w-full text-right border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-900 text-white">
                    <th className="py-3 px-4 font-bold">كود الوحدة</th>
                    <th className="py-3 px-4 font-bold">المنطقة</th>
                    <th className="py-3 px-4 font-bold">السيلز</th>
                    <th className="py-3 px-3 text-center font-bold">الخطورة</th>
                    <th className="py-3 px-4 font-bold">تفاصيل الأخطاء المكتشفة</th>
                    <th className="py-3 px-4 text-left font-bold">معاينة</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                  {report.dataErrors
                    .filter(
                      (r) =>
                        !q ||
                        `${r.unit.code} ${r.unit.district} ${r.unit.assigned_sales_name} ${r.errors.join(' ')}`
                          .toLowerCase()
                          .includes(q)
                    )
                    .map((r) => (
                      <tr key={r.unit.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                        <td className="py-3 px-4 font-mono-tabular font-extrabold text-slate-900 dark:text-white">
                          {r.unit.code}
                        </td>
                        <td className="py-3 px-4">{r.unit.district}</td>
                        <td className="py-3 px-4 font-semibold">{r.unit.assigned_sales_name}</td>
                        <td className="py-3 px-3 text-center">
                          <span
                            className={`px-2 py-0.5 rounded font-bold ${
                              r.severity === 'عالي'
                                ? 'bg-rose-500/15 text-rose-600 dark:text-rose-400'
                                : 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                            }`}
                          >
                            {r.severity}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-slate-700 dark:text-slate-200">
                          {r.errors.join(' · ')}
                        </td>
                        <td className="py-3 px-4 text-left">
                          <button
                            type="button"
                            onClick={() => onSelectUnit(r.unit)}
                            className="inline-flex items-center gap-1 text-[#9c7d1d] dark:text-[#D4AF37] font-bold hover:underline cursor-pointer"
                          >
                            <span>فتح</span>
                            <ExternalLink className="w-3 h-3" />
                          </button>
                        </td>
                      </tr>
                    ))}
                </tbody>
              </table>
            )}
          </div>
        )}

        {/* Table 3: جدول إنذارات السحب والمتابعة */}
        {activeTable === 'withdrawal_summary' && (
          <div className="overflow-x-auto">
            <table className="w-full text-right border-collapse text-xs">
              <thead>
                <tr className="bg-slate-900 text-white">
                  <th className="py-3 px-4 font-bold">اسم السيلز</th>
                  <th className="py-3 px-3 text-center font-bold">النطاق</th>
                  <th className="py-3 px-3 text-center font-bold">الوحدات</th>
                  <th className="py-3 px-3 text-center font-bold">قديمة / متوقفة</th>
                  <th className="py-3 px-3 text-center font-bold">أخطاء بيانات</th>
                  <th className="py-3 px-3 text-center font-bold">صور ناقصة</th>
                  <th className="py-3 px-3 text-center font-bold">حالة الإنذار</th>
                  <th className="py-3 px-4 font-bold">ملخص المتابعة</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {report.withdrawalSummary
                  .filter(
                    (r) =>
                      !q || `${r.salesName} ${r.warningLevel} ${r.reasonSummary}`.toLowerCase().includes(q)
                  )
                  .map((r) => (
                    <tr key={r.salesName} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                      <td className="py-3 px-4 font-bold text-slate-900 dark:text-white">
                        {r.salesName}
                      </td>
                      <td className="py-3 px-3 text-center font-mono-tabular text-slate-500">
                        {r.rangeLabel}
                      </td>
                      <td className="py-3 px-3 text-center font-mono-tabular font-bold">
                        {r.totalUnits}
                      </td>
                      <td className="py-3 px-3 text-center font-mono-tabular font-bold text-amber-600 dark:text-amber-400">
                        {r.staleOrHaltedCount}
                      </td>
                      <td className="py-3 px-3 text-center font-mono-tabular font-bold text-rose-600 dark:text-rose-400">
                        {r.errorUnitsCount}
                      </td>
                      <td className="py-3 px-3 text-center font-mono-tabular font-bold">
                        {r.missingPhotosCount}
                      </td>
                      <td className="py-3 px-3 text-center">
                        <span
                          className={`px-2.5 py-0.5 rounded font-bold ${
                            r.warningLevel === 'إنذار سحب'
                              ? 'bg-rose-500/15 text-rose-600 dark:text-rose-400'
                              : r.warningLevel === 'تنبيه متابعة'
                                ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                                : 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                          }`}
                        >
                          {r.warningLevel}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-slate-600 dark:text-slate-300">
                        {r.reasonSummary}
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        )}

        {/* Table 4: جدول الوحدات المتباعة */}
        {activeTable === 'sold_units' && (
          <div className="overflow-x-auto">
            {report.soldUnits.length === 0 ? (
              <div className="p-10 text-center text-sm text-slate-500 dark:text-slate-400">
                لا توجد وحدات بحالة "مباع" أو "إيقاف بيع" حالياً.
              </div>
            ) : (
              <table className="w-full text-right border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-900 text-white">
                    <th className="py-3 px-4 font-bold">كود الوحدة</th>
                    <th className="py-3 px-3 text-center font-bold">الحالة</th>
                    <th className="py-3 px-4 font-bold">المنطقة</th>
                    <th className="py-3 px-3 font-bold">التشطيب</th>
                    <th className="py-3 px-3 text-center font-bold">المساحة</th>
                    <th className="py-3 px-4 font-bold">السعر</th>
                    <th className="py-3 px-4 font-bold">السيلز</th>
                    <th className="py-3 px-4 text-left font-bold">معاينة</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                  {report.soldUnits
                    .filter(
                      (u) =>
                        !q ||
                        `${u.code} ${u.district} ${u.assigned_sales_name} ${u.status}`
                          .toLowerCase()
                          .includes(q)
                    )
                    .map((u) => (
                      <tr key={u.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                        <td className="py-3 px-4 font-mono-tabular font-extrabold text-slate-900 dark:text-white">
                          {u.code}
                        </td>
                        <td className="py-3 px-3 text-center">
                          <span
                            className={`px-2 py-0.5 rounded font-bold ${
                              u.status === 'مباع'
                                ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                                : 'bg-rose-500/15 text-rose-600 dark:text-rose-400'
                            }`}
                          >
                            {u.status}
                          </span>
                        </td>
                        <td className="py-3 px-4 font-semibold">{u.district}</td>
                        <td className="py-3 px-3">{u.finishing}</td>
                        <td className="py-3 px-3 text-center font-mono-tabular">{u.area_sqm} م²</td>
                        <td className="py-3 px-4 font-mono-tabular font-bold">
                          {formatEgp(u.price_egp)}
                        </td>
                        <td className="py-3 px-4">{u.assigned_sales_name}</td>
                        <td className="py-3 px-4 text-left">
                          <button
                            type="button"
                            onClick={() => onSelectUnit(u)}
                            className="inline-flex items-center gap-1 text-[#9c7d1d] dark:text-[#D4AF37] font-bold hover:underline cursor-pointer"
                          >
                            <span>فتح</span>
                            <ExternalLink className="w-3 h-3" />
                          </button>
                        </td>
                      </tr>
                    ))}
                </tbody>
              </table>
            )}
          </div>
        )}

        {/* Table 5: جدول الصور الناقصة لكل سيلز */}
        {activeTable === 'missing_photos_sales' && (
          <div className="overflow-x-auto">
            <table className="w-full text-right border-collapse text-xs">
              <thead>
                <tr className="bg-slate-900 text-white">
                  <th className="py-3 px-4 font-bold">اسم السيلز</th>
                  <th className="py-3 px-4 text-center font-bold">إجمالي الوحدات</th>
                  <th className="py-3 px-4 text-center font-bold">بصور مكتملة</th>
                  <th className="py-3 px-4 text-center font-bold">صور ناقصة</th>
                  <th className="py-3 px-5 font-bold">نسبة اكتمال الصور</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {report.missingPhotosBySales
                  .filter((r) => !q || r.salesName.toLowerCase().includes(q))
                  .map((r) => (
                    <tr key={r.salesName} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                      <td className="py-3 px-4 font-bold text-slate-900 dark:text-white">
                        {r.salesName}
                      </td>
                      <td className="py-3 px-4 text-center font-mono-tabular font-bold">
                        {r.totalUnits}
                      </td>
                      <td className="py-3 px-4 text-center font-mono-tabular text-emerald-600 dark:text-emerald-400 font-bold">
                        {r.withPhotos}
                      </td>
                      <td className="py-3 px-4 text-center font-mono-tabular text-rose-600 dark:text-rose-400 font-extrabold">
                        {r.missingPhotos}
                      </td>
                      <td className="py-3 px-5 min-w-[180px]">
                        <div className="flex items-center justify-between text-[11px] mb-1 font-mono-tabular">
                          <span>{r.completionPct}%</span>
                        </div>
                        <div className="h-1.5 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                          <div
                            className={`h-full rounded-full ${
                              r.completionPct < 60
                                ? 'bg-rose-500'
                                : r.completionPct < 90
                                  ? 'bg-amber-500'
                                  : 'bg-emerald-500'
                            }`}
                            style={{ width: `${r.completionPct}%` }}
                          />
                        </div>
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        )}

        {/* Table 6: جدول تحليلي بعدد وحدات كل سيلز */}
        {activeTable === 'units_per_sales' && (
          <div className="overflow-x-auto">
            <table className="w-full text-right border-collapse text-xs">
              <thead>
                <tr className="bg-slate-900 text-white">
                  <th className="py-3 px-4 font-bold">اسم السيلز</th>
                  <th className="py-3 px-3 text-center font-bold">النطاق</th>
                  <th className="py-3 px-3 text-center font-bold">الإجمالي</th>
                  <th className="py-3 px-3 text-center font-bold">متاح</th>
                  <th className="py-3 px-3 text-center font-bold">مباع</th>
                  <th className="py-3 px-3 text-center font-bold">إيقاف</th>
                  <th className="py-3 px-3 text-center font-bold">متشطب</th>
                  <th className="py-3 px-3 text-center font-bold">نصف تشطيب</th>
                  <th className="py-3 px-4 font-bold">قيمة المحفظة</th>
                  <th className="py-3 px-4 text-center font-bold">استهلاك النطاق</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {report.unitsPerSales
                  .filter((r) => !q || `${r.salesName} ${r.rangeLabel}`.toLowerCase().includes(q))
                  .map((r) => (
                    <tr key={r.salesName} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                      <td className="py-3 px-4 font-bold text-slate-900 dark:text-white whitespace-nowrap">
                        {r.salesName}
                      </td>
                      <td className="py-3 px-3 text-center font-mono-tabular text-[#D4AF37] font-bold">
                        {r.rangeLabel}
                      </td>
                      <td className="py-3 px-3 text-center font-mono-tabular font-extrabold text-slate-900 dark:text-white">
                        {r.totalUnits}
                      </td>
                      <td className="py-3 px-3 text-center font-mono-tabular text-emerald-600 dark:text-emerald-400 font-bold">
                        {r.available}
                      </td>
                      <td className="py-3 px-3 text-center font-mono-tabular font-bold">{r.sold}</td>
                      <td className="py-3 px-3 text-center font-mono-tabular text-rose-500 font-bold">
                        {r.halted}
                      </td>
                      <td className="py-3 px-3 text-center font-mono-tabular">{r.finished}</td>
                      <td className="py-3 px-3 text-center font-mono-tabular">{r.halfFinished}</td>
                      <td className="py-3 px-4 font-mono-tabular font-bold whitespace-nowrap">
                        {formatEgp(r.totalValueEgp)}
                      </td>
                      <td className="py-3 px-4 text-center font-mono-tabular font-bold">
                        {r.utilizationPct}%
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        )}

        {/* Table 7: جدول إجمالي عدد الوحدات في الشركة */}
        {activeTable === 'company_totals' && (
          <div className="overflow-x-auto">
            <table className="w-full text-right border-collapse text-xs">
              <thead>
                <tr className="bg-slate-900 text-white">
                  <th className="py-3 px-5 font-bold">تصنيف الموقع بالشروق</th>
                  <th className="py-3 px-3 text-center font-bold">إجمالي الوحدات</th>
                  <th className="py-3 px-3 text-center font-bold">متاح</th>
                  <th className="py-3 px-3 text-center font-bold">مباع</th>
                  <th className="py-3 px-3 text-center font-bold">إيقاف بيع</th>
                  <th className="py-3 px-3 text-center font-bold">متشطب</th>
                  <th className="py-3 px-3 text-center font-bold">نصف تشطيب</th>
                  <th className="py-3 px-4 font-bold">متوسط سعر الوحدة</th>
                  <th className="py-3 px-5 font-bold">إجمالي القيمة</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {report.companyTotals.byCategory.map((r) => (
                  <tr key={r.category} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                    <td className="py-3 px-5 font-extrabold text-slate-900 dark:text-white">
                      {r.category}
                    </td>
                    <td className="py-3 px-3 text-center font-mono-tabular font-extrabold">
                      {r.total}
                    </td>
                    <td className="py-3 px-3 text-center font-mono-tabular text-emerald-600 dark:text-emerald-400 font-bold">
                      {r.available}
                    </td>
                    <td className="py-3 px-3 text-center font-mono-tabular font-bold">{r.sold}</td>
                    <td className="py-3 px-3 text-center font-mono-tabular text-rose-500 font-bold">
                      {r.halted}
                    </td>
                    <td className="py-3 px-3 text-center font-mono-tabular">{r.finished}</td>
                    <td className="py-3 px-3 text-center font-mono-tabular">{r.halfFinished}</td>
                    <td className="py-3 px-4 font-mono-tabular font-semibold whitespace-nowrap">
                      {formatEgp(r.avgPriceEgp)}
                    </td>
                    <td className="py-3 px-5 font-mono-tabular font-extrabold text-[#9c7d1d] dark:text-[#D4AF37] whitespace-nowrap">
                      {formatEgp(r.totalValueEgp)}
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="bg-[#D4AF37]/20 dark:bg-[#D4AF37]/15 border-t-2 border-[#D4AF37] font-extrabold text-slate-900 dark:text-white">
                  <td className="py-3 px-5">TOTAL / إجمالي الشركة</td>
                  <td className="py-3 px-3 text-center font-mono-tabular">
                    {report.companyTotals.totalUnits}
                  </td>
                  <td className="py-3 px-3 text-center font-mono-tabular">
                    {report.companyTotals.availableUnits}
                  </td>
                  <td className="py-3 px-3 text-center font-mono-tabular">
                    {report.companyTotals.soldUnits}
                  </td>
                  <td className="py-3 px-3 text-center font-mono-tabular">
                    {report.companyTotals.haltedUnits}
                  </td>
                  <td className="py-3 px-3 text-center font-mono-tabular">
                    {report.companyTotals.byCategory.reduce((s, r) => s + r.finished, 0)}
                  </td>
                  <td className="py-3 px-3 text-center font-mono-tabular">
                    {report.companyTotals.byCategory.reduce((s, r) => s + r.halfFinished, 0)}
                  </td>
                  <td className="py-3 px-4 font-mono-tabular">
                    {report.companyTotals.totalUnits > 0
                      ? formatEgp(
                          Math.round(
                            report.companyTotals.totalPortfolioValueEgp /
                              report.companyTotals.totalUnits
                          )
                        )
                      : '—'}
                  </td>
                  <td className="py-3 px-5 font-mono-tabular">
                    {formatEgp(report.companyTotals.totalPortfolioValueEgp)}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        )}

        {/* Table 8: جدول البروكر */}
        {activeTable === 'brokers' && (
          <div className="overflow-x-auto">
            {report.brokers.length === 0 ? (
              <div className="p-10 text-center text-sm font-semibold text-emerald-600 dark:text-emerald-400">
                لا توجد أرقام هواتف مكررة (بروكر / سماسرة) حالياً — جميع الوحدات من ملاك مباشرين.
              </div>
            ) : (
              <table className="w-full text-right border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-900 text-white">
                    <th className="py-3 px-4 font-bold">رقم الهاتف (المشتبه كبروكر)</th>
                    <th className="py-3 px-4 font-bold">الأسماء المسجلة بالرقم</th>
                    <th className="py-3 px-3 text-center font-bold">عدد الوحدات</th>
                    <th className="py-3 px-4 font-bold">أكواد الوحدات</th>
                    <th className="py-3 px-4 font-bold">المناطق</th>
                    <th className="py-3 px-4 font-bold">السيلز المسجلون</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                  {report.brokers
                    .filter(
                      (r) =>
                        !q ||
                        `${r.phone} ${r.ownerNames.join(' ')} ${r.codes.join(' ')}`
                          .toLowerCase()
                          .includes(q)
                    )
                    .map((r) => (
                      <tr key={r.phone} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                        <td
                          className="py-3 px-4 font-mono-tabular font-extrabold text-rose-600 dark:text-rose-400"
                          dir="ltr"
                        >
                          {r.phone}
                        </td>
                        <td className="py-3 px-4 font-semibold text-slate-900 dark:text-white">
                          {r.ownerNames.join(' ، ')}
                        </td>
                        <td className="py-3 px-3 text-center font-mono-tabular font-extrabold">
                          {r.unitCount}
                        </td>
                        <td className="py-3 px-4">
                          <div className="flex flex-wrap gap-1.5">
                            {r.units.map((u) => (
                              <button
                                key={u.id}
                                type="button"
                                onClick={() => onSelectUnit(u)}
                                className="px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 hover:bg-[#D4AF37]/20 font-mono-tabular font-bold text-slate-800 dark:text-[#D4AF37] cursor-pointer"
                              >
                                {u.code}
                              </button>
                            ))}
                          </div>
                        </td>
                        <td className="py-3 px-4">{r.districts.join(' ، ')}</td>
                        <td className="py-3 px-4">{r.salesAgents.join(' ، ')}</td>
                      </tr>
                    ))}
                </tbody>
              </table>
            )}
          </div>
        )}

        {/* Table 9: جدول الوحدات من غير صور */}
        {activeTable === 'units_without_photos' && (
          <div className="overflow-x-auto">
            {report.unitsWithoutPhotos.length === 0 ? (
              <div className="p-10 text-center text-sm font-semibold text-emerald-600 dark:text-emerald-400">
                جميع الوحدات تحتوي على معرض صور مكتمل (صورتين فأكثر).
              </div>
            ) : (
              <table className="w-full text-right border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-900 text-white">
                    <th className="py-3 px-4 font-bold">كود الوحدة</th>
                    <th className="py-3 px-4 font-bold">المنطقة</th>
                    <th className="py-3 px-3 font-bold">التشطيب</th>
                    <th className="py-3 px-4 font-bold">السعر</th>
                    <th className="py-3 px-4 font-bold">السيلز</th>
                    <th className="py-3 px-3 text-center font-bold">عدد الصور</th>
                    <th className="py-3 px-4 text-left font-bold">معاينة</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                  {report.unitsWithoutPhotos
                    .filter(
                      (u) =>
                        !q ||
                        `${u.code} ${u.district} ${u.assigned_sales_name}`.toLowerCase().includes(q)
                    )
                    .map((u) => (
                      <tr key={u.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                        <td className="py-3 px-4 font-mono-tabular font-extrabold text-slate-900 dark:text-white">
                          {u.code}
                        </td>
                        <td className="py-3 px-4">{u.district}</td>
                        <td className="py-3 px-3">{u.finishing}</td>
                        <td className="py-3 px-4 font-mono-tabular font-bold">
                          {formatEgp(u.price_egp)}
                        </td>
                        <td className="py-3 px-4 font-semibold">{u.assigned_sales_name}</td>
                        <td className="py-3 px-3 text-center font-mono-tabular text-amber-600 dark:text-amber-400 font-bold">
                          {u.gallery_urls.length}
                        </td>
                        <td className="py-3 px-4 text-left">
                          <button
                            type="button"
                            onClick={() => onSelectUnit(u)}
                            className="inline-flex items-center gap-1 text-[#9c7d1d] dark:text-[#D4AF37] font-bold hover:underline cursor-pointer"
                          >
                            <span>فتح</span>
                            <ExternalLink className="w-3 h-3" />
                          </button>
                        </td>
                      </tr>
                    ))}
                </tbody>
              </table>
            )}
          </div>
        )}

        {/* Table 10: جدول الداتا المشتركة */}
        {activeTable === 'shared_data' && (
          <div className="overflow-x-auto">
            {report.sharedData.length === 0 ? (
              <div className="p-10 text-center text-sm font-semibold text-emerald-600 dark:text-emerald-400">
                لا توجد داتا مشتركة أو متداخلة بين أكثر من سيلز حالياً.
              </div>
            ) : (
              <table className="w-full text-right border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-900 text-white">
                    <th className="py-3 px-4 font-bold">نوع التداخل</th>
                    <th className="py-3 px-4 font-bold">رقم الهاتف</th>
                    <th className="py-3 px-4 font-bold">المنطقة</th>
                    <th className="py-3 px-4 font-bold">السيلز المشتركون</th>
                    <th className="py-3 px-4 font-bold">الأكواد</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                  {report.sharedData
                    .filter(
                      (r) =>
                        !q ||
                        `${r.ownerPhone} ${r.district} ${r.salesAgents.join(' ')} ${r.codes.join(' ')}`
                          .toLowerCase()
                          .includes(q)
                    )
                    .map((r) => (
                      <tr key={r.sharedKey} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                        <td className="py-3 px-4 font-bold text-sky-600 dark:text-sky-400">
                          {r.sharedType}
                        </td>
                        <td className="py-3 px-4 font-mono-tabular font-bold" dir="ltr">
                          {r.ownerPhone}
                        </td>
                        <td className="py-3 px-4">{r.district}</td>
                        <td className="py-3 px-4 font-bold text-slate-900 dark:text-white">
                          {r.salesAgents.join(' ↔ ')}
                        </td>
                        <td className="py-3 px-4">
                          <div className="flex flex-wrap gap-1.5">
                            {r.units.map((u) => (
                              <button
                                key={u.id}
                                type="button"
                                onClick={() => onSelectUnit(u)}
                                className="px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 hover:bg-[#D4AF37]/20 font-mono-tabular font-bold text-slate-800 dark:text-[#D4AF37] cursor-pointer"
                              >
                                {u.code}
                              </button>
                            ))}
                          </div>
                        </td>
                      </tr>
                    ))}
                </tbody>
              </table>
            )}
          </div>
        )}

        {/* Table 11: جدول تحليل سعر المتر لأحياء */}
        {activeTable === 'price_sqm_districts' &&
          renderPriceSqmSection(
            report.priceSqmDistricts,
            'لا توجد وحدات مصنفة ضمن "أحياء" بمساحة وسعر صالحين حالياً.'
          )}

        {/* Table 12: جدول تحليل سعر المتر لمناطق */}
        {activeTable === 'price_sqm_zones' &&
          renderPriceSqmSection(
            report.priceSqmZones,
            'لا توجد وحدات مصنفة ضمن "مناطق / كمبوند / إسكان" بمساحة وسعر صالحين حالياً.'
          )}

        {/* Table 13: جدول إنذارات السحب التفصيلي */}
        {activeTable === 'withdrawal_detailed' && (
          <div className="overflow-x-auto">
            {report.withdrawalDetailed.length === 0 ? (
              <div className="p-10 text-center text-sm font-semibold text-emerald-600 dark:text-emerald-400">
                لا توجد إنذارات سحب أو وحدات متأخرة تتطلب تدخل الإدارة حالياً.
              </div>
            ) : (
              <table className="w-full text-right border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-900 text-white">
                    <th className="py-3 px-4 font-bold">كود الوحدة</th>
                    <th className="py-3 px-4 font-bold">السيلز</th>
                    <th className="py-3 px-3 text-center font-bold">نوع الإنذار</th>
                    <th className="py-3 px-3 text-center font-bold">العمر (يوم)</th>
                    <th className="py-3 px-4 font-bold">الملاحظات والمشاكل</th>
                    <th className="py-3 px-4 font-bold">الإجراء الإداري المقترح</th>
                    <th className="py-3 px-4 text-left font-bold">معاينة</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                  {report.withdrawalDetailed
                    .filter(
                      (r) =>
                        !q ||
                        `${r.unit.code} ${r.salesName} ${r.warningType} ${r.issues.join(' ')}`
                          .toLowerCase()
                          .includes(q)
                    )
                    .map((r) => (
                      <tr key={r.unit.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                        <td className="py-3 px-4 font-mono-tabular font-extrabold text-slate-900 dark:text-white">
                          {r.unit.code}
                        </td>
                        <td className="py-3 px-4 font-semibold">{r.salesName}</td>
                        <td className="py-3 px-3 text-center">
                          <span
                            className={`px-2 py-0.5 rounded font-bold ${
                              r.warningType === 'إنذار سحب'
                                ? 'bg-rose-500/15 text-rose-600 dark:text-rose-400'
                                : 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                            }`}
                          >
                            {r.warningType}
                          </span>
                        </td>
                        <td className="py-3 px-3 text-center font-mono-tabular font-bold">
                          {r.daysOld}
                        </td>
                        <td className="py-3 px-4 text-slate-700 dark:text-slate-200 max-w-xs">
                          {r.issues.join(' · ')}
                        </td>
                        <td className="py-3 px-4 font-semibold text-[#9c7d1d] dark:text-[#D4AF37]">
                          {r.recommendedAction}
                        </td>
                        <td className="py-3 px-4 text-left">
                          <button
                            type="button"
                            onClick={() => onSelectUnit(r.unit)}
                            className="inline-flex items-center gap-1 text-[#9c7d1d] dark:text-[#D4AF37] font-bold hover:underline cursor-pointer"
                          >
                            <span>فتح</span>
                            <ExternalLink className="w-3 h-3" />
                          </button>
                        </td>
                      </tr>
                    ))}
                </tbody>
              </table>
            )}
          </div>
        )}
      </section>
    </div>
  );
}
