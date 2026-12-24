import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  BarChart3,
  Bell,
  Bot,
  Building2,
  CalendarDays,
  CheckCircle2,
  ClipboardCheck,
  ClipboardList,
  Database,
  Eye,
  FilePlus2,
  FileSpreadsheet,
  Hammer,
  Home,
  KeyRound,
  LayoutDashboard,
  LogOut,
  Menu,
  Moon,
  PlusCircle,
  Search,
  ShieldAlert,
  Star,
  Sun,
  UserCheck,
  UserCog,
  Users,
  X,
} from 'lucide-react';
import { AdminAnalysisTab } from './components/AdminAnalysisTab';
import { AdminAuditTab } from './components/AdminAuditTab';
import { AdminSheetTab } from './components/AdminSheetTab';
import { DashboardTab } from './components/DashboardTab';
import { InsightsBoard } from './components/InsightsBoard';
import { BuyerRequestModal, SellerUnitModal } from './components/IntakeModals';
import { LeadsTab, type LeadFeedbackSubmitPayload } from './components/LeadsTab';
import { LoginScreen } from './components/LoginScreen';
import { MasterDatabaseTab } from './components/MasterDatabaseTab';
import { OfflineIndicator } from './components/OfflineIndicator';
import { PermissionsTab } from './components/PermissionsTab';
import { PhoneRequestsTab } from './components/PhoneRequestsTab';
import { PresentationBookingTab } from './components/PresentationBookingTab';
import { PresentationFollowUp } from './components/PresentationFollowUp';
import { addPresentationToSheet, boardToBookings, fetchPresentationBoard } from './services/presentationBoard';
import {
  addDistributedLead,
  appStatusToSheet,
  assignDistributedLead,
  distributedToLeads,
  fetchDistributedLeads,
  sendDistributedFeedback,
  setDistributedStatus,
  phoneKey as distPhoneKey,
  type DistributedBoard,
} from './services/distributedLeads';
import { PropertyCatalogTab, type DriveSyncMeta } from './components/PropertyCatalogTab';
import { FeaturedUnitsTab, NominateFeaturedDialog, NOMINATION_SENT_TOAST, nominationBlockReason } from './components/FeaturedUnitsTab';
import { MobileInstallBanner, PWAInstallButton } from './components/PWAInstallButton';
import { AddSalesFormModal, RegisterDataLauncherModal } from './components/SalesFormsModal';
import { SalesReportsTab } from './components/SalesReportsTab';
import { TeamFollowUpTab } from './components/TeamFollowUpTab';
import { TopDealLogo } from './components/TopDealLogo';
import { UnitModal } from './components/UnitModal';
import { WhatsAppMatchingBotTab } from './components/WhatsAppMatchingBotTab';
import {
  buildLocalPreviewDashboard,
  createLocalPreviewAuditExtras,
  createSeedInspections,
  createSeedLeads,
  createSeedPresentationBookings,
  createSeedSalesAllocations,
  createSeedSalesEvaluations,
  createSeedSalesInspections,
  createSeedSalesTasks,
  createSeedTeamMembers,
  createSeedTeamRepPerformance,
  createSeedUnits,
  DEFAULT_ABDO_SHEET_URL,
  repairKnownSheetUrl,
  DEFAULT_FARAH_SHEET_URL,
  DEFAULT_RESPONDER_FORM_URL,
  generateTopDealUnitCode,
  IMG_FACADE,
  IMG_HALF,
  IMG_LIVING,
  IMG_VILLA,
  SALES_REPORT_FIXED_CONFIGS,
  TOP_DEAL_CODE_MATRIX,
  TOP_DEAL_PREFIX_LEGEND,
} from './data/topdealDefaults';
import { testFirestoreConnection } from './services/firebaseClient';
import { appendEntryToRepSheet, revealUnitOwnerPhone } from './services/repSheetWriteback';
import { isLoginEmailForSalesEmail } from './data/repReportSheets';
import {
  createLeadInFirestore,
  createPresentationBookingInFirestore,
  createSalesEvaluationInFirestore,
  createSalesFormInFirestore,
  createSalesInspectionInFirestore,
  createSalesTaskInFirestore,
  createTeamMemberInFirestore,
  createUnitInFirestore,
  createUnitPhoneRequestInFirestore,
  decidePhoneRequestInFirestore,
  deleteSalesFormInFirestore,
  fetchLeadsForUser,
  fetchMasterDatabaseFromFirestore,
  fetchMonthlyDashboardFromFirestore,
  fetchPhoneRequestsForUser,
  fetchPresentationBookingsFromFirestore,
  fetchSalesEvaluationsForUser,
  fetchSalesFormsForUser,
  fetchSalesInspectionsFromFirestore,
  fetchSalesReportConfigsFromFirestore,
  fetchSalesTasksForUser,
  fetchTeamMembersFromFirestore,
  fetchUnitsForUser,
  getAppMeta,
  importMasterMotherDatabaseToFirestore,
  initializeTopDealBaseline,
  resolveSignedInProfile,
  saveSalesReportConfigInFirestore,
  saveSheetUrlMeta,
  subscribeLeadsForUser,
  subscribeSalesInspectionsFromFirestore,
  subscribeSalesReportConfigsFromFirestore,
  updateAllocationInFirestore,
  updateLeadFollowUpInFirestore,
  updateLeadStatusInFirestore,
  updateMonthlyDashboardSqcInFirestore,
  updatePresentationBookingStatusInFirestore,
  updateSalesInspectionStatusInFirestore,
  updateSalesTaskStatusInFirestore,
  updateTeamMemberInFirestore,
  updateUnitInFirestore,
  type AppMetaState,
  type LeadWithDocId,
  type PhoneRequestWithDocId,
  type UnitWithDocId,
} from './services/firestoreData';
import {
  getCachedGoogleAccessToken,
  initCompanyGoogleAuth,
  provisionTeamEmailAuthAccount,
  registerEmailAccount,
  sendAccountPasswordReset,
  signInWithCompanyGoogle,
  signInWithEmailAccount,
  signInWithGoogleSheets,
  signInWithGoogleWorkspace,
  signOutCompanyGoogle,
} from './services/googleAuth';
import {
  clearDrivePhotoCaches,
  DEFAULT_DRIVE_PHOTOS_FOLDER_URL,
  fetchPublicDriveCatalogFromServer,
  normalizeUnitCodeKey,
  scanTopDealDriveCatalog,
} from './services/googleDrivePhotos';
import { extractSpreadsheetId, fetchSheetsWebhookUpdates } from './services/googleSheetsMaster';
import { readGuestCatalogUnits, readMasterMotherDatabaseSheet } from './services/masterMotherImporter';
import {
  dedupeSheetRepRows,
  syncMasterDataCenterMonths,
  dedupeTeamInspections,
  extractTeamContentFromWebhookWorkbooks,
  parseTeamSheetCsvFallback,
  parseWebhookEventsToLeadsAndInspections,
  syncAllSalesReportSheets,
  syncDualTeamSheets,
  dedupeClientRows,
  resolveSalesEmailForName,
  type SheetClientRow,
  type SheetRepAggregate,
} from './services/teamSheetsSync';
import { computeNextSalesSequence } from './utils/topdealCodePreview';
import {
  canAccessTeamFollowUp,
  ROLE_LABELS_AR,
  VIEWER_ALLOWED_PAGES,
  type BuyerRequestPayload,
  type CreatePresentationBookingPayload,
  type CreateSalesFormPayload,
  type CreateSalesInspectionPayload,
  type CreateTeamUserPayload,
  type DashboardSummary,
  type DemoUserProfile,
  type EvaluationType,
  type LeadFeedbackEntry,
  type LeadStatus,
  type MasterDatabasePayload,
  type OrgRole,
  type PageKey,
  type PresentationBooking,
  type PresentationBookingStatus,
  type SalesEvaluationItem,
  type SalesFormItem,
  type SalesInspectionEntry,
  type SalesInspectionStatus,
  type SalesReportFixedConfig,
  type SalesTaskItem,
  type SellerUnitPayload,
  type TaskPriority,
  type TaskStatus,
  type TeamId,
  type TeamInspectionRecord,
  type TeamPerformanceRepRow,
  type PropertyUnit,
  type UnitStatus,
  type UserRole,
} from './types';
import { computeSheetAuditReport } from './utils/adminAnalysisEngine';
import {
  parseAdminMotherAnalysisCsv,
  type AdminMotherSnapshot,
} from './utils/adminMotherCsvParser';
import {
  nominateFeaturedUnit,
  reviewFeaturedNomination,
  subscribeFeaturedNominations,
  withdrawFeaturedNomination,
  type FeaturedNomination,
} from './services/featuredNominations';

const DEFAULT_ADMIN_MOTHER_CSV_URL =
  '/assets/aistudio/Admin_Master_Mother_Database_-_Top_Deal_d384e72b';
const ADMIN_MOTHER_CSV_STORAGE_KEY = 'topdeal_admin_mother_csv_v1';
// Live Admin Master Mother Database Google Sheet (set the link here or save it from the app).
const DEFAULT_MASTER_MOTHER_SHEET_URL =
  'https://docs.google.com/spreadsheets/d/1a4oav1PIaKviYSvNlkKfy0WBzIL4tmBS41d3Wppsgak/edit';
const ADMIN_MOTHER_SOURCE_STORAGE_KEY = 'topdeal_admin_mother_source_v1';
const TEAM_SHEETS_URLS_STORAGE_KEY = 'topdeal_team_sheets_urls_v1';
const SALES_REPORT_CONFIGS_STORAGE_KEY = 'topdeal_sales_report_configs_v1';
const MASTER_DASHBOARD_URL_STORAGE_KEY = 'topdeal_master_dashboard_url_v1';

function readStoredSalesReportConfigs(): SalesReportFixedConfig[] {
  try {
    const raw = window.localStorage.getItem(SALES_REPORT_CONFIGS_STORAGE_KEY);
    if (!raw) return [...SALES_REPORT_FIXED_CONFIGS];
    const saved = JSON.parse(raw) as SalesReportFixedConfig[];
    if (!Array.isArray(saved) || saved.length === 0) return [...SALES_REPORT_FIXED_CONFIGS];
    const byKey = new Map(saved.map((c) => [c.rep_key, c]));
    return SALES_REPORT_FIXED_CONFIGS.map((base) => {
      const hit = byKey.get(base.rep_key);
      return hit
        ? {
            ...base,
            // `||` so an empty saved value never wipes the built-in rep sheet / form links
            inspection_form_url: hit.inspection_form_url || base.inspection_form_url,
            report_sheet_url: repairKnownSheetUrl(hit.report_sheet_url) || base.report_sheet_url,
            updated_at: hit.updated_at || base.updated_at,
          }
        : { ...base };
    });
  } catch {
    return [...SALES_REPORT_FIXED_CONFIGS];
  }
}

function readStoredMasterDashboardUrl(): string {
  try {
    return window.localStorage.getItem(MASTER_DASHBOARD_URL_STORAGE_KEY) || '';
  } catch {
    return '';
  }
}

