import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowUpLeft,
  BarChart3,
  Calendar,
  Check,
  Database,
  FileSpreadsheet,
  Filter,
  KeyRound,
  LogOut,
  Pencil,
  RefreshCw,
  Search,
  SlidersHorizontal,
  Table2,
  Upload,
  Users,
  X,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  LabelList,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { auth } from '../services/firebaseClient';
import {
  signInWithGoogleSheets,
  subscribeGoogleAccessToken,
} from '../services/googleAuth';
import {
  autoDetectSheetTabs,
  computeMasterDashboardFromWorkbook,
  extractSpreadsheetId,
  fetchMasterWorkbookFromGoogleSheets,
  type LoadedMasterWorkbook,
  type SheetTabMapping,
} from '../services/googleSheetsMaster';
import type {
  DashboardSummary,
  Lead,
  LeadsPerSalesRow,
  PropertyUnit,
  SqcReportRow,
  UserRole,
} from '../types';
import {
  normalizeAgentKey,
  type AdminMotherSnapshot,
} from '../utils/adminMotherCsvParser';

interface DashboardTabProps {
  summary: DashboardSummary | null;
  activeRole: UserRole;
  selectedMonth: number;
  selectedYear: number;
  loading: boolean;
  motherSnapshot?: AdminMotherSnapshot | null;
  leads?: Lead[];
  units?: PropertyUnit[];
  onUploadMotherCsv?: (file: File) => Promise<void>;
  onChangePeriod: (month: number, year: number) => void;
  onUpdateSqcRow: (payload: {
    month: number;
    year: number;
    row_id: string;
    ads: number;
    data: number | null;
    clients: number | null;
    visits: number | null;
  }) => Promise<void>;
  onNavigateTab: (tab: string) => void;
  onToast?: (message: string, tone?: 'success' | 'info' | 'error') => void;
  savedSheetUrl?: string;
  onSaveSheetUrl?: (url: string) => Promise<void>;
}

type LeadsChartMetric = 'distributor_holding_now' | 'mother_base_clients' | 'previews_visits';

const MONTHS = [
  { value: 1, label: '1 — يناير (Jan)' },
  { value: 2, label: '2 — فبراير (Feb)' },
  { value: 3, label: '3 — مارس (Mar)' },
  { value: 4, label: '4 — أبريل (Apr)' },
  { value: 5, label: '5 — مايو (May)' },
  { value: 6, label: '6 — يونيو (Jun)' },
  { value: 7, label: '7 — يوليو (Jul)' },
  { value: 8, label: '8 — أغسطس (Aug)' },
  { value: 9, label: '9 — سبتمبر (Sep)' },
  { value: 10, label: '10 — أكتوبر (Oct)' },
  { value: 11, label: '11 — نوفمبر (Nov)' },
  { value: 12, label: '12 — ديسمبر (Dec)' },
];

