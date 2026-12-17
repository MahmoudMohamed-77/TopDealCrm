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
import { BuyerRequestModal, SellerUnitModal } from './components/IntakeModals';
import { LeadsTab, type LeadFeedbackSubmitPayload } from './components/LeadsTab';
import { LoginScreen } from './components/LoginScreen';
import { MasterDatabaseTab } from './components/MasterDatabaseTab';
import { OfflineIndicator } from './components/OfflineIndicator';
import { PermissionsTab } from './components/PermissionsTab';
import { PhoneRequestsTab } from './components/PhoneRequestsTab';
import { PresentationBookingTab } from './components/PresentationBookingTab';
import { PropertyCatalogTab, type DriveSyncMeta } from './components/PropertyCatalogTab';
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
import { fetchSheetsWebhookUpdates } from './services/googleSheetsMaster';
import { readMasterMotherDatabaseSheet } from './services/masterMotherImporter';
import {
  extractTeamContentFromWebhookWorkbooks,
  matchesSalesRepIdentity,
  parseTeamSheetCsvFallback,
  parseWebhookEventsToLeadsAndInspections,
  resolveCanonicalSalesEmail,
  syncAllSalesReportSheets,
  syncDualTeamSheets,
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
  type RepSheetSyncStatus,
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
  type UnitStatus,
  type UserRole,
} from './types';
import { computeSheetAuditReport } from './utils/adminAnalysisEngine';
import {
  parseAdminMotherAnalysisCsv,
  type AdminMotherSnapshot,
} from './utils/adminMotherCsvParser';

const DEFAULT_ADMIN_MOTHER_CSV_URL =
  '/assets/aistudio/Admin_Master_Mother_Database_-_Top_Deal_d384e72b';
