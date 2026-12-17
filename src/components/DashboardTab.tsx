import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowUpLeft,
  BarChart3,
  Calendar,
  Check,
  Code2,
  Copy,
  ExternalLink,
  FileSpreadsheet,
  Filter,
  KeyRound,
  LogOut,
  Pencil,
  Radio,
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
import firebaseConfig from '../../firebase-applet-config.json';
import { auth } from '../services/firebaseClient';
import {
  signInWithGoogleSheets,
  subscribeGoogleAccessToken,
} from '../services/googleAuth';
import {
  autoDetectSheetTabs,
  buildGoogleAppsScriptAutoSyncCode,
  computeMasterDashboardFromWorkbook,
  DEFAULT_MASTER_DASHBOARD_SHEET_URL,
  extractSpreadsheetId,
  fetchMasterWorkbookFromGoogleSheets,
  fetchPublicGoogleWorkbookFromServer,
  fetchSheetsWebhookUpdates,
  getCachedMasterWorkbook,
  setCachedMasterWorkbook,
  type LoadedMasterWorkbook,
  type SheetTabMapping,
} from '../services/googleSheetsMaster';
import { saveSyncedMonthlyDashboardsToFirestore } from '../services/firestoreData';
import { matchesAnyField, matchesSalesAgent } from '../utils/searchNormalize';
import { buildAdminSheetDataset } from '../utils/adminSheetData';
import { buildLocalPreviewDashboard, resolveSalesTeamByName } from '../data/topdealDefaults';
import type { SheetRepAggregate } from '../services/teamSheetsSync';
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
  driveSyncedUnits?: PropertyUnit[] | null;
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
  autoSyncEnabled?: boolean;
  onToggleAutoSync?: (enabled: boolean) => void;
  onLiveMasterMetricsChange?: (rows: SheetRepAggregate[]) => void;
}

type LeadsChartMetric = 'distributor_holding_now' | 'mother_base_clients' | 'previews_visits';

const MONTHS = [
  { value: 0, label: 'كل الشهور (الكل)' },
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

function parseDateMonthYear(raw: string | null | undefined): { month: number; year: number } | null {
  const clean = String(raw ?? '')
    .trim()
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660));
  if (!clean || clean === '—') return null;

  // YYYY-MM-DD or YYYY/MM/DD (also handles ISO timestamps & Arabic Google Forms timestamps like "12:00:00 ص 2026/10/25")
  const ymd = clean.match(/(\d{4})[/-](\d{1,2})[/-](\d{1,2})/);
  if (ymd) {
    const year = Number(ymd[1]);
    const month = Number(ymd[2]);
    if (month >= 1 && month <= 12) return { month, year };
  }

  // MM/DD/YYYY (Google Sheets US locale, e.g. 10/15/2026, 9/25/2026) or DD/MM/YYYY when first > 12
  const mdy = clean.match(/(\d{1,2})[/-](\d{1,2})[/-](\d{4})/);
  if (mdy) {
    const first = Number(mdy[1]);
    const second = Number(mdy[2]);
    const year = Number(mdy[3]);
    if (first > 12 && second >= 1 && second <= 12) return { month: second, year };
    if (second > 12 && first >= 1 && first <= 12) return { month: first, year };
    if (first >= 1 && first <= 12) return { month: first, year };
  }

  const dt = new Date(clean);
  if (!Number.isNaN(dt.getTime())) {
    return { month: dt.getMonth() + 1, year: dt.getFullYear() };
  }
  return null;
}