export function DashboardTab({
  summary,
  activeRole,
  selectedMonth,
  selectedYear,
  loading,
  motherSnapshot = null,
  leads = [],
  units = [],
  onUploadMotherCsv,
  onChangePeriod,
  onUpdateSqcRow,
  onNavigateTab,
  onToast,
  savedSheetUrl = '',
  onSaveSheetUrl,
}: DashboardTabProps) {
  const [leadsChartMetric, setLeadsChartMetric] =
    useState<LeadsChartMetric>('distributor_holding_now');
  const [sqcSearch, setSqcSearch] = useState('');
  const [selectedSalesFilter, setSelectedSalesFilter] = useState<string>('ALL');
  const [syncLiveMother, setSyncLiveMother] = useState<boolean>(true);
  const [uploadingCsv, setUploadingCsv] = useState(false);
  const csvInputRef = useRef<HTMLInputElement | null>(null);
  const [editingRowId, setEditingRowId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState({ ads: '0', data: '', clients: '', visits: '' });
  const [savingRow, setSavingRow] = useState(false);

  // Google Sheets Live Master Data Center State (token kept strictly in memory)
  const [googleEmail, setGoogleEmail] = useState<string | null>(auth.currentUser?.email ?? null);
  const [googleToken, setGoogleToken] = useState<string | null>(null);
  const [signingInGoogle, setSigningInGoogle] = useState(false);
  const [sheetUrlInput, setSheetUrlInput] = useState(savedSheetUrl);
  const [syncingSheet, setSyncingSheet] = useState(false);
  const [sheetError, setSheetError] = useState<string | null>(null);
  const [workbook, setWorkbook] = useState<LoadedMasterWorkbook | null>(null);
  const [tabMapping, setTabMapping] = useState<SheetTabMapping>({
    dashboardTab: '',
    distributorTab: '',
    motherBaseTab: '',
    previewsTab: '',
    sqcTab: '',
  });
  const [showTabMapper, setShowTabMapper] = useState(false);

  // Toggleable series visibility on the SQC grouped bar chart
  const [visibleSeries, setVisibleSeries] = useState({
    ads: true,
    data: true,
    clients: true,
    visits: true,
  });

  useEffect(() => {
    if (savedSheetUrl && !sheetUrlInput) {
      setSheetUrlInput(savedSheetUrl);
    }
  }, [savedSheetUrl, sheetUrlInput]);

  useEffect(() => {
    const unsub = subscribeGoogleAccessToken((token) => {
      setGoogleToken(token);
      setGoogleEmail(auth.currentUser?.email || auth.currentUser?.displayName || null);
    });
    return () => unsub();
  }, []);

  const handleGoogleConnect = async () => {
    setSigningInGoogle(true);
    setSheetError(null);
    try {
      const res = await signInWithGoogleSheets();
      setGoogleEmail(res.user.email || res.user.displayName || 'Google User');
      setGoogleToken(res.accessToken);
      onToast?.('تم تفعيل تصريح القراءة من Google Sheets. الصق رابط شيت Master Data Center للمزامنة.', 'success');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'تعذر تفعيل تصريح Google Sheets.';
      setSheetError(msg);
      onToast?.(msg, 'error');
    } finally {
      setSigningInGoogle(false);
    }
  };

  const handleCloseSheet = () => {
    setWorkbook(null);
    setSheetError(null);
    onToast?.('تم العودة إلى بيانات Firestore المحفوظة', 'info');
  };

  const handleSyncMasterSheet = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setSheetError(null);
    if (!googleToken) {
      setSheetError('يرجى تفعيل تصريح القراءة من Google Sheets أولاً.');
      return;
    }
    const spreadsheetId = extractSpreadsheetId(sheetUrlInput);
    if (!spreadsheetId) {
      setSheetError('يرجى لصق رابط Google Sheet صحيح (أو معرف الجدول Spreadsheet ID).');
      return;
    }

    setSyncingSheet(true);
    try {
      const loaded = await fetchMasterWorkbookFromGoogleSheets(spreadsheetId, googleToken);
      setWorkbook(loaded);
      const detected = autoDetectSheetTabs(loaded);
      setTabMapping(detected);
      if (onSaveSheetUrl && sheetUrlInput.trim()) {
        onSaveSheetUrl(sheetUrlInput.trim()).catch(() => {});
      }
      onToast?.(
        `تمت قراءة "${loaded.spreadsheetTitle}" بنجاح (${loaded.tabs.length} تبويب). بدّل الشهر (نوفمبر / ديسمبر) للتصفية الفورية.`,
        'success'
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'تعذر قراءة جدول البيانات من Google Sheets.';
      setSheetError(msg);
      onToast?.(msg, 'error');
    } finally {
      setSyncingSheet(false);
    }
  };

  // Dynamically recompute dashboard from live Master workbook whenever Month/Year or tabMapping changes
  const liveComputed = useMemo(() => {
    if (!workbook) return null;
    return computeMasterDashboardFromWorkbook(workbook, tabMapping, selectedMonth, selectedYear, {
      pending_phone_requests: summary?.pending_phone_requests ?? 0,
      total_units: motherSnapshot?.totalCompanyUnits ?? summary?.total_units ?? units.length,
      available_units: summary?.available_units ?? units.filter((u) => u.status === 'متاح').length,
      featured_units: summary?.featured_units ?? units.filter((u) => u.is_featured).length,
      total_leads: leads.length || summary?.total_leads || 0,
    });
  }, [workbook, tabMapping, selectedMonth, selectedYear, summary, motherSnapshot, units, leads.length]);

  const isLiveSheetMode = Boolean(liveComputed);

  // Dynamically sync Dashboard KPIs, SQC Data, and Leads with Admin Master Mother Database + live CRM leads/units + Sales filter
  const { activeSummary, availableSalesFilterNames } = useMemo(() => {
    const base = liveComputed?.summary ?? summary;
    if (!base) {
      return { activeSummary: null, availableSalesFilterNames: [] as string[] };
    }

    let nextLeadsRows: LeadsPerSalesRow[] = base.leads_per_sales.map((r) => ({ ...r }));
    let nextSqcRows: SqcReportRow[] = base.sqc_report.map((r) => ({ ...r }));

    if (!isLiveSheetMode && syncLiveMother) {
      // 1. Sync SQC Data column dynamically with real Admin Master Mother Database (1,010 units across 23 sales agents)
      if (motherSnapshot && motherSnapshot.salesCounts.length > 0) {
        const motherByKey = new Map(
          motherSnapshot.salesCounts.map((s) => [normalizeAgentKey(s.salesName), s])
        );
        const matchedKeys = new Set<string>();

        nextSqcRows = nextSqcRows
          .filter((r) => normalizeAgentKey(r.sales_r) !== 'spare')
          .map((row) => {
            const key = normalizeAgentKey(row.sales_r);
            const m = motherByKey.get(key);
            if (!m) return row;
            matchedKeys.add(key);
            return {
              ...row,
              data: m.activeUnits,
            };
          });

        // Include remaining real agents from Admin Master Mother Database not in the static SQC list
        for (const m of motherSnapshot.salesCounts) {
          const key = normalizeAgentKey(m.salesName);
          if (matchedKeys.has(key) || m.activeUnits <= 0) continue;
          nextSqcRows.push({
            id: `mother_${key.replace(/\s+/g, '_')}`,
            sales_r: m.salesName,
            sales_d: m.salesName,
            ads: 0,
            data: m.activeUnits,
            clients: null,
            visits: null,
          });
        }
      }

      // 2. Sync live CRM leads (created/updated in selected month or live added leads) into Leads per sales & KPIs
      if (leads.length > 0) {
        const liveByKey = new Map<
          string,
          { displayName: string; total: number; holding: number; interested: number; previews: number }
        >();

        for (const lead of leads) {
          const dt = new Date(lead.created_at);
          const matchesSelectedPeriod =
            !Number.isNaN(dt.getTime()) &&
            dt.getMonth() + 1 === selectedMonth &&
            dt.getFullYear() === selectedYear;
          // In Dec 2026 (default live workspace month), include all current CRM leads; in other months, filter by month/year
          if (!matchesSelectedPeriod && !(selectedMonth === 12 && selectedYear === 2026)) {
            continue;
          }
          const rawName = lead.assigned_sales_name || 'غير محدد';
          const key = normalizeAgentKey(rawName);
          const entry = liveByKey.get(key) || {
            displayName: rawName,
            total: 0,
            holding: 0,
            interested: 0,
            previews: 0,
          };
          entry.total += 1;
          if (lead.status === 'جديد') entry.holding += 1;
          if (lead.status === 'متابعة' || lead.status === 'معاينة') entry.interested += 1;
          if (lead.status === 'معاينة' || lead.status === 'تم البيع') entry.previews += 1;
          liveByKey.set(key, entry);
        }

        const matchedLeadKeys = new Set<string>();
        nextLeadsRows = nextLeadsRows.map((row) => {
          const key = normalizeAgentKey(row.sales_name);
          const live = liveByKey.get(key);
          if (!live) return row;
          matchedLeadKeys.add(key);
          return {
            ...row,
            distributor_first_transfer: Math.max(row.distributor_first_transfer, live.holding),
            distributor_holding_now: Math.max(row.distributor_holding_now, live.holding),
            mother_base_clients: Math.max(row.mother_base_clients, live.total),
            mother_base_interested: Math.max(row.mother_base_interested, live.interested),
            previews_visits: Math.max(row.previews_visits, live.previews),
          };
        });

        for (const [key, live] of liveByKey.entries()) {
          if (matchedLeadKeys.has(key)) continue;
          nextLeadsRows.push({
            id: `live_lps_${key.replace(/\s+/g, '_')}`,
            sales_name: live.displayName,
            distributor_first_transfer: live.holding,
            distributor_transferred_to: 0,
            distributor_holding_now: live.holding,
            mother_base_clients: live.total,
            mother_base_interested: live.interested,
            previews_visits: live.previews,
          });
        }
      }
    }

    // Build Sales Filter dropdown options from all agents present in SQC / Admin Mother / Leads
    const salesOptionMap = new Map<string, string>();
    for (const r of nextSqcRows) {
      const k = normalizeAgentKey(r.sales_r);
      if (k && k !== 'spare' && !salesOptionMap.has(k)) salesOptionMap.set(k, r.sales_r);
    }
    for (const r of nextLeadsRows) {
      if (r.sales_name === 'Blank / unknown name') continue;
      const k = normalizeAgentKey(r.sales_name);
      if (k && !salesOptionMap.has(k)) salesOptionMap.set(k, r.sales_name);
    }
    const availableSalesFilterNames = Array.from(salesOptionMap.values());

    // 3. Apply Sales Filter dynamically across KPIs, Tables, and Charts
    if (selectedSalesFilter !== 'ALL') {
      const targetKey = normalizeAgentKey(selectedSalesFilter);
      nextLeadsRows = nextLeadsRows.filter(
        (r) => normalizeAgentKey(r.sales_name) === targetKey
      );
      nextSqcRows = nextSqcRows.filter((r) => normalizeAgentKey(r.sales_r) === targetKey);
    }

    const leads_totals = {
      distributor_first_transfer: nextLeadsRows.reduce((s, r) => s + r.distributor_first_transfer, 0),
      distributor_transferred_to: nextLeadsRows.reduce(
        (s, r) => s + (r.distributor_transferred_to ?? 0),
        0
      ),
      distributor_holding_now: nextLeadsRows.reduce((s, r) => s + r.distributor_holding_now, 0),
      mother_base_clients: nextLeadsRows.reduce((s, r) => s + r.mother_base_clients, 0),
      mother_base_interested: nextLeadsRows.reduce((s, r) => s + r.mother_base_interested, 0),
      previews_visits: nextLeadsRows.reduce((s, r) => s + r.previews_visits, 0),
    };

    const sqc_totals = {
      ads: nextSqcRows.reduce((s, r) => s + r.ads, 0),
      data: nextSqcRows.reduce((s, r) => s + (r.data ?? 0), 0),
      clients: nextSqcRows.reduce((s, r) => s + (r.clients ?? 0), 0),
      visits: nextSqcRows.reduce((s, r) => s + (r.visits ?? 0), 0),
    };

    const computedSummary: DashboardSummary = {
      ...base,
      distributor_leads: leads_totals.distributor_first_transfer,
      mother_base_clients: leads_totals.mother_base_clients,
      previews: leads_totals.previews_visits,
      sqc_ads: sqc_totals.ads,
      sqc_data: sqc_totals.data,
      sqc_clients: sqc_totals.clients,
      sqc_visits: sqc_totals.visits,
      total_units: motherSnapshot?.totalCompanyUnits ?? base.total_units,
      total_leads: leads.length || base.total_leads,
      leads_per_sales: nextLeadsRows,
      leads_totals,
      sqc_report: nextSqcRows,
      sqc_totals,
    };

    return { activeSummary: computedSummary, availableSalesFilterNames };
  }, [
    liveComputed,
    summary,
    isLiveSheetMode,
    syncLiveMother,
    motherSnapshot,
    leads,
    selectedMonth,
    selectedYear,
    selectedSalesFilter,
  ]);

  const canEdit =
    (activeRole === 'CEO' || activeRole === 'ADMIN') && !isLiveSheetMode && !syncLiveMother;

  const handleUploadCsvFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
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

  const leadsChartData = useMemo(() => {
    if (!activeSummary) return [];
    return activeSummary.leads_per_sales
      .filter((r) => r.sales_name !== 'Blank / unknown name')
      .map((r) => ({
        name: r.sales_name,
        value: r[leadsChartMetric],
      }));
  }, [activeSummary, leadsChartMetric]);

  const filteredSqcRows = useMemo(() => {
    if (!activeSummary) return [];
    const q = sqcSearch.trim().toLowerCase();
    if (!q) return activeSummary.sqc_report;
    return activeSummary.sqc_report.filter(
      (r) => r.sales_r.toLowerCase().includes(q) || r.sales_d.toLowerCase().includes(q)
    );
  }, [activeSummary, sqcSearch]);

  const sqcChartData = useMemo(() => {
    if (!activeSummary) return [];
    return activeSummary.sqc_report.map((r) => ({
      name: r.sales_r,
      ads: r.ads,
      data: r.data ?? 0,
      clients: r.clients ?? 0,
      visits: r.visits ?? 0,
    }));
  }, [activeSummary]);

  const startEditRow = (row: SqcReportRow) => {
    setEditingRowId(row.id);
    setEditDraft({
      ads: String(row.ads),
      data: row.data === null ? '' : String(row.data),
      clients: row.clients === null ? '' : String(row.clients),
      visits: row.visits === null ? '' : String(row.visits),
    });
  };

  const handleSaveRow = async (rowId: string) => {
    setSavingRow(true);
    try {
      await onUpdateSqcRow({
        month: selectedMonth,
        year: selectedYear,
        row_id: rowId,
        ads: Math.max(0, Number(editDraft.ads) || 0),
        data: editDraft.data.trim() === '' ? null : Math.max(0, Number(editDraft.data) || 0),
        clients:
          editDraft.clients.trim() === '' ? null : Math.max(0, Number(editDraft.clients) || 0),
        visits: editDraft.visits.trim() === '' ? null : Math.max(0, Number(editDraft.visits) || 0),
      });
      setEditingRowId(null);
    } finally {
      setSavingRow(false);
    }
  };

  if ((loading && !activeSummary) || !activeSummary) {
    return (
      <div className="space-y-6">
        <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-6 gap-3">
          {[1, 2, 3, 4, 5, 6].map((n) => (
            <div
              key={n}
              className="h-24 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#1E293B] animate-pulse"
            />
          ))}
        </div>
        <div className="h-80 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#1E293B] animate-pulse" />
        <div className="h-96 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#1E293B] animate-pulse" />
      </div>
    );
  }

  const kpiCards = [
    {
      label: 'Distributor leads',
      sub: 'ليدز الموزع',
      value: activeSummary.distributor_leads,
      accent: 'text-sky-600 dark:text-sky-400',
    },
    {
      label: 'Mother Base clients',
      sub: 'عملاء القاعدة الأم',
      value: activeSummary.mother_base_clients,
      accent: 'text-slate-900 dark:text-white',
    },
    {
      label: 'SQC Ads',
      sub: 'إعلانات SQC',
      value: activeSummary.sqc_ads,
      accent: 'text-blue-600 dark:text-blue-400',
    },
    {
      label: 'SQC Data',
      sub: 'داتا SQC',
      value: activeSummary.sqc_data,
      accent: 'text-rose-600 dark:text-rose-400',
    },
    {
      label: 'SQC Clients',
      sub: 'عملاء SQC',
      value: activeSummary.sqc_clients,
      accent: 'text-amber-600 dark:text-[#D4AF37]',
    },
    {
      label: 'SQC Visits',
      sub: 'معاينات SQC',
      value: activeSummary.sqc_visits,
      accent: 'text-emerald-600 dark:text-emerald-400',
    },
  ];

  const leadsChartTitles: Record<LeadsChartMetric, string> = {
    distributor_holding_now: 'Distributor leads per sales (holding now)',
    mother_base_clients: 'Mother Base clients per sales',
    previews_visits: 'Previews / Visits per sales',
  };

  return (
    <div className="space-y-7">
      {/* Executive Header + Month / Year / Sales Filter Strip */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#1E293B] p-5 flex flex-col xl:flex-row xl:items-center justify-between gap-4">
        <div>
          <p className="text-xs font-bold text-[#9c7d1d] dark:text-[#D4AF37] mb-1">
            {workbook
              ? `${workbook.spreadsheetTitle} · Live Google Sheets`
              : syncLiveMother && motherSnapshot
                ? `متزامن حياً مع ${motherSnapshot.sourceName} (${motherSnapshot.totalCompanyUnits.toLocaleString('en-US')} وحدة) + CRM`
                : 'Master Data Center — Monthly SQC Report'}
          </p>
          <h1 className="text-2xl font-extrabold text-slate-900 dark:text-white tracking-tight">
            لوحة المتابعة التنفيذية وتقرير SQC الشهري
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {/* Dynamic Live Sync Mode Toggle */}
          {!isLiveSheetMode && (
            <div className="inline-flex items-center p-0.5 rounded-lg bg-slate-100 dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800">
              <button
                type="button"
                onClick={() => setSyncLiveMother(true)}
                className={`px-2.5 py-1.5 rounded-md text-xs font-extrabold cursor-pointer transition-colors whitespace-nowrap ${
                  syncLiveMother
                    ? 'bg-[#D4AF37] text-[#0F172A]'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                تزامن حي مع Admin Mother
              </button>
              <button
                type="button"
                onClick={() => setSyncLiveMother(false)}
                className={`px-2.5 py-1.5 rounded-md text-xs font-extrabold cursor-pointer transition-colors whitespace-nowrap ${
                  !syncLiveMother
                    ? 'bg-[#D4AF37] text-[#0F172A]'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                تعديل SQC يدوياً
              </button>
            </div>
          )}

          {/* Sales Agent Dynamic Filter */}
          <div className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0F172A] px-2.5 py-1.5">
            <Filter className="w-3.5 h-3.5 text-[#D4AF37] shrink-0" />
            <select
              aria-label="تصفية لوحة المتابعة حسب السيلز"
              value={selectedSalesFilter}
              onChange={(e) => setSelectedSalesFilter(e.target.value)}
              className="bg-transparent text-xs font-extrabold text-slate-900 dark:text-white focus:outline-none"
            >
              <option value="ALL">كل السيلز ({availableSalesFilterNames.length})</option>
              {availableSalesFilterNames.map((name) => (
                <option key={name} value={name}>
                  {name}
                </option>
              ))}
            </select>
          </div>

          {/* Month / Year Selectors matching Master Data Center */}
          <div className="inline-flex items-center gap-2 rounded-lg border border-[#D4AF37]/40 bg-[#D4AF37]/10 px-3 py-1.5">
            <Calendar className="w-4 h-4 text-[#9c7d1d] dark:text-[#D4AF37] shrink-0" />
            <label
              htmlFor="dash-month"
              className="text-xs font-extrabold text-slate-700 dark:text-amber-100 whitespace-nowrap"
            >
              الشهر / Month
            </label>
            <select
              id="dash-month"
              value={selectedMonth}
              onChange={(e) => onChangePeriod(Number(e.target.value), selectedYear)}
              className="bg-white dark:bg-[#0F172A] border border-slate-300 dark:border-slate-700 rounded-md px-2.5 py-1 text-xs font-extrabold font-mono-tabular text-slate-900 dark:text-white focus:outline-none focus:border-[#D4AF37]"
            >
              {MONTHS.map((m) => (
                <option key={m.value} value={m.value}>
                  {m.label}
                </option>
              ))}
            </select>

            <span className="h-4 w-px bg-[#D4AF37]/40 mx-0.5" />

            <label
              htmlFor="dash-year"
              className="text-xs font-extrabold text-slate-700 dark:text-amber-100 whitespace-nowrap"
            >
              السنة / Year
            </label>
            <select
              id="dash-year"
              value={selectedYear}
              onChange={(e) => onChangePeriod(selectedMonth, Number(e.target.value))}
              className="bg-white dark:bg-[#0F172A] border border-slate-300 dark:border-slate-700 rounded-md px-2.5 py-1 text-xs font-extrabold font-mono-tabular text-slate-900 dark:text-white focus:outline-none focus:border-[#D4AF37]"
            >
              {activeSummary.available_years.map((y) => (
                <option key={y} value={y}>
                  {y}
                </option>
              ))}
            </select>
          </div>

          {activeSummary.pending_phone_requests > 0 && (
            <button
              type="button"
              onClick={() => onNavigateTab('phone_requests')}
              className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-[#D4AF37] text-[#0F172A] text-xs font-extrabold hover:bg-[#c5a02e] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <KeyRound className="w-3.5 h-3.5 shrink-0" />
              <span>
                <span className="font-mono-tabular">{activeSummary.pending_phone_requests}</span>{' '}
                طلبات أرقام
              </span>
              <ArrowUpLeft className="w-3.5 h-3.5 shrink-0" />
            </button>
          )}
        </div>
      </div>

      {/* Live Admin Master Mother Database Executive Strip (Admin & CEO) */}
      {motherSnapshot && (activeRole === 'CEO' || activeRole === 'ADMIN') && (
        <section className="rounded-xl border border-[#D4AF37]/35 bg-white dark:bg-[#1E293B] p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-extrabold text-slate-900 dark:text-white">
              <Database className="w-4 h-4 text-[#D4AF37]" />
              <span>
                مؤشرات Admin Master Mother Database الحية (تتحدث تلقائياً مع تحديث الشيت أو CSV)
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {onUploadMotherCsv && (
                <>
                  <input
                    ref={csvInputRef}
                    type="file"
                    accept=".csv,text/csv"
                    onChange={handleUploadCsvFile}
                    className="hidden"
                  />
                  <button
                    type="button"
                    disabled={uploadingCsv}
                    onClick={() => csvInputRef.current?.click()}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#D4AF37] hover:bg-[#c5a02e] text-[#0F172A] text-xs font-extrabold cursor-pointer disabled:opacity-60"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    <span>{uploadingCsv ? 'جاري التحديث...' : 'تحديث CSV (Admin Mother)'}</span>
                  </button>
                </>
              )}
              <button
                type="button"
                onClick={() => onNavigateTab('admin_analysis')}
                className="text-xs font-extrabold text-[#9c7d1d] dark:text-[#D4AF37] hover:underline cursor-pointer"
              >
                فتح التحليلات الإدارية (13 جدول) ←
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <button
              type="button"
              onClick={() => onNavigateTab('admin_analysis')}
              className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0F172A] hover:border-[#D4AF37] p-3 text-right transition-colors cursor-pointer"
            >
              <div className="text-[11px] font-bold text-slate-500 dark:text-slate-400">
                إجمالي وحدات Admin Mother
              </div>
              <div className="text-xl font-extrabold font-mono-tabular text-[#9c7d1d] dark:text-[#D4AF37] mt-0.5">
                {motherSnapshot.totalCompanyUnits.toLocaleString('en-US')}
              </div>
              <div className="text-[10px] text-slate-500 mt-0.5">
                {motherSnapshot.salesCounts.length} سيلز · {motherSnapshot.companyUnitsMatrix.flat.length} تبويب
              </div>
            </button>

            <button
              type="button"
              onClick={() => onNavigateTab('admin_audit')}
              className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0F172A] hover:border-rose-500 p-3 text-right transition-colors cursor-pointer"
            >
              <div className="text-[11px] font-bold text-slate-500 dark:text-slate-400">
                الدوبلكيت والأخطاء والأدوار
              </div>
              <div className="text-xl font-extrabold font-mono-tabular text-rose-600 dark:text-rose-400 mt-0.5">
                {motherSnapshot.duplicatesMatrix.total} / {motherSnapshot.dataErrorsMatrix.total} /{' '}
                {motherSnapshot.floorReviewMatrix.total}
              </div>
              <div className="text-[10px] text-slate-500 mt-0.5">
                دوبلكيت · أخطاء بيانات · مراجعة أدوار
              </div>
            </button>

            <button
              type="button"
              onClick={() => onNavigateTab('admin_analysis')}
              className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0F172A] hover:border-amber-500 p-3 text-right transition-colors cursor-pointer"
            >
              <div className="text-[11px] font-bold text-slate-500 dark:text-slate-400">
                إنذارات السحب والمتابعة
              </div>
              <div className="text-xl font-extrabold font-mono-tabular text-amber-600 dark:text-amber-400 mt-0.5">
                {motherSnapshot.withdrawalDetailedMatrix.grandTotal} /{' '}
                {motherSnapshot.followUpDetailedMatrix.grandTotal}
              </div>
              <div className="text-[10px] text-slate-500 mt-0.5">
                إنذار سحب · وحدة متابعة
              </div>
            </button>

            <button
              type="button"
              onClick={() => onNavigateTab('admin_analysis')}
              className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0F172A] hover:border-sky-500 p-3 text-right transition-colors cursor-pointer"
            >
              <div className="text-[11px] font-bold text-slate-500 dark:text-slate-400">
                بدون صور · بروكر · شير
              </div>
              <div className="text-xl font-extrabold font-mono-tabular text-sky-600 dark:text-sky-400 mt-0.5">
                {motherSnapshot.missingPhotosMatrix.total} / {motherSnapshot.brokersMatrix.total} /{' '}
                {motherSnapshot.sharedAndFlaggedRecords.length}
              </div>
              <div className="text-[10px] text-slate-500 mt-0.5">
                وحدة بدون صور · بروكر · داتا مشتركة
              </div>
            </button>
          </div>
        </section>
      )}

      {/* Live Google Sheets Master Data Center Connector */}
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#1E293B] p-4 space-y-3">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-lg bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center shrink-0">
              <FileSpreadsheet className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
            </div>
            <div>
              <h2 className="text-sm font-extrabold text-slate-900 dark:text-white">
                القراءة الديناميكية المباشرة من شيت Master Data Center (Google Sheets)
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {workbook
                  ? liveComputed?.sourceNoteAr
                  : 'اربط حساب Google والصق رابط شيت Master Data Center لقراءة بيانات نوفمبر وديسمبر وكل الشهور حياً من الشيت.'}
              </p>
            </div>
          </div>

          {!googleToken ? (
            <button
              type="button"
              disabled={signingInGoogle}
              onClick={handleGoogleConnect}
              className="inline-flex items-center justify-center gap-2.5 px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-600 bg-white hover:bg-slate-50 text-slate-800 text-xs font-bold shadow-xs transition-colors cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-60"
            >
              <svg className="w-4 h-4 shrink-0" viewBox="0 0 48 48" aria-hidden="true">
                <path
                  fill="#EA4335"
                  d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
                />
                <path
                  fill="#4285F4"
                  d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
                />
                <path
                  fill="#FBBC05"
                  d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
                />
                <path
                  fill="#34A853"
                  d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
                />
              </svg>
              <span>{signingInGoogle ? 'جاري الربط...' : 'Sign in with Google'}</span>
            </button>
          ) : (
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <span
                className="text-xs font-mono-tabular font-semibold text-emerald-600 dark:text-emerald-400"
                dir="ltr"
              >
                {googleEmail}
              </span>
              {workbook && (
                <>
                  <button
                    type="button"
                    onClick={() => setShowTabMapper((prev) => !prev)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 hover:border-[#D4AF37] text-xs font-bold text-slate-700 dark:text-slate-200 cursor-pointer"
                  >
                    <SlidersHorizontal className="w-3.5 h-3.5 text-[#D4AF37]" />
                    <span>تحديد التبويبات ({workbook.tabs.length})</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleCloseSheet}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 hover:border-rose-500 text-xs font-bold text-slate-500 hover:text-rose-500 cursor-pointer"
                    title="إغلاق الشيت الحي"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    <span>إغلاق الشيت</span>
                  </button>
                </>
              )}
            </div>
          )}
        </div>

        {googleToken && (
          <form onSubmit={handleSyncMasterSheet} className="flex flex-col sm:flex-row gap-2">
            <input
              type="text"
              dir="ltr"
              value={sheetUrlInput}
              onChange={(e) => setSheetUrlInput(e.target.value)}
              placeholder="https://docs.google.com/spreadsheets/d/YOUR_MASTER_SHEET_ID/edit"
              className="flex-1 px-3 py-2 text-xs font-mono-tabular rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0F172A] text-slate-900 dark:text-white focus:outline-none focus:border-[#D4AF37]"
            />
            <button
              type="submit"
              disabled={syncingSheet}
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg bg-[#D4AF37] hover:bg-[#c5a02e] text-[#0F172A] text-xs font-extrabold transition-colors cursor-pointer disabled:opacity-60 whitespace-nowrap"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${syncingSheet ? 'animate-spin' : ''}`} />
              <span>{syncingSheet ? 'جاري المزامنة...' : workbook ? 'تحديث من الشيت' : 'قراءة Master Sheet'}</span>
            </button>
          </form>
        )}

        {sheetError && (
          <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs font-bold text-rose-600 dark:text-rose-300">
            {sheetError}
          </div>
        )}

        {/* Dynamic Tab Mapping Drawer for custom Master Sheet structures */}
        {workbook && showTabMapper && (
          <div className="pt-3 border-t border-slate-200 dark:border-slate-800 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
            {(
              [
                ['dashboardTab', 'تبويب Dashboard'],
                ['distributorTab', 'تبويب Distributor (خام)'],
                ['motherBaseTab', 'تبويب Mother Base (خام)'],
                ['previewsTab', 'تبويب Previews (خام)'],
                ['sqcTab', 'تبويب SQC (خام)'],
              ] as const
            ).map(([key, label]) => (
              <div key={key} className="space-y-1">
                <label className="text-[11px] font-bold text-slate-500 dark:text-slate-400">
                  {label}
                </label>
                <select
                  value={tabMapping[key]}
                  onChange={(e) =>
                    setTabMapping((prev) => ({ ...prev, [key]: e.target.value }))
                  }
                  className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0F172A] text-slate-900 dark:text-white focus:outline-none focus:border-[#D4AF37]"
                >
                  <option value="">— غير محدد (تلقائي) —</option>
                  {workbook.tabs.map((t) => (
                    <option key={t.title} value={t.title}>
                      {t.title} ({t.rows.length} صف)
                    </option>
                  ))}
                </select>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* 6-Column Master Data Center KPI Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-6 gap-3">
        {kpiCards.map((card) => (
          <div
            key={card.label}
            className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#1E293B] px-4 py-3.5 text-center flex flex-col justify-between"
          >
            <div className="text-[11px] font-bold text-slate-600 dark:text-slate-300 leading-tight">
              {card.label}
            </div>
            <div className={`text-2xl sm:text-3xl font-extrabold font-mono-tabular mt-2 ${card.accent}`}>
              {card.value}
            </div>
            <div className="text-[10px] font-medium text-slate-400 dark:text-slate-500 mt-1">
              {card.sub}
            </div>
          </div>
        ))}
      </div>

      {/* Section 1: Leads per sales Table + Distributor leads Horizontal Bar Chart */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-stretch">
        {/* Table: Leads per sales / عدد الليدز لكل سيلز */}
        <section className="xl:col-span-7 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#1E293B] overflow-hidden flex flex-col">
          <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
                <Users className="w-4 h-4 text-[#D4AF37]" />
                <span>Leads per sales / عدد الليدز لكل سيلز</span>
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                توزيع ليدز الموزع وعملاء القاعدة الأم والمعاينات لشهر {selectedMonth} / {selectedYear}
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigateTab('leads')}
              className="text-xs font-bold text-[#9c7d1d] dark:text-[#D4AF37] hover:underline whitespace-nowrap cursor-pointer"
            >
              إدارة الليدز ({activeSummary.total_leads})
            </button>
          </div>

          <div className="overflow-x-auto flex-1">
            <table className="w-full text-right border-collapse text-xs">
              <thead>
                <tr className="bg-slate-900 text-white border-b border-slate-800">
                  <th className="py-3 px-4 font-bold whitespace-nowrap">Sales</th>
                  <th className="py-3 px-2.5 text-center font-bold">
                    Distributor:
                    <br />
                    first transfer
                  </th>
                  <th className="py-3 px-2.5 text-center font-bold">
                    Distributor:
                    <br />
                    transferred to
                  </th>
                  <th className="py-3 px-2.5 text-center font-bold">
                    Distributor:
                    <br />
                    holding now
                  </th>
                  <th className="py-3 px-2.5 text-center font-bold">
                    Mother Base
                    <br />
                    clients
                  </th>
                  <th className="py-3 px-2.5 text-center font-bold">
                    Mother Base
                    <br />
                    interested
                  </th>
                  <th className="py-3 px-3 text-center font-bold">
                    Previews/
                    <br />
                    Visits
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {activeSummary.leads_per_sales.map((row) => {
                  const isBlank = row.sales_name === 'Blank / unknown name';
                  return (
                    <tr
                      key={row.id}
                      className={`hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors ${
                        isBlank ? 'bg-slate-50/70 dark:bg-slate-900/40 italic' : ''
                      }`}
                    >
                      <td className="py-2.5 px-4 font-bold text-slate-900 dark:text-white whitespace-nowrap">
                        {row.sales_name}
                      </td>
                      <td className="py-2.5 px-2.5 text-center font-mono-tabular font-semibold text-slate-700 dark:text-slate-200">
                        {row.distributor_first_transfer}
                      </td>
                      <td className="py-2.5 px-2.5 text-center font-mono-tabular text-slate-500 dark:text-slate-400">
                        {row.distributor_transferred_to === null
                          ? '—'
                          : row.distributor_transferred_to}
                      </td>
                      <td className="py-2.5 px-2.5 text-center font-mono-tabular font-bold text-sky-600 dark:text-sky-400">
                        {row.distributor_holding_now}
                      </td>
                      <td className="py-2.5 px-2.5 text-center font-mono-tabular font-bold text-slate-900 dark:text-white">
                        {row.mother_base_clients}
                      </td>
                      <td className="py-2.5 px-2.5 text-center font-mono-tabular font-semibold text-amber-600 dark:text-[#D4AF37]">
                        {row.mother_base_interested}
                      </td>
                      <td className="py-2.5 px-3 text-center font-mono-tabular font-bold text-emerald-600 dark:text-emerald-400">
                        {row.previews_visits}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot>
                <tr className="bg-[#D4AF37]/20 dark:bg-[#D4AF37]/15 border-t-2 border-[#D4AF37] font-extrabold text-slate-900 dark:text-white">
                  <td className="py-3 px-4 whitespace-nowrap">TOTAL / الإجمالي</td>
                  <td className="py-3 px-2.5 text-center font-mono-tabular">
                    {activeSummary.leads_totals.distributor_first_transfer}
                  </td>
                  <td className="py-3 px-2.5 text-center font-mono-tabular">
                    {activeSummary.leads_totals.distributor_transferred_to}
                  </td>
                  <td className="py-3 px-2.5 text-center font-mono-tabular">
                    {activeSummary.leads_totals.distributor_holding_now}
                  </td>
                  <td className="py-3 px-2.5 text-center font-mono-tabular">
                    {activeSummary.leads_totals.mother_base_clients}
                  </td>
                  <td className="py-3 px-2.5 text-center font-mono-tabular">
                    {activeSummary.leads_totals.mother_base_interested}
                  </td>
                  <td className="py-3 px-3 text-center font-mono-tabular">
                    {activeSummary.leads_totals.previews_visits}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        </section>

        {/* Horizontal Bar Chart: Distributor leads per sales (holding now) */}
        <section className="xl:col-span-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#1E293B] p-5 flex flex-col">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
            <h2 className="text-sm font-extrabold text-slate-900 dark:text-white">
              {leadsChartTitles[leadsChartMetric]}
            </h2>
            <div className="inline-flex items-center gap-1 p-0.5 rounded-lg bg-slate-100 dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800">
              {(
                [
                  ['distributor_holding_now', 'Holding'],
                  ['mother_base_clients', 'Clients'],
                  ['previews_visits', 'Visits'],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setLeadsChartMetric(key)}
                  className={`px-2 py-1 rounded text-[11px] font-bold cursor-pointer transition-colors ${
                    leadsChartMetric === key
                      ? 'bg-white dark:bg-[#1E293B] text-slate-900 dark:text-[#D4AF37]'
                      : 'text-slate-500 dark:text-slate-400'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex-1 min-h-[300px] w-full" dir="ltr">
            <ResponsiveContainer width="100%" height={320}>
              <BarChart
                data={leadsChartData}
                layout="vertical"
                margin={{ top: 6, right: 24, left: 10, bottom: 6 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#334155" opacity={0.25} horizontal={false} />
                <XAxis
                  type="number"
                  allowDecimals={false}
                  tick={{ fill: '#94A3B8', fontSize: 11 }}
                  axisLine={{ stroke: '#475569' }}
                />
                <YAxis
                  type="category"
                  dataKey="name"
                  width={90}
                  tick={{ fill: '#94A3B8', fontSize: 11, fontWeight: 600 }}
                  axisLine={{ stroke: '#475569' }}
                />
                <Tooltip
                  cursor={{ fill: 'rgba(212, 175, 55, 0.08)' }}
                  contentStyle={{
                    backgroundColor: '#0F172A',
                    borderColor: '#334155',
                    borderRadius: '10px',
                    color: '#F8FAFC',
                    fontSize: '12px',
                  }}
                />
                <Bar dataKey="value" name={leadsChartTitles[leadsChartMetric]} fill="#3B82F6" radius={[0, 6, 6, 0]} barSize={22}>
                  <LabelList
                    dataKey="value"
                    position="right"
                    formatter={(v: unknown) => (Number(v) > 0 ? String(v) : '')}
                    style={{ fill: '#94A3B8', fontSize: 11, fontWeight: 700 }}
                  />
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>
      </div>

      {/* Section 2: SQC: Ads / Data / Clients / Visits per sales Grouped Column Chart */}
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#1E293B] p-6 space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
              <BarChart3 className="w-4 h-4 text-[#D4AF37]" />
              <span>SQC: Ads / Data / Clients / Visits per sales</span>
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              مقارنة مرئية لأداء جميع أعضاء المبيعات عبر الإعلانات، الداتا، العملاء، والمعاينات لشهر{' '}
              {selectedMonth} / {selectedYear}
            </p>
          </div>

          {/* Series Filter Toggles matching exact spreadsheet legend colors */}
          <div className="flex flex-wrap items-center gap-2">
            {(
              [
                ['ads', 'إعلانات / Ads', 'bg-[#3B82F6]'],
                ['data', 'داتا / Data', 'bg-[#EF4444]'],
                ['clients', 'عملاء / Clients', 'bg-[#F59E0B]'],
                ['visits', 'معاينات / Visits', 'bg-[#10B981]'],
              ] as const
            ).map(([key, label, dotClass]) => {
              const active = visibleSeries[key];
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => setVisibleSeries((prev) => ({ ...prev, [key]: !prev[key] }))}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-xs font-bold transition-opacity cursor-pointer ${
                    active
                      ? 'border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0F172A] text-slate-800 dark:text-slate-100'
                      : 'border-slate-200 dark:border-slate-800 opacity-45 text-slate-400'
                  }`}
                >
                  <span className={`w-2.5 h-2.5 rounded-sm ${dotClass}`} />
                  <span>{label}</span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="w-full overflow-x-auto" dir="ltr">
          <div className="min-w-[820px] h-[390px]">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={sqcChartData}
                margin={{ top: 24, right: 16, left: 4, bottom: 38 }}
                barCategoryGap="16%"
                barGap={2}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#334155" opacity={0.25} vertical={false} />
                <XAxis
                  dataKey="name"
                  interval={0}
                  angle={-25}
                  textAnchor="end"
                  height={56}
                  tick={{ fill: '#94A3B8', fontSize: 11, fontWeight: 600 }}
                  axisLine={{ stroke: '#475569' }}
                />
                <YAxis
                  tick={{ fill: '#94A3B8', fontSize: 11 }}
                  axisLine={{ stroke: '#475569' }}
                />
                <Tooltip
                  cursor={{ fill: 'rgba(212, 175, 55, 0.08)' }}
                  contentStyle={{
                    backgroundColor: '#0F172A',
                    borderColor: '#334155',
                    borderRadius: '10px',
                    color: '#F8FAFC',
                    fontSize: '12px',
                  }}
                />
                <Legend wrapperStyle={{ fontSize: '12px', paddingTop: '8px' }} />

                {visibleSeries.ads && (
                  <Bar dataKey="ads" name="إعلانات / Ads" fill="#3B82F6" radius={[4, 4, 0, 0]}>
                    <LabelList
                      dataKey="ads"
                      position="top"
                      formatter={(v: unknown) => (Number(v) > 0 ? String(v) : '')}
                      style={{ fill: '#3B82F6', fontSize: 10, fontWeight: 700 }}
                    />
                  </Bar>
                )}
                {visibleSeries.data && (
                  <Bar dataKey="data" name="داتا / Data" fill="#EF4444" radius={[4, 4, 0, 0]}>
                    <LabelList
                      dataKey="data"
                      position="top"
                      formatter={(v: unknown) => (Number(v) > 0 ? String(v) : '')}
                      style={{ fill: '#EF4444', fontSize: 10, fontWeight: 700 }}
                    />
                  </Bar>
                )}
                {visibleSeries.clients && (
                  <Bar dataKey="clients" name="عملاء / Clients" fill="#F59E0B" radius={[4, 4, 0, 0]}>
                    <LabelList
                      dataKey="clients"
                      position="top"
                      formatter={(v: unknown) => (Number(v) > 0 ? String(v) : '')}
                      style={{ fill: '#F59E0B', fontSize: 10, fontWeight: 700 }}
                    />
                  </Bar>
                )}
                {visibleSeries.visits && (
                  <Bar dataKey="visits" name="معاينات / Visits" fill="#10B981" radius={[4, 4, 0, 0]}>
                    <LabelList
                      dataKey="visits"
                      position="top"
                      formatter={(v: unknown) => (Number(v) > 0 ? String(v) : '')}
                      style={{ fill: '#10B981', fontSize: 10, fontWeight: 700 }}
                    />
                  </Bar>
                )}
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </section>

      {/* Section 3: Report SQC (selected month) / تقرير SQC Full Table */}
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#1E293B] overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
              <Table2 className="w-4 h-4 text-[#D4AF37]" />
              <span>Report SQC (selected month) / تقرير SQC</span>
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {isLiveSheetMode
                ? `بيانات مقروءة مباشرة من شيت Master Data Center لشهر ${selectedMonth} / ${selectedYear}`
                : `تفاصيل أرقام كل عضو لشهر ${selectedMonth} / ${selectedYear} — يمكن للإدارة تعديل أي صف مباشرة لإعادة حساب المؤشرات والرسوم البيانية فوراً`}
            </p>
          </div>

          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={sqcSearch}
              onChange={(e) => setSqcSearch(e.target.value)}
              placeholder="بحث باسم السيلز..."
              className="pr-9 pl-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0F172A] text-slate-900 dark:text-white focus:outline-none focus:border-[#D4AF37]"
            />
          </div>
        </div>

        <div className="overflow-x-auto max-h-[500px] overflow-y-auto">
          <table className="w-full text-right border-collapse text-xs">
            <thead className="sticky top-0 z-10">
              <tr className="bg-slate-900 text-white border-b border-slate-800">
                <th className="py-3 px-5 font-bold">Sales R</th>
                <th className="py-3 px-4 font-bold">Sales D</th>
                <th className="py-3 px-4 text-center font-bold">إعلانات / Ads</th>
                <th className="py-3 px-4 text-center font-bold">داتا / Data</th>
                <th className="py-3 px-4 text-center font-bold">عملاء / Clients</th>
                <th className="py-3 px-4 text-center font-bold">معاينات / Visits</th>
                {canEdit && <th className="py-3 px-4 text-left font-bold">تعديل</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
              {filteredSqcRows.map((row) => {
                const isEditing = editingRowId === row.id;
                return (
                  <tr
                    key={row.id}
                    className="hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors"
                  >
                    <td className="py-2.5 px-5 font-bold text-sky-600 dark:text-sky-400 whitespace-nowrap">
                      {row.sales_r}
                    </td>
                    <td className="py-2.5 px-4 font-semibold text-slate-600 dark:text-slate-300 whitespace-nowrap">
                      {row.sales_d}
                    </td>

                    {isEditing ? (
                      <>
                        <td className="py-2 px-2 text-center">
                          <input
                            type="number"
                            min={0}
                            value={editDraft.ads}
                            onChange={(e) =>
                              setEditDraft((prev) => ({ ...prev, ads: e.target.value }))
                            }
                            className="w-16 px-2 py-1 text-center font-mono-tabular rounded border border-[#D4AF37] bg-white dark:bg-[#0F172A] text-slate-900 dark:text-white"
                          />
                        </td>
                        <td className="py-2 px-2 text-center">
                          <input
                            type="number"
                            min={0}
                            value={editDraft.data}
                            onChange={(e) =>
                              setEditDraft((prev) => ({ ...prev, data: e.target.value }))
                            }
                            placeholder="—"
                            className="w-16 px-2 py-1 text-center font-mono-tabular rounded border border-[#D4AF37] bg-white dark:bg-[#0F172A] text-slate-900 dark:text-white"
                          />
                        </td>
                        <td className="py-2 px-2 text-center">
                          <input
                            type="number"
                            min={0}
                            value={editDraft.clients}
                            onChange={(e) =>
                              setEditDraft((prev) => ({ ...prev, clients: e.target.value }))
                            }
                            placeholder="—"
                            className="w-16 px-2 py-1 text-center font-mono-tabular rounded border border-[#D4AF37] bg-white dark:bg-[#0F172A] text-slate-900 dark:text-white"
                          />
                        </td>
                        <td className="py-2 px-2 text-center">
                          <input
                            type="number"
                            min={0}
                            value={editDraft.visits}
                            onChange={(e) =>
                              setEditDraft((prev) => ({ ...prev, visits: e.target.value }))
                            }
                            placeholder="—"
                            className="w-16 px-2 py-1 text-center font-mono-tabular rounded border border-[#D4AF37] bg-white dark:bg-[#0F172A] text-slate-900 dark:text-white"
                          />
                        </td>
                        {canEdit && (
                          <td className="py-2 px-4 text-left whitespace-nowrap">
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                disabled={savingRow}
                                onClick={() => handleSaveRow(row.id)}
                                className="p-1.5 rounded-md bg-[#D4AF37] text-[#0F172A] cursor-pointer disabled:opacity-50"
                                title="حفظ"
                              >
                                <Check className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => setEditingRowId(null)}
                                className="p-1.5 rounded-md border border-slate-300 dark:border-slate-700 text-slate-500 cursor-pointer"
                                title="إلغاء"
                              >
                                <X className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </td>
                        )}
                      </>
                    ) : (
                      <>
                        <td className="py-2.5 px-4 text-center font-mono-tabular font-bold text-blue-600 dark:text-blue-400">
                          {row.ads}
                        </td>
                        <td className="py-2.5 px-4 text-center font-mono-tabular font-semibold text-slate-700 dark:text-slate-200">
                          {row.data === null ? (
                            <span className="text-slate-400 font-normal">
                              {row.empty_label || 'لا يوجد'}
                            </span>
                          ) : (
                            row.data
                          )}
                        </td>
                        <td className="py-2.5 px-4 text-center font-mono-tabular font-semibold text-amber-600 dark:text-[#D4AF37]">
                          {row.clients === null ? (
                            <span className="text-slate-400 font-normal">لا يوجد</span>
                          ) : (
                            row.clients
                          )}
                        </td>
                        <td className="py-2.5 px-4 text-center font-mono-tabular font-bold text-emerald-600 dark:text-emerald-400">
                          {row.visits === null ? (
                            <span className="text-slate-400 font-normal">لا يوجد</span>
                          ) : (
                            row.visits
                          )}
                        </td>
                        {canEdit && (
                          <td className="py-2.5 px-4 text-left whitespace-nowrap">
                            <button
                              type="button"
                              onClick={() => startEditRow(row)}
                              className="inline-flex items-center gap-1 px-2 py-1 rounded border border-slate-200 dark:border-slate-700 hover:border-[#D4AF37] text-[11px] font-bold text-slate-500 dark:text-slate-300 cursor-pointer"
                            >
                              <Pencil className="w-3 h-3 text-[#D4AF37]" />
                              <span>تعديل</span>
                            </button>
                          </td>
                        )}
                      </>
                    )}
                  </tr>
                );
              })}
            </tbody>
            <tfoot className="sticky bottom-0">
              <tr className="bg-[#D4AF37]/25 dark:bg-[#D4AF37]/20 border-t-2 border-[#D4AF37] font-extrabold text-slate-900 dark:text-white">
                <td className="py-3 px-5" colSpan={2}>
                  TOTAL / الإجمالي
                </td>
                <td className="py-3 px-4 text-center font-mono-tabular">
                  {activeSummary.sqc_totals.ads}
                </td>
                <td className="py-3 px-4 text-center font-mono-tabular">
                  {activeSummary.sqc_totals.data}
                </td>
                <td className="py-3 px-4 text-center font-mono-tabular">
                  {activeSummary.sqc_totals.clients}
                </td>
                <td className="py-3 px-4 text-center font-mono-tabular">
                  {activeSummary.sqc_totals.visits}
                </td>
                {canEdit && <td />}
              </tr>
            </tfoot>
          </table>
        </div>
      </section>
    </div>
  );
}