const ADMIN_MOTHER_CSV_STORAGE_KEY = 'topdeal_admin_mother_csv_v1';
const ADMIN_MOTHER_SOURCE_STORAGE_KEY = 'topdeal_admin_mother_source_v1';
const TEAM_SHEETS_URLS_STORAGE_KEY = 'topdeal_team_sheets_urls_v1';
const SALES_REPORT_CONFIGS_STORAGE_KEY = 'topdeal_sales_report_configs_v1';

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
  const [showLoginScreen, setShowLoginScreen] = useState(false);
  const [realUser, setRealUser] = useState<DemoUserProfile | null>(null);
  const [unauthorizedAccount, setUnauthorizedAccount] = useState<{
    email: string;
    displayName: string;
  } | null>(null);
  const [previewUserId, setPreviewUserId] = useState<string | null>(null);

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
  const [presentationBookings, setPresentationBookings] = useState<PresentationBooking[]>(() =>
    createSeedPresentationBookings()
  );
  const [teamInspections, setTeamInspections] = useState<TeamInspectionRecord[]>(() =>
    createSeedInspections()
  );
  const [salesInspections, setSalesInspections] = useState<SalesInspectionEntry[]>(() =>
    createSeedSalesInspections()
  );
  const [salesReportConfigs, setSalesReportConfigs] = useState<SalesReportFixedConfig[]>(() => {
    try {
      const saved = window.localStorage.getItem(SALES_REPORT_CONFIGS_STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved) as Record<
          string,
          { inspection_form_url?: string; report_sheet_url?: string; updated_at?: string }
        >;
        return SALES_REPORT_FIXED_CONFIGS.map((base) => {
          const override = parsed?.[base.rep_key];
          if (!override) return { ...base };
          return {
            ...base,
            inspection_form_url: override.inspection_form_url ?? base.inspection_form_url,
            report_sheet_url: override.report_sheet_url ?? base.report_sheet_url,
            updated_at: override.updated_at ?? base.updated_at,
          };
        });
      }
    } catch {
      // Ignore storage error
    }
    return [...SALES_REPORT_FIXED_CONFIGS];
  });
  const [reportsLastSyncedAt, setReportsLastSyncedAt] = useState<string | undefined>(undefined);
  const [sheetRepRows, setSheetRepRows] = useState<SheetRepAggregate[]>([]);
  const [masterLiveRepRows, setMasterLiveRepRows] = useState<SheetRepAggregate[]>([]);
  const [salesReportSyncStatuses, setSalesReportSyncStatuses] = useState<
    Record<string, RepSheetSyncStatus>
  >({});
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
  const [localTeamSheetUrls, setLocalTeamSheetUrls] = useState<{ farah: string; abdo: string }>(
    () => {
      try {
        const raw = localStorage.getItem(TEAM_SHEETS_URLS_STORAGE_KEY);
        if (raw) {
          const parsed = JSON.parse(raw) as { farah?: string; abdo?: string };
          return {
            farah: parsed.farah || DEFAULT_FARAH_SHEET_URL,
            abdo: parsed.abdo || DEFAULT_ABDO_SHEET_URL,
          };
        }
      } catch {
        // Ignore storage error
      }
      return { farah: DEFAULT_FARAH_SHEET_URL, abdo: DEFAULT_ABDO_SHEET_URL };
    }
  );
  const [phoneRequests, setPhoneRequests] = useState<PhoneRequestWithDocId[]>([]);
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
          if (active && parsed.totalCompanyUnits > 0) {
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
        if (active) setMotherSnapshot(parsed);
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
    setSalesReportConfigs([...SALES_REPORT_FIXED_CONFIGS]);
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
      master_dashboard_sheet_url: '',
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

  const catalogUnits = useMemo<UnitWithDocId[]>(() => {
    const source = driveSyncedUnits && driveSyncedUnits.length > 0 ? driveSyncedUnits : units;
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
  }, [driveSyncedUnits, units, effectiveUser?.role, isBackFacingUnit]);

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

  const featuredUnits = useMemo(() => catalogUnits.filter((u) => u.is_featured), [catalogUnits]);
  const finishedUnits = useMemo(
    () => catalogUnits.filter((u) => u.finishing === 'متشطب'),
    [catalogUnits]
  );
  const halfFinishedUnits = useMemo(
    () => catalogUnits.filter((u) => u.finishing === 'نصف تشطيب'),
    [catalogUnits]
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
      return Math.ceil(
        motherSnapshot.duplicatesMatrix.total +
          motherSnapshot.dataErrorsMatrix.total +
          motherSnapshot.floorReviewMatrix.total
      );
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
              badge: driveSyncedUnits?.length || units.length || undefined,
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
              badge: 13,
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
          presentationBookings.filter((b) => b.status === 'CONFIRMED').length || undefined,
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
    presentationBookings,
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
      let token = getCachedGoogleAccessToken();
      let parsed;
      try {
        // Try reading via cached OAuth token OR public/shared/published link first without blocking popup
        parsed = await readMasterMotherDatabaseSheet(sheetUrl, token);
      } catch (firstErr) {
        if (!token) {
          const authRes = await signInWithGoogleSheets();
          token = authRes.accessToken;
          parsed = await readMasterMotherDatabaseSheet(sheetUrl, token);
        } else {
          throw firstErr;
        }
      }
      if (parsed.allocations.length === 0 && parsed.units.length === 0) {
        throw new Error(
          'لم يتم العثور على نطاقات سيلز أو وحدات في الشيت. تأكد من اختيار شيت Admin Master Mother Database.'
        );
      }
      if (parsed.motherSnapshot) {
        setMotherSnapshot(parsed.motherSnapshot);
      }
      if (!firebaseUser) {
        setMasterDb((prev) =>
          prev
            ? {
                ...prev,
                allocations: parsed.allocations.length > 0 ? parsed.allocations : prev.allocations,
              }
            : prev
        );
        if (parsed.units.length > 0) {
          setUnits(
            parsed.units.map((u, idx) => ({
              ...u,
              id: u.id || idx + 100,
              phone_unlocked: true,
              phone_request_status: 'APPROVED',
            }))
          );
        }
        pushToast(
          `تم استيراد "${parsed.spreadsheetTitle}": ${parsed.allocations.length} نطاق سيلز و ${parsed.units.length} وحدة (معاينة محلية)`,
          'success'
        );
        return {
          spreadsheetTitle: parsed.spreadsheetTitle,
          allocationsSaved: parsed.allocations.length,
          unitsSaved: parsed.units.length,
        };
      }
      const saved = await importMasterMotherDatabaseToFirestore(
        {
          allocations: parsed.allocations,
          units: parsed.units,
          sheetUrl,
        },
        realUser
      );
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

        const sheetSource =
          optionalSheetUrl?.trim() ||
          appMeta.master_mother_sheet_url?.trim() ||
          autoSheet?.id ||
          '';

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
            if (parsed.motherSnapshot) {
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
  const handleRequestUnitPhone = async (unitCode: string, reason: string) => {
    if (!effectiveUser || !firebaseUser || effectiveUser.role === 'VIEWER') return;
    const unit = catalogUnits.find((u) => u.code === unitCode);
    if (!unit) {
      pushToast('تعذر العثور على الوحدة المطلوبة', 'error');
      return;
    }
    try {
      await createUnitPhoneRequestInFirestore({
        unitDocId: unit.doc_id,
        unitCode: unit.code,
        unitLabel: `${unit.code} — ${unit.district}`,
        reason,
        currentUser: effectiveUser,
        firebaseUid: firebaseUser.uid,
      });
      pushToast(`تم إرسال طلب إظهار رقم المالك للوحدة ${unitCode} إلى الإدارة`, 'success');
      await fetchWorkspaceData(true);
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'تعذر إرسال الطلب', 'error');
    }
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

  const handleCreateSalesInspection = async (payload: CreateSalesInspectionPayload) => {
    if (!effectiveUser) return;
    if (!firebaseUser) {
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
      setSalesInspections((prev) => [created, ...prev]);
      setReportsLastSyncedAt(nowIso);
      pushToast(`تم تسجيل المعاينة في تقرير ${created.sales_name} (وضع المعاينة)`, 'success');
      return;
    }
    try {
      const created = await createSalesInspectionInFirestore(payload, effectiveUser);
      setSalesInspections((prev) => [created, ...prev.filter((i) => i.id !== created.id)]);
      setReportsLastSyncedAt(new Date().toISOString());
      pushToast(`تم حفظ المعاينة ومزامنتها في تقرير ${created.sales_name} والمتابعة`, 'success');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'تعذر تسجيل المعاينة', 'error');
      throw err;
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
    const nextConfigs = salesReportConfigs.map((c) =>
      c.rep_key === normalized.rep_key ? normalized : c
    );
    setSalesReportConfigs(nextConfigs);
    setReportsLastSyncedAt(normalized.updated_at);
    try {
      const mapToStore: Record<
        string,
        { inspection_form_url: string; report_sheet_url: string; updated_at?: string }
      > = {};
      for (const c of nextConfigs) {
        mapToStore[c.rep_key] = {
          inspection_form_url: c.inspection_form_url || '',
          report_sheet_url: c.report_sheet_url || '',
          updated_at: c.updated_at,
        };
      }
      window.localStorage.setItem(SALES_REPORT_CONFIGS_STORAGE_KEY, JSON.stringify(mapToStore));
    } catch {
      // Ignore storage error
    }
    if (firebaseUser) {
      try {
        await saveSalesReportConfigInFirestore(normalized);
      } catch (err) {
        pushToast(err instanceof Error ? err.message : 'تعذر حفظ روابط التقرير الثابت', 'error');
        throw err;
      }
    }
    let farahUrl = appMeta.farah_sheet_url || localTeamSheetUrls.farah;
    let abdoUrl = appMeta.abdo_sheet_url || localTeamSheetUrls.abdo;
    if (normalized.sales_email.toLowerCase() === 'farah@topdeal.investments' && normalized.report_sheet_url) {
      farahUrl = normalized.report_sheet_url;
      await handleSaveTeamSheetUrls({
        farahSheetUrl: farahUrl,
        abdoSheetUrl: abdoUrl,
      });
    } else if (normalized.sales_email.toLowerCase() === 'abdo@topdeal.investments' && normalized.report_sheet_url) {
      abdoUrl = normalized.report_sheet_url;
      await handleSaveTeamSheetUrls({
        farahSheetUrl: farahUrl,
        abdoSheetUrl: abdoUrl,
      });
    }
    pushToast(`تم تثبيت وحفظ روابط تقرير ${normalized.sales_name} — جاري المزامنة الآن...`, 'success');
    if (normalized.report_sheet_url.trim()) {
      void handleSyncDualTeamSheets(
        { farahSheetUrl: farahUrl, abdoSheetUrl: abdoUrl },
        false,
        { overrideReportConfigs: nextConfigs }
      );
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
    incomingInspections: TeamInspectionRecord[]
  ) => {
    setLeads((prev) => {
      const existingPhones = new Set(
        prev.map((l) => (l.client_phone || '').replace(/\D/g, '')).filter(Boolean)
      );
      const nonSheet = prev.filter((l) => !l.doc_id.startsWith('sheet_'));
      const dedupedSheet = incomingLeads.filter((l) => {
        const phoneKey = (l.client_phone || '').replace(/\D/g, '');
        if (!phoneKey) return true;
        return !existingPhones.has(phoneKey) || l.doc_id.startsWith('sheet_');
      });
      return [...nonSheet, ...dedupedSheet];
    });
    if (incomingInspections.length > 0) {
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

  const salesReportSheetUrlsKey = useMemo(
    () => salesReportConfigs.map((c) => `${c.rep_key}:${c.report_sheet_url || ''}`).join('|'),
    [salesReportConfigs]
  );

  const handleSyncDualTeamSheets = async (
    urls: {
      farahSheetUrl: string;
      abdoSheetUrl: string;
    },
    silent = false,
    options?: {
      requestGoogleAuth?: boolean;
      overrideReportConfigs?: SalesReportFixedConfig[];
    }
  ) => {
    if (teamSyncInFlightRef.current && silent) return;
    teamSyncInFlightRef.current = true;
    if (!silent) setSyncingTeamSheets(true);
    try {
      let token = getCachedGoogleAccessToken();
      if (!token && options?.requestGoogleAuth) {
        const authRes = await signInWithGoogleSheets();
        token = authRes.accessToken;
      }

      const activeConfigs = options?.overrideReportConfigs || salesReportConfigs;

      const [dualRes, salesRes, webhookRes] = await Promise.all([
        syncDualTeamSheets({
          farahSheetUrl: urls.farahSheetUrl,
          abdoSheetUrl: urls.abdoSheetUrl,
          accessToken: token,
          teamUsers,
        }),
        syncAllSalesReportSheets({
          reportConfigs: activeConfigs,
          accessToken: token,
          teamUsers,
        }),
        fetchSheetsWebhookUpdates(0).catch(() => null),
      ]);

      setSalesReportSyncStatuses(salesRes.repSyncStatuses);

      let combinedLeads = [...dualRes.leads, ...salesRes.leads];
      let combinedInspections = [...dualRes.inspections, ...salesRes.inspections];
      let combinedRepRows = [...dualRes.sheetRepRows, ...salesRes.sheetRepRows];

      if (webhookRes) {
        appWebhookSeqRef.current = Math.max(appWebhookSeqRef.current, webhookRes.seq);
        const whWorkbooks = extractTeamContentFromWebhookWorkbooks({
          farah: webhookRes.workbooks.farah,
          abdo: webhookRes.workbooks.abdo,
          salesReps: webhookRes.workbooks.salesReps,
          teamUsers,
        });
        const whEvents = parseWebhookEventsToLeadsAndInspections(webhookRes.events, teamUsers);
        combinedLeads = [...combinedLeads, ...whWorkbooks.leads, ...whEvents.leads];
        combinedInspections = [
          ...combinedInspections,
          ...whWorkbooks.inspections,
          ...whEvents.inspections,
        ];
        combinedRepRows = [...combinedRepRows, ...whWorkbooks.sheetRepRows];
      }

      if (combinedLeads.length > 0 || combinedInspections.length > 0) {
        mergeSyncedTeamLeadsAndInspections(combinedLeads, combinedInspections);
      }
      if (combinedRepRows.length > 0) {
        setSheetRepRows(combinedRepRows);
      }
      const nowIso = new Date().toISOString();
      if (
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
        if (sheetsLoaded > 0 || combinedLeads.length > 0 || combinedInspections.length > 0) {
          pushToast(
            `تمت مزامنة ${sheetsLoaded} شيت (${combinedLeads.length} عميل و ${combinedInspections.length} معاينة) بنجاح`,
            'success'
          );
        } else if (salesRes.totalConfiguredSheets === 0) {
          pushToast(
            'لم يُربط رابط Google Sheet للتقارير الفردية بعد — اضغط "ضبط الروابط الثابتة" للصق رابط شيت السيلز (مثل محمد أيمن).',
            'info'
          );
        } else {
          pushToast(
            'لم تُفتح الشيتات بعد للمزامنة التلقائية — اجعل المشاركة "Anyone with the link" أو انشر الشيت للويب أو سجّل الدخول بـ Google.',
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
      teamSyncInFlightRef.current = false;
      if (!silent) setSyncingTeamSheets(false);
    }
  };

  // Always-On Background Multi-Sheet & Webhook Auto-Sync (Team Sheets + 13 Sales Sheets + Apps Script Webhook)
  useEffect(() => {
    if (!autoSyncEnabled || !effectiveUser || effectiveUser.role === 'VIEWER') return;
    let active = true;

    const runTeamAutoSync = async (force = false) => {
      if (!active || teamSyncInFlightRef.current) return;
      const now = Date.now();
      if (!force && now - lastTeamAutoSyncTsRef.current < 25_000) return;
      lastTeamAutoSyncTsRef.current = now;
      await handleSyncDualTeamSheets(
        {
          farahSheetUrl: appMeta.farah_sheet_url || localTeamSheetUrls.farah,
          abdoSheetUrl: appMeta.abdo_sheet_url || localTeamSheetUrls.abdo,
        },
        true
      );
    };

    const runWebhookPoll = async () => {
      if (!active) return;
      try {
        const wh = await fetchSheetsWebhookUpdates(appWebhookSeqRef.current);
        if (!active || wh.seq <= appWebhookSeqRef.current) return;
        appWebhookSeqRef.current = wh.seq;

        const wbData = extractTeamContentFromWebhookWorkbooks({
          farah: wh.workbooks.farah,
          abdo: wh.workbooks.abdo,
          salesReps: wh.workbooks.salesReps,
          teamUsers,
        });
        const evData = parseWebhookEventsToLeadsAndInspections(wh.events, teamUsers);
        const mergedLeads = [...wbData.leads, ...evData.leads];
        const mergedInsps = [...wbData.inspections, ...evData.inspections];

        if (mergedLeads.length > 0 || mergedInsps.length > 0) {
          mergeSyncedTeamLeadsAndInspections(mergedLeads, mergedInsps);
        }
        if (wbData.sheetRepRows.length > 0) {
          setSheetRepRows(wbData.sheetRepRows);
        }
        const nowIso = new Date().toISOString();
        setTeamSheetsLastSyncedAt(nowIso);
        setReportsLastSyncedAt(nowIso);
      } catch {
        // Ignore silent polling error
      }
    };

    void runTeamAutoSync(true);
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
    salesReportSheetUrlsKey,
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
    if (!firebaseUser) {
      const nextId = Math.max(100, ...leads.map((l) => l.id)) + 1;
      const budgetM =
        payload.budget_egp >= 1_000_000
          ? `${Number((payload.budget_egp / 1_000_000).toFixed(1))} مليون`
          : `${payload.budget_egp}`;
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
        assigned_sales_id: (payload.assigned_sales_email || effectiveUser.email)
          .toLowerCase()
          .replace(/[^a-z0-9]/g, '_'),
        assigned_sales_email: payload.assigned_sales_email || effectiveUser.email,
        assigned_sales_name: payload.assigned_sales_name || effectiveUser.display_name,
        team_id: payload.team_id || effectiveUser.team_id || 'independent',
        assigned_by_name: effectiveUser.display_name,
        is_hot: false,
        is_near: false,
        unit_summary: `طلب شراء • ${payload.interest_district} • ${budgetM}`,
        feedback_history: [],
        lead_date: new Date().toISOString().slice(0, 10),
        source_sheet: 'crm',
        notes: payload.notes,
        created_at: new Date().toISOString(),
      };
      setLeads((prev) => [created, ...prev]);
      setReportsLastSyncedAt(new Date().toISOString());
      pushToast(`تم تسجيل وإسناد العميل ${created.client_name} (وضع المعاينة)`, 'success');
      return;
    }
    try {
      const created = await createLeadInFirestore(payload, effectiveUser);
      setReportsLastSyncedAt(new Date().toISOString());
      pushToast(`تم تسجيل طلب العميل ${created.client_name} (${created.ref_code})`, 'success');
      await fetchWorkspaceData(true);
      if (activeTab !== 'sales_reports' && effectiveUser.allowed_pages.includes('leads')) {
        setActiveTab('leads');
      }
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'تعذر حفظ الطلب', 'error');
      throw err;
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
      sales_email: s.sales_email,
      team_id: s.team_id,
      client_name: s.unit_code_or_details,
      client_phone: s.client_phone,
      district: `${s.transport_mode}${s.paid_amount_egp > 0 ? ` (${s.paid_amount_egp} ج)` : ''}`,
      transport_mode: s.transport_mode,
      paid_amount_egp: s.paid_amount_egp,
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

  // Merge Google Sheet synced inspections into SalesReportsTab format so sheet rows appear in "معايناتك مقوية جيبك"
  const mergedSalesInspectionsForReports: SalesInspectionEntry[] = (() => {
    const out: SalesInspectionEntry[] = [...salesInspections];
    const seenKeys = new Set(
      salesInspections.map(
        (s) => `${s.sales_email.toLowerCase()}_${s.date_key}_${(s.client_phone || '').replace(/\D/g, '')}`
      )
    );
    for (const ti of teamInspections) {
      if (ti.source === 'crm') continue;
      if (out.some((s) => s.id === ti.id)) continue;
      const resolvedEmail = (
        ti.sales_email ||
        resolveCanonicalSalesEmail(ti.sales_name) ||
        salesReportConfigs.find((c) =>
          matchesSalesRepIdentity(
            { name: ti.sales_name },
            { email: c.sales_email, sales_name: c.sales_name, display_name: c.display_name_ar }
          )
        )?.sales_email ||
        ''
      ).toLowerCase();
      const dedupeKey = `${resolvedEmail}_${ti.date_key}_${(ti.client_phone || '').replace(/\D/g, '')}`;
      if (ti.client_phone && seenKeys.has(dedupeKey)) continue;
      if (ti.client_phone) seenKeys.add(dedupeKey);
      const statusNorm = (ti.status || '').toLowerCase();
      const mappedStatus: SalesInspectionStatus =
        statusNorm.includes('تمت') || statusNorm.includes('مكتمل')
          ? 'COMPLETED'
          : statusNorm.includes('مراجع') || statusNorm.includes('متابع')
            ? 'PENDING_REVIEW'
            : 'CONFIRMED';
      out.push({
        id: ti.id,
        sales_email: resolvedEmail,
        sales_name: ti.sales_name,
        team_id: ti.team_id,
        client_phone: ti.client_phone || '—',
        unit_code_or_details:
          [ti.unit_code, ti.client_name !== ti.unit_code ? ti.client_name : '', ti.district]
            .filter(Boolean)
            .join(' — ') || 'معاينة من Google Sheet',
        transport_mode: ti.transport_mode || 'اوبر',
        paid_amount_egp: ti.paid_amount_egp ?? 0,
        date_key: ti.date_key,
        notes: ti.notes,
        status: mappedStatus,
        created_by_email: resolvedEmail || 'sheets@topdeal.investments',
        created_by_name: 'Google Sheets Sync',
        created_at: `${ti.date_key}T10:00:00Z`,
        updated_at: `${ti.date_key}T10:00:00Z`,
      });
    }
    return out;
  })();

  const mergedSheetRepRows: SheetRepAggregate[] = [...masterLiveRepRows, ...sheetRepRows];

  // Live merged rep performance baseline for Main Report & Analysis in SalesReportsTab
  const syncedRepPerformanceRows: TeamPerformanceRepRow[] = createSeedTeamRepPerformance().map(
    (row) => {
      const matchCfg = salesReportConfigs.find((c) =>
        matchesSalesRepIdentity(
          { email: row.email, name: row.sales_name },
          { email: c.sales_email, sales_name: c.sales_name, display_name: c.display_name_ar }
        )
      );
      const emailKey = (matchCfg?.sales_email || row.email || '').toLowerCase();
      const targetIdentity = {
        email: emailKey,
        sales_name: matchCfg?.sales_name || row.sales_name,
        display_name: matchCfg?.display_name_ar || row.sales_name,
      };

      const matchingSheetRows = mergedSheetRepRows.filter((sr) =>
        matchesSalesRepIdentity({ name: sr.sales_name }, targetIdentity)
      );
      const sheetAgg =
        matchingSheetRows.length > 0
          ? matchingSheetRows.reduce(
              (acc, cur) => ({
                ads: Math.max(acc.ads, cur.ads),
                data: Math.max(acc.data, cur.data),
                clients: Math.max(acc.clients, cur.clients),
                visits: Math.max(acc.visits, cur.visits),
              }),
              { ads: 0, data: 0, clients: 0, visits: 0 }
            )
          : null;

      const repAllInspections = mergedSalesInspectionsForReports.filter((i) =>
        matchesSalesRepIdentity(
          { email: i.sales_email, name: i.sales_name },
          targetIdentity
        )
      );
      const repLeads = leads.filter((l) =>
        matchesSalesRepIdentity(
          { email: l.assigned_sales_email, name: l.assigned_sales_name },
          targetIdentity
        )
      );
      const hotLeads = repLeads.filter((l) => l.is_hot).length;
      const syncedVisitCount = repAllInspections.filter(
        (i) => i.status === 'CONFIRMED' || i.status === 'COMPLETED'
      ).length;

      return {
        ...row,
        email: emailKey || row.email,
        ads: sheetAgg && sheetAgg.ads > 0 ? sheetAgg.ads : row.ads,
        data: sheetAgg && sheetAgg.data > 0 ? sheetAgg.data : row.data,
        clients: sheetAgg
          ? Math.max(sheetAgg.clients, repLeads.length)
          : Math.max(row.clients, repLeads.length),
        open_leads_count: sheetAgg
          ? Math.max(sheetAgg.clients, repLeads.length)
          : Math.max(row.open_leads_count, repLeads.length),
        hot_count: sheetAgg ? hotLeads : Math.max(row.hot_count, hotLeads),
        visits: sheetAgg
          ? Math.max(sheetAgg.visits, syncedVisitCount)
          : Math.max(row.visits, syncedVisitCount),
      };
    }
  );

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
          {activeTab === 'dashboard' && effectiveUser.allowed_pages.includes('dashboard') && (
            <DashboardTab
              summary={dashboard}
              activeRole={effectiveUser.role}
              selectedMonth={dashboardMonth}
              selectedYear={dashboardYear}
              loading={loading}
              motherSnapshot={motherSnapshot}
              leads={leads}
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
              onLiveMasterMetricsChange={setMasterLiveRepRows}
              onSaveSheetUrl={
                isRealAdminOrCeo
                  ? async (url) => {
                      await saveSheetUrlMeta({ master_dashboard_sheet_url: url });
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
                leads={leads}
                tasks={salesTasks}
                evaluations={salesEvaluations}
                repBaseline={createSeedTeamRepPerformance()}
                inspections={syncedTeamInspections}
                sheetRepRows={mergedSheetRepRows}
                farahSheetUrl={appMeta.farah_sheet_url || localTeamSheetUrls.farah}
                abdoSheetUrl={appMeta.abdo_sheet_url || localTeamSheetUrls.abdo}
                syncingSheets={syncingTeamSheets}
                lastSyncedAt={teamSheetsLastSyncedAt || reportsLastSyncedAt}
                syncWarnings={teamSheetsWarnings}
                loading={loading}
                onSaveSheetUrls={handleSaveTeamSheetUrls}
                onSyncGoogleSheets={(urls) => handleSyncDualTeamSheets(urls, false)}
                onConnectGoogleAndSync={(urls) =>
                  handleSyncDualTeamSheets(urls, false, { requestGoogleAuth: true })
                }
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
                inspections={mergedSalesInspectionsForReports}
                leads={leads}
                units={catalogUnits}
                repPerformanceRows={syncedRepPerformanceRows}
                lastSyncedAt={reportsLastSyncedAt || teamSheetsLastSyncedAt}
                isCloudSynced={Boolean(firebaseUser)}
                syncingSheets={syncingTeamSheets}
                repSyncStatuses={salesReportSyncStatuses}
                sheetWarnings={teamSheetsWarnings}
                onSyncNow={() =>
                  handleSyncDualTeamSheets(
                    {
                      farahSheetUrl: appMeta.farah_sheet_url || localTeamSheetUrls.farah,
                      abdoSheetUrl: appMeta.abdo_sheet_url || localTeamSheetUrls.abdo,
                    },
                    false
                  )
                }
                onConnectGoogleAndSync={() =>
                  handleSyncDualTeamSheets(
                    {
                      farahSheetUrl: appMeta.farah_sheet_url || localTeamSheetUrls.farah,
                      abdoSheetUrl: appMeta.abdo_sheet_url || localTeamSheetUrls.abdo,
                    },
                    false,
                    { requestGoogleAuth: true }
                  )
                }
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
                bookings={presentationBookings}
                units={catalogUnits}
                loading={loading}
                onCreateBooking={handleCreatePresentationBooking}
                onUpdateBookingStatus={handleUpdatePresentationBookingStatus}
                onToast={pushToast}
              />
            )}

          {activeTab === 'admin_sheet' &&
            (effectiveUser.role === 'CEO' || effectiveUser.role === 'ADMIN') &&
            effectiveUser.allowed_pages.includes('admin_sheet') && (
              <AdminSheetTab
                units={units}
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
                units={units}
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
                units={units}
                driveSyncedUnits={driveSyncedUnits}
                allocations={masterDb?.allocations ?? []}
                leads={leads}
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
            <PropertyCatalogTab
              key="featured"
              title="الوحدات المميزة في مدينة الشروق"
              subtitle="أقوى الفرص الحصرية الجاهزة للمعاينة في الكمبوندات المتشطبة والفيلات من مجلد Google Drive"
              units={featuredUnits}
              loading={loading}
              activeRole={effectiveUser.role}
              realMotherCount={realMotherCategoryCounts.featured}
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
              />
            )}

          {activeTab === 'leads' && effectiveUser.allowed_pages.includes('leads') && (
            <LeadsTab
              leads={leads}
              currentUser={effectiveUser}
              teamUsers={teamUsers}
              loading={loading}
              onUpdateStatus={handleUpdateLeadStatus}
              onSubmitFeedback={handleSubmitLeadFeedback}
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

      <UnitModal
        unit={selectedUnit}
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