function normArName(value: string): string {
  return String(value || '')
    .trim()
    .toLowerCase()
    .replace(/[أإآ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/\s+/g, ' ');
}

interface ToastItem {
  id: number;
  message: string;
  tone: 'success' | 'info' | 'error';
}

export default function App() {
  const [darkMode, setDarkMode] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem('topdeal_theme') === 'dark';
    } catch {
      return false;
    }
  });
  const [authReady, setAuthReady] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const firebaseUserRef = useRef<User | null>(null);
  firebaseUserRef.current = firebaseUser;
  const [showLoginScreen, setShowLoginScreen] = useState(false);
  const [realUser, setRealUser] = useState<DemoUserProfile | null>(null);
  const [unauthorizedAccount, setUnauthorizedAccount] = useState<{
    email: string;
    displayName: string;
  } | null>(null);
  const [previewUserId, setPreviewUserId] = useState<string | null>(null);
  const [featuredNominations, setFeaturedNominations] = useState<FeaturedNomination[]>([]);

  const [appMeta, setAppMeta] = useState<AppMetaState>({
    initialized: true,
    master_mother_sheet_url: '',
    master_dashboard_sheet_url: '',
    farah_sheet_url: DEFAULT_FARAH_SHEET_URL,
    abdo_sheet_url: DEFAULT_ABDO_SHEET_URL,
  });
  const [initializingDb, setInitializingDb] = useState(false);

  const [teamUsers, setTeamUsers] = useState<DemoUserProfile[]>([]);
  const [activeTab, setActiveTab] = useState<PageKey>('admin_analysis');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [units, setUnits] = useState<UnitWithDocId[]>([]);
  const [leads, setLeads] = useState<LeadWithDocId[]>([]);
  const [salesTasks, setSalesTasks] = useState<SalesTaskItem[]>([]);
  const [salesEvaluations, setSalesEvaluations] = useState<SalesEvaluationItem[]>([]);
  // bumps after a booking is written to the presentation sheet → the follow-up board re-reads it
  const [presentationSheetTick, setPresentationSheetTick] = useState(0);
  // The real bookings = the presentation Google Sheet (null until read; the seed is only for preview mode)
  const [sheetBookings, setSheetBookings] = useState<PresentationBooking[] | null>(null);
  const [sheetBookingsLoading, setSheetBookingsLoading] = useState(false);
  // The sales manager's distribution sheet: which clients were handed out (vs. the reps' own leads)
  const [distBoard, setDistBoard] = useState<DistributedBoard | null>(null);
  const [distTick, setDistTick] = useState(0);
  const [presentationBookings, setPresentationBookings] = useState<PresentationBooking[]>(() =>
    createSeedPresentationBookings()
  );
  // Logged in → the sheet is the list (never the demo seed); preview mode keeps the local list.
  const effectiveBookings = firebaseUser ? sheetBookings ?? [] : presentationBookings;
  // A client that is in the distribution sheet was handed out by the sales manager — even when the
  // rep also logged it in his own report.
  const leadsMarked = useMemo(() => {
    const rows = distBoard?.rows || [];
    if (!rows.length) return leads;
    const byPhone = new Map(rows.filter((r) => r.phone_key).map((r) => [r.phone_key, r]));
    return leads.map((l) => {
      const hit = byPhone.get(distPhoneKey(l.client_phone));
      if (!hit) return l;
      const by = l.assigned_by_name && l.assigned_by_name !== l.assigned_sales_name ? l.assigned_by_name : 'Seif El-Din';
      return { ...l, lead_origin: 'DISTRIBUTED' as const, assigned_by_name: by, origin_channel: 'شيت التوزيع' };
    });
  }, [leads, distBoard]);
  const [teamInspections, setTeamInspections] = useState<TeamInspectionRecord[]>(() =>
    createSeedInspections()
  );
  const [salesInspections, setSalesInspections] = useState<SalesInspectionEntry[]>(() =>
    createSeedSalesInspections()
  );
  const [salesReportConfigs, setSalesReportConfigs] = useState<SalesReportFixedConfig[]>(() =>
    readStoredSalesReportConfigs()
  );
  const [reportsLastSyncedAt, setReportsLastSyncedAt] = useState<string | undefined>(undefined);
  const [sheetRepRows, setSheetRepRows] = useState<SheetRepAggregate[]>([]);
  // One record per lead-tab row (date + rep) → exact daily / monthly "عملاء جدد" counts.
  const [sheetClientRows, setSheetClientRows] = useState<SheetClientRow[]>([]);
  const [syncingTeamSheets, setSyncingTeamSheets] = useState(false);
  const [teamSheetsLastSyncedAt, setTeamSheetsLastSyncedAt] = useState<string | undefined>(
    undefined
  );
  const [teamSheetsWarnings, setTeamSheetsWarnings] = useState<string[]>([]);
  const [autoSyncEnabled, setAutoSyncEnabled] = useState<boolean>(() => {
    try {
      const saved = window.localStorage.getItem('topdeal_auto_sync_v1');
      return saved !== 'false';
    } catch {
      return true;
    }
  });
  const appWebhookSeqRef = useRef(0);
  const lastDriveSyncTsRef = useRef(0);
  const lastTeamAutoSyncTsRef = useRef(0);
  const teamSyncInFlightRef = useRef(false);
  // Latest values for the background 60s sync (avoids stale closures inside setInterval)
  const teamUsersRef = useRef<DemoUserProfile[]>([]);
  const salesReportConfigsRef = useRef<SalesReportFixedConfig[]>([]);
  const handleSyncDualTeamSheetsRef = useRef<
    (urls: { farahSheetUrl: string; abdoSheetUrl: string }, silent?: boolean) => Promise<void>
  >(async () => {});
  const [localTeamSheetUrls, setLocalTeamSheetUrls] = useState<{ farah: string; abdo: string }>(
    () => {
      try {
        const raw = localStorage.getItem(TEAM_SHEETS_URLS_STORAGE_KEY);
        if (raw) {
          const parsed = JSON.parse(raw) as { farah?: string; abdo?: string };
          return {
            farah: repairKnownSheetUrl(parsed.farah) || DEFAULT_FARAH_SHEET_URL,
            abdo: repairKnownSheetUrl(parsed.abdo) || DEFAULT_ABDO_SHEET_URL,
          };
        }
      } catch {
        // Ignore storage error
      }
      return { farah: DEFAULT_FARAH_SHEET_URL, abdo: DEFAULT_ABDO_SHEET_URL };
    }
  );
  const [phoneRequests, setPhoneRequests] = useState<PhoneRequestWithDocId[]>([]);
  // Owner phones revealed in this session (unit code → phone), instant auto-approval
  const [revealedPhones, setRevealedPhones] = useState<Record<string, string>>({});
  const [pendingCount, setPendingCount] = useState(0);
  const [dashboard, setDashboard] = useState<DashboardSummary | null>(null);
  const [dashboardMonth, setDashboardMonth] = useState(12);
  const [dashboardYear, setDashboardYear] = useState(2026);
  const dashboardPeriodRef = useRef({ month: 12, year: 2026 });
  const dashboardPeriodReqRef = useRef(0);
  const [masterDb, setMasterDb] = useState<MasterDatabasePayload | null>(null);
  const [motherSnapshot, setMotherSnapshot] = useState<AdminMotherSnapshot | null>(null);
  const [salesForms, setSalesForms] = useState<SalesFormItem[]>([]);
  const [loading, setLoading] = useState(false);

  const [selectedUnitId, setSelectedUnitId] = useState<number | null>(null);
  const [buyerModalOpen, setBuyerModalOpen] = useState(false);
  const [sellerModalOpen, setSellerModalOpen] = useState(false);
  const [registerLauncherOpen, setRegisterLauncherOpen] = useState(false);
  const [addFormModalOpen, setAddFormModalOpen] = useState(false);
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  // Live Google Drive real units & photos state
  const [driveFolderUrl, setDriveFolderUrl] = useState(DEFAULT_DRIVE_PHOTOS_FOLDER_URL);
  const [syncingDrive, setSyncingDrive] = useState(false);
  const [driveSyncStatus, setDriveSyncStatus] = useState('');
  const [driveSyncMeta, setDriveSyncMeta] = useState<DriveSyncMeta | null>(null);
  const [driveSyncedUnits, setDriveSyncedUnits] = useState<UnitWithDocId[] | null>(null);
  // Units read live from the Admin Master Mother Database (60s auto-sync)
  const [motherUnits, setMotherUnits] = useState<UnitWithDocId[] | null>(null);
  const [motherLastSyncedAt, setMotherLastSyncedAt] = useState<string | null>(null);
  const motherSyncInFlightRef = useRef(false);
  // Set once the live Admin Master Mother Database has been read: from then on, nothing else
  // (bundled CSV, Drive-folder sheets) may overwrite the admin numbers.
  const liveMotherLoadedRef = useRef(false);
  const motherSyncErrorShownRef = useRef(false);

  const pushToast = useCallback(
    (message: string, tone: 'success' | 'info' | 'error' = 'info') => {
      const id = Date.now() + Math.floor(Math.random() * 1000);
      setToasts((prev) => [...prev.slice(-2), { id, message, tone }]);
      setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, 3800);
    },
    []
  );

  useEffect(() => {
    const root = document.documentElement;
    if (darkMode) {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    try {
      window.localStorage.setItem('topdeal_theme', darkMode ? 'dark' : 'light');
    } catch {
      // Ignore storage failures in restricted contexts
    }
    const themeMeta = document.querySelector('meta[name="theme-color"]');
    if (themeMeta) {
      themeMeta.setAttribute('content', darkMode ? '#0F172A' : '#F8FAFC');
    }
  }, [darkMode]);

  useEffect(() => {
    testFirestoreConnection().catch(() => {});
  }, []);

  // Load real Admin Master Mother Database Analysis Control data (localStorage override or bundled CSV)
  useEffect(() => {
    let active = true;
    const loadMotherCsv = async () => {
      try {
        const cachedCsv = localStorage.getItem(ADMIN_MOTHER_CSV_STORAGE_KEY);
        const cachedSource =
          localStorage.getItem(ADMIN_MOTHER_SOURCE_STORAGE_KEY) ||
          'Admin Master Mother Database - Top Deal';
        if (cachedCsv) {
          const parsed = parseAdminMotherAnalysisCsv(cachedCsv, cachedSource);
          if (active && parsed.totalCompanyUnits > 0 && !liveMotherLoadedRef.current) {
            setMotherSnapshot(parsed);
            return;
          }
        }
      } catch {
        // Ignore storage access errors and fall back to bundled CSV
      }

      try {
        const res = await fetch(DEFAULT_ADMIN_MOTHER_CSV_URL);
        if (!res.ok) return;
        const csvText = await res.text();
        if (!active || !csvText.trim()) return;
        const parsed = parseAdminMotherAnalysisCsv(
          csvText,
          'Admin Master Mother Database - Top Deal'
        );
        if (active && !liveMotherLoadedRef.current) setMotherSnapshot(parsed);
      } catch {
        // Keep fallback live computation if CSV fetch fails
      }
    };
    loadMotherCsv();
    return () => {
      active = false;
    };
  }, []);

  const loadPublicDriveCatalog = useCallback(
    async (folderUrl: string, forceRefresh = false, silent = false) => {
      const targetUrl = folderUrl.trim() || DEFAULT_DRIVE_PHOTOS_FOLDER_URL;
      setDriveFolderUrl(targetUrl);
      setSyncingDrive(true);
      setDriveSyncStatus('جاري قراءة جميع أقسام مجلد Google Drive (ريسيل)...');
      try {
        const res = await fetchPublicDriveCatalogFromServer(targetUrl, forceRefresh);
        const motherRecordByCode = new Map(
          (motherSnapshot?.sharedAndFlaggedRecords ?? []).map((r) => [
            normalizeUnitCodeKey(r.code),
            r,
          ])
        );

        const mapped: UnitWithDocId[] = res.units.map((du) => {
          const rec = motherRecordByCode.get(normalizeUnitCodeKey(du.code));
          const resolvedPhone = rec?.ownerPhone || du.owner_phone || null;
          return {
            ...du,
            district: rec?.location || du.district,
            area_sqm: rec?.areaSqm && rec.areaSqm > 0 ? rec.areaSqm : du.area_sqm,
            price_egp: rec?.priceEgp && rec.priceEgp > 0 ? rec.priceEgp : du.price_egp,
            floor: rec?.floor || du.floor,
            owner_name: rec?.ownerName || du.owner_name,
            owner_phone: resolvedPhone,
            assigned_sales_name: rec?.salesName || du.assigned_sales_name,
            phone_unlocked: Boolean(resolvedPhone),
            phone_request_status: null,
          };
        });

        if (mapped.length > 0) {
          lastDriveSyncTsRef.current = Date.now();
          setDriveSyncedUnits(mapped);
          setDriveSyncMeta({
            folderName: res.rootFolderName,
            totalUnits: mapped.length,
            totalPhotos: 0,
            mode: 'PUBLIC_DRIVE',
            syncedAt: new Date().toISOString(),
          });
          if (!silent) {
            pushToast(
              `تم تحميل ${mapped.length} وحدة فعلية مباشرةً من Google Drive (${res.rootFolderName})`,
              'success'
            );
          }
        }
      } catch (err) {
        if (!silent) {
          pushToast(
            err instanceof Error ? err.message : 'تعذر قراءة مجلد Google Drive',
            'error'
          );
        }
      } finally {
        setSyncingDrive(false);
        setDriveSyncStatus('');
      }
    },
    [motherSnapshot, pushToast]
  );

  // Always auto-load exact real Google Drive units & photos on mount, and auto-refresh/retry when Always Sync is ON
  useEffect(() => {
    void loadPublicDriveCatalog(DEFAULT_DRIVE_PHOTOS_FOLDER_URL, false, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!autoSyncEnabled) return;
    const driveInterval = setInterval(() => {
      const elapsed = Date.now() - lastDriveSyncTsRef.current;
      if (!driveSyncedUnits || driveSyncedUnits.length === 0) {
        void loadPublicDriveCatalog(driveFolderUrl, false, true);
      } else if (elapsed >= 180_000) {
        void loadPublicDriveCatalog(driveFolderUrl, true, true);
      }
    }, 20_000);

    const onDriveFocus = () => {
      if (document.visibilityState === 'visible') {
        const elapsed = Date.now() - lastDriveSyncTsRef.current;
        if (!driveSyncedUnits || driveSyncedUnits.length === 0 || elapsed >= 120_000) {
          void loadPublicDriveCatalog(driveFolderUrl, false, true);
        }
      }
    };
    document.addEventListener('visibilitychange', onDriveFocus);
    window.addEventListener('focus', onDriveFocus);

    return () => {
      clearInterval(driveInterval);
      document.removeEventListener('visibilitychange', onDriveFocus);
      window.removeEventListener('focus', onDriveFocus);
    };
  }, [autoSyncEnabled, driveFolderUrl, driveSyncedUnits, loadPublicDriveCatalog]);

  const handleUploadMotherCsv = useCallback(
    async (file: File) => {
      try {
        const text = await file.text();
        const parsed = parseAdminMotherAnalysisCsv(text, file.name);
        if (parsed.companyUnitsMatrix.flat.length === 0 && parsed.salesCounts.length === 0) {
          throw new Error(
            'تعذر قراءة جداول Analysis Control من الملف. تأكد من تصدير تبويب Analysis Control بصيغة CSV من Admin Master Mother Database.'
          );
        }
        setMotherSnapshot(parsed);
        try {
          localStorage.setItem(ADMIN_MOTHER_CSV_STORAGE_KEY, text);
          localStorage.setItem(ADMIN_MOTHER_SOURCE_STORAGE_KEY, file.name);
        } catch {
          // Ignore quota error for very large CSV files
        }
        pushToast(
          `تم تحديث التحليلات الإدارية من "${file.name}" (${parsed.totalCompanyUnits} وحدة · ${parsed.duplicatesMatrix.total} دوبلكيت · ${parsed.dataErrorsMatrix.total} أخطاء)`,
          'success'
        );
      } catch (err) {
        pushToast(
          err instanceof Error ? err.message : 'تعذر قراءة ملف Admin Master Mother CSV',
          'error'
        );
      }
    },
    [pushToast]
  );

  const loadLocalPreviewWorkspace = useCallback(() => {
    const members: DemoUserProfile[] = createSeedTeamMembers().map((m) => ({
      ...m,
      id: m.email.toLowerCase().replace(/[^a-z0-9]/g, '_'),
      username: m.email.split('@')[0],
    }));
    const ceoProfile = members[0];
    const seedUnits: UnitWithDocId[] = [...createSeedUnits(), ...createLocalPreviewAuditExtras()].map(
      (u) => ({
        ...u,
        phone_unlocked: true,
        phone_request_status: null,
      })
    );
    const seedLeads: LeadWithDocId[] = createSeedLeads().map((l) => ({
      ...l,
      phone_unlocked: true,
      phone_request_status: null,
    }));
    const seedAllocations = createSeedSalesAllocations();
    const seedForms: SalesFormItem[] = [
      {
        id: 'preview_form_master',
        title: 'فورم تسجيل بيانات الوحدات — الشروق (Google Form)',
        description: 'النموذج الرسمي لإدخال الوحدات الجديدة في قاعدة بيانات Admin Master Mother Database.',
        mode: 'GOOGLE_FORM',
        form_url: DEFAULT_RESPONDER_FORM_URL,
        assigned_user_id: 'ALL',
        assigned_user_name: 'جميع فريق المبيعات',
        created_by_name: ceoProfile.display_name,
        created_at: new Date().toISOString(),
      },
    ];
    const seedPhoneRequests: PhoneRequestWithDocId[] = [
      {
        doc_id: 'preview_req_1',
        id: 1,
        request_code: 'PR-1001',
        requested_by_id: 'mahmoud_topdeal_investments',
        requested_by_email: 'mahmoud@topdeal.investments',
        requested_by_email_key: 'mahmoud_topdeal_investments',
        requested_by_name: 'Mahmoud Tawfik',
        target_type: 'UNIT',
        unit_id: seedUnits[0]?.doc_id || 'unit_1',
        target_ref: seedUnits[0]?.code || 'KF300801',
        target_label: `${seedUnits[0]?.code || 'KF300801'} — ${seedUnits[0]?.district || 'كمبوند البروج'}`,
        reason: 'عميل جاد يطلب معاينة اليوم الساعة 4 عصراً.',
        status: 'PENDING',
        decided_by_name: null,
        created_at: new Date().toISOString(),
        decided_at: null,
      },
    ];

    setRealUser(ceoProfile);
    setTeamUsers(members);
    setUnits(seedUnits);
    setLeads(seedLeads);
    setSalesTasks(createSeedSalesTasks());
    setSalesEvaluations(createSeedSalesEvaluations());
    setPresentationBookings(createSeedPresentationBookings());
    setTeamInspections(createSeedInspections());
    setSalesInspections(createSeedSalesInspections());
    setSalesReportConfigs(readStoredSalesReportConfigs());
    setReportsLastSyncedAt(new Date().toISOString());
    setPhoneRequests(seedPhoneRequests);
    setPendingCount(1);
    setSalesForms(seedForms);
    setMasterDb({
      allocations: seedAllocations,
      prefix_legend: TOP_DEAL_PREFIX_LEGEND,
      code_matrix: TOP_DEAL_CODE_MATRIX,
      default_responder_form_url: DEFAULT_RESPONDER_FORM_URL,
    });
    setDashboard(
      buildLocalPreviewDashboard(12, 2026, {
        pending_phone_requests: 1,
        total_units: seedUnits.length,
        available_units: seedUnits.filter((u) => u.status === 'متاح').length,
        featured_units: seedUnits.filter((u) => u.is_featured).length,
        total_leads: seedLeads.length,
      })
    );
    setAppMeta({
      initialized: true,
      master_mother_sheet_url: '',
      master_dashboard_sheet_url: readStoredMasterDashboardUrl(),
      farah_sheet_url: localTeamSheetUrls.farah || DEFAULT_FARAH_SHEET_URL,
      abdo_sheet_url: localTeamSheetUrls.abdo || DEFAULT_ABDO_SHEET_URL,
    });
  }, [localTeamSheetUrls.abdo, localTeamSheetUrls.farah]);

  // Unified Company Google / Email Sign-In listener (auto-opens local preview when unauthenticated)
  useEffect(() => {
    let active = true;
    const unsub = initCompanyGoogleAuth(async (user) => {
      if (!active) return;
      setFirebaseUser(user);
      if (!user) {
        setUnauthorizedAccount(null);
        setPreviewUserId(null);
        loadLocalPreviewWorkspace();
        setAuthReady(true);
        return;
      }

      try {
        const res = await resolveSignedInProfile(user);
        if (!active) return;
        if (res.status === 'AUTHORIZED') {
          setRealUser(res.profile);
          setUnauthorizedAccount(null);
          setShowLoginScreen(false);
          setActiveTab((prev) =>
            (prev === 'ai_matcher' && res.profile.role !== 'VIEWER') ||
            res.profile.allowed_pages.includes(prev)
              ? prev
              : res.profile.allowed_pages[0] || 'featured'
          );
        } else {
          setRealUser(null);
          setUnauthorizedAccount({ email: res.email, displayName: res.displayName });
        }
      } catch (err) {
        if (!active) return;
        pushToast(
          err instanceof Error ? err.message : 'تعذر التحقق من صلاحيات حسابك في Firestore',
          'error'
        );
        setRealUser(null);
      } finally {
        if (active) setAuthReady(true);
      }
    });

    return () => {
      active = false;
      unsub();
    };
  }, [pushToast, loadLocalPreviewWorkspace]);

  const effectiveUser = useMemo<DemoUserProfile | null>(() => {
    if (!realUser) return null;
    if (realUser.role === 'CEO' && previewUserId && previewUserId !== realUser.id) {
      return teamUsers.find((u) => u.id === previewUserId) || realUser;
    }
    return realUser;
  }, [realUser, previewUserId, teamUsers]);

  const isPreviewing = Boolean(
    realUser && effectiveUser && realUser.role === 'CEO' && effectiveUser.id !== realUser.id
  );

  // Keep activeTab strictly within effectiveUser.allowed_pages (and enforce role boundaries for SALES & VIEWER)
  useEffect(() => {
    if (!effectiveUser) return;
    const isAdminOnlyTab = (p: PageKey) =>
      p === 'admin_sheet' || p === 'admin_analysis' || p === 'admin_audit';
    const isExec = effectiveUser.role === 'CEO' || effectiveUser.role === 'ADMIN';
    const isViewer = effectiveUser.role === 'VIEWER';
    const isTabPermittedForRole = (p: PageKey) => {
      if (isViewer) return VIEWER_ALLOWED_PAGES.includes(p);
      if (p === 'ai_matcher') return true;
      if (p === 'team_follow_up') return canAccessTeamFollowUp(effectiveUser);
      if (!isExec && isAdminOnlyTab(p)) return false;
      return true;
    };
    const isAllowedPage =
      (activeTab === 'ai_matcher' && !isViewer) ||
      effectiveUser.allowed_pages.includes(activeTab);
    if (!isTabPermittedForRole(activeTab) || !isAllowedPage) {
      const firstAllowed =
        effectiveUser.allowed_pages.find((p) => isTabPermittedForRole(p)) || 'featured';
      setActiveTab(firstAllowed);
    }
  }, [effectiveUser, activeTab]);

  const fetchWorkspaceData = useCallback(
    async (silent = false) => {
      if (!effectiveUser || !realUser || !firebaseUser) return;
      if (!silent) setLoading(true);
      try {
        const pages = effectiveUser.allowed_pages;
        const isExec = effectiveUser.role === 'CEO' || effectiveUser.role === 'ADMIN';
        const isViewer = effectiveUser.role === 'VIEWER';
        const canAdminTools =
          isExec &&
          (pages.includes('admin_sheet') ||
            pages.includes('admin_analysis') ||
            pages.includes('admin_audit'));
        const canUnits =
          canAdminTools ||
          pages.includes('dashboard') ||
          pages.includes('featured') ||
          pages.includes('finished') ||
          pages.includes('half_finished');
        const canTeamFollowUp =
          !isViewer &&
          canAccessTeamFollowUp(effectiveUser) &&
          (pages.includes('team_follow_up') || isExec || effectiveUser.org_role === 'SALES_MANAGER');
        const canSalesReports =
          !isViewer &&
          (pages.includes('sales_reports') ||
            isExec ||
            effectiveUser.org_role === 'SALES_MANAGER' ||
            effectiveUser.org_role === 'TEAM_LEADER');
        const canLeads =
          !isViewer &&
          (canAdminTools ||
            pages.includes('leads') ||
            canTeamFollowUp ||
            canSalesReports ||
            pages.includes('dashboard'));
        const canPhone =
          !isViewer && (pages.includes('phone_requests') || pages.includes('dashboard'));
        const canMaster =
          !isViewer &&
          (canAdminTools ||
            pages.includes('master_db') ||
            pages.includes('featured') ||
            pages.includes('finished') ||
            pages.includes('half_finished'));
        const canDash = !isViewer && pages.includes('dashboard');
        const canLeaderRoster =
          realUser.role === 'CEO' ||
          realUser.role === 'ADMIN' ||
          realUser.org_role === 'SALES_MANAGER' ||
          realUser.org_role === 'TEAM_LEADER';
        const canUsers =
          !isViewer &&
          (canLeaderRoster || pages.includes('permissions') || canSalesReports);

        const canBookings = !isViewer && pages.includes('presentation_booking');

        const [
          metaRes,
          unitsRes,
          leadsRes,
          phoneRes,
          masterRes,
          usersRes,
          formsRes,
          tasksRes,
          evalsRes,
          bookingsRes,
          salesInspectionsRes,
          salesReportConfigsRes,
        ] = await Promise.all([
          getAppMeta().catch(
            (): AppMetaState => ({
              initialized: false,
              master_mother_sheet_url: '',
              master_dashboard_sheet_url: '',
              farah_sheet_url: DEFAULT_FARAH_SHEET_URL,
              abdo_sheet_url: DEFAULT_ABDO_SHEET_URL,
            })
          ),
          canUnits ? fetchUnitsForUser(effectiveUser, realUser) : Promise.resolve([]),
          canLeads ? fetchLeadsForUser(effectiveUser, realUser) : Promise.resolve([]),
          canPhone
            ? fetchPhoneRequestsForUser(effectiveUser, realUser)
            : Promise.resolve({ results: [], pending_count: 0 }),
          canMaster ? fetchMasterDatabaseFromFirestore(effectiveUser) : Promise.resolve(null),
          canUsers ? fetchTeamMembersFromFirestore().catch(() => null) : Promise.resolve(null),
          isViewer ? Promise.resolve([]) : fetchSalesFormsForUser(effectiveUser, realUser),
          canTeamFollowUp
            ? fetchSalesTasksForUser(effectiveUser, realUser).catch(() => [])
            : Promise.resolve([]),
          canTeamFollowUp
            ? fetchSalesEvaluationsForUser(effectiveUser, realUser).catch(() => [])
            : Promise.resolve([]),
          canBookings
            ? fetchPresentationBookingsFromFirestore().catch(() => createSeedPresentationBookings())
            : Promise.resolve([]),
          canSalesReports || canTeamFollowUp
            ? fetchSalesInspectionsFromFirestore(effectiveUser, realUser).catch(() =>
                createSeedSalesInspections()
              )
            : Promise.resolve([]),
          canSalesReports
            ? fetchSalesReportConfigsFromFirestore().catch(() => [...SALES_REPORT_FIXED_CONFIGS])
            : Promise.resolve([...SALES_REPORT_FIXED_CONFIGS]),
        ]);

        setAppMeta(metaRes);
        setUnits(unitsRes);
        setLeads(leadsRes);
        setSalesTasks(tasksRes);
        setSalesEvaluations(evalsRes);
        setPresentationBookings(bookingsRes);
        setSalesInspections(salesInspectionsRes);
        setSalesReportConfigs(salesReportConfigsRes);
        setReportsLastSyncedAt(new Date().toISOString());
        setPhoneRequests(phoneRes.results);
        setPendingCount(phoneRes.pending_count);
        setMasterDb(masterRes);
        setSalesForms(formsRes);
        if (usersRes) {
          setTeamUsers(usersRes);
        }

        if (canDash) {
          const { month: activeMonth, year: activeYear } = dashboardPeriodRef.current;
          const reqId = ++dashboardPeriodReqRef.current;
          const dashRes = await fetchMonthlyDashboardFromFirestore(activeMonth, activeYear, {
            pending_phone_requests: phoneRes.pending_count,
            total_units: unitsRes.length,
            available_units: unitsRes.filter((u) => u.status === 'متاح').length,
            featured_units: unitsRes.filter((u) => u.is_featured).length,
            total_leads: leadsRes.length,
          });
          if (reqId === dashboardPeriodReqRef.current) {
            setDashboard(dashRes);
          }
        } else {
          setDashboard(null);
        }
      } catch (err) {
        pushToast(err instanceof Error ? err.message : 'تعذر تحميل بيانات النظام من Firestore', 'error');
      } finally {
        setLoading(false);
      }
    },
    [
      effectiveUser,
      realUser,
      pushToast,
    ]
  );

  useEffect(() => {
    if (firebaseUser && realUser && effectiveUser) {
      fetchWorkspaceData();
    }
  }, [firebaseUser, realUser?.id, effectiveUser?.id, previewUserId, fetchWorkspaceData]);

  // Real-time Firestore listeners so every change made by any user syncs across all sales reports
  useEffect(() => {
    if (!firebaseUser || !realUser || !effectiveUser || effectiveUser.role === 'VIEWER') {
      return;
    }
    const unsubLeads = subscribeLeadsForUser(effectiveUser, realUser, (liveLeads) => {
      setLeads((prev) => {
        const sheetOnly = prev.filter((l) => l.doc_id.startsWith('sheet_'));
        const existingPhones = new Set(
          liveLeads.map((l) => (l.client_phone || '').replace(/\D/g, '')).filter(Boolean)
        );
        const retainedSheet = sheetOnly.filter((s) => {
          const pk = (s.client_phone || '').replace(/\D/g, '');
          return !pk || !existingPhones.has(pk);
        });
        return [...liveLeads, ...retainedSheet];
      });
      setReportsLastSyncedAt(new Date().toISOString());
    });
    const unsubInspections = subscribeSalesInspectionsFromFirestore(
      effectiveUser,
      realUser,
      (liveInspections) => {
        setSalesInspections(liveInspections);
        setReportsLastSyncedAt(new Date().toISOString());
      }
    );
    const unsubConfigs = subscribeSalesReportConfigsFromFirestore((liveConfigs) => {
      setSalesReportConfigs(liveConfigs);
      setReportsLastSyncedAt(new Date().toISOString());
    });
    return () => {
      unsubLeads();
      unsubInspections();
      unsubConfigs();
    };
  }, [firebaseUser, realUser, effectiveUser]);

  // Featured-unit nominations: sales nominate, Saif / team leaders review — live for everyone.
  useEffect(() => {
    if (!firebaseUser || !realUser) {
      setFeaturedNominations([]);
      return;
    }
    return subscribeFeaturedNominations(realUser, setFeaturedNominations, (err) =>
      console.warn('featured_nominations listener:', err)
    );
  }, [firebaseUser, realUser]);

  // Auth handlers
  const handleResolvedUser = async (user: User) => {
    const resolved = await resolveSignedInProfile(user);
    if (resolved.status === 'AUTHORIZED') {
      setRealUser(resolved.profile);
      setUnauthorizedAccount(null);
      setPreviewUserId(null);
      setActiveTab(resolved.profile.allowed_pages[0] || 'dashboard');
      pushToast(`مرحباً ${resolved.profile.display_name} — تم تسجيل الدخول بنجاح`, 'success');
    } else {
      setRealUser(null);
      setUnauthorizedAccount({ email: resolved.email, displayName: resolved.displayName });
    }
  };

  const handleEmailSignIn = async (payload: { email: string; password: string }) => {
    const res = await signInWithEmailAccount(payload.email, payload.password);
    await handleResolvedUser(res.user);
  };

  const handleEmailRegister = async (payload: { email: string; password: string }) => {
    const res = await registerEmailAccount(payload.email, payload.password);
    await handleResolvedUser(res.user);
  };

  const handlePasswordReset = async (email: string) => {
    await sendAccountPasswordReset(email);
    pushToast(`تم إرسال رابط تعيين كلمة المرور إلى ${email}`, 'success');
  };

  const handleGoogleSignIn = async () => {
    const res = await signInWithCompanyGoogle();
    await handleResolvedUser(res.user);
  };

  const handleLogout = async () => {
    if (firebaseUser) {
      await signOutCompanyGoogle();
    }
    clearDrivePhotoCaches();
    setDriveSyncedUnits(null);
    setDriveSyncMeta(null);
    setFirebaseUser(null);
    setUnauthorizedAccount(null);
    setPreviewUserId(null);
    setSelectedUnitId(null);
    setShowLoginScreen(true);
    pushToast('تم الانتقال لشاشة تسجيل الدخول', 'info');
  };

  const isBackFacingUnit = useCallback((u: UnitWithDocId): boolean => {
    if (u.orientation === 'خلفي') return true;
    const text = `${u.drive_category_path || ''} ${u.district || ''} ${u.title || ''}`;
    if (text.includes('خلفي')) return true;
    const code = (u.code || '').trim().toUpperCase();
    if (/^(?:FA|A|F)?200\d{2,5}$/.test(code)) return true;
    if (/^(?:DFA|DA)600\d{2,5}$/.test(code)) return true;
    if (/^(?:DF|D)800\d{2,5}$/.test(code)) return true;
    return false;
  }, []);

  // The Admin Master Mother Database is the list of units (every row, nothing deleted lingers);
  // Drive folders only add photos, matched by code. Before the first live read: Drive / local units.
  const motherMergedUnits = useMemo<UnitWithDocId[] | null>(() => {
    if (!motherUnits || motherUnits.length === 0) return null;
    const driveByCode = new Map(
      (driveSyncedUnits ?? []).map((du) => [normalizeUnitCodeKey(du.code), du] as const)
    );
    return motherUnits.map((m) => {
      const du = driveByCode.get(normalizeUnitCodeKey(m.code));
      if (!du) return m;
      return {
        ...m,
        cover_image_url: du.cover_image_url || m.cover_image_url,
        gallery_urls: du.gallery_urls?.length ? du.gallery_urls : m.gallery_urls,
        drive_folder_url: du.drive_folder_url || m.drive_folder_url,
        drive_folder_id: du.drive_folder_id || m.drive_folder_id,
        drive_photo_ids: du.drive_photo_ids || m.drive_photo_ids,
        drive_video_ids: du.drive_video_ids || m.drive_video_ids,
        drive_media: du.drive_media || m.drive_media,
        drive_category_path: du.drive_category_path || m.drive_category_path,
      };
    });
  }, [motherUnits, driveSyncedUnits]);

  const catalogUnits = useMemo<UnitWithDocId[]>(() => {
    const source =
      motherMergedUnits ?? (driveSyncedUnits && driveSyncedUnits.length > 0 ? driveSyncedUnits : units);
    const nonBackFacing = source.filter((u) => !isBackFacingUnit(u));
    const isExec = effectiveUser?.role === 'CEO' || effectiveUser?.role === 'ADMIN';
    const isViewer = effectiveUser?.role === 'VIEWER';
    if (isExec) return nonBackFacing;
    return nonBackFacing.map((u) => ({
      ...u,
      owner_name: isViewer ? null : u.owner_name,
      owner_phone: null,
      private_admin_notes: null,
      phone_unlocked: false,
    }));
  }, [motherMergedUnits, driveSyncedUnits, units, effectiveUser?.role, isBackFacingUnit]);

  const selectedUnit = useMemo(
    () =>
      catalogUnits.find((u) => u.id === selectedUnitId) ??
      driveSyncedUnits?.find((u) => u.id === selectedUnitId) ??
      units.find((u) => u.id === selectedUnitId) ??
      null,
    [catalogUnits, driveSyncedUnits, units, selectedUnitId]
  );

  const activeSalesAllocation = useMemo(() => {
    if (!masterDb?.allocations.length || !effectiveUser) return undefined;
    return (
      masterDb.allocations.find((a) => a.demo_user_id === effectiveUser.id) ||
      masterDb.allocations.find(
        (a) => a.sales_name.toLowerCase() === effectiveUser.sales_alias.toLowerCase()
      ) ||
      masterDb.allocations[0]
    );
  }, [masterDb, effectiveUser]);

  // Is a unit registered under the signed-in rep? (sales email/name on the row, or the code's
  // rep number inside the rep's own code range, e.g. FA100801 → 801 → range 801–850)
  const isUnitOwnedByCurrentRep = useCallback((u: { assigned_sales_email?: string; assigned_sales_name?: string; code: string }) => {
    if (!effectiveUser || effectiveUser.role !== 'SALES') return false;
    const email = (u.assigned_sales_email || '').toLowerCase();
    if (email && (email === effectiveUser.email.toLowerCase() || isLoginEmailForSalesEmail(effectiveUser.email, email))) {
      return true;
    }
    const n = normArName(u.assigned_sales_name || '');
    if (n && (n === normArName(effectiveUser.sales_alias || '') || n === normArName(effectiveUser.display_name || ''))) {
      return true;
    }
    // Mother DB "اسم السيلز" (e.g. "شيماء طه") → the rep's report email → their Gmail logins.
    const nameEmail = u.assigned_sales_name ? resolveSalesEmailForName(u.assigned_sales_name, teamUsers) : undefined;
    if (
      nameEmail &&
      (nameEmail === effectiveUser.email.toLowerCase() || isLoginEmailForSalesEmail(effectiveUser.email, nameEmail))
    ) {
      return true;
    }
    const own = masterDb?.allocations.find(
      (a) =>
        a.demo_user_id === effectiveUser.id ||
        (effectiveUser.sales_alias && a.sales_name.toLowerCase() === effectiveUser.sales_alias.toLowerCase())
    );
    const m = u.code.match(/(\d+)$/);
    if (own && m) {
      const raw = Number(m[1]);
      const seq = raw >= 100000 ? raw % 100000 : raw;
      return seq >= own.range_start && seq <= own.range_end;
    }
    return false;
  }, [effectiveUser, teamUsers, masterDb]);

  // Featured = any unit a sales rep starred and a reviewer (Abdo / Farah / Seif El-Din)
  // approved — visible to EVERY user. The sheet's own rating flag no longer decides "مميز".
  const featuredReasons = useMemo(() => {
    const m: Record<string, string[]> = {};
    featuredNominations.forEach((n) => {
      if (n.status !== 'APPROVED') return;
      const k = n.unit_code.toUpperCase();
      m[k] = Array.from(new Set([...(m[k] || []), ...n.reasons]));
    });
    return m;
  }, [featuredNominations]);
  const featuredCodes = useMemo(() => new Set(Object.keys(featuredReasons)), [featuredReasons]);
  const [nominateUnit, setNominateUnit] = useState<PropertyUnit | null>(null);
  const myNominations = useMemo(() => {
    const email = realUser?.email.toLowerCase() || '';
    return featuredNominations.filter((n) => n.nominated_by_email === email);
  }, [featuredNominations, realUser]);
  const isPreviewingOther = Boolean(realUser && effectiveUser && effectiveUser.id !== realUser.id);
  const handleStarUnit = (u: PropertyUnit) => {
    const block = nominationBlockReason(u, myNominations, isPreviewingOther);
    if (block) {
      pushToast(block, 'info');
      return;
    }
    setNominateUnit(u);
  };
  const canStarUnits = Boolean(effectiveUser && effectiveUser.role !== 'VIEWER');
  const catalogUnitsMarked = useMemo(
    () =>
      catalogUnits.map((u) => {
        const on = featuredCodes.has(u.code.replace(/[^A-Za-z0-9_-]/g, '').toUpperCase());
        return u.is_featured === on ? u : { ...u, is_featured: on };
      }),
    [catalogUnits, featuredCodes]
  );
  const featuredUnits = useMemo(() => catalogUnitsMarked.filter((u) => u.is_featured), [catalogUnitsMarked]);
  const finishedUnits = useMemo(
    () => catalogUnitsMarked.filter((u) => u.finishing === 'متشطب'),
    [catalogUnitsMarked]
  );
  const halfFinishedUnits = useMemo(
    () => catalogUnitsMarked.filter((u) => u.finishing === 'نصف تشطيب'),
    [catalogUnitsMarked]
  );

  const realMotherCategoryCounts = useMemo(() => {
    if (!motherSnapshot?.companyUnitsMatrix?.flat?.length) {
      return { featured: null, finished: null, halfFinished: null };
    }
    let finished = 0;
    let halfFinished = 0;
    let featured = 0;
    for (const cell of motherSnapshot.companyUnitsMatrix.flat) {
      const label = cell.label;
      if (label.includes('خلفي')) continue;
      const isHalf = label.includes('نصف') || label.includes('نص تشطيب');
      const isFin = !isHalf && (label.includes('متشطب') || label.includes('معشطب') || label.includes('متشطيب'));
      if (isHalf) halfFinished += cell.value;
      if (isFin) finished += cell.value;
      if (
        (label.includes('كمبوند') && isFin) ||
        label.includes('فيلا') ||
        label.includes('مميز')
      ) {
        featured += cell.value;
      }
    }
    return {
      featured: featured > 0 ? featured : null,
      finished: finished > 0 ? finished : null,
      halfFinished: halfFinished > 0 ? halfFinished : null,
    };
  }, [motherSnapshot]);

  const adminAuditIssueCount = useMemo(() => {
    if (!effectiveUser || (effectiveUser.role !== 'CEO' && effectiveUser.role !== 'ADMIN')) {
      return 0;
    }
    if (motherSnapshot) {
      // Exactly the sheet's own "جدول الدوبلكيت" + "جدول الأخطاء" (live from Analysis Control)
      return Math.ceil(motherSnapshot.duplicatesMatrix.total + motherSnapshot.dataErrorsMatrix.total);
    }
    return computeSheetAuditReport(units, masterDb?.allocations ?? [], 'ALL').totals.issues;
  }, [effectiveUser, motherSnapshot, units, masterDb?.allocations]);

  const navItems = useMemo(() => {
    if (!effectiveUser) return [];
    const allowed = new Set(effectiveUser.allowed_pages);
    const isExec = effectiveUser.role === 'CEO' || effectiveUser.role === 'ADMIN';

    const all: Array<{
      id: PageKey;
      label: string;
      group: 'overview' | 'properties' | 'system';
      icon: typeof LayoutDashboard;
      badge?: number;
    }> = [
      { id: 'dashboard', label: 'لوحة المتابعة', group: 'overview', icon: LayoutDashboard },
      {
        id: 'team_follow_up',
        label: 'متابعة القادة والفريق',
        group: 'overview',
        icon: ClipboardCheck,
        badge: salesTasks.filter((t) => t.status !== 'DONE').length || undefined,
      },
      {
        id: 'sales_reports',
        label: 'تقارير السيلز والمعاينات',
        group: 'overview',
        icon: ClipboardList,
        badge: salesInspections.length || undefined,
      },
      ...(isExec
        ? [
            {
              id: 'admin_sheet' as PageKey,
              label: 'شيت الداتا الأم',
              group: 'overview' as const,
              icon: FileSpreadsheet,
              // Live row count of the Admin Master Mother Database
              badge: motherMergedUnits?.length || driveSyncedUnits?.length || units.length || undefined,
            },
            {
              id: 'admin_audit' as PageKey,
              label: 'الدوبلكيت والأخطاء',
              group: 'overview' as const,
              icon: ShieldAlert,
              badge: adminAuditIssueCount,
            },
            {
              id: 'admin_analysis' as PageKey,
              label: 'التحليلات الإدارية',
              group: 'overview' as const,
              icon: BarChart3,
            },
          ]
        : []),
      { id: 'featured', label: 'وحدات مميزة', group: 'properties', icon: Star, badge: featuredUnits.length },
      { id: 'finished', label: 'وحدات متشطبة', group: 'properties', icon: Home, badge: finishedUnits.length },
      { id: 'half_finished', label: 'نصف تشطيب', group: 'properties', icon: Hammer, badge: halfFinishedUnits.length },
      { id: 'leads', label: 'الليدز والعملاء', group: 'properties', icon: Users, badge: leads.length },
      { id: 'ai_matcher', label: 'بوت مطابقة الطلبات', group: 'properties', icon: Bot },
      {
        id: 'presentation_booking',
        label: 'حجز البرزنتيشن',
        group: 'properties',
        icon: CalendarDays,
        badge:
          effectiveBookings.filter((b) => b.status === 'CONFIRMED').length || undefined,
      },
      {
        id: 'phone_requests',
        label: isExec ? 'طلبات الأرقام' : 'طلباتي للأرقام',
        group: 'system',
        icon: KeyRound,
        badge: isExec ? pendingCount : phoneRequests.filter((r) => r.status === 'PENDING').length,
      },
      {
        id: 'master_db',
        label: isExec ? 'الأكواد والنطاقات' : 'نطاقي والفورم',
        group: 'system',
        icon: Database,
      },
      {
        id: 'permissions',
        label: 'الصلاحيات',
        group: 'system',
        icon: UserCog,
        badge: teamUsers.length || undefined,
      },
    ];

    const isViewer = effectiveUser.role === 'VIEWER';
    const allowTeamFollowUp = canAccessTeamFollowUp(effectiveUser);
    return all.filter((item) => {
      if (isViewer) return VIEWER_ALLOWED_PAGES.includes(item.id);
      if (item.id === 'ai_matcher') return true;
      if (!allowed.has(item.id)) return false;
      if (item.id === 'team_follow_up' && !allowTeamFollowUp) return false;
      if (
        (item.id === 'admin_sheet' ||
          item.id === 'admin_analysis' ||
          item.id === 'admin_audit') &&
        !isExec
      ) {
        return false;
      }
      return true;
    });
  }, [
    effectiveUser,
    salesTasks,
    salesInspections.length,
    driveSyncedUnits?.length,
    units.length,
    adminAuditIssueCount,
    featuredUnits.length,
    finishedUnits.length,
    halfFinishedUnits.length,
    leads.length,
    effectiveBookings,
    pendingCount,
    phoneRequests,
    teamUsers.length,
  ]);

  // Explicit Baseline Seeding & Admin Master Mother Database Google Sheet Importer
  const handleInitializeBaseline = async () => {
    if (!realUser || (realUser.role !== 'CEO' && realUser.role !== 'ADMIN')) return;
    setInitializingDb(true);
    try {
      const res = await initializeTopDealBaseline(realUser);
      pushToast(
        `تمت تهيئة قاعدة بيانات الشروق بنجاح (${res.allocationsCount} نطاق سيلز، ${res.unitsCount} وحدة، ${res.leadsCount} عميل)`,
        'success'
      );
      await fetchWorkspaceData(true);
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'تعذر تهيئة قاعدة البيانات', 'error');
    } finally {
      setInitializingDb(false);
    }
  };

  const handleImportMasterMotherSheet = async (sheetUrl: string) => {
    if (!realUser || (realUser.role !== 'CEO' && realUser.role !== 'ADMIN')) {
      throw new Error('هذه الميزة متاحة للمدير التنفيذي والأدمن فقط.');
    }
    try {
      const token = getCachedGoogleAccessToken();
      let parsed;
      try {
        parsed = await readMasterMotherDatabaseSheet(sheetUrl, token);
      } catch {
        const authRes = await signInWithGoogleSheets();
        parsed = await readMasterMotherDatabaseSheet(sheetUrl, authRes.accessToken);
      }
      if (parsed.allocations.length === 0 && parsed.units.length === 0) {
        throw new Error(
          'لم يتم العثور على نطاقات سيلز أو وحدات في الشيت. تأكد من اختيار شيت Admin Master Mother Database.'
        );
      }
      const saved = await importMasterMotherDatabaseToFirestore(
        {
          allocations: parsed.allocations,
          units: parsed.units,
          sheetUrl,
        },
        realUser
      );
      if (parsed.motherSnapshot) {
        setMotherSnapshot(parsed.motherSnapshot);
      }
      pushToast(
        `تم استيراد "${parsed.spreadsheetTitle}": ${saved.allocationsSaved} نطاق سيلز و ${saved.unitsSaved} وحدة إلى Firestore`,
        'success'
      );
      await fetchWorkspaceData(true);
      return {
        spreadsheetTitle: parsed.spreadsheetTitle,
        allocationsSaved: saved.allocationsSaved,
        unitsSaved: saved.unitsSaved,
      };
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'تعذر استيراد شيت Admin Master Mother Database';
      pushToast(msg, 'error');
      throw err;
    }
  };

  const handleSyncGoogleDriveCatalog = useCallback(
    async (folderUrl: string, optionalSheetUrl?: string) => {
      const targetUrl = folderUrl.trim() || DEFAULT_DRIVE_PHOTOS_FOLDER_URL;
      setDriveFolderUrl(targetUrl);
      setSyncingDrive(true);
      setDriveSyncStatus('جاري الاتصال بحساب Google Drive...');
      try {
        let token = getCachedGoogleAccessToken();
        if (!token) {
          const authRes = await signInWithGoogleWorkspace();
          token = authRes.accessToken;
        }
        clearDrivePhotoCaches();

        const scan = await scanTopDealDriveCatalog(targetUrl, token, (status) =>
          setDriveSyncStatus(status)
        );

        const isExec = effectiveUser?.role === 'CEO' || effectiveUser?.role === 'ADMIN';
        const autoSheet =
          scan.discoveredSpreadsheets.find((s) =>
            /mother|master|top\s*deal|قاعدة/i.test(s.name)
          ) || scan.discoveredSpreadsheets[0];

        // Always the real Admin Master Mother Database — never a copy found in the Drive folder.
        void autoSheet;
        const sheetSource =
          optionalSheetUrl?.trim() ||
          repairKnownSheetUrl(appMeta.master_mother_sheet_url) ||
          DEFAULT_MASTER_MOTHER_SHEET_URL;

        let finalUnits: UnitWithDocId[] = [];
        let sheetTitle: string | undefined;

        if (sheetSource) {
          setDriveSyncStatus(
            `تم العثور على ${scan.unitFoldersByCode.size} مجلد وحدة و ${scan.totalPhotosIndexed} صورة — جاري دمج بيانات شيت Master Mother...`
          );
          try {
            const parsed = await readMasterMotherDatabaseSheet(sheetSource, token, {
              byCode: scan.unitFoldersByCode,
              byId: scan.unitFoldersById,
            });
            sheetTitle = parsed.spreadsheetTitle;
            if (parsed.motherSnapshot && !liveMotherLoadedRef.current) {
              setMotherSnapshot(parsed.motherSnapshot);
            }
            const seenCodeKeys = new Set<string>();
            for (const u of parsed.units) {
              seenCodeKeys.add(normalizeUnitCodeKey(u.code));
              finalUnits.push({
                ...u,
                owner_phone: isExec ? u.owner_phone : null,
                private_admin_notes: isExec ? u.private_admin_notes : null,
                phone_unlocked: isExec,
                phone_request_status: null,
              });
            }
            // Append any Drive unit folders whose code was not already in the sheet
            let nextSeq = finalUnits.length + 5000;
            for (const du of scan.driveUnits) {
              if (!seenCodeKeys.has(normalizeUnitCodeKey(du.code))) {
                finalUnits.push({
                  ...du,
                  id: nextSeq++,
                  owner_phone: isExec ? du.owner_phone : null,
                  private_admin_notes: isExec ? du.private_admin_notes : null,
                  phone_unlocked: isExec,
                  phone_request_status: null,
                });
              }
            }
          } catch {
            // Fall back cleanly to Drive-scanned units if optional sheet wasn't readable
            finalUnits = [];
          }
        }

        if (finalUnits.length === 0) {
          // Enrich Drive unit folders with any matching records from Admin Mother CSV snapshot
          const motherRecordByCode = new Map(
            (motherSnapshot?.sharedAndFlaggedRecords ?? []).map((r) => [
              normalizeUnitCodeKey(r.code),
              r,
            ])
          );
          finalUnits = scan.driveUnits.map((du) => {
            const rec = motherRecordByCode.get(normalizeUnitCodeKey(du.code));
            return {
              ...du,
              district: rec?.location || du.district,
              area_sqm: rec?.areaSqm && rec.areaSqm > 0 ? rec.areaSqm : du.area_sqm,
              price_egp: rec?.priceEgp && rec.priceEgp > 0 ? rec.priceEgp : du.price_egp,
              floor: rec?.floor || du.floor,
              owner_name: rec?.ownerName || du.owner_name,
              owner_phone: isExec ? rec?.ownerPhone || du.owner_phone : null,
              assigned_sales_name: rec?.salesName || du.assigned_sales_name,
              private_admin_notes: isExec ? du.private_admin_notes : null,
              phone_unlocked: isExec,
              phone_request_status: null,
            };
          });
        }

        if (finalUnits.length === 0) {
          throw new Error(
            'لم يتم العثور على مجلدات وحدات أو صور داخل هذا الرابط. تأكد من اختيار الحساب الذي يملك صلاحية عرض المجلد في Google Drive.'
          );
        }

        setDriveSyncedUnits(finalUnits);
        setDriveSyncMeta({
          folderName: scan.rootFolderName,
          totalUnits: finalUnits.length,
          totalPhotos: scan.totalPhotosIndexed,
          sheetTitle,
          syncedAt: new Date().toISOString(),
        });
        pushToast(
          `تم تحميل ${finalUnits.length} وحدة فعلية و ${scan.totalPhotosIndexed} صورة مباشرةً من Google Drive (${scan.rootFolderName})`,
          'success'
        );
      } catch (err) {
        pushToast(
          err instanceof Error ? err.message : 'تعذر المزامنة مع مجلد Google Drive',
          'error'
        );
      } finally {
        setSyncingDrive(false);
        setDriveSyncStatus('');
      }
    },
    [appMeta.master_mother_sheet_url, effectiveUser?.role, motherSnapshot, pushToast]
  );

  // Data action handlers (Firestore)
  // Instant, auto-approved owner phone (looked up server-side in the Admin Master Mother DB).
  const handleRequestUnitPhone = async (unitCode: string, reason: string) => {
    if (!effectiveUser || effectiveUser.role === 'VIEWER') return;
    const res = await revealUnitOwnerPhone(unitCode, reason);
    if (!res.ok) {
      pushToast(res.error, 'error');
      return;
    }
    setRevealedPhones((prev) => ({ ...prev, [unitCode]: res.phone }));
    pushToast(`رقم المالك للوحدة ${unitCode}: ${res.phone}`, 'success');
    // Log it in the requests list (already approved) so the admin sees who asked for what.
    const nowIso = new Date().toISOString();
    setPhoneRequests((prev) => [
      {
        doc_id: `auto_${Date.now()}`,
        id: Date.now(),
        unit_id: catalogUnits.find((u) => u.code === unitCode)?.doc_id || unitCode,
        requested_by_email: effectiveUser.email,
        requested_by_email_key: effectiveUser.email.toLowerCase().replace(/[^a-z0-9]/g, '_'),
        request_code: `AUTO-${unitCode}`,
        requested_by_id: effectiveUser.id,
        requested_by_name: effectiveUser.display_name,
        target_type: 'UNIT',
        target_ref: unitCode,
        target_label: unitCode,
        reason,
        status: 'APPROVED',
        decided_by_name: 'موافقة تلقائية',
        created_at: nowIso,
        decided_at: nowIso,
      } as PhoneRequestWithDocId,
      ...prev,
    ]);
  };

  const handleRequestLeadPhone = async (_leadRef: string, _reason: string) => {
    pushToast('أرقام عملائك المسندين إليك متاحة لك مباشرة في جدول العملاء.', 'info');
  };

  const handleApproveRequest = async (id: number) => {
    if (!realUser) return;
    const req = phoneRequests.find((r) => r.id === id);
    if (!req) return;
    if (!firebaseUser) {
      setPhoneRequests((prev) =>
        prev.map((r) =>
          r.id === id
            ? { ...r, status: 'APPROVED', decided_by_name: realUser.display_name, decided_at: new Date().toISOString() }
            : r
        )
      );
      setPendingCount((c) => Math.max(0, c - 1));
      pushToast(`تمت الموافقة (معاينة) لـ ${req.requested_by_name} (${req.target_ref})`, 'success');
      return;
    }
    try {
      await decidePhoneRequestInFirestore(req, 'APPROVED', realUser);
      pushToast(
        `تمت الموافقة وإظهار رقم المالك لـ ${req.requested_by_name} (${req.target_ref})`,
        'success'
      );
      await fetchWorkspaceData(true);
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'تعذر تنفيذ الموافقة', 'error');
    }
  };

  const handleRejectRequest = async (id: number) => {
    if (!realUser) return;
    const req = phoneRequests.find((r) => r.id === id);
    if (!req) return;
    if (!firebaseUser) {
      setPhoneRequests((prev) =>
        prev.map((r) =>
          r.id === id
            ? { ...r, status: 'REJECTED', decided_by_name: realUser.display_name, decided_at: new Date().toISOString() }
            : r
        )
      );
      setPendingCount((c) => Math.max(0, c - 1));
      pushToast(`تم رفض طلب الرقم (${req.target_ref})`, 'info');
      return;
    }
    try {
      await decidePhoneRequestInFirestore(req, 'REJECTED', realUser);
      pushToast(`تم رفض طلب الرقم (${req.target_ref})`, 'info');
      await fetchWorkspaceData(true);
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'تعذر تنفيذ الرفض', 'error');
    }
  };

  const handleUpdateLeadStatus = async (leadId: number, status: LeadStatus) => {
    const lead = leads.find((l) => l.id === leadId);
    if (!lead) return;
    if (!firebaseUser) {
      setLeads((prev) => prev.map((l) => (l.id === leadId ? { ...l, status } : l)));
      setReportsLastSyncedAt(new Date().toISOString());
      pushToast(`تم تحديث حالة العميل إلى "${status}" (وضع المعاينة)`, 'success');
      return;
    }
    try {
      await updateLeadStatusInFirestore(lead.doc_id, status);
      setReportsLastSyncedAt(new Date().toISOString());
      pushToast(`تم تحديث حالة العميل إلى "${status}"`, 'success');
      await fetchWorkspaceData(true);
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'تعذر تحديث الحالة', 'error');
    }
  };

  const handleSubmitLeadFeedback = async (
    leadId: number,
    payload: LeadFeedbackSubmitPayload
  ) => {
    if (!effectiveUser) return;
    const lead = leads.find((l) => l.id === leadId);
    if (!lead) return;

    const newEntry: LeadFeedbackEntry = {
      id: `fb_${Date.now()}`,
      text: payload.text || `تحديث الحالة: ${payload.status}`,
      status: payload.status,
      author_name: effectiveUser.display_name,
      created_at: new Date().toISOString(),
    };
    const nextHistory = [newEntry, ...(lead.feedback_history ?? [])].slice(0, 25);
    const nextNotes = payload.text || lead.notes;

    const maybeAddInspection = () => {
      if (payload.status !== 'معاينة' && payload.next_followup_type !== 'معاينة') return;
      const inspDate =
        payload.next_followup_at?.slice(0, 10) || new Date().toISOString().slice(0, 10);
      const newInsp: TeamInspectionRecord = {
        id: `insp_crm_${lead.id}_${Date.now()}`,
        date_key: inspDate,
        sales_name: lead.assigned_sales_name || effectiveUser.display_name,
        team_id: lead.team_id || effectiveUser.team_id || 'independent',
        client_name: lead.client_name,
        client_phone: lead.client_phone || undefined,
        district: lead.interest_district,
        notes: payload.text || lead.notes,
        status: 'معاينة مسجلة',
        source: 'crm',
      };
      setTeamInspections((prev) => [newInsp, ...prev]);
    };

    if (!firebaseUser || lead.doc_id.startsWith('sheet_')) {
      setLeads((prev) =>
        prev.map((l) =>
          l.id === leadId
            ? {
                ...l,
                status: payload.status,
                is_hot: payload.is_hot,
                next_followup_at: payload.next_followup_at,
                next_followup_type: payload.next_followup_type,
                notes: nextNotes,
                feedback_history: nextHistory,
              }
            : l
        )
      );
      maybeAddInspection();
      setReportsLastSyncedAt(new Date().toISOString());
      pushToast(`تم حفظ الفيدباك للعميل ${lead.client_name}`, 'success');
      return;
    }

    try {
      await updateLeadFollowUpInFirestore(lead.doc_id, {
        status: payload.status,
        notes: nextNotes,
        is_hot: payload.is_hot,
        next_followup_at: payload.next_followup_at,
        next_followup_type: payload.next_followup_type,
        feedback_history: nextHistory,
      });
      maybeAddInspection();
      setReportsLastSyncedAt(new Date().toISOString());
      pushToast(`تم حفظ الفيدباك وموعد المتابعة للعميل ${lead.client_name}`, 'success');
      await fetchWorkspaceData(true);
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'تعذر حفظ الفيدباك', 'error');
    }
  };

  const handleReassignLead = async (
    leadId: number,
    targetUser: { id?: string; email: string; display_name: string; team_id?: TeamId }
  ) => {
    if (!effectiveUser) return;
    const lead = leads.find((l) => l.id === leadId);
    if (!lead) return;
    const nextTeam: TeamId = targetUser.team_id || 'independent';
    const nextId = targetUser.id || targetUser.email.toLowerCase().replace(/[^a-z0-9]/g, '_');

    // The client is in the distribution sheet → move it there too («تعيين يدوي»).
    const distRow = distBoard?.rows.find((r) => r.phone_key && r.phone_key === distPhoneKey(lead.client_phone));
    if (firebaseUser && distRow?.can_assign && distBoard) {
      const target = distBoard.assign_targets.find(
        (a) =>
          (a.sales_email || '').toLowerCase() === targetUser.email.toLowerCase() ||
          a.sales_name.toLowerCase() === targetUser.display_name.toLowerCase()
      );
      if (target) {
        void assignDistributedLead(distRow, target.label).then((res) => {
          if (res.ok) setDistTick((n) => n + 1);
          else pushToast(`ما اتغيرش في شيت التوزيع: ${res.error}`, 'error');
        });
      }
    }

    if (!firebaseUser || lead.doc_id.startsWith('sheet_')) {
      setLeads((prev) =>
        prev.map((l) =>
          l.id === leadId
            ? {
                ...l,
                assigned_sales_id: nextId,
                assigned_sales_email: targetUser.email,
                assigned_sales_name: targetUser.display_name,
                team_id: nextTeam,
                assigned_by_name: effectiveUser.display_name,
                lead_origin: 'DISTRIBUTED',
              }
            : l
        )
      );
      setReportsLastSyncedAt(new Date().toISOString());
      pushToast(
        `تم إسناد العميل ${lead.client_name} إلى ${targetUser.display_name}`,
        'success'
      );
      return;
    }

    try {
      await updateLeadFollowUpInFirestore(lead.doc_id, {
        assigned_sales_email: targetUser.email,
        assigned_sales_name: targetUser.display_name,
        team_id: nextTeam,
        assigned_by_name: effectiveUser.display_name,
      });
      setReportsLastSyncedAt(new Date().toISOString());
      pushToast(
        `تم إسناد العميل ${lead.client_name} إلى ${targetUser.display_name}`,
        'success'
      );
      await fetchWorkspaceData(true);
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'تعذر إسناد العميل', 'error');
    }
  };

  // Pull fresh sheet data right after a CRM entry was written into a rep's sheet.
  const resyncSheetsSoon = () => {
    lastTeamAutoSyncTsRef.current = 0;
    window.setTimeout(() => {
      void handleSyncDualTeamSheetsRef.current(
        {
          farahSheetUrl: appMeta.farah_sheet_url || localTeamSheetUrls.farah,
          abdoSheetUrl: appMeta.abdo_sheet_url || localTeamSheetUrls.abdo,
        },
        true
      );
    }, 1500);
  };

  const handleCreateSalesInspection = async (payload: CreateSalesInspectionPayload) => {
    if (!effectiveUser) return;
    const nowIso = new Date().toISOString();
    const created: SalesInspectionEntry = {
      id: `sinsp_preview_${Date.now()}`,
      sales_email: payload.sales_email.trim().toLowerCase(),
      sales_name: payload.sales_name,
      team_id: payload.team_id,
      client_phone: payload.client_phone.trim(),
      unit_code_or_details: payload.unit_code_or_details.trim(),
      transport_mode: payload.transport_mode,
      paid_amount_egp: payload.paid_amount_egp,
      date_key: payload.date_key,
      notes: payload.notes.trim(),
      status: 'CONFIRMED',
      created_by_email: effectiveUser.email.trim().toLowerCase(),
      created_by_name: effectiveUser.display_name,
      created_at: nowIso,
      updated_at: nowIso,
    };

    // 1) The rep's Google Sheet is the database → write there first.
    const sheetRes = await appendEntryToRepSheet('inspection', created.sales_email, {
      date_key: created.date_key,
      client_phone: created.client_phone,
      unit_code: created.unit_code_or_details,
      transport_mode: created.transport_mode,
      paid_amount_egp: created.paid_amount_egp,
      notes: created.notes,
    });
    let entry: SalesInspectionEntry = { ...created, sheet_synced: sheetRes.ok };

    // 2) Optional extra copy in Firestore (ignored if the database is not available).
    if (firebaseUser) {
      try {
        const saved = await createSalesInspectionInFirestore(payload, effectiveUser);
        entry = { ...saved, sheet_synced: sheetRes.ok };
      } catch {
        // Sheet is the source of truth; Firestore is optional.
      }
    }
    setSalesInspections((prev) => [entry, ...prev.filter((i) => i.id !== entry.id)]);
    setReportsLastSyncedAt(nowIso);

    if (sheetRes.ok) {
      pushToast(`تم حفظ المعاينة في شيت ${created.sales_name} (${sheetRes.tab})`, 'success');
      resyncSheetsSoon();
    } else {
      pushToast(
        `تم تسجيل المعاينة في التطبيق فقط — لم تُحفظ في الشيت: ${sheetRes.error}`,
        'error'
      );
    }
  };

  const handleUpdateSalesInspectionStatus = async (
    inspectionId: string,
    status: SalesInspectionStatus
  ) => {
    const prevSnapshot = salesInspections;
    setSalesInspections((prev) =>
      prev.map((item) =>
        item.id === inspectionId
          ? { ...item, status, updated_at: new Date().toISOString() }
          : item
      )
    );
    setReportsLastSyncedAt(new Date().toISOString());
    if (!firebaseUser || inspectionId.startsWith('seed_') || inspectionId.startsWith('sinsp_preview_')) {
      pushToast('تم تحديث حالة المعاينة', 'success');
      return;
    }
    try {
      await updateSalesInspectionStatusInFirestore(inspectionId, status);
      pushToast('تم تحديث حالة المعاينة ومزامنتها لحظياً', 'success');
    } catch (err) {
      setSalesInspections(prevSnapshot);
      pushToast(err instanceof Error ? err.message : 'تعذر تحديث حالة المعاينة', 'error');
    }
  };

  const handleSaveFixedReportConfig = async (config: SalesReportFixedConfig) => {
    const normalized: SalesReportFixedConfig = {
      ...config,
      is_fixed: true,
      updated_at: new Date().toISOString(),
    };
    setSalesReportConfigs((prev) => {
      const next = prev.map((c) => (c.rep_key === normalized.rep_key ? normalized : c));
      try {
        window.localStorage.setItem(SALES_REPORT_CONFIGS_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // Ignore storage error
      }
      return next;
    });
    setReportsLastSyncedAt(normalized.updated_at);
    if (firebaseUser) {
      try {
        await saveSalesReportConfigInFirestore(normalized);
      } catch (err) {
        pushToast(err instanceof Error ? err.message : 'تعذر حفظ روابط التقرير الثابت', 'error');
        throw err;
      }
    }
    const nextFarah =
      normalized.sales_email.toLowerCase() === 'farah@topdeal.investments' && normalized.report_sheet_url
        ? normalized.report_sheet_url
        : appMeta.farah_sheet_url || localTeamSheetUrls.farah;
    const nextAbdo =
      normalized.sales_email.toLowerCase() === 'abdo@topdeal.investments' && normalized.report_sheet_url
        ? normalized.report_sheet_url
        : appMeta.abdo_sheet_url || localTeamSheetUrls.abdo;

    if (
      (normalized.sales_email.toLowerCase() === 'farah@topdeal.investments' ||
        normalized.sales_email.toLowerCase() === 'abdo@topdeal.investments') &&
      normalized.report_sheet_url
    ) {
      await handleSaveTeamSheetUrls({
        farahSheetUrl: nextFarah,
        abdoSheetUrl: nextAbdo,
      });
    }
    pushToast(`تم تثبيت وحفظ روابط تقرير ${normalized.sales_name} للجميع`, 'success');
    if (normalized.report_sheet_url) {
      void handleSyncDualTeamSheets({ farahSheetUrl: nextFarah, abdoSheetUrl: nextAbdo }, false);
    }
  };

  const handleSaveTeamSheetUrls = async (urls: {
    farahSheetUrl: string;
    abdoSheetUrl: string;
  }) => {
    const cleanFarah = urls.farahSheetUrl.trim() || DEFAULT_FARAH_SHEET_URL;
    const cleanAbdo = urls.abdoSheetUrl.trim();
    setLocalTeamSheetUrls({ farah: cleanFarah, abdo: cleanAbdo });
    setAppMeta((prev) => ({
      ...prev,
      farah_sheet_url: cleanFarah,
      abdo_sheet_url: cleanAbdo,
    }));
    try {
      localStorage.setItem(
        TEAM_SHEETS_URLS_STORAGE_KEY,
        JSON.stringify({ farah: cleanFarah, abdo: cleanAbdo })
      );
    } catch {
      // Ignore storage error
    }
    if (
      firebaseUser &&
      realUser &&
      (realUser.role === 'CEO' ||
        realUser.role === 'ADMIN' ||
        realUser.org_role === 'SALES_MANAGER')
    ) {
      try {
        await saveSheetUrlMeta({
          farah_sheet_url: cleanFarah,
          abdo_sheet_url: cleanAbdo,
        });
      } catch {
        // Ignore write failure if rules disallow
      }
    }
  };

  const mergeSyncedTeamLeadsAndInspections = (
    incomingLeads: LeadWithDocId[],
    incomingInspections: TeamInspectionRecord[],
    replaceSheetInspections = false
  ) => {
    setLeads((prev) => {
      const existingPhones = new Set(
        prev.map((l) => (l.client_phone || '').replace(/\D/g, '')).filter(Boolean)
      );
      const incomingPhones = new Set(
        incomingLeads.map((l) => (l.client_phone || '').replace(/\D/g, '')).filter(Boolean)
      );
      const nonSheet = prev.filter(
        (l) =>
          !l.doc_id.startsWith('sheet_') &&
          // A CRM lead already written to the sheet is replaced by the sheet's own row.
          !(l.sheet_synced && incomingPhones.has((l.client_phone || '').replace(/\D/g, '')))
      );
      const dedupedSheet = incomingLeads.filter((l) => {
        const phoneKey = (l.client_phone || '').replace(/\D/g, '');
        if (!phoneKey) return true;
        return !existingPhones.has(phoneKey) || l.doc_id.startsWith('sheet_');
      });
      return [...nonSheet, ...dedupedSheet];
    });
    if (incomingInspections.length > 0 || replaceSheetInspections) {
      setTeamInspections((prev) => {
        const crmOnly = prev.filter((i) => i.source === 'crm');
        return [...incomingInspections, ...crmOnly];
      });
    }
  };

  const handleToggleAutoSync = useCallback((enabled: boolean) => {
    setAutoSyncEnabled(enabled);
    try {
      window.localStorage.setItem('topdeal_auto_sync_v1', enabled ? 'true' : 'false');
    } catch {
      // Ignore storage error
    }
    pushToast(
      enabled
        ? 'تم تفعيل المزامنة الدائمة التلقائية للشيتات وصور Drive'
        : 'تم إيقاف المزامنة التلقائية مؤقتاً',
      'info'
    );
  }, [pushToast]);

  const handleSyncDualTeamSheets = async (
    urls: {
      farahSheetUrl: string;
      abdoSheetUrl: string;
    },
    silent = false
  ) => {
    if (!silent) setSyncingTeamSheets(true);
    // Repair saved links with the old typo'd Farah ID; empty → built-in defaults.
    urls = {
      farahSheetUrl: repairKnownSheetUrl(urls.farahSheetUrl) || DEFAULT_FARAH_SHEET_URL,
      abdoSheetUrl: repairKnownSheetUrl(urls.abdoSheetUrl) || DEFAULT_ABDO_SHEET_URL,
    };
    try {
      const token = getCachedGoogleAccessToken();

      // Always read the latest team users / report configs (this runs from a 60s timer).
      const users = teamUsersRef.current;
      const configs = salesReportConfigsRef.current;
      const farahId = extractSpreadsheetId(urls.farahSheetUrl || '');
      const abdoId = extractSpreadsheetId(urls.abdoSheetUrl || '');

      const [dualRes, salesRes, webhookRes] = await Promise.all([
        syncDualTeamSheets({
          farahSheetUrl: urls.farahSheetUrl,
          abdoSheetUrl: urls.abdoSheetUrl,
          accessToken: token,
          teamUsers: users,
        }),
        syncAllSalesReportSheets({
          reportConfigs: configs,
          accessToken: token,
          teamUsers: users,
          // The Farah/Abdo team sheets are already read above — never count them twice.
          excludeSpreadsheetIds: [farahId, abdoId].filter((x): x is string => !!x),
        }),
        fetchSheetsWebhookUpdates(0).catch(() => null),
      ]);
      // Monthly ads / data / clients / visits per rep from the Master Data Center ("شهر N" tabs).
      const mdcRows = await syncMasterDataCenterMonths(configs).catch(() => [] as SheetRepAggregate[]);

      // Live Google reads are the source of truth. Webhook snapshots are only a fallback
      // for spreadsheets we could NOT read directly (e.g. private sheets pushing via Apps Script).
      const liveIds = new Set([...dualRes.fetchedSpreadsheetIds, ...salesRes.fetchedSpreadsheetIds]);
      // A rep whose OWN report sheet was read uses only that sheet's records (it's their
      // database); the same rows inside the team sheet would otherwise be counted twice.
      const covered = new Set(salesRes.coveredRepEmails);
      const notCovered = (email?: string | null) => !email || !covered.has(email.toLowerCase());
      let combinedLeads = [
        ...dualRes.leads.filter((l) => notCovered(l.assigned_sales_email)),
        ...salesRes.leads,
      ];
      let combinedInspections = [
        ...dualRes.inspections.filter((i) => notCovered(i.sales_email)),
        ...salesRes.inspections,
      ];
      let combinedRepRows = [...dualRes.sheetRepRows, ...salesRes.sheetRepRows];
      let combinedClientRows = [
        ...dualRes.clientRows.filter((c) => notCovered(c.sales_email)),
        ...salesRes.clientRows,
      ];

      if (webhookRes) {
        appWebhookSeqRef.current = Math.max(appWebhookSeqRef.current, webhookRes.seq);
        const notLive = <T extends { spreadsheetId?: string } | null | undefined>(wb: T) =>
          wb && wb.spreadsheetId && !liveIds.has(wb.spreadsheetId) ? wb : null;
        const whWorkbooks = extractTeamContentFromWebhookWorkbooks({
          farah: notLive(webhookRes.workbooks.farah),
          abdo: notLive(webhookRes.workbooks.abdo),
          salesReps: (webhookRes.workbooks.salesReps || []).filter((wb) => notLive(wb)),
          teamUsers: users,
        });
        const whEvents = parseWebhookEventsToLeadsAndInspections(
          webhookRes.events.filter((ev) =>
            ev.spreadsheet_id ? !liveIds.has(ev.spreadsheet_id) : liveIds.size === 0
          ),
          users
        );
        combinedLeads = [...combinedLeads, ...whWorkbooks.leads, ...whEvents.leads];
        combinedInspections = [
          ...combinedInspections,
          ...whWorkbooks.inspections,
          ...whEvents.inspections,
        ];
        combinedRepRows = [...whWorkbooks.sheetRepRows, ...combinedRepRows];
        combinedClientRows = [
          ...combinedClientRows,
          ...whWorkbooks.clientRows,
          ...whEvents.clientRows,
        ];
      }

      combinedInspections = dedupeTeamInspections(combinedInspections);
      // Master Data Center last → it wins for its month (it is the sheet the team checks).
      combinedRepRows = dedupeSheetRepRows([...combinedRepRows, ...mdcRows]);

      // A successful live read fully replaces previous sheet data (incl. demo seed records),
      // even if the sheet is currently empty — otherwise stale/fake inspections kept counting.
      const gotLiveRead = liveIds.size > 0;
      if (combinedLeads.length > 0 || combinedInspections.length > 0 || gotLiveRead) {
        mergeSyncedTeamLeadsAndInspections(combinedLeads, combinedInspections, gotLiveRead);
      }
      if (combinedRepRows.length > 0 || gotLiveRead) {
        setSheetRepRows(combinedRepRows);
      }
      if (combinedClientRows.length > 0 || gotLiveRead) {
        setSheetClientRows(dedupeClientRows(combinedClientRows));
      }
      const nowIso = new Date().toISOString();
      if (
        gotLiveRead ||
        combinedLeads.length > 0 ||
        combinedInspections.length > 0 ||
        combinedRepRows.length > 0
      ) {
        setTeamSheetsLastSyncedAt(nowIso);
        setReportsLastSyncedAt(nowIso);
      }
      setTeamSheetsWarnings([...dualRes.warnings, ...salesRes.warnings]);
      if (!silent) {
        const sheetsLoaded =
          (dualRes.farahTitle ? 1 : 0) +
          (dualRes.abdoTitle ? 1 : 0) +
          salesRes.syncedSheetCount;
        if (sheetsLoaded > 0 || combinedLeads.length > 0) {
          pushToast(
            `تمت مزامنة ${sheetsLoaded} شيت (${combinedLeads.length} عميل و ${combinedInspections.length} معاينة) تلقائياً`,
            'success'
          );
        } else {
          pushToast(
            'لم تُفتح الشيتات بعد للمزامنة التلقائية — اجعل المشاركة "Anyone with the link" أو أضف كود Apps Script في الشيت.',
            'info'
          );
        }
      }
    } catch (err) {
      if (!silent) {
        pushToast(
          err instanceof Error ? err.message : 'تعذر مزامنة شيتات الفريق والسيلز من Google Sheets',
          'error'
        );
      }
    } finally {
      if (!silent) setSyncingTeamSheets(false);
    }
  };

  teamUsersRef.current = teamUsers;
  salesReportConfigsRef.current = salesReportConfigs;
  handleSyncDualTeamSheetsRef.current = handleSyncDualTeamSheets;

  // Admin Master Mother Database → admin pages (sheet / duplicates & errors / analysis) and the
  // catalog's real unit details. Re-read every 60s + when the tab becomes visible.
  const masterMotherUrl = repairKnownSheetUrl(appMeta.master_mother_sheet_url) || DEFAULT_MASTER_MOTHER_SHEET_URL;
  useEffect(() => {
    if (!autoSyncEnabled || !effectiveUser || !masterMotherUrl) return;
    let active = true;
    const isExec = effectiveUser.role === 'CEO' || effectiveUser.role === 'ADMIN';
    const isGuest = effectiveUser.role === 'VIEWER';
    const run = async () => {
      if (!active || motherSyncInFlightRef.current) return;
      motherSyncInFlightRef.current = true;
      try {
        if (isGuest) {
          // Guests: real statuses / floors / prices from the mother sheet, never owner data.
          const guestUnits = await readGuestCatalogUnits();
          if (!active) return;
          if (guestUnits.length > 0) {
            setMotherUnits(
              guestUnits.map((u) => ({
                ...u,
                owner_name: null,
                owner_phone: null,
                private_admin_notes: null,
                phone_unlocked: false,
                phone_request_status: null,
              })) as unknown as UnitWithDocId[]
            );
          }
          return;
        }
        // Through our server (service account + the sheet's colour marks), shared cache for all users.
        const parsed = await readMasterMotherDatabaseSheet(masterMotherUrl, null);
        if (!active) return;
        if (parsed.motherSnapshot && parsed.motherSnapshot.totalCompanyUnits > 0) {
          liveMotherLoadedRef.current = true;
          setMotherSnapshot(parsed.motherSnapshot);
        }
        if (parsed.units.length > 0) {
          setMotherUnits(
            parsed.units.map((u) => ({
              ...u,
              owner_phone: isExec ? u.owner_phone : null,
              private_admin_notes: isExec ? u.private_admin_notes : null,
              phone_unlocked: isExec,
              phone_request_status: null,
            })) as UnitWithDocId[]
          );
        }
        setMotherLastSyncedAt(new Date().toISOString());
        motherSyncErrorShownRef.current = false;
      } catch (err) {
        // Keep the last good data; next tick retries. Tell admins once, so stale numbers are never silent.
        if (isExec && !motherSyncErrorShownRef.current) {
          motherSyncErrorShownRef.current = true;
          pushToast(
            !firebaseUserRef.current
              ? 'أنت في وضع المعاينة بدون تسجيل دخول — الشيتات الخاصة لا تُقرأ. اضغط "دخول" وسجّل بحساب Google الخاص بالشركة لتفعيل المزامنة التلقائية.'
              : `تعذرت مزامنة Admin Master Mother Database: ${err instanceof Error ? err.message : 'خطأ غير معروف'}`,
            'error'
          );
        }
      } finally {
        motherSyncInFlightRef.current = false;
      }
    };
    void run();
    const timer = setInterval(() => void run(), 60_000);
    const onVisible = () => {
      if (document.visibilityState === 'visible') void run();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      active = false;
      clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [autoSyncEnabled, effectiveUser?.id, effectiveUser?.role, masterMotherUrl]);

  // Always-On Background Multi-Sheet & Webhook Auto-Sync (Team Sheets + 13 Sales Sheets + Apps Script Webhook)
  useEffect(() => {
    if (!autoSyncEnabled || !effectiveUser || effectiveUser.role === 'VIEWER') return;
    let active = true;

    const runTeamAutoSync = async () => {
      if (!active || teamSyncInFlightRef.current) return;
      const now = Date.now();
      if (now - lastTeamAutoSyncTsRef.current < 15_000) return;
      lastTeamAutoSyncTsRef.current = now;
      teamSyncInFlightRef.current = true;
      try {
        await handleSyncDualTeamSheetsRef.current(
          {
            farahSheetUrl: appMeta.farah_sheet_url || localTeamSheetUrls.farah,
            abdoSheetUrl: appMeta.abdo_sheet_url || localTeamSheetUrls.abdo,
          },
          true
        );
      } finally {
        teamSyncInFlightRef.current = false;
      }
    };

    // A webhook push only tells us "something changed" → re-read every sheet right away.
    // (Applying the partial webhook copy directly used to overwrite the full data and make
    // the per-rep numbers jump between two different values.)
    const runWebhookPoll = async () => {
      if (!active) return;
      try {
        const wh = await fetchSheetsWebhookUpdates(appWebhookSeqRef.current);
        if (!active || wh.seq <= appWebhookSeqRef.current) return;
        appWebhookSeqRef.current = wh.seq;
        lastTeamAutoSyncTsRef.current = 0;
        await runTeamAutoSync();
      } catch {
        // Ignore silent polling error
      }
    };

    void runTeamAutoSync();
    const teamTimer = setInterval(() => {
      void runTeamAutoSync();
    }, 60_000);
    const whTimer = setInterval(() => {
      void runWebhookPoll();
    }, 20_000);

    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        void runTeamAutoSync();
      }
    };
    document.addEventListener('visibilitychange', onVisibility);

    return () => {
      active = false;
      clearInterval(teamTimer);
      clearInterval(whTimer);
      document.removeEventListener('visibilitychange', onVisibility);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    autoSyncEnabled,
    effectiveUser?.id,
    effectiveUser?.role,
    appMeta.farah_sheet_url,
    appMeta.abdo_sheet_url,
    localTeamSheetUrls.farah,
    localTeamSheetUrls.abdo,
    teamUsers.length,
  ]);

  const handleImportTeamSheetCsvFallback = (params: {
    team: 'farah' | 'abdo';
    csvText: string;
    tabHint: string;
  }) => {
    const parsed = parseTeamSheetCsvFallback({
      team: params.team,
      csvText: params.csvText,
      tabHint: params.tabHint,
      teamUsers,
    });
    if (parsed.leads.length === 0) {
      pushToast('لم يتم العثور على صفوف عملاء صالحة في النص الملصق.', 'error');
      return;
    }
    mergeSyncedTeamLeadsAndInspections(parsed.leads, parsed.inspections);
    setTeamSheetsLastSyncedAt(new Date().toISOString());
    pushToast(
      `تم استيراد ${parsed.leads.length} عميل و ${parsed.inspections.length} معاينة لفريق ${
        params.team === 'farah' ? 'فرح' : 'عبده'
      }`,
      'success'
    );
  };

  const handleCreateSalesTask = async (payload: {
    title: string;
    description: string;
    assigned_to_email: string;
    assigned_to_name: string;
    team_id: TeamId;
    due_date: string;
    priority: TaskPriority;
    lead_ref?: string;
  }) => {
    if (!effectiveUser) return;
    if (!firebaseUser) {
      const created: SalesTaskItem = {
        id: `task_preview_${Date.now()}`,
        title: payload.title,
        description: payload.description,
        assigned_to_email: payload.assigned_to_email.toLowerCase(),
        assigned_to_name: payload.assigned_to_name,
        team_id: payload.team_id,
        assigned_by_email: effectiveUser.email.toLowerCase(),
        assigned_by_name: effectiveUser.display_name,
        due_date: payload.due_date,
        priority: payload.priority,
        status: 'PENDING',
        lead_ref: payload.lead_ref || null,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };
      setSalesTasks((prev) => [created, ...prev]);
      pushToast(`تم توزيع المهمة إلى ${payload.assigned_to_name} (وضع المعاينة)`, 'success');
      return;
    }
    try {
      const created = await createSalesTaskInFirestore(payload, effectiveUser);
      setSalesTasks((prev) => [created, ...prev]);
      pushToast(`تم توزيع المهمة إلى ${payload.assigned_to_name} بنجاح`, 'success');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'تعذر توزيع المهمة', 'error');
      throw err;
    }
  };

  const handleUpdateSalesTaskStatus = async (taskId: string, status: TaskStatus) => {
    if (!firebaseUser) {
      setSalesTasks((prev) =>
        prev.map((t) =>
          t.id === taskId ? { ...t, status, updated_at: new Date().toISOString() } : t
        )
      );
      pushToast('تم تحديث حالة المهمة', 'success');
      return;
    }
    try {
      await updateSalesTaskStatusInFirestore(taskId, status);
      setSalesTasks((prev) =>
        prev.map((t) =>
          t.id === taskId ? { ...t, status, updated_at: new Date().toISOString() } : t
        )
      );
      pushToast('تم تحديث حالة المهمة بنجاح', 'success');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'تعذر تحديث المهمة', 'error');
    }
  };

  const handleCreateSalesEvaluation = async (payload: {
    target_email: string;
    target_name: string;
    team_id: TeamId;
    rating: number;
    note: string;
    eval_type: EvaluationType;
    date_key: string;
  }) => {
    if (!effectiveUser) return;
    if (!firebaseUser) {
      const roleLabel =
        effectiveUser.role === 'CEO'
          ? 'المدير التنفيذي'
          : effectiveUser.org_role === 'SALES_MANAGER' || effectiveUser.role === 'ADMIN'
            ? 'مدير المبيعات'
            : 'تيم ليدر';
      const created: SalesEvaluationItem = {
        id: `eval_preview_${Date.now()}`,
        target_email: payload.target_email.toLowerCase(),
        target_name: payload.target_name,
        team_id: payload.team_id,
        evaluator_email: effectiveUser.email.toLowerCase(),
        evaluator_name: effectiveUser.display_name,
        evaluator_role_label: roleLabel,
        rating: payload.rating,
        note: payload.note,
        eval_type: payload.eval_type,
        date_key: payload.date_key,
        created_at: new Date().toISOString(),
      };
      setSalesEvaluations((prev) => [created, ...prev]);
      pushToast(`تم حفظ التقييم لـ ${payload.target_name} (وضع المعاينة)`, 'success');
      return;
    }
    try {
      const created = await createSalesEvaluationInFirestore(payload, effectiveUser);
      setSalesEvaluations((prev) => [created, ...prev]);
      pushToast(`تم حفظ التقييم والملاحظة لـ ${payload.target_name} بنجاح`, 'success');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'تعذر حفظ التقييم', 'error');
      throw err;
    }
  };

  useEffect(() => {
    if (!firebaseUser || !effectiveUser) return;
    const pages = effectiveUser.allowed_pages || [];
    const wanted =
      pages.includes('presentation_booking') ||
      effectiveUser.role === 'CEO' ||
      effectiveUser.role === 'ADMIN' ||
      effectiveUser.org_role === 'SALES_MANAGER';
    if (!wanted) return;
    let alive = true;
    setSheetBookingsLoading(true);
    fetchPresentationBoard(presentationSheetTick > 0)
      .then((b) => alive && setSheetBookings(boardToBookings(b)))
      .catch((err) => {
        if (!alive) return;
        setSheetBookings([]);
        pushToast(err instanceof Error ? err.message : 'تعذر قراءة شيت البرزنتيشن', 'error');
      })
      .finally(() => alive && setSheetBookingsLoading(false));
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [firebaseUser, effectiveUser?.email, presentationSheetTick]);

  useEffect(() => {
    if (!firebaseUser || !effectiveUser || effectiveUser.role === 'VIEWER') return;
    let alive = true;
    const run = (fresh: boolean) =>
      fetchDistributedLeads(fresh)
        .then((b) => alive && setDistBoard(b))
        .catch(() => undefined); // the board itself shows the error
    void run(distTick > 0);
    const t = window.setInterval(() => document.visibilityState === 'visible' && void run(false), 60_000);
    return () => {
      alive = false;
      window.clearInterval(t);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [firebaseUser, effectiveUser?.email, distTick]);

  // ---- Leads page = the distribution sheet (Seif distributes; each one sees what was assigned to him)
  const distLeads = useMemo(() => (distBoard ? distributedToLeads(distBoard) : []), [distBoard]);
  const distRowOf = (leadId: number) => distBoard?.rows.find((r) => 500000 + r.row === leadId) || null;

  const handleDistAssign = async (leadId: number, value: string) => {
    const row = distRowOf(leadId);
    const target = distBoard?.assign_targets.find((a) => a.label === value);
    if (!row || !target || value === row.assignee?.label) return;
    if (!window.confirm(`توزيع ${row.name} على ${target.sales_name}؟ هيتكتب في شيت التوزيع.`)) return;
    const res = await assignDistributedLead(row, value);
    if (!res.ok) {
      pushToast(res.error || 'تعذر التوزيع', 'error');
    } else {
      pushToast(`اتوزع ${row.name} على ${target.sales_name}`, 'success');
    }
    setDistTick((n) => n + 1);
  };

  const handleDistStatus = async (leadId: number, status: LeadStatus) => {
    const row = distRowOf(leadId);
    if (!row) return;
    const res = await setDistributedStatus(row, appStatusToSheet(status));
    if (!res.ok) pushToast(res.error || 'تعذر تغيير الحالة', 'error');
    else pushToast(`حالة ${row.name}: ${status} — اتكتبت في الشيت`, 'success');
    setDistTick((n) => n + 1);
  };

  const handleDistFeedback = async (leadId: number, payload: LeadFeedbackSubmitPayload) => {
    const row = distRowOf(leadId);
    if (!row) return;
    const res = await sendDistributedFeedback(row, {
      text: payload.text,
      status: appStatusToSheet(payload.status),
      followup: payload.next_followup_at,
    });
    if (!res.ok) {
      pushToast(res.error || 'تعذر حفظ الفيدباك', 'error');
      throw new Error(res.error || 'feedback failed');
    }
    pushToast(`اتسجل الفيدباك لـ ${row.name} في سجل المتابعات`, 'success');
    setDistTick((n) => n + 1);
  };

  const handleCreatePresentationBooking = async (
    payload: CreatePresentationBookingPayload
  ): Promise<PresentationBooking> => {
    if (!effectiveUser) throw new Error('يرجى تسجيل الدخول أولاً');
    if (!firebaseUser) {
      const nowIso = new Date().toISOString();
      const created: PresentationBooking = {
        id: `pb_preview_${Date.now()}`,
        booking_code: `PB-${String(Date.now()).slice(-4)}`,
        employee_email: effectiveUser.email.toLowerCase(),
        employee_name: effectiveUser.display_name,
        team_id: effectiveUser.team_id || 'independent',
        date_key: payload.date_key,
        time_slot: payload.time_slot,
        timezone: 'Africa/Cairo',
        unit_code: payload.unit_code.trim().toUpperCase(),
        client_name: payload.client_name,
        notes: payload.notes,
        status: 'CONFIRMED',
        created_at: nowIso,
        updated_at: nowIso,
      };
      setPresentationBookings((prev) => [created, ...prev]);
      pushToast(
        `تم تأكيد حجز البرزنتيشن للوحدة ${created.unit_code} الساعة ${created.time_slot} (وضع المعاينة)`,
        'success'
      );
      return created;
    }
    try {
      const created = await createPresentationBookingInFirestore(payload, effectiveUser);
      setPresentationBookings((prev) => [created, ...prev]);
      pushToast(
        `تم تأكيد حجز البرزنتيشن (${created.booking_code}) للوحدة ${created.unit_code}`,
        'success'
      );
      // The presentation sheet is the database marketing works from: write the booking there too.
      void addPresentationToSheet({
        code: created.unit_code,
        date_key: created.date_key,
        time: created.time_slot,
        employee: created.employee_name,
        email: created.employee_email,
        client: created.client_name,
        notes: created.notes,
      }).then((res) => {
        if (res.ok) {
          if (!res.duplicate) pushToast(`اتسجل في شيت البرزنتيشن (${res.tab})`, 'info');
          setPresentationSheetTick((n) => n + 1);
        } else {
          pushToast(`الحجز اتسجل في التطبيق بس ما اتكتبش في شيت البرزنتيشن: ${res.error}`, 'error');
        }
      });
      return created;
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'تعذر تأكيد حجز الموعد', 'error');
      throw err;
    }
  };

  const handleUpdatePresentationBookingStatus = async (
    bookingId: string,
    status: PresentationBookingStatus
  ) => {
    if (!firebaseUser) {
      setPresentationBookings((prev) =>
        prev.map((b) =>
          b.id === bookingId ? { ...b, status, updated_at: new Date().toISOString() } : b
        )
      );
      pushToast('تم تحديث حالة حجز البرزنتيشن', 'success');
      return;
    }
    try {
      await updatePresentationBookingStatusInFirestore(bookingId, status);
      setPresentationBookings((prev) =>
        prev.map((b) =>
          b.id === bookingId ? { ...b, status, updated_at: new Date().toISOString() } : b
        )
      );
      pushToast('تم تحديث حالة حجز البرزنتيشن بنجاح', 'success');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'تعذر تحديث حالة الحجز', 'error');
    }
  };

  const handleUpdateUnit = async (
    unitId: number,
    payload: { status?: UnitStatus; is_featured?: boolean }
  ) => {
    const unit = catalogUnits.find((u) => u.id === unitId);
    if (!unit) return;
    if (driveSyncedUnits?.some((u) => u.id === unitId)) {
      setDriveSyncedUnits((prev) =>
        prev ? prev.map((u) => (u.id === unitId ? { ...u, ...payload } : u)) : prev
      );
      pushToast('تم تحديث بيانات الوحدة بنجاح', 'success');
      return;
    }
    if (!firebaseUser) {
      setUnits((prev) => prev.map((u) => (u.id === unitId ? { ...u, ...payload } : u)));
      pushToast('تم تحديث بيانات الوحدة (وضع المعاينة)', 'success');
      return;
    }
    try {
      await updateUnitInFirestore(unit.doc_id, payload);
      pushToast('تم تحديث بيانات الوحدة بنجاح', 'success');
      await fetchWorkspaceData(true);
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'تعذر تحديث الوحدة', 'error');
    }
  };

  const handleUpdateAllocation = async (
    id: string,
    payload: { connection_status?: 'Connected' | 'Not Connected'; responder_form_url?: string }
  ) => {
    const alloc = masterDb?.allocations.find((a) => a.id === id);
    if (!firebaseUser) {
      setMasterDb((prev) =>
        prev
          ? {
              ...prev,
              allocations: prev.allocations.map((a) => (a.id === id ? { ...a, ...payload } : a)),
            }
          : prev
      );
      pushToast(`تم تحديث بيانات ${alloc?.sales_name || id} (وضع المعاينة)`, 'success');
      return;
    }
    try {
      await updateAllocationInFirestore(id, payload);
      pushToast(
        payload.responder_form_url
          ? `تم تحديث رابط الفورم لـ ${alloc?.sales_name || id} بنجاح`
          : `تم تحديث اتصال ${alloc?.sales_name || id} إلى ${payload.connection_status}`,
        'success'
      );
      await fetchWorkspaceData(true);
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'تعذر التحديث', 'error');
    }
  };

  const handleCreateSalesForm = async (payload: CreateSalesFormPayload) => {
    if (!realUser) return;
    if (!firebaseUser) {
      const created: SalesFormItem = {
        id: `preview_form_${Date.now()}`,
        title: payload.title,
        description: payload.description,
        mode: payload.mode,
        form_url: payload.form_url || null,
        assigned_user_id: payload.assigned_user_id,
        assigned_user_name:
          payload.assigned_user_id === 'ALL'
            ? 'جميع فريق المبيعات'
            : teamUsers.find((u) => u.id === payload.assigned_user_id)?.display_name || 'سيلز',
        created_by_name: realUser.display_name,
        created_at: new Date().toISOString(),
      };
      setSalesForms((prev) => [created, ...prev]);
      pushToast(`تمت إضافة الفورم "${created.title}" (وضع المعاينة)`, 'success');
      return;
    }
    try {
      const created = await createSalesFormInFirestore(payload, teamUsers, realUser);
      pushToast(`تمت إضافة الفورم "${created.title}" بنجاح`, 'success');
      await fetchWorkspaceData(true);
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'تعذر إضافة الفورم', 'error');
      throw err;
    }
  };

  const handleDeleteSalesForm = async (formId: string) => {
    if (!firebaseUser) {
      setSalesForms((prev) => prev.filter((f) => f.id !== formId));
      pushToast('تم حذف الفورم (وضع المعاينة)', 'info');
      return;
    }
    try {
      await deleteSalesFormInFirestore(formId);
      pushToast('تم حذف الفورم بنجاح', 'info');
      await fetchWorkspaceData(true);
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'تعذر حذف الفورم', 'error');
    }
  };

  const handleChangeDashboardPeriod = async (month: number, year: number) => {
    dashboardPeriodRef.current = { month, year };
    const reqId = ++dashboardPeriodReqRef.current;
    setDashboardMonth(month);
    setDashboardYear(year);

    const periodCounts = {
      pending_phone_requests: pendingCount,
      total_units: units.length,
      available_units: units.filter((u) => u.status === 'متاح').length,
      featured_units: units.filter((u) => u.is_featured).length,
      total_leads: leads.length,
    };

    // Immediately switch KPIs, charts, and tables to the newly selected period without waiting or freezing on old month
    const instantDash = buildLocalPreviewDashboard(month, year, periodCounts);
    setDashboard(instantDash);

    if (!firebaseUser) return;

    try {
      const dash = await fetchMonthlyDashboardFromFirestore(month, year, periodCounts);
      if (reqId === dashboardPeriodReqRef.current) {
        setDashboard(dash);
      }
    } catch (err) {
      console.warn('Dashboard period fetch fallback:', err);
    }
  };

  const handleUpdateDashboardSqc = async (payload: {
    month: number;
    year: number;
    row_id: string;
    ads: number;
    data: number | null;
    clients: number | null;
    visits: number | null;
  }) => {
    if (!dashboard) return;
    if (!firebaseUser) {
      const nextRows = dashboard.sqc_report.map((r) =>
        r.id === payload.row_id
          ? { ...r, ads: payload.ads, data: payload.data, clients: payload.clients, visits: payload.visits }
          : r
      );
      const sqc_totals = {
        ads: nextRows.reduce((s, r) => s + r.ads, 0),
        data: nextRows.reduce((s, r) => s + (r.data ?? 0), 0),
        clients: nextRows.reduce((s, r) => s + (r.clients ?? 0), 0),
        visits: nextRows.reduce((s, r) => s + (r.visits ?? 0), 0),
      };
      setDashboard({
        ...dashboard,
        sqc_report: nextRows,
        sqc_totals,
        sqc_ads: sqc_totals.ads,
        sqc_data: sqc_totals.data,
        sqc_clients: sqc_totals.clients,
        sqc_visits: sqc_totals.visits,
      });
      pushToast('تم تحديث تقرير SQC (وضع المعاينة)', 'success');
      return;
    }
    try {
      const updated = await updateMonthlyDashboardSqcInFirestore(payload, dashboard);
      setDashboard(updated);
      pushToast('تم تحديث تقرير SQC وإعادة حساب المؤشرات والرسوم البيانية', 'success');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'تعذر تحديث التقرير', 'error');
    }
  };

  const handleCreateBuyerRequest = async (
    payload: BuyerRequestPayload & { team_id?: TeamId }
  ) => {
    if (!effectiveUser) return;
    const nextId = Math.max(100, ...leads.map((l) => l.id)) + 1;
    const todayKey = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo' }).format(new Date());
    const budgetM =
      payload.budget_egp >= 1_000_000
        ? `${Number((payload.budget_egp / 1_000_000).toFixed(1))} مليون`
        : `${payload.budget_egp}`;
    const assignedEmail = payload.assigned_sales_email || effectiveUser.email;

    // 1) Write the lead into the assigned rep's Google Sheet (Interested tab).
    const sheetRes = await appendEntryToRepSheet('lead', assignedEmail, {
      date_key: todayKey,
      client_name: payload.client_name,
      client_phone: payload.client_phone,
      district: payload.interest_district,
      budget_egp: payload.budget_egp,
      notes: payload.notes,
      finishing: payload.finishing ?? '',
      request_type: payload.request_type ?? '',
      floor: payload.floor ?? '',
    });

    const created: LeadWithDocId = {
      doc_id: `preview_lead_${nextId}`,
      id: nextId,
      ref_code: `#${9000 + nextId}`,
      client_name: payload.client_name,
      client_phone: payload.client_phone,
      phone_unlocked: true,
      phone_request_status: null,
      interest_district: payload.interest_district,
      budget_egp: payload.budget_egp,
      status: 'جديد',
      assigned_sales_id: assignedEmail.toLowerCase().replace(/[^a-z0-9]/g, '_'),
      assigned_sales_email: assignedEmail,
      assigned_sales_name: payload.assigned_sales_name || effectiveUser.display_name,
      team_id: payload.team_id || effectiveUser.team_id || 'independent',
      assigned_by_name: effectiveUser.display_name,
      is_hot: false,
      is_near: false,
      unit_summary: [payload.request_type || 'طلب شراء', payload.finishing, payload.floor && payload.floor !== 'لا يوجد تحديد' ? payload.floor : '', payload.interest_district, budgetM]
        .filter(Boolean)
        .join(' • '),
      feedback_history: [],
      lead_date: todayKey,
      source_sheet: 'crm',
      // A rep adding his own client = OWN; the manager adding it for a rep = DISTRIBUTED.
      lead_origin:
        assignedEmail.toLowerCase() === effectiveUser.email.toLowerCase() ? 'OWN' : 'DISTRIBUTED',
      origin_channel:
        assignedEmail.toLowerCase() === effectiveUser.email.toLowerCase() ? 'سجّلها من التطبيق' : undefined,
      sheet_synced: sheetRes.ok,
      notes: payload.notes,
      created_at: new Date().toISOString(),
    };

    // 2) Optional extra copy in Firestore.
    let savedToFirestore = false;
    if (firebaseUser) {
      try {
        await createLeadInFirestore(payload, effectiveUser);
        savedToFirestore = true;
        await fetchWorkspaceData(true);
      } catch {
        // Sheet is the source of truth; Firestore is optional.
      }
    }
    if (!savedToFirestore) setLeads((prev) => [created, ...prev]);
    setReportsLastSyncedAt(new Date().toISOString());

    // Handed out by the sales manager → it belongs in the distribution sheet too.
    if (firebaseUser && created.lead_origin === 'DISTRIBUTED' && distBoard?.can_add) {
      const target = distBoard.assign_targets.find(
        (a) => (a.sales_email || '').toLowerCase() === assignedEmail.toLowerCase()
      );
      void addDistributedLead({
        name: payload.client_name,
        phone: payload.client_phone || '',
        looking: payload.request_type || '',
        location: payload.interest_district || '',
        finishing: payload.finishing || '',
        budget: payload.budget_egp ? String(payload.budget_egp) : '',
        to: target?.label,
      }).then((res) => {
        if (!res.ok) pushToast(`ما اتكتبش في شيت التوزيع: ${res.error}`, 'error');
        else if (!res.duplicate) {
          pushToast(`واتسجل كمان في شيت التوزيع${target ? ` على ${target.sales_name}` : ''}`, 'info');
          setDistTick((n) => n + 1);
        }
      });
    }

    if (sheetRes.ok) {
      pushToast(`تم حفظ العميل ${created.client_name} في شيت ${created.assigned_sales_name}`, 'success');
      resyncSheetsSoon();
    } else {
      pushToast(`تم تسجيل العميل في التطبيق فقط — لم يُحفظ في الشيت: ${sheetRes.error}`, 'error');
    }
    if (activeTab !== 'sales_reports' && effectiveUser.allowed_pages.includes('leads')) {
      setActiveTab('leads');
    }
  };

  const handleCreateSellerUnit = async (payload: SellerUnitPayload) => {
    if (!effectiveUser) return;
    if (!firebaseUser) {
      const nextId = Math.max(1000, ...units.map((u) => u.id)) + 1;
      const code = generateTopDealUnitCode({
        locationCategory: payload.location_category,
        unitType: payload.unit_type,
        finishing: payload.finishing,
        orientation: payload.orientation,
        sequenceNumber: computeNextSalesSequence(activeSalesAllocation, catalogUnits),
      });
      const cover =
        payload.unit_type === 'فيلا مستقلة'
          ? IMG_VILLA
          : payload.finishing === 'نصف تشطيب'
            ? IMG_HALF
            : payload.location_category === 'كمبوند'
              ? IMG_FACADE
              : IMG_LIVING;
      const created: UnitWithDocId = {
        doc_id: `preview_unit_${nextId}`,
        id: nextId,
        code,
        title: `${payload.unit_type} ${payload.area_sqm}م² ${payload.finishing} — ${payload.district}`,
        unit_type: payload.unit_type,
        location_category: payload.location_category,
        orientation: payload.orientation,
        district: payload.district,
        finishing: payload.finishing,
        is_featured: Boolean(payload.is_featured),
        status: 'متاح',
        price_rating: 'سعر عادي (في المتوسط)',
        area_sqm: payload.area_sqm,
        floor: payload.floor,
        rooms: payload.rooms,
        bathrooms: payload.bathrooms,
        price_egp: payload.price_egp,
        down_payment_egp: payload.price_egp,
        installment_years: 0,
        utilities: payload.utilities,
        public_notes: payload.public_notes,
        private_admin_notes: 'وحدة مضافة في وضع المعاينة المحلية.',
        owner_name: payload.owner_name,
        owner_phone: payload.owner_phone,
        phone_unlocked: true,
        phone_request_status: null,
        assigned_sales_id: effectiveUser.id,
        assigned_sales_name: effectiveUser.sales_alias || effectiveUser.display_name,
        cover_image_url: cover,
        gallery_urls: [cover, IMG_FACADE],
        created_at: new Date().toISOString(),
      };
      setUnits((prev) => [created, ...prev]);
      pushToast(`تمت إضافة الوحدة بالكود ${created.code} (وضع المعاينة)`, 'success');
      return;
    }
    try {
      const created = await createUnitInFirestore(
        payload,
        effectiveUser,
        masterDb?.allocations ?? [],
        units.length
      );
      pushToast(`تمت إضافة الوحدة بالكود الرسمي ${created.code} في ${created.district}`, 'success');
      await fetchWorkspaceData(true);
      const targetTab: PageKey = created.finishing === 'متشطب' ? 'finished' : 'half_finished';
      if (effectiveUser.allowed_pages.includes(targetTab)) setActiveTab(targetTab);
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'تعذر نشر الوحدة', 'error');
      throw err;
    }
  };

  const handleCreateTeamUser = async (payload: CreateTeamUserPayload) => {
    if (!firebaseUser) {
      const id = payload.email.trim().toLowerCase().replace(/[^a-z0-9]/g, '_');
      const created: DemoUserProfile = {
        id,
        username: payload.email.split('@')[0] || id,
        email: payload.email.trim().toLowerCase(),
        display_name: payload.display_name,
        role: payload.role,
        sales_alias: payload.display_name,
        title_ar: payload.title_ar,
        team_id: payload.team_id || 'independent',
        org_role:
          payload.org_role ||
          (payload.role === 'CEO' || payload.role === 'ADMIN' ? 'SALES_MANAGER' : 'SALES_REP'),
        allowed_pages: payload.allowed_pages,
        is_active: true,
        responder_form_url: payload.responder_form_url,
      };
      setTeamUsers((prev) => [...prev, created]);
      pushToast(`تمت إضافة ${created.display_name} (وضع المعاينة)`, 'success');
      return;
    }
    try {
      const created = await createTeamMemberInFirestore(payload);
      let authNote = '';
      if (payload.password && payload.password.trim().length >= 6) {
        const prov = await provisionTeamEmailAuthAccount(payload.email, payload.password.trim());
        if (prov.status === 'CREATED') {
          authNote = ' وتم تفعيل كلمة المرور للدخول الفوري';
        } else if (prov.status === 'PROVIDER_DISABLED') {
          pushToast(
            prov.message || 'يرجى تفعيل Email/Password في Firebase Console لتشغيل كلمات المرور.',
            'info'
          );
        }
      }
      pushToast(
        `تم تفعيل حساب ${created.display_name} (${created.email}) مع ${created.allowed_pages.length} صفحات مصرحة${authNote}`,
        'success'
      );
      await fetchWorkspaceData(true);
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'تعذر إنشاء الحساب', 'error');
      throw err;
    }
  };

  const handleUpdateTeamUser = async (
    userId: string,
    payload: {
      role?: UserRole;
      allowed_pages?: PageKey[];
      is_active?: boolean;
      team_id?: TeamId;
      org_role?: OrgRole;
      can_add_sales_leads?: boolean;
      allowed_report_emails?: string[];
    }
  ) => {
    const target = teamUsers.find((u) => u.id === userId);
    if (!firebaseUser) {
      setTeamUsers((prev) =>
        prev.map((u) => (u.id === userId ? { ...u, ...payload } : u))
      );
      if (realUser?.id === userId) {
        setRealUser((prev) => (prev ? { ...prev, ...payload } : prev));
      }
      setReportsLastSyncedAt(new Date().toISOString());
      pushToast(`تم تحديث صلاحيات ${target?.display_name || userId} (وضع المعاينة)`, 'success');
      return;
    }
    try {
      await updateTeamMemberInFirestore(userId, payload);
      setReportsLastSyncedAt(new Date().toISOString());
      pushToast(`تم تحديث صلاحيات ${target?.display_name || userId} بنجاح`, 'success');
      await fetchWorkspaceData(true);
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'تعذر تحديث الصلاحيات', 'error');
    }
  };

  // Loading initial Firebase Auth session
  // NOTE: must stay ABOVE the early returns below (hooks cannot run conditionally).
  // Live merged rep performance baseline for Main Report & Analysis in SalesReportsTab
  const syncedRepPerformanceRows: TeamPerformanceRepRow[] = useMemo(() => {
    // Once any live sheet has been read, demo seed numbers must never be shown again.
    const haveLiveSheetData = sheetRepRows.length > 0 || Boolean(teamSheetsLastSyncedAt);
    const baseRows: TeamPerformanceRepRow[] = createSeedTeamRepPerformance().map((row) => {
      const rowEmail = (row.email || '').toLowerCase();
      const rowNameNorm = normArName(row.sales_name);
      const matchCfg = salesReportConfigs.find(
        (c) =>
          (rowEmail !== '' && c.sales_email.toLowerCase() === rowEmail) ||
          normArName(c.sales_name) === rowNameNorm
      );
      const emailKey = (matchCfg?.sales_email || rowEmail).toLowerCase();
      // Exact match only: by resolved email, else identical normalized name.
      // (The old "includes" match let e.g. "محمود" grab محمود توفيق's AND محمود ماهر's numbers.)
      // A rep may have rows for several months: prefer the current Cairo month.
      const [curY, curM] = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo', year: 'numeric', month: '2-digit' })
        .format(new Date())
        .split('-')
        .map(Number);
      const candidates = sheetRepRows.filter(
        (sr) =>
          (emailKey !== '' && sr.sales_email === emailKey) ||
          (!sr.sales_email && normArName(sr.sales_name) === rowNameNorm)
      );
      const sheetAgg =
        candidates.find((sr) => sr.sheet_month === curM && sr.sheet_year === curY) ||
        candidates.find((sr) => !sr.sheet_month) ||
        candidates[0];
      const appInsp = salesInspections.filter(
        (i) =>
          emailKey !== '' &&
          i.sales_email.toLowerCase() === emailKey &&
          !i.sheet_synced &&
          (i.status === 'CONFIRMED' || i.status === 'COMPLETED')
      ).length;
      const sheetTeamInsps = teamInspections.filter(
        (i) =>
          i.source !== 'crm' &&
          (i.sales_email
            ? i.sales_email === emailKey
            : normArName(i.sales_name) === rowNameNorm)
      ).length;
      const repLeads = leads.filter(
        (l) => emailKey !== '' && (l.assigned_sales_email || '').toLowerCase() === emailKey
      );
      const hotLeads = repLeads.filter((l) => l.is_hot).length;

      if (sheetAgg) {
        // Numbers exactly as the rep's Google Sheet dashboard shows them.
        return {
          ...row,
          email: emailKey || row.email,
          ads: sheetAgg.ads,
          data: sheetAgg.data,
          clients: sheetAgg.clients,
          open_leads_count: sheetAgg.clients,
          hot_count: sheetAgg.hot_count ?? hotLeads,
          visits: sheetAgg.visits,
          data_source: 'sheet' as const,
          sheet_month: sheetAgg.sheet_month,
          sheet_year: sheetAgg.sheet_year,
        };
      }
      if (haveLiveSheetData) {
        // Rep has no dashboard row in any sheet: count real records only.
        return {
          ...row,
          email: emailKey || row.email,
          ads: 0,
          data: 0,
          clients: repLeads.length,
          open_leads_count: repLeads.length,
          hot_count: hotLeads,
          visits: sheetTeamInsps + appInsp,
          data_source: 'records' as const,
        };
      }
      return {
        ...row,
        email: emailKey || row.email,
        clients: Math.max(row.clients, repLeads.length),
        open_leads_count: Math.max(row.open_leads_count, repLeads.length),
        hot_count: Math.max(row.hot_count, hotLeads),
        visits: Math.max(row.visits, appInsp + sheetTeamInsps),
        data_source: 'seed' as const,
      };
    });

    // Add team-leader aggregate rows for Abdo Taha & Farah Hammam matching team sheets
    const leaderSpecs: Array<{
      id: string;
      sales_name: string;
      email: string;
      team_id: 'abdo' | 'farah';
      leader_name: string;
    }> = [
      {
        id: 'leader_abdo',
        sales_name: 'Abdo Taha',
        email: 'abdo@topdeal.investments',
        team_id: 'abdo',
        leader_name: 'Abdo Taha',
      },
      {
        id: 'leader_farah',
        sales_name: 'Farah Hammam',
        email: 'farah@topdeal.investments',
        team_id: 'farah',
        leader_name: 'Farah Hammam',
      },
    ];

    for (const leader of leaderSpecs) {
      const sheetTeamRows = sheetRepRows.filter((sr) => sr.team_id === leader.team_id);
      const sourceRows =
        sheetTeamRows.length > 0
          ? sheetTeamRows
          : baseRows.filter((r) => r.team_id === leader.team_id);
      const leaderLeads = leads.filter(
        (l) => (l.assigned_sales_email || '').toLowerCase() === leader.email
      );
      baseRows.push({
        id: leader.id,
        sales_name: leader.sales_name,
        email: leader.email,
        team_id: leader.team_id,
        leader_name: leader.leader_name,
        ads: sourceRows.reduce((s, r) => s + r.ads, 0),
        data: sourceRows.reduce((s, r) => s + r.data, 0),
        clients: sourceRows.reduce((s, r) => s + r.clients, 0) || leaderLeads.length,
        visits: sourceRows.reduce((s, r) => s + r.visits, 0),
        hot_count:
          sourceRows.reduce((s, r) => s + (r.hot_count ?? 0), 0) ||
          leaderLeads.filter((l) => l.is_hot).length,
        open_leads_count: sourceRows.reduce((s, r) => s + r.clients, 0) || leaderLeads.length,
        data_source: sheetTeamRows.length > 0 ? 'sheet' : haveLiveSheetData ? 'records' : 'seed',
      });
    }

    return baseRows;
  }, [salesReportConfigs, sheetRepRows, salesInspections, teamInspections, leads, teamSheetsLastSyncedAt]);

  if (!authReady) {
    return (
      <div className="min-h-screen bg-slate-50 dark:bg-[#0F172A] flex items-center justify-center">
        <div className="text-sm font-bold text-slate-500 dark:text-slate-400">
          جاري تهيئة بوابة توب ديل...
        </div>
      </div>
    );
  }

  // Show Login Screen only when explicitly requested or when a signed-in user is unauthorized
  if (showLoginScreen || Boolean(unauthorizedAccount) || !realUser || !effectiveUser) {
    return (
      <>
        <OfflineIndicator />
        <LoginScreen
          darkMode={darkMode}
          onToggleDark={() => setDarkMode((prev) => !prev)}
          onEmailSignIn={handleEmailSignIn}
          onEmailRegister={handleEmailRegister}
          onPasswordReset={handlePasswordReset}
          onGoogleSignIn={handleGoogleSignIn}
          unauthorizedAccount={unauthorizedAccount}
          onSignOutUnauthorized={handleLogout}
          onEnterPreview={
            !unauthorizedAccount
              ? () => {
                  loadLocalPreviewWorkspace();
                  setShowLoginScreen(false);
                }
              : undefined
          }
        />
      </>
    );
  }

  const isRealAdminOrCeo = realUser.role === 'CEO' || realUser.role === 'ADMIN';
  const activeNavItem = navItems.find((item) => item.id === activeTab);

  const navGroups: Array<{
    key: 'overview' | 'properties' | 'system';
    title: string;
  }> = [
    { key: 'overview', title: 'الإدارة والتحليل' },
    { key: 'properties', title: 'العقارات والعملاء' },
    { key: 'system', title: 'الإعدادات' },
  ];

  const renderSidebarContent = (isMobileDrawer = false) => (
    <div className="flex flex-col h-full">
      {/* Brand */}
      <div className="px-5 py-4 border-b border-slate-200/80 dark:border-slate-800/80 flex items-center justify-between gap-2">
        <TopDealLogo />
        {isMobileDrawer && (
          <button
            type="button"
            aria-label="إغلاق القائمة"
            onClick={() => setMobileMenuOpen(false)}
            className="lg:hidden min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        )}
      </div>

      {/* CEO Live Role Preview inside Mobile Drawer */}
      {isMobileDrawer && realUser.role === 'CEO' && teamUsers.length > 0 && (
        <div className="px-4 py-3 border-b border-slate-200/80 dark:border-slate-800/80 bg-slate-50/70 dark:bg-slate-900/40">
          <label
            htmlFor="mobile-preview-switcher"
            className="flex items-center gap-1.5 text-[11px] font-bold text-slate-500 dark:text-slate-400 mb-1.5"
          >
            <Eye className="w-3.5 h-3.5 text-[#D4AF37]" />
            <span>معاينة البوابة بصلاحية عضو</span>
          </label>
          <select
            id="mobile-preview-switcher"
            value={previewUserId || realUser.id}
            onChange={(e) => {
              const nextId = e.target.value === realUser.id ? null : e.target.value;
              setPreviewUserId(nextId);
              const target = teamUsers.find((u) => u.id === e.target.value);
              if (target) {
                pushToast(
                  `معاينة الصفحات المصرحة لـ: ${target.display_name} (${ROLE_LABELS_AR[target.role]})`,
                  'info'
                );
              }
              setMobileMenuOpen(false);
            }}
            className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0F172A] text-xs font-bold text-slate-800 dark:text-slate-100 focus:outline-none focus:border-[#D4AF37]"
          >
            {teamUsers
              .filter((u) => u.is_active)
              .map((u) => (
                <option key={u.id} value={u.id}>
                  {u.display_name} ({ROLE_LABELS_AR[u.role]})
                </option>
              ))}
          </select>
        </div>
      )}

      {/* Grouped Navigation */}
      <nav className="flex-1 px-3 py-4 space-y-5 overflow-y-auto overscroll-y-contain" aria-label="التنقل الرئيسي">
        {navGroups.map((group) => {
          const items = navItems.filter((i) => i.group === group.key);
          if (items.length === 0) return null;
          return (
            <div key={group.key} className="space-y-1">
              <div className="px-3 pb-1 text-[11px] font-semibold text-slate-400 dark:text-slate-500">
                {group.title}
              </div>
              {items.map((item) => {
                const Icon = item.icon;
                const isActive = activeTab === item.id;
                const isAlert =
                  (item.id === 'phone_requests' || item.id === 'admin_audit') &&
                  (item.badge ?? 0) > 0;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setActiveTab(item.id);
                      setMobileMenuOpen(false);
                    }}
                    className={`w-full min-h-[44px] flex items-center justify-between gap-2.5 px-3 py-2.5 rounded-xl text-[13px] transition-colors cursor-pointer whitespace-nowrap ${
                      isActive
                        ? 'bg-slate-900 text-white dark:bg-[#D4AF37]/15 dark:text-[#E5C158] font-bold'
                        : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100/80 dark:hover:bg-slate-800/50 hover:text-slate-900 dark:hover:text-white font-medium'
                    }`}
                  >
                    <span className="flex items-center gap-2.5 min-w-0">
                      <Icon
                        className={`w-4 h-4 shrink-0 ${
                          isActive
                            ? 'text-[#D4AF37]'
                            : 'text-slate-400 dark:text-slate-500'
                        }`}
                      />
                      <span className="truncate">{item.label}</span>
                    </span>
                    {item.badge !== undefined && item.badge > 0 && (
                      <span
                        className={`font-mono-tabular text-[11px] font-semibold shrink-0 ${
                          isAlert
                            ? isActive
                              ? 'text-rose-300'
                              : 'text-rose-600 dark:text-rose-400'
                            : isActive
                              ? 'text-slate-300 dark:text-[#D4AF37]'
                              : 'text-slate-400 dark:text-slate-500'
                        }`}
                      >
                        {item.badge}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          );
        })}
      </nav>

      {/* Clean Account & Utility Footer */}
      <div className="p-3.5 pb-[max(0.875rem,env(safe-area-inset-bottom))] border-t border-slate-200/80 dark:border-slate-800/80 space-y-2.5">
        <PWAInstallButton fullWidth />

        <div className="px-1.5">
          <div className="text-xs font-bold text-slate-900 dark:text-slate-100 truncate">
            {effectiveUser.display_name}
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
            {ROLE_LABELS_AR[effectiveUser.role]} · {effectiveUser.allowed_pages.length} صفحات
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setDarkMode((prev) => !prev)}
            aria-label={darkMode ? 'التبديل للوضع النهاري' : 'التبديل للوضع الليلي'}
            className="flex-1 min-h-[44px] inline-flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-xl border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap"
          >
            {darkMode ? <Sun className="w-4 h-4 text-[#D4AF37]" /> : <Moon className="w-4 h-4" />}
            <span>{darkMode ? 'نهاري' : 'ليلي'}</span>
          </button>

          {firebaseUser ? (
            <button
              type="button"
              onClick={handleLogout}
              className="flex-1 min-h-[44px] inline-flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-xl border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:border-rose-400 hover:text-rose-600 dark:hover:text-rose-400 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap"
            >
              <LogOut className="w-4 h-4" />
              <span>خروج</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setShowLoginScreen(true)}
              className="flex-1 min-h-[44px] inline-flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-xl border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-200 hover:border-[#D4AF37] text-xs font-bold transition-colors cursor-pointer whitespace-nowrap"
            >
              <KeyRound className="w-4 h-4 text-[#D4AF37]" />
              <span>دخول</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );

  const showMobileRegisterSlot = effectiveUser.role !== 'VIEWER';
  const mobileSlotLimit = showMobileRegisterSlot ? 3 : 3;

  // Combine teamInspections + in-app salesInspections so TeamFollowUpTab and SalesReportsTab stay synced
  const syncedTeamInspections: TeamInspectionRecord[] = [
    ...salesInspections.map((s) => ({
      id: s.id,
      date_key: s.date_key,
      sales_name: s.sales_name,
      team_id: s.team_id,
      client_name: s.unit_code_or_details,
      client_phone: s.client_phone,
      district: `${s.transport_mode}${s.paid_amount_egp > 0 ? ` (${s.paid_amount_egp} ج)` : ''}`,
      notes: s.notes,
      status:
        s.status === 'CONFIRMED'
          ? 'معاينة مؤكدة'
          : s.status === 'PENDING_REVIEW'
            ? 'قيد المراجعة'
            : 'مكتملة',
      source: 'crm' as const,
    })),
    ...teamInspections.filter((ti) => !salesInspections.some((si) => si.id === ti.id)),
  ];


  // Pick up to 3 priority tabs (leaving room for center + Register and More) for the mobile bottom bar
  const mobileBottomNavItems = (() => {
    const preferredOrder: PageKey[] =
      effectiveUser.role === 'VIEWER'
        ? ['featured', 'finished', 'half_finished']
        : effectiveUser.role === 'SALES' && effectiveUser.org_role !== 'SALES_MANAGER'
          ? ['sales_reports', 'leads', 'presentation_booking']
          : ['dashboard', 'team_follow_up', 'sales_reports'];
    const selected: typeof navItems = [];
    for (const key of preferredOrder) {
      const found = navItems.find((i) => i.id === key);
      if (found && selected.length < mobileSlotLimit) selected.push(found);
    }
    for (const item of navItems) {
      if (selected.length >= mobileSlotLimit) break;
      if (!selected.some((s) => s.id === item.id)) selected.push(item);
    }
    return selected;
  })();

  const hasMoreMobileTabs = navItems.length > mobileBottomNavItems.length || effectiveUser.role !== 'VIEWER';

  return (
    <div className="min-h-dvh flex bg-[#F8FAFC] dark:bg-[#0B1120] text-slate-900 dark:text-slate-100">
      <OfflineIndicator />
      <aside className="hidden lg:block w-60 shrink-0 border-l border-slate-200/80 dark:border-slate-800/80 bg-white dark:bg-[#111827] sticky top-0 h-screen">
        {renderSidebarContent(false)}
      </aside>

      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-50 lg:hidden bg-slate-950/60 backdrop-blur-xs flex"
          onClick={() => setMobileMenuOpen(false)}
        >
          <aside
            className="w-76 max-w-[86vw] h-full bg-white dark:bg-[#111827] border-l border-slate-200 dark:border-slate-800 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            {renderSidebarContent(true)}
          </aside>
        </div>
      )}

      <div className="flex-1 min-w-0 flex flex-col">
        {/* Compact Mobile App Bar + Clean Desktop Top Bar */}
        <header className="sticky top-0 z-30 border-b border-slate-200/80 dark:border-slate-800/80 bg-white/95 dark:bg-[#0B1120]/95 backdrop-blur-md">
          <div className="max-w-[1360px] mx-auto px-3 sm:px-6 lg:px-8 h-12 lg:h-14 flex items-center justify-between gap-2 sm:gap-4">
            {/* Start Zone: Menu + Brand / Current View */}
            <div className="flex items-center gap-2 sm:gap-3 min-w-0">
              <button
                type="button"
                aria-label="فتح القائمة"
                onClick={() => setMobileMenuOpen(true)}
                className="lg:hidden min-h-[44px] min-w-[44px] -mr-1 flex items-center justify-center rounded-xl text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800/70 cursor-pointer shrink-0"
              >
                <Menu className="w-5 h-5" />
              </button>
              <div className="lg:hidden shrink-0">
                <TopDealLogo compact />
              </div>
              <span className="lg:hidden text-xs font-bold text-slate-600 dark:text-slate-300 truncate max-w-[130px] sm:max-w-xs">
                {activeNavItem?.label || 'توب ديل'}
              </span>
              <div className="hidden lg:flex items-center gap-2 text-sm min-w-0">
                <span className="text-slate-400 dark:text-slate-500 font-medium whitespace-nowrap">
                  توب ديل
                </span>
                <span className="text-slate-300 dark:text-slate-700" aria-hidden="true">/</span>
                <span className="font-bold text-slate-900 dark:text-slate-100 truncate">
                  {activeNavItem?.label || 'لوحة المتابعة'}
                </span>
              </div>
            </div>

            {/* End Zone: Quiet Contextual Actions */}
            <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
              {realUser.role === 'CEO' && teamUsers.length > 0 && (
                <div className="hidden lg:flex items-center gap-1.5">
                  <Eye className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                  <select
                    aria-label="معاينة البوابة بصلاحية عضو آخر"
                    value={previewUserId || realUser.id}
                    onChange={(e) => {
                      const nextId = e.target.value === realUser.id ? null : e.target.value;
                      setPreviewUserId(nextId);
                      const target = teamUsers.find((u) => u.id === e.target.value);
                      if (target) {
                        pushToast(
                          `معاينة الصفحات المصرحة لـ: ${target.display_name} (${ROLE_LABELS_AR[target.role]})`,
                          'info'
                        );
                      }
                    }}
                    className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#111827] text-xs font-medium text-slate-700 dark:text-slate-200 focus:outline-none focus:border-[#D4AF37]"
                  >
                    {teamUsers
                      .filter((u) => u.is_active)
                      .map((u) => (
                        <option key={u.id} value={u.id}>
                          {u.display_name} ({ROLE_LABELS_AR[u.role]})
                        </option>
                      ))}
                  </select>
                </div>
              )}

              <PWAInstallButton compact />

              {(effectiveUser.role === 'CEO' || effectiveUser.role === 'ADMIN') &&
                effectiveUser.allowed_pages.includes('phone_requests') && (
                  <button
                    type="button"
                    onClick={() => setActiveTab('phone_requests')}
                    aria-label="طلبات الأرقام المعلقة"
                    className="relative min-h-[44px] min-w-[44px] lg:min-h-[36px] lg:min-w-[36px] flex items-center justify-center rounded-xl lg:rounded-lg lg:border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                  >
                    <Bell className="w-4.5 h-4.5 lg:w-4 lg:h-4" />
                    {pendingCount > 0 && (
                      <span className="absolute top-1.5 left-1.5 lg:-top-1 lg:-left-1 min-w-4 h-4 px-1 rounded-full bg-rose-600 text-white text-[10px] font-bold font-mono-tabular flex items-center justify-center">
                        {pendingCount}
                      </span>
                    )}
                  </button>
                )}

              {effectiveUser.role !== 'VIEWER' && (
                <button
                  type="button"
                  onClick={() => setRegisterLauncherOpen(true)}
                  className="hidden lg:inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#D4AF37] hover:bg-[#c5a02e] text-[#0F172A] text-xs font-bold transition-colors cursor-pointer whitespace-nowrap"
                >
                  <FilePlus2 className="w-3.5 h-3.5" />
                  <span>تسجيل جديد</span>
                </button>
              )}
            </div>
          </div>
        </header>

        <MobileInstallBanner />

        {/* Preview Banner when CEO is testing another user's permissions */}
        {isPreviewing && (
          <div className="border-b border-[#D4AF37]/30 bg-[#D4AF37]/10">
            <div className="max-w-7xl mx-auto px-3.5 sm:px-6 lg:px-8 py-2 flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-2 text-slate-800 dark:text-amber-100 font-semibold">
                <UserCheck className="w-4 h-4 text-[#D4AF37] shrink-0" />
                <span>
                  معاينة صلاحيات:{' '}
                  <strong>{effectiveUser.display_name}</strong> ({ROLE_LABELS_AR[effectiveUser.role]})
                </span>
              </div>
              <button
                type="button"
                onClick={() => setPreviewUserId(null)}
                className="text-[#9c7d1d] dark:text-[#D4AF37] font-extrabold hover:underline whitespace-nowrap cursor-pointer min-h-[32px]"
              >
                العودة لحساب المدير التنفيذي
              </button>
            </div>
          </div>
        )}

        {/* First-Run Firestore Database Initialization Banner for CEO/Admin */}
        {!appMeta.initialized && isRealAdminOrCeo && !isPreviewing && !loading && (
          <div className="border-b border-emerald-500/30 bg-emerald-500/10">
            <div className="max-w-7xl mx-auto px-3.5 sm:px-6 lg:px-8 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
              <div className="flex items-center gap-2.5 text-slate-800 dark:text-emerald-100 font-bold">
                <Database className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                <span>
                  قاعدة بيانات Firestore السحابية جاهزة! ابدأ باستيراد شيت Admin Master Mother
                  Database الفعلي أو تهيئة بيانات الشروق المبدئية (نطاقات 1–1400).
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setActiveTab('master_db')}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold cursor-pointer whitespace-nowrap"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5" />
                  <span>استيراد Master Mother Sheet</span>
                </button>
                <button
                  type="button"
                  disabled={initializingDb}
                  onClick={handleInitializeBaseline}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#D4AF37] hover:bg-[#c5a02e] text-[#0F172A] font-extrabold cursor-pointer disabled:opacity-60 whitespace-nowrap"
                >
                  <span>{initializingDb ? 'جاري التهيئة...' : 'تهيئة بيانات الشروق المبدئية'}</span>
                </button>
              </div>
            </div>
          </div>
        )}

        <main className="flex-1 max-w-[1360px] w-full mx-auto px-3.5 sm:px-6 lg:px-8 py-4 sm:py-5 pb-[calc(4.75rem+env(safe-area-inset-bottom))] lg:pb-8">
          {activeTab === 'dashboard' &&
            effectiveUser.allowed_pages.includes('dashboard') &&
            (effectiveUser.role === 'CEO' || effectiveUser.role === 'ADMIN' || effectiveUser.org_role === 'SALES_MANAGER') && (
              <InsightsBoard
                salesReportConfigs={salesReportConfigs}
                sheetRepRows={sheetRepRows}
                sheetClientRows={sheetClientRows}
                teamInspections={syncedTeamInspections}
                presentationBookings={effectiveBookings}
                leads={leadsMarked}
                distributedLeads={firebaseUser && distBoard ? distLeads : null}
                units={catalogUnitsMarked}
                phoneRequests={phoneRequests}
                featuredNominations={featuredNominations}
                salesTasks={salesTasks}
                onNavigate={(tab) => {
                  const key = tab as PageKey;
                  if (effectiveUser.allowed_pages.includes(key)) setActiveTab(key);
                }}
              />
            )}
          {activeTab === 'dashboard' && effectiveUser.allowed_pages.includes('dashboard') && (
            <DashboardTab
              summary={dashboard}
              activeRole={effectiveUser.role}
              selectedMonth={dashboardMonth}
              selectedYear={dashboardYear}
              loading={loading}
              motherSnapshot={motherSnapshot}
              leads={leadsMarked}
              units={units}
              driveSyncedUnits={driveSyncedUnits}
              onUploadMotherCsv={isRealAdminOrCeo ? handleUploadMotherCsv : undefined}
              onChangePeriod={handleChangeDashboardPeriod}
              onUpdateSqcRow={handleUpdateDashboardSqc}
              onNavigateTab={(tab) => {
                const key = tab as PageKey;
                if (
                  (key === 'ai_matcher' && effectiveUser.role !== 'VIEWER') ||
                  effectiveUser.allowed_pages.includes(key)
                ) {
                  setActiveTab(key);
                }
              }}
              onToast={pushToast}
              savedSheetUrl={appMeta.master_dashboard_sheet_url}
              autoSyncEnabled={autoSyncEnabled}
              onToggleAutoSync={handleToggleAutoSync}
              onSaveSheetUrl={
                isRealAdminOrCeo
                  ? async (url) => {
                      try {
                        window.localStorage.setItem(MASTER_DASHBOARD_URL_STORAGE_KEY, url);
                      } catch {
                        // Ignore storage error
                      }
                      if (firebaseUser) {
                        await saveSheetUrlMeta({ master_dashboard_sheet_url: url });
                      }
                      setAppMeta((prev) => ({ ...prev, master_dashboard_sheet_url: url }));
                    }
                  : undefined
              }
            />
          )}

          {activeTab === 'team_follow_up' &&
            canAccessTeamFollowUp(effectiveUser) &&
            effectiveUser.allowed_pages.includes('team_follow_up') && (
              <TeamFollowUpTab
                currentUser={effectiveUser}
                teamUsers={teamUsers}
                leads={leadsMarked}
                tasks={salesTasks}
                evaluations={salesEvaluations}
                repBaseline={createSeedTeamRepPerformance()}
                inspections={syncedTeamInspections}
                sheetRepRows={sheetRepRows}
                clientRows={sheetClientRows}
                farahSheetUrl={appMeta.farah_sheet_url || localTeamSheetUrls.farah}
                abdoSheetUrl={appMeta.abdo_sheet_url || localTeamSheetUrls.abdo}
                syncingSheets={syncingTeamSheets}
                lastSyncedAt={teamSheetsLastSyncedAt || reportsLastSyncedAt}
                syncWarnings={teamSheetsWarnings}
                loading={loading}
                onSaveSheetUrls={handleSaveTeamSheetUrls}
                onSyncGoogleSheets={handleSyncDualTeamSheets}
                onImportCsvFallback={handleImportTeamSheetCsvFallback}
                onCreateTask={handleCreateSalesTask}
                onUpdateTaskStatus={handleUpdateSalesTaskStatus}
                onCreateEvaluation={handleCreateSalesEvaluation}
                onReassignLead={handleReassignLead}
                onOpenAssignLead={() => setBuyerModalOpen(true)}
                onNavigateLeads={
                  effectiveUser.allowed_pages.includes('leads')
                    ? () => setActiveTab('leads')
                    : undefined
                }
                onToast={pushToast}
              />
            )}

          {activeTab === 'sales_reports' &&
            effectiveUser.role !== 'VIEWER' &&
            effectiveUser.allowed_pages.includes('sales_reports') && (
              <SalesReportsTab
                currentUser={effectiveUser}
                teamUsers={teamUsers}
                reportConfigs={salesReportConfigs}
                inspections={salesInspections}
                teamInspections={teamInspections}
                clientRows={sheetClientRows}
                leads={leadsMarked}
                units={catalogUnits}
                repPerformanceRows={syncedRepPerformanceRows}
                lastSyncedAt={reportsLastSyncedAt}
                onCreateInspection={handleCreateSalesInspection}
                onUpdateInspectionStatus={handleUpdateSalesInspectionStatus}
                onAddLeadForSales={handleCreateBuyerRequest}
                onUpdateLeadStatus={handleUpdateLeadStatus}
                onReassignLead={handleReassignLead}
                onSaveFixedReportConfig={
                  isRealAdminOrCeo ? handleSaveFixedReportConfig : undefined
                }
                onToast={pushToast}
              />
            )}

          {activeTab === 'presentation_booking' &&
            effectiveUser.allowed_pages.includes('presentation_booking') && (
              <PresentationBookingTab
                currentUser={effectiveUser}
                teamUsers={teamUsers}
                bookings={effectiveBookings}
                units={catalogUnits}
                loading={loading || (Boolean(firebaseUser) && sheetBookingsLoading && !sheetBookings)}
                sheetMode={Boolean(firebaseUser)}
                onCreateBooking={handleCreatePresentationBooking}
                onUpdateBookingStatus={handleUpdatePresentationBookingStatus}
                onToast={pushToast}
              />
            )}
          {activeTab === 'presentation_booking' &&
            effectiveUser.allowed_pages.includes('presentation_booking') &&
            firebaseUser && (
              <div className="mt-6">
                <PresentationFollowUp
                  currentUser={effectiveUser}
                  onToast={pushToast}
                  refreshKey={presentationSheetTick}
                />
              </div>
            )}

          {activeTab === 'admin_sheet' &&
            (effectiveUser.role === 'CEO' || effectiveUser.role === 'ADMIN') &&
            effectiveUser.allowed_pages.includes('admin_sheet') && (
              <AdminSheetTab
                units={motherMergedUnits ?? units}
                driveSyncedUnits={driveSyncedUnits}
                motherSnapshot={motherSnapshot}
                syncingDrive={syncingDrive}
                onRefreshDrive={() => loadPublicDriveCatalog(driveFolderUrl, true, false)}
                onSelectUnit={(u) => setSelectedUnitId(u.id)}
                onToast={pushToast}
              />
            )}

          {activeTab === 'admin_audit' &&
            (effectiveUser.role === 'CEO' || effectiveUser.role === 'ADMIN') &&
            effectiveUser.allowed_pages.includes('admin_audit') && (
              <AdminAuditTab
                units={motherMergedUnits ?? units}
                driveSyncedUnits={driveSyncedUnits}
                allocations={masterDb?.allocations ?? []}
                loading={loading}
                motherSnapshot={motherSnapshot}
                onUploadMotherCsv={handleUploadMotherCsv}
                onSelectUnit={(u) => setSelectedUnitId(u.id)}
                onOpenIndexAnalysis={
                  effectiveUser.allowed_pages.includes('admin_analysis')
                    ? () => setActiveTab('admin_analysis')
                    : undefined
                }
                onOpenSheetView={
                  effectiveUser.allowed_pages.includes('admin_sheet')
                    ? () => setActiveTab('admin_sheet')
                    : undefined
                }
                onToast={pushToast}
              />
            )}

          {activeTab === 'admin_analysis' &&
            (effectiveUser.role === 'CEO' || effectiveUser.role === 'ADMIN') &&
            effectiveUser.allowed_pages.includes('admin_analysis') && (
              <AdminAnalysisTab
                units={motherMergedUnits ?? units}
                driveSyncedUnits={driveSyncedUnits}
                allocations={masterDb?.allocations ?? []}
                leads={leadsMarked}
                loading={loading}
                motherSnapshot={motherSnapshot}
                onUploadMotherCsv={handleUploadMotherCsv}
                onSelectUnit={(u) => setSelectedUnitId(u.id)}
                onOpenSheetView={
                  effectiveUser.allowed_pages.includes('admin_sheet')
                    ? () => setActiveTab('admin_sheet')
                    : undefined
                }
                onToast={pushToast}
              />
            )}

          {activeTab === 'featured' && effectiveUser.allowed_pages.includes('featured') && (
            <FeaturedUnitsTab
              catalogUnits={catalogUnitsMarked}
              nominations={featuredNominations}
              effectiveUser={effectiveUser}
              isPreviewing={Boolean(realUser && effectiveUser.id !== realUser.id)}
              onSelectUnit={(u) => setSelectedUnitId(u.id)}
              onToast={pushToast}
              onNominate={async (unit, reasons, note) => {
                if (!firebaseUser || !realUser) throw new Error('سجّل الدخول الأول');
                await nominateFeaturedUnit({ unit, reasons, note, realUser, firebaseUid: firebaseUser.uid });
              }}
              onReview={async (n, decision, comment) => {
                if (!realUser) throw new Error('سجّل الدخول الأول');
                await reviewFeaturedNomination(n.id, decision, comment, realUser);
              }}
              onWithdraw={(n) => withdrawFeaturedNomination(n.id)}
              renderCatalog={(list, key, onSelect) => (
                <PropertyCatalogTab
                  key={key}
                  title={key === 'featured-add' ? 'اختار وحدة للترشيح' : 'الوحدات المميزة'}
                  subtitle={
                    key === 'featured-add'
                      ? 'كل الوحدات في الداتا الأم — اضغط على الوحدة لترشيحها'
                      : 'الوحدات المعتمدة كمميزة بعد مراجعة التيم ليدر / السيلز مانجر — ظاهرة عند كل السيلز'
                  }
                  units={list}
                  loading={loading}
                  activeRole={effectiveUser.role}
                  realMotherCount={null}
                  driveFolderUrl={driveFolderUrl}
                  savedSheetUrl={appMeta.master_mother_sheet_url}
                  syncingDrive={syncingDrive}
                  driveSyncStatus={driveSyncStatus}
                  driveSyncMeta={driveSyncMeta}
                  onRefreshPublicDrive={(url) => loadPublicDriveCatalog(url, true, false)}
                  onSyncGoogleDrive={handleSyncGoogleDriveCatalog}
                  onSelectUnit={onSelect}
                  onOpenSellerModal={() => setSellerModalOpen(true)}
                  onOpenAiMatch={() => setActiveTab('ai_matcher')}
                  onToast={pushToast}
                  featuredReasons={featuredReasons}
                />
              )}
            />
          )}

          {activeTab === 'finished' && effectiveUser.allowed_pages.includes('finished') && (
            <PropertyCatalogTab
              key="finished"
              title="وحدات متشطبة — استلام فوري"
              subtitle="جميع الوحدات المتشطبة (أحياء، مناطق، كمبوندات، دوبلكسات، فيلات، إسكان) بالصور والفيديوهات الفعلية من Drive"
              units={finishedUnits}
              loading={loading}
              activeRole={effectiveUser.role}
              realMotherCount={realMotherCategoryCounts.finished}
              driveFolderUrl={driveFolderUrl}
              savedSheetUrl={appMeta.master_mother_sheet_url}
              syncingDrive={syncingDrive}
              driveSyncStatus={driveSyncStatus}
              driveSyncMeta={driveSyncMeta}
              onRefreshPublicDrive={(url) => loadPublicDriveCatalog(url, true, false)}
              onSyncGoogleDrive={handleSyncGoogleDriveCatalog}
              onSelectUnit={(u) => setSelectedUnitId(u.id)}
              onOpenSellerModal={() => setSellerModalOpen(true)}
              onOpenAiMatch={() => setActiveTab('ai_matcher')}
              onToast={pushToast}
              featuredReasons={featuredReasons}
              onNominateUnit={canStarUnits ? handleStarUnit : undefined}
              isOwnUnit={effectiveUser.role === 'SALES' ? isUnitOwnedByCurrentRep : undefined}
            />
          )}

          {activeTab === 'half_finished' &&
            effectiveUser.allowed_pages.includes('half_finished') && (
              <PropertyCatalogTab
                key="half_finished"
                title="وحدات نصف تشطيب — فرص استثمارية"
                subtitle="جميع وحدات نصف التشطيب (أحياء، مناطق، كمبوندات، دوبلكسات، فيلات، إسكان) بالصور والفيديوهات الفعلية من Drive"
                units={halfFinishedUnits}
                loading={loading}
                activeRole={effectiveUser.role}
                realMotherCount={realMotherCategoryCounts.halfFinished}
                driveFolderUrl={driveFolderUrl}
                savedSheetUrl={appMeta.master_mother_sheet_url}
                syncingDrive={syncingDrive}
                driveSyncStatus={driveSyncStatus}
                driveSyncMeta={driveSyncMeta}
                onRefreshPublicDrive={(url) => loadPublicDriveCatalog(url, true, false)}
                onSyncGoogleDrive={handleSyncGoogleDriveCatalog}
                onSelectUnit={(u) => setSelectedUnitId(u.id)}
                onOpenSellerModal={() => setSellerModalOpen(true)}
                onOpenAiMatch={() => setActiveTab('ai_matcher')}
                onToast={pushToast}
                featuredReasons={featuredReasons}
                onNominateUnit={canStarUnits ? handleStarUnit : undefined}
              isOwnUnit={effectiveUser.role === 'SALES' ? isUnitOwnedByCurrentRep : undefined}
              />
            )}

          {activeTab === 'leads' && effectiveUser.allowed_pages.includes('leads') && (
            <LeadsTab
              leads={firebaseUser ? distLeads : leadsMarked}
              currentUser={effectiveUser}
              teamUsers={teamUsers}
              loading={loading || (Boolean(firebaseUser) && !distBoard)}
              onUpdateStatus={firebaseUser ? handleDistStatus : handleUpdateLeadStatus}
              onSubmitFeedback={firebaseUser ? handleDistFeedback : handleSubmitLeadFeedback}
              distributedMode={Boolean(firebaseUser)}
              assignOptions={(distBoard?.assign_targets || []).map((a) => ({
                value: a.label,
                label: `${a.sales_name}${a.is_leader ? ' (ليدر)' : ''}`,
              }))}
              canAssignLead={(l) => Boolean(distRowOf(l.id)?.can_assign)}
              assignValueOf={(l) => distRowOf(l.id)?.assignee?.label || ''}
              onAssignOption={handleDistAssign}
              canAdd={!firebaseUser || Boolean(distBoard?.can_add)}
              onReassignLead={handleReassignLead}
              onRequestLeadPhone={handleRequestLeadPhone}
              onOpenBuyerModal={() => setBuyerModalOpen(true)}
              onToast={pushToast}
            />
          )}

          {activeTab === 'ai_matcher' && effectiveUser.role !== 'VIEWER' && (
            <WhatsAppMatchingBotTab
              units={catalogUnits}
              onSelectUnit={(u) => setSelectedUnitId(u.id)}
              onToast={pushToast}
            />
          )}

          {activeTab === 'phone_requests' &&
            effectiveUser.allowed_pages.includes('phone_requests') && (
              <PhoneRequestsTab
                requests={phoneRequests}
                activeRole={effectiveUser.role}
                loading={loading}
                onApprove={handleApproveRequest}
                onReject={handleRejectRequest}
              />
            )}

          {activeTab === 'master_db' && effectiveUser.allowed_pages.includes('master_db') && (
            <MasterDatabaseTab
              data={masterDb}
              forms={salesForms}
              activeRole={effectiveUser.role}
              loading={loading}
              isDatabaseInitialized={appMeta.initialized}
              savedMasterMotherUrl={appMeta.master_mother_sheet_url}
              onInitializeBaseline={isRealAdminOrCeo ? handleInitializeBaseline : undefined}
              onImportMasterMotherSheet={
                isRealAdminOrCeo ? handleImportMasterMotherSheet : undefined
              }
              onUpdateAllocation={handleUpdateAllocation}
              onOpenAddForm={() => setAddFormModalOpen(true)}
              onDeleteForm={handleDeleteSalesForm}
              onOpenInternalUnit={() => setSellerModalOpen(true)}
              onOpenInternalLead={() => setBuyerModalOpen(true)}
              onToast={pushToast}
            />
          )}

          {activeTab === 'permissions' && effectiveUser.allowed_pages.includes('permissions') && (
            <PermissionsTab
              users={teamUsers}
              currentUser={effectiveUser}
              loading={loading}
              onCreateUser={handleCreateTeamUser}
              onUpdateUser={handleUpdateTeamUser}
              onSendPasswordReset={handlePasswordReset}
              onPreviewAsUser={
                realUser.role === 'CEO'
                  ? (uid) => {
                      setPreviewUserId(uid);
                      pushToast('تم تفعيل معاينة صلاحيات هذا المستخدم', 'info');
                    }
                  : undefined
              }
            />
          )}
        </main>

        <footer className="hidden lg:block border-t border-slate-200 dark:border-slate-800 py-4 px-4 sm:px-6 lg:px-8">
          <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
            <div className="flex items-center gap-2">
              <Building2 className="w-3.5 h-3.5 text-[#D4AF37]" />
              <span>توب ديل للاستثمار العقاري — مدينة الشروق</span>
            </div>
            <span>Top Deal Hub · Web & Mobile App</span>
          </div>
        </footer>
      </div>

      {/* Native-Feel Thumb-Zone Mobile Bottom Navigation Bar */}
      <nav
        aria-label="شريط التنقل السريع للموبايل"
        className="lg:hidden fixed bottom-0 inset-x-0 z-40 border-t border-slate-200/90 dark:border-slate-800/90 bg-white/95 dark:bg-[#0F172A]/95 backdrop-blur-md pb-[env(safe-area-inset-bottom)]"
      >
        <div className="flex items-stretch justify-around px-1 h-14">
          {mobileBottomNavItems.slice(0, 2).map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`relative flex-1 flex flex-col items-center justify-center gap-1 min-w-0 min-h-[44px] px-1 transition-colors cursor-pointer ${
                  isActive
                    ? 'text-[#9c7d1d] dark:text-[#D4AF37]'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                {isActive && (
                  <span className="absolute top-0 inset-x-4 h-0.5 rounded-full bg-[#D4AF37]" />
                )}
                <span className="relative">
                  <Icon className="w-5 h-5" />
                  {item.id === 'phone_requests' && (item.badge ?? 0) > 0 && (
                    <span className="absolute -top-1 -left-2 min-w-4 h-4 px-1 rounded-full bg-rose-600 text-white text-[9px] font-bold font-mono-tabular flex items-center justify-center">
                      {item.badge}
                    </span>
                  )}
                </span>
                <span className="text-[10px] font-bold truncate max-w-full leading-none">
                  {item.label}
                </span>
              </button>
            );
          })}

          {showMobileRegisterSlot && (
            <button
              type="button"
              onClick={() => setRegisterLauncherOpen(true)}
              aria-label="تسجيل وحدة أو عميل جديد"
              className="flex-1 flex flex-col items-center justify-center min-w-0 min-h-[44px] px-1 cursor-pointer"
            >
              <span className="w-11 h-9 rounded-xl bg-[#D4AF37] text-[#0F172A] flex items-center justify-center shadow-sm active:scale-95 transition-transform">
                <PlusCircle className="w-5 h-5" />
              </span>
            </button>
          )}

          {mobileBottomNavItems.slice(2).map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`relative flex-1 flex flex-col items-center justify-center gap-1 min-w-0 min-h-[44px] px-1 transition-colors cursor-pointer ${
                  isActive
                    ? 'text-[#9c7d1d] dark:text-[#D4AF37]'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                {isActive && (
                  <span className="absolute top-0 inset-x-4 h-0.5 rounded-full bg-[#D4AF37]" />
                )}
                <span className="relative">
                  <Icon className="w-5 h-5" />
                  {item.id === 'phone_requests' && (item.badge ?? 0) > 0 && (
                    <span className="absolute -top-1 -left-2 min-w-4 h-4 px-1 rounded-full bg-rose-600 text-white text-[9px] font-bold font-mono-tabular flex items-center justify-center">
                      {item.badge}
                    </span>
                  )}
                </span>
                <span className="text-[10px] font-bold truncate max-w-full leading-none">
                  {item.label}
                </span>
              </button>
            );
          })}

          {hasMoreMobileTabs && (
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="flex-1 flex flex-col items-center justify-center gap-1 min-w-0 min-h-[44px] px-1 text-slate-500 dark:text-slate-400 cursor-pointer"
            >
              <Menu className="w-5 h-5" />
              <span className="text-[10px] font-bold leading-none">المزيد</span>
            </button>
          )}
        </div>
      </nav>

      {nominateUnit && (
        <NominateFeaturedDialog
          unit={nominateUnit}
          onClose={() => setNominateUnit(null)}
          onSubmit={async (reasons, note) => {
            try {
              if (!firebaseUser || !realUser) throw new Error('سجّل الدخول الأول');
              await nominateFeaturedUnit({ unit: nominateUnit, reasons, note, realUser, firebaseUid: firebaseUser.uid });
              pushToast(NOMINATION_SENT_TOAST, 'success');
              setNominateUnit(null);
            } catch (err) {
              const msg = err instanceof Error ? err.message : String(err);
              pushToast(/permission|insufficient/i.test(msg) ? 'مش مسموح لك بالعملية دي' : msg.startsWith('{') ? 'حصل خطأ في الحفظ، جرّب تاني' : msg, 'error');
            }
          }}
        />
      )}

      <UnitModal
        unit={
          selectedUnit && revealedPhones[selectedUnit.code]
            ? { ...selectedUnit, owner_phone: revealedPhones[selectedUnit.code], phone_unlocked: true }
            : selectedUnit && effectiveUser.role === 'SALES'
              ? // Sales must request the number first (instant approval) — no phone/WhatsApp before that.
                { ...selectedUnit, owner_phone: null, phone_unlocked: false }
              : selectedUnit
        }
        isOwnUnit={Boolean(selectedUnit && isUnitOwnedByCurrentRep(selectedUnit))}
        activeRole={effectiveUser.role}
        onClose={() => setSelectedUnitId(null)}
        onRequestPhone={handleRequestUnitPhone}
        onUpdateUnit={handleUpdateUnit}
        onToast={pushToast}
      />

      <BuyerRequestModal
        open={buyerModalOpen}
        onClose={() => setBuyerModalOpen(false)}
        onSubmit={handleCreateBuyerRequest}
        teamUsers={teamUsers}
        canAssignSales={
          effectiveUser.role === 'CEO' ||
          effectiveUser.role === 'ADMIN' ||
          effectiveUser.org_role === 'SALES_MANAGER' ||
          effectiveUser.org_role === 'TEAM_LEADER' ||
          Boolean(effectiveUser.can_add_sales_leads)
        }
        currentUser={effectiveUser}
      />

      <SellerUnitModal
        open={sellerModalOpen}
        onClose={() => setSellerModalOpen(false)}
        onSubmit={handleCreateSellerUnit}
        activeAllocation={activeSalesAllocation}
        units={catalogUnits}
        responderFormUrl={
          activeSalesAllocation?.responder_form_url || masterDb?.default_responder_form_url
        }
      />

      <RegisterDataLauncherModal
        open={registerLauncherOpen}
        onClose={() => setRegisterLauncherOpen(false)}
        currentUser={effectiveUser}
        forms={salesForms}
        activeAllocation={activeSalesAllocation}
        allocations={masterDb?.allocations ?? []}
        units={catalogUnits}
        defaultResponderFormUrl={masterDb?.default_responder_form_url}
        onOpenInternalUnit={() => setSellerModalOpen(true)}
        onOpenInternalLead={() => setBuyerModalOpen(true)}
        onOpenAiMatch={() => {
          setActiveTab('ai_matcher');
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }}
        onOpenAddForm={
          effectiveUser.role === 'CEO' || effectiveUser.role === 'ADMIN'
            ? () => setAddFormModalOpen(true)
            : undefined
        }
        onToast={pushToast}
      />

      <AddSalesFormModal
        open={addFormModalOpen}
        onClose={() => setAddFormModalOpen(false)}
        teamUsers={teamUsers}
        allocations={masterDb?.allocations ?? []}
        onSubmit={handleCreateSalesForm}
      />

      <div className="fixed bottom-[calc(4.25rem+env(safe-area-inset-bottom))] lg:bottom-5 left-4 right-4 sm:right-auto sm:left-5 z-50 space-y-2 sm:max-w-sm pointer-events-none">
        {toasts.map((toast) => (
          <div
            key={toast.id}
            className={`pointer-events-auto rounded-xl border px-4 py-3 shadow-xl flex items-center justify-between gap-3 text-xs font-bold ${
              toast.tone === 'success'
                ? 'bg-emerald-600 border-emerald-500 text-white'
                : toast.tone === 'error'
                  ? 'bg-rose-600 border-rose-500 text-white'
                  : 'bg-[#1E293B] border-[#D4AF37]/50 text-white'
            }`}
          >
            <span className="flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{toast.message}</span>
            </span>
            <button
              type="button"
              onClick={() => setToasts((prev) => prev.filter((t) => t.id !== toast.id))}
              className="opacity-75 hover:opacity-100 cursor-pointer min-w-[32px] min-h-[32px] flex items-center justify-center"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}