function matchesDatePeriod(
  raw: string | null | undefined,
  selectedMonth: number,
  selectedYear: number
): boolean {
  const parsed = parseDateMonthYear(raw);
  if (!parsed) return false;
  if (parsed.year !== selectedYear) return false;
  return selectedMonth === 0 ? true : parsed.month === selectedMonth;
}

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
  autoSyncEnabled = true,
  onToggleAutoSync,
  onLiveMasterMetricsChange,
}: DashboardTabProps) {
  const [leadsChartMetric, setLeadsChartMetric] =
    useState<LeadsChartMetric>('distributor_holding_now');
  const [sqcSearch, setSqcSearch] = useState('');
  const [selectedSalesFilter, setSelectedSalesFilter] = useState<string>('ALL');
  const [syncLiveMother, setSyncLiveMother] = useState<boolean>(false);
  const [uploadingCsv, setUploadingCsv] = useState(false);
  const csvInputRef = useRef<HTMLInputElement | null>(null);
  const autoSyncedRef = useRef(false);
  const [editingRowId, setEditingRowId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState({ ads: '0', data: '', clients: '', visits: '' });
  const [savingRow, setSavingRow] = useState(false);

  // Google Sheets Live Master Data Center State (token kept strictly in memory)
  const [googleEmail, setGoogleEmail] = useState<string | null>(auth.currentUser?.email ?? null);
  const [googleToken, setGoogleToken] = useState<string | null>(null);
  const [signingInGoogle, setSigningInGoogle] = useState(false);
  const initialSheetUrl = (() => {
    if (savedSheetUrl) return savedSheetUrl;
    try {
      const localSaved = window.localStorage.getItem('topdeal_master_sheet_url');
      if (localSaved && localSaved.trim()) return localSaved.trim();
    } catch {
      // Ignore storage error
    }
    return DEFAULT_MASTER_DASHBOARD_SHEET_URL;
  })();

  const [sheetUrlInput, setSheetUrlInput] = useState(initialSheetUrl);
  const [committedSheetUrl, setCommittedSheetUrl] = useState(initialSheetUrl);
  const [syncingSheet, setSyncingSheet] = useState(false);
  const [sheetError, setSheetError] = useState<string | null>(null);
  const [copiedDomain, setCopiedDomain] = useState(false);
  const [workbook, setWorkbook] = useState<LoadedMasterWorkbook | null>(() =>
    getCachedMasterWorkbook(initialSheetUrl)
  );
  const [tabMapping, setTabMapping] = useState<SheetTabMapping>(() => {
    const cached = getCachedMasterWorkbook(initialSheetUrl);
    return cached
      ? autoDetectSheetTabs(cached)
      : {
          dashboardTab: '',
          adsLogTab: '',
          distributorTab: '',
          motherBaseTab: '',
          previewsTab: '',
          sqcTab: '',
        };
  });
  const [showTabMapper, setShowTabMapper] = useState(false);
  const [showDataSources, setShowDataSources] = useState(false);
  const [showAppsScriptPanel, setShowAppsScriptPanel] = useState(false);
  const [scriptSourceType, setScriptSourceType] = useState<'master' | 'farah' | 'abdo' | 'sales_rep'>('master');
  const [copiedAppsScript, setCopiedAppsScript] = useState(false);
  const [lastAutoSyncTime, setLastAutoSyncTime] = useState<string | null>(
    () => getCachedMasterWorkbook(initialSheetUrl)?.fetchedAt ?? null
  );
  const lastWebhookSeqRef = useRef<number>(0);
  const lastAutoPollTsRef = useRef<number>(0);
  const masterSyncInFlightRef = useRef<boolean>(false);

  // Toggleable series visibility on the SQC grouped bar chart
  const [visibleSeries, setVisibleSeries] = useState({
    ads: true,
    data: true,
    clients: true,
    visits: true,
  });

  useEffect(() => {
    if (savedSheetUrl) {
      setSheetUrlInput(savedSheetUrl);
      setCommittedSheetUrl(savedSheetUrl);
      try {
        window.localStorage.setItem('topdeal_master_sheet_url', savedSheetUrl);
      } catch {
        // Ignore storage error
      }
    }
  }, [savedSheetUrl]);

  useEffect(() => {
    const unsub = subscribeGoogleAccessToken((token) => {
      setGoogleToken(token);
      setGoogleEmail(auth.currentUser?.email || auth.currentUser?.displayName || null);
    });
    return () => unsub();
  }, []);

  const applyLoadedWorkbook = (
    loaded: LoadedMasterWorkbook,
    cleanUrl: string,
    silent = false
  ) => {
    setWorkbook(loaded);
    setCachedMasterWorkbook(loaded, cleanUrl);
    setSheetError(null);
    const detected = autoDetectSheetTabs(loaded);
    setTabMapping(detected);
    if (cleanUrl) {
      setCommittedSheetUrl(cleanUrl);
      try {
        window.localStorage.setItem('topdeal_master_sheet_url', cleanUrl);
      } catch {
        // Ignore storage error
      }
    }
    if (onSaveSheetUrl && cleanUrl) {
      onSaveSheetUrl(cleanUrl).catch(() => {});
    }

    if (activeRole === 'CEO' || activeRole === 'ADMIN') {
      const metaFallback = {
        pending_phone_requests: summary?.pending_phone_requests ?? 0,
        total_units: summary?.total_units ?? units.length,
        available_units: summary?.available_units ?? units.filter((u) => u.status === 'متاح').length,
        featured_units: summary?.featured_units ?? units.filter((u) => u.is_featured).length,
        total_leads: leads.length,
      };
      const monthsToSave: Array<{
        month: number;
        year: number;
        leads_per_sales: LeadsPerSalesRow[];
        sqc_report: SqcReportRow[];
      }> = [];
      const persistYear = selectedYear >= 2020 ? selectedYear : 2026;
      for (let m = 1; m <= 12; m++) {
        const computed = computeMasterDashboardFromWorkbook(
          loaded,
          detected,
          m,
          persistYear,
          metaFallback
        );
        const s = computed.summary;
        const hasAnyData =
          s.distributor_leads > 0 ||
          s.mother_base_clients > 0 ||
          s.previews > 0 ||
          s.sqc_ads > 0 ||
          s.sqc_data > 0 ||
          s.sqc_clients > 0 ||
          s.sqc_visits > 0;
        if (hasAnyData) {
          monthsToSave.push({
            month: m,
            year: persistYear,
            leads_per_sales: s.leads_per_sales,
            sqc_report: s.sqc_report,
          });
        }
      }
      if (monthsToSave.length > 0) {
        saveSyncedMonthlyDashboardsToFirestore(monthsToSave).catch(() => {});
      }
    }

    if (!silent) {
      onToast?.(
        `تمت المزامنة الحية مع "${loaded.spreadsheetTitle}" (${loaded.tabs.length} تبويب). بدّل أي شهر لعرض أرقامه الفعلية مباشرة.`,
        'success'
      );
    }
  };

  const syncWorkbookWithToken = async (
    accessToken: string,
    targetUrl: string,
    silent = false
  ): Promise<boolean> => {
    const cleanUrl = targetUrl.trim() || DEFAULT_MASTER_DASHBOARD_SHEET_URL;
    const spreadsheetId = extractSpreadsheetId(cleanUrl);
    if (!spreadsheetId) {
      setSheetError('يرجى لصق رابط Google Sheet صحيح (أو معرف الجدول Spreadsheet ID).');
      return false;
    }

    if (masterSyncInFlightRef.current && silent) return false;
    masterSyncInFlightRef.current = true;
    if (!silent) setSyncingSheet(true);
    if (!silent) setSheetError(null);
    try {
      const loaded = await fetchMasterWorkbookFromGoogleSheets(spreadsheetId, accessToken);
      applyLoadedWorkbook(loaded, cleanUrl, silent);
      setLastAutoSyncTime(new Date().toISOString());
      return true;
    } catch (err) {
      // Automatically fall back to public/shared proxy if OAuth token expired or lacks permission
      try {
        const publicLoaded = await fetchPublicGoogleWorkbookFromServer(cleanUrl);
        applyLoadedWorkbook(publicLoaded, cleanUrl, silent);
        setLastAutoSyncTime(new Date().toISOString());
        return true;
      } catch {
        const msg = err instanceof Error ? err.message : 'تعذر قراءة جدول البيانات من Google Sheets.';
        setSheetError(msg);
        if (!silent) {
          onToast?.(msg, 'error');
        }
        return false;
      }
    } finally {
      masterSyncInFlightRef.current = false;
      if (!silent) setSyncingSheet(false);
    }
  };

  const syncPublicSharedWorkbook = async (targetUrl: string, silent = false) => {
    const cleanUrl = targetUrl.trim() || DEFAULT_MASTER_DASHBOARD_SHEET_URL;
    const spreadsheetId = extractSpreadsheetId(cleanUrl);
    if (!spreadsheetId) {
      if (!silent) {
        setSheetError('يرجى لصق رابط Google Sheet صحيح (أو معرف الجدول Spreadsheet ID).');
      }
      return false;
    }

    if (masterSyncInFlightRef.current && silent) return false;
    masterSyncInFlightRef.current = true;
    if (!silent) setSyncingSheet(true);
    if (!silent) setSheetError(null);
    try {
      const loaded = await fetchPublicGoogleWorkbookFromServer(cleanUrl);
      applyLoadedWorkbook(loaded, cleanUrl, silent);
      setSheetError(null);
      setLastAutoSyncTime(new Date().toISOString());
      return true;
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'تعذر قراءة الشيت المشترك من Google Sheets.';
      setSheetError(msg);
      if (!silent) {
        onToast?.(msg, 'error');
      }
      return false;
    } finally {
      masterSyncInFlightRef.current = false;
      if (!silent) setSyncingSheet(false);
    }
  };

  // Auto-sync Master Data Center immediately if Google OAuth token becomes available
  useEffect(() => {
    if (googleToken && !workbook && !autoSyncedRef.current) {
      autoSyncedRef.current = true;
      void syncWorkbookWithToken(googleToken, committedSheetUrl || DEFAULT_MASTER_DASHBOARD_SHEET_URL, true);
    }
  }, [googleToken, workbook, committedSheetUrl]);

  // Always-On Background Auto-Sync:
  // 1) Polls webhook push snapshots every 20s (instant Apps Script pushes)
  // 2) Polls shared/OAuth Master Sheet every 60s + on browser tab focus/visibilitychange
  useEffect(() => {
    if (!autoSyncEnabled) return;
    let active = true;

    const runMasterAutoSync = async (force = false) => {
      if (!active || masterSyncInFlightRef.current) return;
      const targetUrl = committedSheetUrl || DEFAULT_MASTER_DASHBOARD_SHEET_URL;
      const now = Date.now();
      if (!force && now - lastAutoPollTsRef.current < 12_000) return;
      lastAutoPollTsRef.current = now;

      try {
        const wh = await fetchSheetsWebhookUpdates(lastWebhookSeqRef.current);
        if (!active) return;
        if (wh.seq > lastWebhookSeqRef.current) {
          lastWebhookSeqRef.current = wh.seq;
          if (wh.workbooks.master && wh.workbooks.master.tabs?.length > 0) {
            applyLoadedWorkbook(wh.workbooks.master, targetUrl, true);
            setSheetError(null);
            setLastAutoSyncTime(wh.workbooks.master.fetchedAt || new Date().toISOString());
            return;
          }
        }
      } catch {
        // Ignore transient webhook polling errors
      }

      if (googleToken) {
        await syncWorkbookWithToken(googleToken, targetUrl, true);
      } else {
        await syncPublicSharedWorkbook(targetUrl, true);
      }
    };

    const runWebhookQuickCheck = async () => {
      if (!active) return;
      try {
        const wh = await fetchSheetsWebhookUpdates(lastWebhookSeqRef.current);
        if (!active) return;
        if (wh.seq > lastWebhookSeqRef.current) {
          lastWebhookSeqRef.current = wh.seq;
          if (wh.workbooks.master && wh.workbooks.master.tabs?.length > 0) {
            applyLoadedWorkbook(
              wh.workbooks.master,
              committedSheetUrl || DEFAULT_MASTER_DASHBOARD_SHEET_URL,
              true
            );
            setSheetError(null);
            setLastAutoSyncTime(wh.workbooks.master.fetchedAt || new Date().toISOString());
          }
        }
      } catch {
        // Ignore transient errors
      }
    };

    void runMasterAutoSync(true);

    const sheetTimer = setInterval(() => {
      void runMasterAutoSync();
    }, 60_000);

    const webhookTimer = setInterval(() => {
      void runWebhookQuickCheck();
    }, 20_000);

    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        void runMasterAutoSync();
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('focus', onVisibility);

    return () => {
      active = false;
      clearInterval(sheetTimer);
      clearInterval(webhookTimer);
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('focus', onVisibility);
    };
  }, [autoSyncEnabled, googleToken, committedSheetUrl]);

  // 1-click Master Sync without forcing blocked OAuth popups first!
  const handleQuickSyncMasterSheet = async () => {
    const targetUrl = sheetUrlInput.trim() || DEFAULT_MASTER_DASHBOARD_SHEET_URL;
    setCommittedSheetUrl(targetUrl);
    lastAutoPollTsRef.current = 0;
    setSheetError(null);

    if (googleToken) {
      const ok = await syncWorkbookWithToken(googleToken, targetUrl, false);
      if (!ok) {
        setShowDataSources(true);
      }
      return;
    }

    // Step 1: Check if Google Apps Script already pushed a live snapshot to the webhook
    try {
      const wh = await fetchSheetsWebhookUpdates(0);
      if (wh.workbooks.master && wh.workbooks.master.tabs?.length > 0) {
        lastWebhookSeqRef.current = wh.seq;
        applyLoadedWorkbook(wh.workbooks.master, targetUrl, false);
        setLastAutoSyncTime(wh.workbooks.master.fetchedAt || new Date().toISOString());
        return;
      }
    } catch {
      // Fall through to shared-link fetch
    }

    // Step 2: Try zero-login shared Google Sheet proxy
    const ok = await syncPublicSharedWorkbook(targetUrl, false);
    if (!ok) {
      setShowDataSources(true);
      setShowAppsScriptPanel(true);
    }
  };

  const handleGoogleConnect = async () => {
    const targetUrl = sheetUrlInput.trim() || DEFAULT_MASTER_DASHBOARD_SHEET_URL;
    setCommittedSheetUrl(targetUrl);
    lastAutoPollTsRef.current = 0;
    setSheetError(null);
    setSigningInGoogle(true);
    try {
      const res = await signInWithGoogleSheets();
      setGoogleEmail(res.user.email || res.user.displayName || 'Google User');
      setGoogleToken(res.accessToken);
      await syncWorkbookWithToken(res.accessToken, targetUrl, false);
      setLastAutoSyncTime(new Date().toISOString());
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
    setCachedMasterWorkbook(null, committedSheetUrl);
    setSheetError(null);
    onToast?.('تم العودة إلى بيانات Firestore المحفوظة', 'info');
  };

  const handleSyncMasterSheet = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const targetUrl = sheetUrlInput.trim() || DEFAULT_MASTER_DASHBOARD_SHEET_URL;
    setCommittedSheetUrl(targetUrl);
    lastAutoPollTsRef.current = 0;
    if (googleToken) {
      await syncWorkbookWithToken(googleToken, targetUrl, false);
      return;
    }
    await handleQuickSyncMasterSheet();
  };

  useEffect(() => {
    setEditingRowId(null);
  }, [selectedMonth, selectedYear]);

  // Only inspect real CRM & Admin Mother records (exclude Google Drive folders so Drive archives never pollute monthly SQC Data)
  const sheetDataset = useMemo(
    () =>
      buildAdminSheetDataset({
        units,
        driveSyncedUnits: null,
        motherSnapshot,
      }),
    [units, motherSnapshot]
  );

  // Dynamically recompute dashboard from live Master workbook whenever Month/Year or tabMapping changes
  const liveComputed = useMemo(() => {
    if (!workbook) return null;
    const periodLeadsCount = leads.filter((l) =>
      matchesDatePeriod(l.created_at, selectedMonth, selectedYear)
    ).length;
    return computeMasterDashboardFromWorkbook(workbook, tabMapping, selectedMonth, selectedYear, {
      pending_phone_requests: summary?.pending_phone_requests ?? 0,
      total_units: motherSnapshot?.totalCompanyUnits ?? summary?.total_units ?? units.length,
      available_units: summary?.available_units ?? units.filter((u) => u.status === 'متاح').length,
      featured_units: summary?.featured_units ?? units.filter((u) => u.is_featured).length,
      total_leads: periodLeadsCount,
    });
  }, [workbook, tabMapping, selectedMonth, selectedYear, summary, motherSnapshot, units, leads]);

  const isLiveSheetMode = Boolean(liveComputed);

  useEffect(() => {
    if (!onLiveMasterMetricsChange || !liveComputed?.summary) return;
    const rows: SheetRepAggregate[] = [];
    for (const sqc of liveComputed.summary.sqc_report) {
      const name = (sqc.sales_r || sqc.sales_d || '').trim();
      if (!name || name === '—' || name === '-') continue;
      rows.push({
        sales_name: name,
        team_id: resolveSalesTeamByName(name),
        ads: sqc.ads ?? 0,
        data: sqc.data ?? 0,
        clients: sqc.clients ?? 0,
        visits: sqc.visits ?? 0,
      });
    }
    for (const lps of liveComputed.summary.leads_per_sales) {
      const name = (lps.sales_name || '').trim();
      if (!name || name === '—' || name === '-') continue;
      rows.push({
        sales_name: name,
        team_id: resolveSalesTeamByName(name),
        ads: 0,
        data: 0,
        clients: lps.mother_base_clients || lps.distributor_holding_now || 0,
        visits: lps.previews_visits || 0,
      });
    }
    if (rows.length > 0) {
      onLiveMasterMetricsChange(rows);
    }
  }, [liveComputed, onLiveMasterMetricsChange]);
  const isAllMonths = selectedMonth === 0;
  const periodLabel = isAllMonths ? `سنة ${selectedYear}` : `شهر ${selectedMonth} / ${selectedYear}`;

  // Dynamically sync Dashboard KPIs, SQC Data, and Leads strictly for the selected Month/Year + Sales filter
  const { activeSummary, availableSalesFilterNames } = useMemo(() => {
    const isSyntheticSqcAgent = (name: string) => {
      const lower = name.trim().toLowerCase();
      return (
        !lower ||
        lower === '—' ||
        lower === '-' ||
        lower === 'spare' ||
        lower.includes('drive') ||
        lower.includes('قاعدة بيانات ريسيل')
      );
    };

    const base =
      liveComputed?.summary ??
      (summary && summary.month === selectedMonth && summary.year === selectedYear
        ? summary
        : buildLocalPreviewDashboard(selectedMonth, selectedYear, {
            pending_phone_requests: summary?.pending_phone_requests ?? 0,
            total_units: summary?.total_units ?? units.length,
            available_units: summary?.available_units ?? units.filter((u) => u.status === 'متاح').length,
            featured_units: summary?.featured_units ?? units.filter((u) => u.is_featured).length,
            total_leads: summary?.total_leads ?? leads.length,
          }));

    if (!base) {
      return { activeSummary: null, availableSalesFilterNames: [] as string[] };
    }

    let nextLeadsRows: LeadsPerSalesRow[] = base.leads_per_sales.map((r) => ({ ...r }));
    let nextSqcRows: SqcReportRow[] = base.sqc_report
      .filter((r) => !isSyntheticSqcAgent(r.sales_r))
      .map((r) => ({ ...r }));

    // Leads strictly matching the selected Month & Year
    const periodLeads = leads.filter((lead) =>
      matchesDatePeriod(lead.created_at, selectedMonth, selectedYear)
    );

    if (!isLiveSheetMode && syncLiveMother) {
      // 1. Sync SQC Data column:
      // - In "All Months / 2026" mode, sync with cumulative Admin Master Mother counts (1,010 units)
      // - In a specific Month/Year (e.g. Oct 2026, Nov 2026, Dec 2026), keep that month's actual SQC rows
      //   and augment only with real human-assigned dated CRM/Mother records (NEVER Drive folders).
      if (isAllMonths && selectedYear === 2026 && motherSnapshot && motherSnapshot.salesCounts.length > 0) {
        const motherByKey = new Map(
          motherSnapshot.salesCounts.map((s) => [normalizeAgentKey(s.salesName), s])
        );
        const matchedKeys = new Set<string>();

        nextSqcRows = nextSqcRows.map((row) => {
          const key = normalizeAgentKey(row.sales_r);
          const m = motherByKey.get(key);
          if (!m) return row;
          matchedKeys.add(key);
          return {
            ...row,
            data: m.activeUnits,
          };
        });

        for (const m of motherSnapshot.salesCounts) {
          const key = normalizeAgentKey(m.salesName);
          if (matchedKeys.has(key) || m.activeUnits <= 0 || isSyntheticSqcAgent(m.salesName)) {
            continue;
          }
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
      } else {
        // Strictly count real human-assigned dated records matching selectedMonth / selectedYear
        const periodUnitsByAgent = new Map<string, { displayName: string; count: number }>();
        for (const row of sheetDataset.rows) {
          if (row.sourceKind === 'DRIVE_UNIT') continue;
          if (!matchesDatePeriod(row.lastUpdate, selectedMonth, selectedYear)) continue;
          const rawName = (row.salesName || '').trim();
          if (isSyntheticSqcAgent(rawName)) continue;
          const key = normalizeAgentKey(rawName);
          if (!key) continue;
          const entry = periodUnitsByAgent.get(key) || { displayName: rawName, count: 0 };
          entry.count += 1;
          periodUnitsByAgent.set(key, entry);
        }

        const matchedKeys = new Set<string>();
        nextSqcRows = nextSqcRows.map((row) => {
          const key = normalizeAgentKey(row.sales_r);
          const dated = periodUnitsByAgent.get(key);
          if (!dated) return row;
          matchedKeys.add(key);
          return {
            ...row,
            data: Math.max(row.data ?? 0, dated.count),
          };
        });

        for (const [key, dated] of periodUnitsByAgent.entries()) {
          if (matchedKeys.has(key) || dated.count <= 0) continue;
          nextSqcRows.push({
            id: `period_${selectedYear}_${selectedMonth}_${key.replace(/\s+/g, '_')}`,
            sales_r: dated.displayName,
            sales_d: dated.displayName,
            ads: 0,
            data: dated.count,
            clients: null,
            visits: null,
          });
        }
      }

      // 2. Sync live CRM leads strictly matching selectedMonth / selectedYear
      if (periodLeads.length > 0) {
        const liveByKey = new Map<
          string,
          { displayName: string; total: number; holding: number; interested: number; previews: number }
        >();

        for (const lead of periodLeads) {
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
    const effectiveSalesFilter =
      selectedSalesFilter !== 'ALL' &&
      availableSalesFilterNames.some(
        (n) => normalizeAgentKey(n) === normalizeAgentKey(selectedSalesFilter)
      )
        ? selectedSalesFilter
        : 'ALL';

    if (effectiveSalesFilter !== 'ALL') {
      const targetKey = normalizeAgentKey(effectiveSalesFilter);
      nextLeadsRows = nextLeadsRows.filter(
        (r) => normalizeAgentKey(r.sales_name) === targetKey
      );
      nextSqcRows = nextSqcRows.filter(
        (r) =>
          normalizeAgentKey(r.sales_r) === targetKey ||
          normalizeAgentKey(r.sales_d) === targetKey
      );
    }

    const filteredPeriodLeadsCount =
      effectiveSalesFilter === 'ALL'
        ? periodLeads.length
        : periodLeads.filter((l) => matchesSalesAgent(l.assigned_sales_name, effectiveSalesFilter))
            .length;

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

    const useExactSheetKpis = isLiveSheetMode && effectiveSalesFilter === 'ALL';

    const computedSummary: DashboardSummary = {
      ...base,
      distributor_leads: useExactSheetKpis
        ? base.distributor_leads
        : leads_totals.distributor_holding_now || leads_totals.distributor_first_transfer,
      mother_base_clients: useExactSheetKpis
        ? base.mother_base_clients
        : leads_totals.mother_base_clients,
      previews: useExactSheetKpis ? base.previews : leads_totals.previews_visits,
      sqc_ads: useExactSheetKpis ? base.sqc_ads : sqc_totals.ads,
      sqc_data: useExactSheetKpis ? base.sqc_data : sqc_totals.data,
      sqc_clients: useExactSheetKpis ? base.sqc_clients : sqc_totals.clients,
      sqc_visits: useExactSheetKpis ? base.sqc_visits : sqc_totals.visits,
      total_units: isAllMonths && selectedYear === 2026
        ? motherSnapshot?.totalCompanyUnits ?? base.total_units
        : sqc_totals.data,
      total_leads: Math.max(filteredPeriodLeadsCount, leads_totals.mother_base_clients),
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
    sheetDataset.rows,
    leads,
    units,
    selectedMonth,
    selectedYear,
    isAllMonths,
    selectedSalesFilter,
  ]);

  const canEdit =
    (activeRole === 'CEO' || activeRole === 'ADMIN') &&
    !isLiveSheetMode &&
    !syncLiveMother &&
    !isAllMonths;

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

  useEffect(() => {
    if (
      selectedSalesFilter !== 'ALL' &&
      availableSalesFilterNames.length > 0 &&
      !availableSalesFilterNames.some(
        (n) => normalizeAgentKey(n) === normalizeAgentKey(selectedSalesFilter)
      )
    ) {
      setSelectedSalesFilter('ALL');
    }
  }, [selectedSalesFilter, availableSalesFilterNames]);

  const filteredSqcRows = useMemo(() => {
    if (!activeSummary) return [];
    if (!sqcSearch.trim()) return activeSummary.sqc_report;
    return activeSummary.sqc_report.filter((r) =>
      matchesAnyField([r.sales_r, r.sales_d], sqcSearch)
    );
  }, [activeSummary, sqcSearch]);

  const filteredSqcTotals = useMemo(
    () => ({
      ads: filteredSqcRows.reduce((s, r) => s + r.ads, 0),
      data: filteredSqcRows.reduce((s, r) => s + (r.data ?? 0), 0),
      clients: filteredSqcRows.reduce((s, r) => s + (r.clients ?? 0), 0),
      visits: filteredSqcRows.reduce((s, r) => s + (r.visits ?? 0), 0),
    }),
    [filteredSqcRows]
  );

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
      label: 'Previews',
      sub: 'المعاينات',
      value: activeSummary.previews,
      accent: 'text-indigo-600 dark:text-indigo-400',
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
    <div className="space-y-6">
      {/* Clean Page Header & Essential Controls */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white tracking-tight">
            لوحة المتابعة وتقرير SQC
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            {workbook
              ? liveComputed?.sourceNoteAr || `${workbook.spreadsheetTitle} · متصل حياً بـ Google Sheets`
              : 'اضغط "مزامنة Master Data Center" لقراءة الأرقام الفعلية لكل الشهور مباشرة من Google Sheets'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Always-On Auto-Sync Toggle / Status */}
          <button
            type="button"
            onClick={() => {
              if (autoSyncEnabled && !workbook && sheetError) {
                setShowDataSources(true);
                return;
              }
              onToggleAutoSync?.(!autoSyncEnabled);
            }}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
              autoSyncEnabled && !workbook && sheetError
                ? 'border-amber-500/40 bg-amber-500/10 text-amber-800 dark:text-amber-300'
                : autoSyncEnabled
                  ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                  : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] text-slate-600 dark:text-slate-300'
            }`}
          >
            <Radio
              className={`w-3.5 h-3.5 ${
                autoSyncEnabled && !workbook && sheetError
                  ? 'text-amber-500'
                  : autoSyncEnabled
                    ? 'text-emerald-500 animate-pulse'
                    : 'text-slate-400'
              }`}
            />
            <span>
              {autoSyncEnabled && !workbook && sheetError
                ? 'الشيت خاص — اضغط لضبط المزامنة'
                : autoSyncEnabled
                  ? `مزامنة دائمة: مفعّلة${lastAutoSyncTime ? ` · ${lastAutoSyncTime.slice(11, 16)}` : ''}`
                  : 'المزامنة الدائمة: متوقفة'}
            </span>
          </button>

          {/* Direct 1-Click Master Data Center Live Sync Button (no forced OAuth popup) */}
          <button
            type="button"
            disabled={signingInGoogle || syncingSheet}
            onClick={handleQuickSyncMasterSheet}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-bold transition-colors cursor-pointer whitespace-nowrap disabled:opacity-60 ${
              workbook
                ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/15'
                : 'border-emerald-600 bg-emerald-600 text-white hover:bg-emerald-700'
            }`}
          >
            <RefreshCw
              className={`w-3.5 h-3.5 ${signingInGoogle || syncingSheet ? 'animate-spin' : ''}`}
            />
            <span>
              {signingInGoogle
                ? 'جاري تسجيل الدخول...'
                : syncingSheet
                  ? 'جاري قراءة الشيت...'
                  : workbook
                    ? 'تحديث Master Data Center'
                    : 'مزامنة Master Data Center'}
            </span>
          </button>
          {/* Sales Agent Filter */}
          <div className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] px-2.5 py-1.5">
            <Filter className="w-3.5 h-3.5 text-slate-400 shrink-0" />
            <select
              aria-label="تصفية لوحة المتابعة حسب السيلز"
              value={selectedSalesFilter}
              onChange={(e) => setSelectedSalesFilter(e.target.value)}
              className="bg-transparent text-xs font-semibold text-slate-800 dark:text-slate-100 focus:outline-none"
            >
              <option value="ALL">كل السيلز ({availableSalesFilterNames.length})</option>
              {availableSalesFilterNames.map((name) => (
                <option key={name} value={name}>
                  {name}
                </option>
              ))}
            </select>
          </div>

          {/* Month / Year Selector */}
          <div className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] px-2.5 py-1.5">
            <Calendar className="w-3.5 h-3.5 text-slate-400 shrink-0" />
            <select
              id="dash-month"
              aria-label="الشهر"
              value={selectedMonth}
              onChange={(e) => onChangePeriod(Number(e.target.value), selectedYear)}
              className="bg-transparent text-xs font-semibold font-mono-tabular text-slate-800 dark:text-slate-100 focus:outline-none"
            >
              {MONTHS.map((m) => (
                <option key={m.value} value={m.value}>
                  {m.label}
                </option>
              ))}
            </select>
            <span className="text-slate-300 dark:text-slate-700" aria-hidden="true">/</span>
            <select
              id="dash-year"
              aria-label="السنة"
              value={selectedYear}
              onChange={(e) => onChangePeriod(selectedMonth, Number(e.target.value))}
              className="bg-transparent text-xs font-semibold font-mono-tabular text-slate-800 dark:text-slate-100 focus:outline-none"
            >
              {activeSummary.available_years.map((y) => (
                <option key={y} value={y}>
                  {y}
                </option>
              ))}
            </select>
          </div>

          {/* Collapsible Data Sources & Sheet Settings Button */}
          <button
            type="button"
            onClick={() => setShowDataSources((v) => !v)}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
              showDataSources
                ? 'border-slate-900 bg-slate-900 text-white dark:border-[#D4AF37] dark:bg-[#D4AF37]/15 dark:text-[#E5C158]'
                : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] text-slate-700 dark:text-slate-200 hover:border-slate-300 dark:hover:border-slate-700'
            }`}
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
            <span>مصادر البيانات</span>
          </button>

          {activeSummary.pending_phone_requests > 0 && (
            <button
              type="button"
              onClick={() => onNavigateTab('phone_requests')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-rose-600/10 hover:bg-rose-600/15 text-rose-700 dark:text-rose-300 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <KeyRound className="w-3.5 h-3.5 shrink-0" />
              <span className="font-mono-tabular">{activeSummary.pending_phone_requests} طلبات</span>
              <ArrowUpLeft className="w-3.5 h-3.5 shrink-0" />
            </button>
          )}
        </div>
      </div>

      {/* Actionable Sync Notice when Master Sheet is blocked (403 Private / 404 Not Found) */}
      {!workbook && sheetError && !showDataSources && (
        <div className="rounded-xl border border-amber-500/35 bg-amber-500/10 px-4 py-3 flex flex-col md:flex-row md:items-center justify-between gap-3 text-xs">
          <div className="text-amber-900 dark:text-amber-200 font-semibold leading-relaxed">
            <span className="font-extrabold">تعذر مزامنة Master Data Center تلقائياً: </span>
            {sheetError}
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={signingInGoogle}
              onClick={handleGoogleConnect}
              className="px-3 py-1.5 rounded-lg bg-slate-900 dark:bg-[#D4AF37] text-white dark:text-[#0F172A] font-extrabold cursor-pointer disabled:opacity-60 whitespace-nowrap"
            >
              {signingInGoogle ? 'جاري الربط...' : 'دخول Google لقراءة الشيت الخاص'}
            </button>
            <button
              type="button"
              onClick={() => {
                setShowDataSources(true);
                setShowAppsScriptPanel(true);
              }}
              className="px-3 py-1.5 rounded-lg border border-amber-600/30 bg-white/80 dark:bg-[#111827] text-amber-900 dark:text-amber-200 font-bold cursor-pointer whitespace-nowrap"
            >
              تغيير الرابط / كود Apps Script
            </button>
          </div>
        </div>
      )}

      {/* Expandable Data Sources Panel (Live Sync Mode + CSV Upload + Google Sheets Connector) */}
      {showDataSources && (
        <section className="rounded-xl border border-slate-200/80 dark:border-slate-800/80 bg-white dark:bg-[#111827] p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-100 dark:border-slate-800/80">
            <div className="flex flex-wrap items-center gap-2">
              {!isLiveSheetMode && (
                <div className="inline-flex items-center p-0.5 rounded-lg bg-slate-100 dark:bg-[#0B1120] border border-slate-200/80 dark:border-slate-800">
                  <button
                    type="button"
                    onClick={() => setSyncLiveMother(true)}
                    className={`px-3 py-1.5 rounded-md text-xs font-semibold cursor-pointer transition-colors whitespace-nowrap ${
                      syncLiveMother
                        ? 'bg-white dark:bg-[#1E293B] text-slate-900 dark:text-white shadow-xs'
                        : 'text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    تزامن حي مع Admin Mother
                  </button>
                  <button
                    type="button"
                    onClick={() => setSyncLiveMother(false)}
                    className={`px-3 py-1.5 rounded-md text-xs font-semibold cursor-pointer transition-colors whitespace-nowrap ${
                      !syncLiveMother
                        ? 'bg-white dark:bg-[#1E293B] text-slate-900 dark:text-white shadow-xs'
                        : 'text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    تعديل SQC يدوياً
                  </button>
                </div>
              )}

              {onUploadMotherCsv && (activeRole === 'CEO' || activeRole === 'ADMIN') && (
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
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:border-[#D4AF37] text-slate-700 dark:text-slate-200 text-xs font-semibold cursor-pointer disabled:opacity-60"
                  >
                    <Upload className="w-3.5 h-3.5 text-[#D4AF37]" />
                    <span>{uploadingCsv ? 'جاري التحديث...' : 'تحديث CSV (Admin Mother)'}</span>
                  </button>
                </>
              )}
            </div>

            <button
              type="button"
              onClick={() => setShowDataSources(false)}
              className="text-xs font-medium text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
            >
              إغلاق
            </button>
          </div>

          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <FileSpreadsheet className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
              <div>
                <h2 className="text-xs font-bold text-slate-900 dark:text-white">
                  الربط المباشر بشيت Master Data Center (Google Sheets)
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {workbook
                    ? liveComputed?.sourceNoteAr
                    : 'اربط حساب Google والصق رابط الشيت لقراءة جميع الشهور حياً.'}
                </p>
              </div>
            </div>

            {!googleToken ? (
              <button
                type="button"
                disabled={signingInGoogle}
                onClick={handleGoogleConnect}
                className="inline-flex items-center justify-center gap-2 px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white hover:bg-slate-50 text-slate-800 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-60"
              >
                <svg className="w-3.5 h-3.5 shrink-0" viewBox="0 0 48 48" aria-hidden="true">
                  <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
                  <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
                  <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
                  <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
                </svg>
                <span>{signingInGoogle ? 'جاري الربط...' : 'Sign in with Google'}</span>
              </button>
            ) : (
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <span className="text-xs font-mono-tabular text-emerald-600 dark:text-emerald-400" dir="ltr">
                  {googleEmail}
                </span>
                {workbook && (
                  <>
                    <button
                      type="button"
                      onClick={() => setShowTabMapper((prev) => !prev)}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
                    >
                      <span>التبويبات ({workbook.tabs.length})</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleCloseSheet}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-500 hover:text-rose-500 cursor-pointer"
                    >
                      <LogOut className="w-3.5 h-3.5" />
                      <span>إغلاق الشيت</span>
                    </button>
                  </>
                )}
              </div>
            )}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (googleToken) {
                void handleSyncMasterSheet();
              } else {
                void syncPublicSharedWorkbook(sheetUrlInput);
              }
            }}
            className="flex flex-col sm:flex-row gap-2"
          >
            <input
              type="text"
              dir="ltr"
              value={sheetUrlInput}
              onChange={(e) => setSheetUrlInput(e.target.value)}
              placeholder="https://docs.google.com/spreadsheets/d/YOUR_MASTER_SHEET_ID/edit"
              className="flex-1 px-3 py-2 text-xs font-mono-tabular rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B1120] text-slate-900 dark:text-white focus:outline-none focus:border-[#D4AF37]"
            />
            <button
              type="submit"
              disabled={syncingSheet}
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg bg-[#D4AF37] hover:bg-[#c5a02e] text-[#0F172A] text-xs font-bold transition-colors cursor-pointer disabled:opacity-60 whitespace-nowrap"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${syncingSheet ? 'animate-spin' : ''}`} />
              <span>
                {syncingSheet
                  ? 'جاري المزامنة...'
                  : googleToken
                    ? workbook
                      ? 'تحديث الشيت'
                      : 'قراءة الشيت'
                    : 'مزامنة رابط مشترك (بدون دخول)'}
              </span>
            </button>
          </form>

          {sheetError && (
            <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs font-medium text-rose-700 dark:text-rose-300 space-y-2.5">
              <div>{sheetError}</div>
              <div className="rounded-lg border border-rose-500/20 bg-white/80 dark:bg-[#0F172A]/80 p-3 space-y-2 text-slate-700 dark:text-slate-200">
                <div className="font-bold text-slate-900 dark:text-white">
                  طريقتان لتشغيل المزامنة الدائمة بدون تسجيل دخول Google في كل مرة:
                </div>
                <div className="text-[11px] leading-relaxed">
                  <strong>1) الأسهل (ثانية واحدة):</strong> في Google Sheets اضغط{' '}
                  <span className="font-bold">Share → General access → Anyone with the link (Viewer)</span>{' '}
                  وسيقرأ التطبيق كل التبويبات والأرقام تلقائياً كل 60 ثانية بدون دخول.
                </div>
                <div className="text-[11px] leading-relaxed">
                  <strong>2) لإبقاء الشيت خاص 100%:</strong> افتح{' '}
                  <span className="font-bold">Extensions → Apps Script</span> داخل الشيت والصق كود المزامنة الدائمة بالأسفل مرة واحدة ليُرسل التحديثات تلقائياً للتطبيق.
                </div>
                {(sheetError.includes('Authorized Domains') || sheetError.includes('unauthorized-domain')) && (
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <code
                      dir="ltr"
                      className="px-2 py-1 rounded bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-[11px] font-mono-tabular break-all"
                    >
                      {typeof window !== 'undefined' ? window.location.hostname : ''}
                    </code>
                    <button
                      type="button"
                      onClick={async () => {
                        const host = typeof window !== 'undefined' ? window.location.hostname : '';
                        try {
                          await navigator.clipboard.writeText(host);
                          setCopiedDomain(true);
                          onToast?.('تم نسخ النطاق! الصقه في Firebase Authorized domains', 'success');
                          setTimeout(() => setCopiedDomain(false), 2200);
                        } catch {
                          onToast?.('تعذر النسخ التلقائي', 'error');
                        }
                      }}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-900 dark:bg-slate-700 text-white text-[11px] font-bold cursor-pointer"
                    >
                      {copiedDomain ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                      <span>{copiedDomain ? 'تم النسخ' : 'نسخ النطاق'}</span>
                    </button>
                    <a
                      href={`https://console.firebase.google.com/project/${firebaseConfig.projectId}/authentication/settings`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#D4AF37] text-[#0F172A] text-[11px] font-extrabold"
                    >
                      <ExternalLink className="w-3 h-3" />
                      <span>فتح Authorized domains في Firebase</span>
                    </a>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Always-On Google Apps Script Push Helper (Works for Private Sheets & Google Forms without OAuth verification) */}
          <div className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => setShowAppsScriptPanel((v) => !v)}
                className="inline-flex items-center gap-1.5 text-xs font-extrabold text-[#9c7d1d] dark:text-[#D4AF37] hover:underline cursor-pointer"
              >
                <Code2 className="w-4 h-4" />
                <span>
                  {showAppsScriptPanel
                    ? 'إخفاء كود المزامنة الدائمة (Google Apps Script)'
                    : 'كود المزامنة الدائمة للشيتات الخاصة (Apps Script · بدون دخول Google)'}
                </span>
              </button>
              <span className="text-[11px] text-slate-500 dark:text-slate-400">
                يُركّب مرة واحدة داخل الشيت ويدفع أي تعديل تلقائياً للتطبيق
              </span>
            </div>

            {showAppsScriptPanel && (
              <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B1120] p-3.5 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <label className="text-xs font-bold text-slate-700 dark:text-slate-200">
                      نوع الشيت:
                    </label>
                    <select
                      value={scriptSourceType}
                      onChange={(e) =>
                        setScriptSourceType(
                          e.target.value as 'master' | 'farah' | 'abdo' | 'sales_rep'
                        )
                      }
                      className="px-2.5 py-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#111827] text-xs font-bold text-slate-900 dark:text-white"
                    >
                      <option value="master">Master Data Center</option>
                      <option value="farah">شيت فريق فرح (Farah_lead_report)</option>
                      <option value="abdo">شيت فريق عبده (abdo-lead-report)</option>
                      <option value="sales_rep">شيت سيلز / تقرير معاينات</option>
                    </select>
                  </div>
                  <button
                    type="button"
                    onClick={async () => {
                      const webhookEndpoint =
                        typeof window !== 'undefined'
                          ? `${window.location.origin}/api/sheets/webhook`
                          : '/api/sheets/webhook';
                      const code = buildGoogleAppsScriptAutoSyncCode(
                        webhookEndpoint,
                        scriptSourceType
                      );
                      try {
                        await navigator.clipboard.writeText(code);
                        setCopiedAppsScript(true);
                        onToast?.(
                          'تم نسخ كود Apps Script! الصقه في Extensions ← Apps Script داخل الشيت.',
                          'success'
                        );
                        setTimeout(() => setCopiedAppsScript(false), 2400);
                      } catch {
                        onToast?.('تعذر النسخ التلقائي', 'error');
                      }
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#D4AF37] hover:bg-[#c5a02e] text-[#0F172A] text-xs font-extrabold cursor-pointer"
                  >
                    {copiedAppsScript ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{copiedAppsScript ? 'تم نسخ الكود' : 'نسخ كود Apps Script'}</span>
                  </button>
                </div>
                <pre
                  dir="ltr"
                  className="max-h-48 overflow-auto rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-950 text-emerald-300 p-3 text-[11px] font-mono-tabular leading-relaxed"
                >
                  {buildGoogleAppsScriptAutoSyncCode(
                    typeof window !== 'undefined'
                      ? `${window.location.origin}/api/sheets/webhook`
                      : 'https://YOUR_APP_URL/api/sheets/webhook',
                    scriptSourceType
                  )}
                </pre>
              </div>
            )}
          </div>

          {workbook && showTabMapper && (
            <div className="pt-3 border-t border-slate-100 dark:border-slate-800 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2.5">
              {(
                [
                  ['dashboardTab', 'تبويب Dashboard'],
                  ['distributorTab', 'تبويب Distributor'],
                  ['motherBaseTab', 'تبويب Mother Base'],
                  ['previewsTab', 'تبويب Previews'],
                  ['adsLogTab', 'تبويب Ads_Log'],
                  ['sqcTab', 'تبويب SQC'],
                ] as const
              ).map(([key, label]) => (
                <div key={key} className="space-y-1">
                  <label className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                    {label}
                  </label>
                  <select
                    value={tabMapping[key]}
                    onChange={(e) =>
                      setTabMapping((prev) => ({ ...prev, [key]: e.target.value }))
                    }
                    className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B1120] text-slate-900 dark:text-white focus:outline-none focus:border-[#D4AF37]"
                  >
                    <option value="">تلقائي</option>
                    {workbook.tabs.map((t) => (
                      <option key={t.title} value={t.title}>
                        {t.title} ({t.rows.length})
                      </option>
                    ))}
                  </select>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* Helpful Notice when selected Month/Year has zero SQC & Leads activity */}
      {activeSummary.distributor_leads === 0 &&
        activeSummary.mother_base_clients === 0 &&
        activeSummary.previews === 0 &&
        activeSummary.sqc_ads === 0 &&
        activeSummary.sqc_data === 0 &&
        activeSummary.sqc_clients === 0 &&
        activeSummary.sqc_visits === 0 && (
          <div className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-[#111827] px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="text-slate-600 dark:text-slate-300 font-medium">
              {!workbook
                ? `لجلب الأرقام الفعلية لـ ${periodLabel} مباشرة من شيت Master Data Center، اضغط على زر المزامنة.`
                : `لا توجد بيانات مسجلة في ${periodLabel}${selectedSalesFilter !== 'ALL' ? ` للسيلز "${selectedSalesFilter}"` : ''}.`}
            </span>
            <div className="flex flex-wrap items-center gap-2">
              {!workbook && (
                <button
                  type="button"
                  disabled={signingInGoogle || syncingSheet}
                  onClick={handleQuickSyncMasterSheet}
                  className="px-2.5 py-1 rounded-md bg-emerald-600 hover:bg-emerald-700 font-bold text-white cursor-pointer disabled:opacity-60"
                >
                  {signingInGoogle || syncingSheet ? 'جاري المزامنة...' : 'مزامنة Master Data Center'}
                </button>
              )}
              <button
                type="button"
                onClick={() => onChangePeriod(9, 2026)}
                className="px-2.5 py-1 rounded-md border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 font-bold text-slate-700 dark:text-slate-200 cursor-pointer"
              >
                سبتمبر 2026
              </button>
              <button
                type="button"
                onClick={() => onChangePeriod(0, 2026)}
                className="px-2.5 py-1 rounded-md border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 font-bold text-slate-700 dark:text-slate-200 cursor-pointer"
              >
                عرض إجمالي 2026
              </button>
              <button
                type="button"
                onClick={() => onChangePeriod(12, 2026)}
                className="px-2.5 py-1 rounded-md bg-[#D4AF37] hover:bg-[#c5a02e] font-bold text-[#0F172A] cursor-pointer"
              >
                ديسمبر 2026
              </button>
            </div>
          </div>
        )}

      {/* 7-Column Master Data Center KPI Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 xl:grid-cols-7 gap-3">
        {kpiCards.map((card) => (
          <div
            key={card.label}
            className="rounded-xl border border-slate-200/80 dark:border-slate-800/80 bg-white dark:bg-[#111827] px-4 py-4 flex flex-col justify-between"
          >
            <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400 leading-tight">
              {card.sub}
            </div>
            <div className={`text-2xl font-bold font-mono-tabular mt-2 ${card.accent}`}>
              {card.value}
            </div>
            <div className="text-[10px] text-slate-400 dark:text-slate-500 mt-1 truncate">
              {card.label}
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
                توزيع ليدز الموزع وعملاء القاعدة الأم والمعاينات لـ {periodLabel}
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
                      key={`${selectedYear}-${selectedMonth}-${row.id}`}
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
                key={`leads-chart-${selectedYear}-${selectedMonth}-${selectedSalesFilter}-${leadsChartMetric}`}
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
              مقارنة مرئية لأداء جميع أعضاء المبيعات عبر الإعلانات، الداتا، العملاء، والمعاينات لـ{' '}
              {periodLabel}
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
                key={`sqc-chart-${selectedYear}-${selectedMonth}-${selectedSalesFilter}`}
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
                ? `بيانات مقروءة مباشرة من شيت Master Data Center لـ ${periodLabel}`
                : isAllMonths
                  ? `تجميع إجمالي أرقام كل عضو لـ ${periodLabel}`
                  : `تفاصيل أرقام كل عضو لـ ${periodLabel} — يمكن للإدارة تعديل أي صف مباشرة لإعادة حساب المؤشرات والرسوم البيانية فوراً`}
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
                    key={`${selectedYear}-${selectedMonth}-${row.id}`}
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
              {filteredSqcRows.length === 0 && (
                <tr>
                  <td
                    colSpan={canEdit ? 7 : 6}
                    className="py-8 px-4 text-center text-xs text-slate-500 dark:text-slate-400"
                  >
                    لا يوجد سيلز مطابق لبحثك في تقرير SQC.
                    {sqcSearch.trim() !== '' && (
                      <button
                        type="button"
                        onClick={() => setSqcSearch('')}
                        className="mr-2 font-extrabold text-[#9c7d1d] dark:text-[#D4AF37] hover:underline cursor-pointer"
                      >
                        مسح البحث
                      </button>
                    )}
                  </td>
                </tr>
              )}
            </tbody>
            <tfoot className="sticky bottom-0">
              <tr className="bg-[#D4AF37]/25 dark:bg-[#D4AF37]/20 border-t-2 border-[#D4AF37] font-extrabold text-slate-900 dark:text-white">
                <td className="py-3 px-5" colSpan={2}>
                  TOTAL / الإجمالي
                </td>
                <td className="py-3 px-4 text-center font-mono-tabular">
                  {filteredSqcTotals.ads}
                </td>
                <td className="py-3 px-4 text-center font-mono-tabular">
                  {filteredSqcTotals.data}
                </td>
                <td className="py-3 px-4 text-center font-mono-tabular">
                  {filteredSqcTotals.clients}
                </td>
                <td className="py-3 px-4 text-center font-mono-tabular">
                  {filteredSqcTotals.visits}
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
