import type { User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import {
  buildLocalPreviewDashboard,
  createSeedLeads,
  createSeedMonthlyDashboards,
  createSeedPresentationBookings,
  createSeedSalesAllocations,
  createSeedSalesEvaluations,
  createSeedSalesInspections,
  createSeedSalesTasks,
  createSeedTeamMembers,
  createSeedUnits,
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
  type SeedUnitItem,
} from '../data/topdealDefaults';
import {
  ROLE_DEFAULT_PAGES,
  type BuyerRequestPayload,
  type CreatePresentationBookingPayload,
  type CreateSalesFormPayload,
  type CreateSalesInspectionPayload,
  type CreateTeamUserPayload,
  type DashboardSummary,
  type DemoUserProfile,
  type EvaluationType,
  type Lead,
  type LeadFeedbackEntry,
  type LeadStatus,
  type LeadsPerSalesRow,
  type MasterDatabasePayload,
  type OrgRole,
  type PageKey,
  type PhoneAccessRequest,
  type PresentationBooking,
  type PresentationBookingStatus,
  type PropertyUnit,
  type SalesEvaluationItem,
  type SalesFormItem,
  type SalesInspectionEntry,
  type SalesInspectionStatus,
  type SalesRangeAllocation,
  type SalesReportFixedConfig,
  type SalesTaskItem,
  type SellerUnitPayload,
  type SqcReportRow,
  type TaskPriority,
  type TaskStatus,
  type TeamId,
  type TransportMode,
  type UnitStatus,
  type UserRole,
} from '../types';
import {
  BOOTSTRAPPED_CEO_EMAIL, BOOTSTRAPPED_ADMIN_EMAIL,
  db,
  emailToKey,
  handleFirestoreError,
  OperationType,
} from './firebaseClient';

const VALID_PAGES: PageKey[] = [
  'dashboard',
  'team_follow_up',
  'sales_reports',
  'presentation_booking',
  'admin_sheet',
  'admin_audit',
  'admin_analysis',
  'featured',
  'finished',
  'half_finished',
  'leads',
  'ai_matcher',
  'phone_requests',
  'master_db',
  'permissions',
];

function clampStr(value: unknown, max: number, fallback = ''): string {
  const s = typeof value === 'string' ? value.trim() : fallback;
  return s.slice(0, max);
}

function clampNum(value: unknown, min: number, max: number, fallback = 0): number {
  const n = typeof value === 'number' && Number.isFinite(value) ? value : Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

function sanitizeId(raw: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 120);
  return cleaned || `id_${Date.now()}`;
}

function sanitizePages(pages: PageKey[], role: UserRole, orgRole?: OrgRole): PageKey[] {
  const canTeamFollowUp = role === 'CEO' || role === 'ADMIN' || orgRole === 'SALES_MANAGER';
  const filtered = pages.filter((p) => {
    if (!VALID_PAGES.includes(p)) return false;
    if (role === 'VIEWER') {
      return p === 'featured' || p === 'finished' || p === 'half_finished';
    }
    if ((p === 'admin_sheet' || p === 'admin_analysis' || p === 'admin_audit') && role === 'SALES')
      return false;
    if (p === 'team_follow_up' && !canTeamFollowUp) return false;
    return true;
  });
  const unique = Array.from(new Set(filtered)).slice(0, 20);
  if (unique.length > 0) return unique;
  return ROLE_DEFAULT_PAGES[role].filter((p) => p !== 'team_follow_up' || canTeamFollowUp);
}

function toIsoString(val: unknown): string {
  if (val instanceof Timestamp) {
    return val.toDate().toISOString();
  }
  if (typeof val === 'string' && val) return val;
  return new Date().toISOString();
}

function maskPhoneNumbersInText(text: string): string {
  return text.replace(/(\+?2?01[0125]\d{8})/g, '[رقم مخفي — يطلب من الأدمن]');
}

export interface AppMetaState {
  initialized: boolean;
  master_mother_sheet_url: string;
  master_dashboard_sheet_url: string;
  farah_sheet_url: string;
  abdo_sheet_url: string;
}

export type ProfileResolution =
  | { status: 'AUTHORIZED'; profile: DemoUserProfile }
  | { status: 'UNAUTHORIZED'; email: string; displayName: string };

export async function resolveSignedInProfile(user: User): Promise<ProfileResolution> {
  const email = (user.email || '').trim().toLowerCase();
  const displayName = user.displayName || email.split('@')[0] || 'عضو توب ديل';
  if (!email) {
    return { status: 'UNAUTHORIZED', email: '', displayName };
  }

  const memberKey = emailToKey(email);
  const docPath = `team_members/${memberKey}`;

  try {
    const snap = await getDoc(doc(db, 'team_members', memberKey));
    if (snap.exists()) {
      const data = snap.data();
      const isCeoEmail = email === BOOTSTRAPPED_CEO_EMAIL;
      if (!data.is_active && !isCeoEmail) {
        return { status: 'UNAUTHORIZED', email, displayName };
      }
      const role: UserRole = isCeoEmail ? 'CEO' : (data.role as UserRole) || 'SALES';
      const orgRole: OrgRole =
        (data.org_role as OrgRole) ||
        (role === 'CEO' || role === 'ADMIN' ? 'SALES_MANAGER' : 'SALES_REP');
      const rawPages = Array.isArray(data.allowed_pages)
        ? (data.allowed_pages as PageKey[])
        : ROLE_DEFAULT_PAGES[role];
      const mergedPages: PageKey[] = [...rawPages];
      if (role !== 'VIEWER' && !mergedPages.includes('ai_matcher')) {
        mergedPages.push('ai_matcher');
      }
      if (role === 'CEO' || role === 'ADMIN') {
        if (!mergedPages.includes('admin_sheet')) mergedPages.push('admin_sheet');
        if (!mergedPages.includes('admin_audit')) mergedPages.push('admin_audit');
        if (!mergedPages.includes('admin_analysis')) mergedPages.push('admin_analysis');
        if (!mergedPages.includes('team_follow_up')) mergedPages.push('team_follow_up');
      } else if (orgRole === 'SALES_MANAGER') {
        if (!mergedPages.includes('team_follow_up')) mergedPages.push('team_follow_up');
      }
      const allowedPages = sanitizePages(mergedPages, role, orgRole);
      return {
        status: 'AUTHORIZED',
        profile: {
          id: memberKey,
          username: email.split('@')[0] || memberKey,
          email,
          display_name: clampStr(data.display_name, 120, displayName),
          role,
          sales_alias: clampStr(data.sales_alias, 80, displayName),
          title_ar: clampStr(
            data.title_ar,
            140,
            role === 'CEO'
              ? 'المدير التنفيذي'
              : role === 'VIEWER'
                ? 'مشاهد وحدات (عرض فقط)'
                : 'عضو فريق توب ديل'
          ),
          allowed_pages: allowedPages,
          is_active: true,
          team_id: (data.team_id as TeamId) || 'independent',
          org_role: orgRole,
          range_start: typeof data.range_start === 'number' ? data.range_start : undefined,
          range_end: typeof data.range_end === 'number' ? data.range_end : undefined,
          responder_form_url:
            typeof data.responder_form_url === 'string' ? data.responder_form_url : undefined,
          can_add_sales_leads:
            typeof data.can_add_sales_leads === 'boolean'
              ? data.can_add_sales_leads
              : role === 'CEO' || role === 'ADMIN' || orgRole !== 'SALES_REP',
          allowed_report_emails: Array.isArray(data.allowed_report_emails)
            ? data.allowed_report_emails.filter((v): v is string => typeof v === 'string').slice(0, 30)
            : role === 'CEO' || role === 'ADMIN' || orgRole === 'SALES_MANAGER'
              ? ['ALL']
              : undefined,
        },
      };
    }

    // Auto-provision the bootstrapped CEO document on first sign-in
    if (email === BOOTSTRAPPED_CEO_EMAIL) {
      const ceoPayload = {
        email,
        display_name: 'م. عماد الهواري',
        role: 'CEO' as UserRole,
        sales_alias: 'CEO',
        title_ar: 'المدير التنفيذي',
        team_id: 'independent' as TeamId,
        org_role: 'SALES_MANAGER' as OrgRole,
        allowed_pages: [...ROLE_DEFAULT_PAGES.CEO],
        is_active: true,
        created_at: serverTimestamp(),
        updated_at: serverTimestamp(),
      };
      await setDoc(doc(db, 'team_members', memberKey), ceoPayload);
      return {
        status: 'AUTHORIZED',
        profile: {
          id: memberKey,
          username: 'emad.hawary',
          email,
          display_name: ceoPayload.display_name,
          role: 'CEO',
          sales_alias: 'CEO',
          title_ar: ceoPayload.title_ar,
          team_id: 'independent',
          org_role: 'SALES_MANAGER',
          allowed_pages: ceoPayload.allowed_pages,
          is_active: true,
        },
      };
    }

    // Auto-provision the company admin account on first sign-in
    if (email === BOOTSTRAPPED_ADMIN_EMAIL) {
      const adminPayload = {
        email,
        display_name: displayName,
        role: 'ADMIN' as UserRole,
        sales_alias: displayName,
        title_ar: 'مدير النظام',
        team_id: 'independent' as TeamId,
        org_role: 'SALES_MANAGER' as OrgRole,
        allowed_pages: [...ROLE_DEFAULT_PAGES.ADMIN],
        is_active: true,
        created_at: serverTimestamp(),
        updated_at: serverTimestamp(),
      };
      await setDoc(doc(db, 'team_members', memberKey), adminPayload);
      return {
        status: 'AUTHORIZED',
        profile: {
          id: memberKey,
          username: email.split('@')[0] || memberKey,
          email,
          display_name: adminPayload.display_name,
          role: 'ADMIN',
          sales_alias: adminPayload.sales_alias,
          title_ar: adminPayload.title_ar,
          team_id: 'independent',
          org_role: 'SALES_MANAGER',
          allowed_pages: sanitizePages(
            [...adminPayload.allowed_pages, 'admin_sheet', 'admin_audit', 'admin_analysis', 'team_follow_up', 'ai_matcher'] as PageKey[],
            'ADMIN',
            'SALES_MANAGER'
          ),
          is_active: true,
          can_add_sales_leads: true,
          allowed_report_emails: ['ALL'],
        },
      };
    }

    return { status: 'UNAUTHORIZED', email, displayName };
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error);
    if (/offline|not.?found|does not exist/i.test(msg)) {
      throw new Error(
        'قاعدة بيانات Firestore غير موجودة لهذا المشروع — أنشئها من Firebase Console → Firestore Database → Create database، ثم انشر قواعد firestore.rules.'
      );
    }
    handleFirestoreError(error, OperationType.GET, docPath);
  }
}

export async function getAppMeta(): Promise<AppMetaState> {
  const docPath = 'app_meta/config';
  try {
    const snap = await getDoc(doc(db, 'app_meta', 'config'));
    if (!snap.exists()) {
      return {
        initialized: false,
        master_mother_sheet_url: '',
        master_dashboard_sheet_url: '',
        farah_sheet_url: DEFAULT_FARAH_SHEET_URL,
        abdo_sheet_url: '',
      };
    }
    const d = snap.data();
    return {
      initialized: Boolean(d.initialized),
      master_mother_sheet_url: clampStr(d.master_mother_sheet_url, 500),
      master_dashboard_sheet_url: clampStr(d.master_dashboard_sheet_url, 500),
      farah_sheet_url: clampStr(d.farah_sheet_url, 500, DEFAULT_FARAH_SHEET_URL),
      abdo_sheet_url: clampStr(d.abdo_sheet_url, 500),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, docPath);
  }
}

export async function saveSheetUrlMeta(patch: {
  master_mother_sheet_url?: string;
  master_dashboard_sheet_url?: string;
  farah_sheet_url?: string;
  abdo_sheet_url?: string;
}): Promise<void> {
  const ref = doc(db, 'app_meta', 'config');
  try {
    const snap = await getDoc(ref);
    const current = snap.exists() ? snap.data() : {};
    const payload = {
      initialized: Boolean(current.initialized ?? true),
      master_mother_sheet_url: clampStr(
        patch.master_mother_sheet_url ?? current.master_mother_sheet_url ?? '',
        500
      ),
      master_dashboard_sheet_url: clampStr(
        patch.master_dashboard_sheet_url ?? current.master_dashboard_sheet_url ?? '',
        500
      ),
      farah_sheet_url: clampStr(
        patch.farah_sheet_url ?? current.farah_sheet_url ?? DEFAULT_FARAH_SHEET_URL,
        500
      ),
      abdo_sheet_url: clampStr(
        patch.abdo_sheet_url ?? current.abdo_sheet_url ?? '',
        500
      ),
      updated_at: serverTimestamp(),
    };
    if (snap.exists()) {
      await updateDoc(ref, payload);
    } else {
      await setDoc(ref, payload);
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'app_meta/config');
  }
}

/**
 * Explicit one-time baseline initialization triggered by CEO/Admin (never auto-run on mount).
 */
export async function initializeTopDealBaseline(ceoUser: DemoUserProfile): Promise<{
  unitsCount: number;
  leadsCount: number;
  allocationsCount: number;
}> {
  try {
    // Batch 1: Team Members + Sales Allocations (1-1400) + Forms
    const b1 = writeBatch(db);
    for (const member of createSeedTeamMembers()) {
      const key = emailToKey(member.email);
      const data: Record<string, unknown> = {
        email: member.email.toLowerCase(),
        display_name: clampStr(member.display_name, 120),
        role: member.role,
        sales_alias: clampStr(member.sales_alias, 80),
        title_ar: clampStr(member.title_ar, 140),
        team_id: member.team_id || 'independent',
        org_role: member.org_role || 'SALES_REP',
        allowed_pages: sanitizePages(
          member.allowed_pages,
          member.role,
          member.org_role || (member.role === 'CEO' || member.role === 'ADMIN' ? 'SALES_MANAGER' : 'SALES_REP')
        ),
        is_active: member.is_active,
        created_at: serverTimestamp(),
        updated_at: serverTimestamp(),
      };
      if (member.range_start !== undefined) data.range_start = member.range_start;
      if (member.range_end !== undefined) data.range_end = member.range_end;
      if (member.responder_form_url) data.responder_form_url = clampStr(member.responder_form_url, 500);
      if (member.can_add_sales_leads !== undefined) {
        data.can_add_sales_leads = Boolean(member.can_add_sales_leads);
      }
      if (Array.isArray(member.allowed_report_emails) && member.allowed_report_emails.length > 0) {
        data.allowed_report_emails = member.allowed_report_emails.slice(0, 30);
      }
      b1.set(doc(db, 'team_members', key), data);
    }

    const allocations = createSeedSalesAllocations();
    for (const alloc of allocations) {
      const allocData: Record<string, unknown> = {
        sales_name: clampStr(alloc.sales_name, 120),
        report_label: clampStr(alloc.report_label, 120),
        range_start: alloc.range_start,
        range_end: alloc.range_end,
        used_slots: alloc.used_slots,
        connection_status: alloc.connection_status,
        responder_form_url: clampStr(alloc.responder_form_url, 500),
        is_active_range: true,
        updated_at: serverTimestamp(),
      };
      if (alloc.assigned_email) allocData.assigned_email = alloc.assigned_email.toLowerCase();
      b1.set(doc(db, 'sales_allocations', sanitizeId(alloc.id)), allocData);
    }

    // Seed initial forms
    const defaultForms = [
      {
        id: 'form_internal_unit',
        title: 'فورم تسجيل وحدة جديدة داخل النظام (كود توب ديل تلقائي)',
        description:
          'يسجل الوحدة مباشرة في كتالوج الشروق ويولّد الكود الرسمي من نطاق السيلز مع إخفاء رقم المالك تلقائياً.',
        mode: 'INTERNAL_UNIT',
        form_url: null,
        assigned_user_email: 'ALL',
        assigned_user_name: 'جميع فريق المبيعات',
      },
      {
        id: 'form_mahmoud_google',
        title: 'Google Form — داتا وحدات الشروق (Mahmoud Tawfik)',
        description: 'رابط Responder Link الرسمي لتسجيل وحدات نطاق 801–850 في شيت Mahmoud Tawfik.',
        mode: 'GOOGLE_FORM',
        form_url: DEFAULT_RESPONDER_FORM_URL,
        assigned_user_email: 'mahmoud@topdeal.investments',
        assigned_user_name: 'Mahmoud Tawfik',
      },
      {
        id: 'form_internal_lead',
        title: 'فورم تسجيل عميل / طلب شراء جديد (CRM)',
        description: 'يسجل طلب العميل وميزانيته ومنطقته في مدينة الشروق مع إسناد مباشر للسيلز.',
        mode: 'INTERNAL_LEAD',
        form_url: null,
        assigned_user_email: 'ALL',
        assigned_user_name: 'جميع فريق المبيعات',
      },
    ];
    for (const form of defaultForms) {
      b1.set(doc(db, 'sales_forms', form.id), {
        title: clampStr(form.title, 180),
        description: clampStr(form.description, 500),
        mode: form.mode,
        form_url: form.form_url,
        assigned_user_email: form.assigned_user_email,
        assigned_user_name: clampStr(form.assigned_user_name, 120),
        created_by_name: clampStr(ceoUser.display_name, 120),
        created_at: serverTimestamp(),
        updated_at: serverTimestamp(),
      });
    }
    await b1.commit();

    // Batch 2: El Shorouk Units + Isolated Private Owner Contact Vaults + Distributed Leads + Monthly Dashboards + AppMeta
    const b2 = writeBatch(db);
    const seedUnits = createSeedUnits();
    for (const u of seedUnits) {
      const unitId = sanitizeId(u.doc_id);
      b2.set(doc(db, 'units', unitId), {
        numeric_id: u.id,
        code: clampStr(u.code, 40),
        title: clampStr(u.title, 220),
        unit_type: clampStr(u.unit_type, 80),
        location_category: u.location_category,
        orientation: u.orientation,
        district: clampStr(u.district, 120),
        finishing: u.finishing,
        is_featured: u.is_featured,
        is_public_catalog: true,
        status: u.status,
        price_rating: clampStr(u.price_rating, 60),
        area_sqm: u.area_sqm,
        floor: clampStr(u.floor, 80),
        rooms: u.rooms,
        bathrooms: u.bathrooms,
        price_egp: u.price_egp,
        down_payment_egp: u.down_payment_egp,
        installment_years: u.installment_years,
        utilities: u.utilities,
        public_notes: clampStr(u.public_notes, 1500),
        assigned_sales_email: u.assigned_sales_email.toLowerCase(),
        assigned_sales_name: clampStr(u.assigned_sales_name, 120),
        cover_image_url: clampStr(u.cover_image_url, 500),
        gallery_urls: u.gallery_urls.slice(0, 10),
        created_by_email: ceoUser.email.toLowerCase(),
        created_at: serverTimestamp(),
        updated_at: serverTimestamp(),
      });
      b2.set(doc(db, 'units', unitId, 'private', 'contact'), {
        owner_name: clampStr(u.owner_name, 140),
        owner_phone: clampStr(u.owner_phone, 40),
        private_admin_notes: clampStr(u.private_admin_notes, 1500),
        updated_at: serverTimestamp(),
      });
    }

    const seedLeads = createSeedLeads();
    for (const l of seedLeads) {
      b2.set(doc(db, 'leads', sanitizeId(l.doc_id)), {
        numeric_id: l.id,
        ref_code: clampStr(l.ref_code, 40),
        client_name: clampStr(l.client_name, 140),
        client_phone: clampStr(l.client_phone, 40),
        interest_district: clampStr(l.interest_district, 120),
        budget_egp: l.budget_egp,
        status: l.status,
        assigned_sales_email: l.assigned_sales_email.toLowerCase(),
        assigned_sales_name: clampStr(l.assigned_sales_name, 120),
        notes: clampStr(l.notes, 1500),
        is_hot: Boolean(l.is_hot),
        is_near: Boolean(l.is_near),
        next_followup_at: l.next_followup_at ?? null,
        next_followup_type: l.next_followup_type ?? null,
        unit_summary: clampStr(l.unit_summary || '', 240),
        feedback_history: (l.feedback_history || []).slice(0, 25),
        team_id: l.team_id || 'independent',
        assigned_by_name: clampStr(l.assigned_by_name || ceoUser.display_name, 120),
        lead_date: l.lead_date || '2026-12-16',
        source_sheet: l.source_sheet || 'crm',
        created_at: serverTimestamp(),
        updated_at: serverTimestamp(),
      });
    }

    for (const t of createSeedSalesTasks()) {
      b2.set(doc(db, 'sales_tasks', sanitizeId(t.id)), {
        title: clampStr(t.title, 180),
        description: clampStr(t.description, 1000),
        assigned_to_email: t.assigned_to_email.toLowerCase(),
        assigned_to_name: clampStr(t.assigned_to_name, 120),
        team_id: t.team_id,
        assigned_by_email: t.assigned_by_email.toLowerCase(),
        assigned_by_name: clampStr(t.assigned_by_name, 120),
        due_date: clampStr(t.due_date, 40),
        priority: t.priority,
        status: t.status,
        lead_ref: t.lead_ref || null,
        created_at: serverTimestamp(),
        updated_at: serverTimestamp(),
      });
    }

    for (const ev of createSeedSalesEvaluations()) {
      b2.set(doc(db, 'sales_evaluations', sanitizeId(ev.id)), {
        target_email: ev.target_email.toLowerCase(),
        target_name: clampStr(ev.target_name, 120),
        team_id: ev.team_id,
        evaluator_email: ev.evaluator_email.toLowerCase(),
        evaluator_name: clampStr(ev.evaluator_name, 120),
        evaluator_role_label: clampStr(ev.evaluator_role_label, 120),
        rating: ev.rating,
        note: clampStr(ev.note, 1500),
        eval_type: ev.eval_type,
        date_key: clampStr(ev.date_key, 40),
        created_at: serverTimestamp(),
      });
    }

    const monthlySeeds = createSeedMonthlyDashboards();
    for (const [periodKey, dataset] of Object.entries(monthlySeeds)) {
      b2.set(doc(db, 'monthly_dashboards', periodKey), {
        month: dataset.month,
        year: dataset.year,
        leads_per_sales: dataset.leads_per_sales,
        sqc_report: dataset.sqc_report,
        updated_at: serverTimestamp(),
      });
    }

    b2.set(doc(db, 'app_meta', 'config'), {
      initialized: true,
      master_mother_sheet_url: '',
      master_dashboard_sheet_url: '',
      farah_sheet_url: DEFAULT_FARAH_SHEET_URL,
      abdo_sheet_url: '',
      updated_at: serverTimestamp(),
    });

    await b2.commit();

    return {
      unitsCount: seedUnits.length,
      leadsCount: seedLeads.length,
      allocationsCount: allocations.length,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'batch_initialize_baseline');
  }
}

// ---------------------------------------------------------------------------
// Units Catalog + Split Private Owner Contact Vault
// ---------------------------------------------------------------------------
export interface UnitWithDocId extends PropertyUnit {
  doc_id: string;
}

export async function fetchUnitsForUser(
  effectiveUser: DemoUserProfile,
  realUser: DemoUserProfile
): Promise<UnitWithDocId[]> {
  const effectiveIsAdmin = effectiveUser.role === 'CEO' || effectiveUser.role === 'ADMIN';
  const realIsAdmin = realUser.role === 'CEO' || realUser.role === 'ADMIN';
  const effectiveEmail = effectiveUser.email.toLowerCase();

  try {
    const unitsSnap = await getDocs(
      query(collection(db, 'units'), where('is_public_catalog', '==', true), limit(150))
    );

    // Fetch unlock grants & pending requests for the effective user
    const unlockUnitIds = new Set<string>();
    const requestStatusByUnitId = new Map<string, 'PENDING' | 'APPROVED' | 'REJECTED'>();

    const effectiveIsViewer = effectiveUser.role === 'VIEWER';

    if (!effectiveIsAdmin && !effectiveIsViewer) {
      const unlockQ = realIsAdmin
        ? query(collection(db, 'unit_unlocks'), where('sales_email', '==', effectiveEmail), limit(200))
        : query(collection(db, 'unit_unlocks'), where('sales_email', '==', realUser.email.toLowerCase()), limit(200));
      const reqQ = realIsAdmin
        ? query(collection(db, 'phone_requests'), where('requested_by_email', '==', effectiveEmail), limit(100))
        : query(collection(db, 'phone_requests'), where('requested_by_email', '==', realUser.email.toLowerCase()), limit(100));

      const [unlockSnap, reqSnap] = await Promise.all([getDocs(unlockQ), getDocs(reqQ)]);
      for (const d of unlockSnap.docs) {
        const uid = d.data().unit_id;
        if (typeof uid === 'string') unlockUnitIds.add(uid);
      }
      for (const d of reqSnap.docs) {
        const rd = d.data();
        if (typeof rd.unit_id === 'string') {
          const st = rd.status as 'PENDING' | 'APPROVED' | 'REJECTED';
          const prev = requestStatusByUnitId.get(rd.unit_id);
          if (!prev || st === 'APPROVED' || (st === 'PENDING' && prev !== 'APPROVED')) {
            requestStatusByUnitId.set(rd.unit_id, st);
          }
        }
      }
    }

    // Only read /units/{unitId}/private/contact when permitted (Admin/CEO OR unlocked Sales unit)
    const results: UnitWithDocId[] = await Promise.all(
      unitsSnap.docs.map(async (uDoc, idx) => {
        const d = uDoc.data();
        const unitId = uDoc.id;
        const canReadPrivate = effectiveIsAdmin || unlockUnitIds.has(unitId);

        let ownerName: string | null = null;
        let ownerPhone: string | null = null;
        let privateNotes: string | null = null;

        if (canReadPrivate) {
          try {
            const privSnap = await getDoc(doc(db, 'units', unitId, 'private', 'contact'));
            if (privSnap.exists()) {
              const p = privSnap.data();
              ownerName = clampStr(p.owner_name, 140) || null;
              ownerPhone = clampStr(p.owner_phone, 40) || null;
              privateNotes = effectiveIsAdmin ? clampStr(p.private_admin_notes, 1500) || null : null;
            }
          } catch {
            // If contact sub-doc missing or denied, keep null safely
          }
        }

        const rawNotes = clampStr(d.public_notes, 1500);
        const safePublicNotes = canReadPrivate ? rawNotes : maskPhoneNumbersInText(rawNotes);

        return {
          doc_id: unitId,
          id: typeof d.numeric_id === 'number' ? d.numeric_id : idx + 1,
          code: clampStr(d.code, 40),
          title: clampStr(d.title, 220),
          unit_type: clampStr(d.unit_type, 80, 'شقة سكنية'),
          location_category: d.location_category || 'أحياء',
          orientation: d.orientation || 'أمامي',
          district: clampStr(d.district, 120),
          finishing: d.finishing === 'نصف تشطيب' ? 'نصف تشطيب' : 'متشطب',
          is_featured: Boolean(d.is_featured),
          status: (d.status as UnitStatus) || 'متاح',
          price_rating: d.price_rating || 'سعر عادي (في المتوسط)',
          area_sqm: Number(d.area_sqm) || 0,
          floor: clampStr(d.floor, 80),
          rooms: Number(d.rooms) || 0,
          bathrooms: Number(d.bathrooms) || 0,
          price_egp: Number(d.price_egp) || 0,
          down_payment_egp: Number(d.down_payment_egp) || 0,
          installment_years: Number(d.installment_years) || 0,
          utilities: d.utilities || {
            water: true,
            electricity: true,
            gas: false,
            elevator: false,
            garage: false,
          },
          public_notes: safePublicNotes,
          private_admin_notes: privateNotes,
          owner_name: ownerName,
          owner_phone: ownerPhone,
          phone_unlocked: canReadPrivate,
          phone_request_status: effectiveIsAdmin
            ? 'APPROVED'
            : unlockUnitIds.has(unitId)
              ? 'APPROVED'
              : requestStatusByUnitId.get(unitId) ?? null,
          assigned_sales_id: emailToKey(clampStr(d.assigned_sales_email, 160)),
          assigned_sales_name: clampStr(d.assigned_sales_name, 120),
          cover_image_url: clampStr(d.cover_image_url, 500, IMG_LIVING),
          gallery_urls: Array.isArray(d.gallery_urls) ? (d.gallery_urls as string[]) : [IMG_LIVING],
          created_at: toIsoString(d.created_at),
        };
      })
    );

    results.sort((a, b) => b.created_at.localeCompare(a.created_at));
    return results;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'units');
  }
}

export async function createUnitInFirestore(
  payload: SellerUnitPayload,
  currentUser: DemoUserProfile,
  allocations: SalesRangeAllocation[],
  existingCount: number
): Promise<{ doc_id: string; code: string; district: string; finishing: 'متشطب' | 'نصف تشطيب' }> {
  const rangeAlloc =
    allocations.find((a) => a.id === payload.sales_range_id) ||
    allocations.find((a) => a.sales_name.toLowerCase() === currentUser.sales_alias.toLowerCase()) ||
    allocations[0];

  const seq = rangeAlloc
    ? Math.min(rangeAlloc.range_start + Math.max(0, rangeAlloc.used_slots), rangeAlloc.range_end)
    : 801 + existingCount;

  const code = generateTopDealUnitCode({
    locationCategory: payload.location_category,
    unitType: payload.unit_type,
    finishing: payload.finishing,
    orientation: payload.orientation,
    sequenceNumber: seq,
  });

  const unitId = sanitizeId(`unit_${code.toLowerCase()}_${Date.now()}`);
  const cover =
    payload.unit_type === 'فيلا مستقلة' || payload.unit_type === 'تاون هاوس'
      ? IMG_VILLA
      : payload.finishing === 'نصف تشطيب'
        ? IMG_HALF
        : payload.location_category === 'كمبوند'
          ? IMG_FACADE
          : IMG_LIVING;

  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'units', unitId), {
      numeric_id: Date.now() % 10000000,
      code: clampStr(code, 40),
      title: clampStr(`${payload.unit_type} ${payload.area_sqm}م² ${payload.finishing} — ${payload.district}`, 220),
      unit_type: clampStr(payload.unit_type, 80),
      location_category: payload.location_category,
      orientation: payload.orientation,
      district: clampStr(payload.district, 120),
      finishing: payload.finishing,
      is_featured: Boolean(payload.is_featured),
      is_public_catalog: true,
      status: 'متاح',
      price_rating: 'سعر عادي (في المتوسط)',
      area_sqm: clampNum(payload.area_sqm, 10, 50000, 150),
      floor: clampStr(payload.floor, 80, 'الأول'),
      rooms: clampNum(payload.rooms, 0, 50, 3),
      bathrooms: clampNum(payload.bathrooms, 0, 30, 2),
      price_egp: clampNum(payload.price_egp, 0, 1000000000, 0),
      down_payment_egp: clampNum(payload.price_egp, 0, 1000000000, 0),
      installment_years: 0,
      utilities: {
        water: Boolean(payload.utilities.water),
        water_meter_type: clampStr(payload.utilities.water_meter_type || 'عداد عمومي', 40),
        electricity: Boolean(payload.utilities.electricity),
        gas: Boolean(payload.utilities.gas),
        elevator: Boolean(payload.utilities.elevator),
        garage: Boolean(payload.utilities.garage),
      },
      public_notes: clampStr(payload.public_notes || 'تم تسجيل الوحدة عبر بوابة توب ديل الشروق.', 1500),
      assigned_sales_email: currentUser.email.toLowerCase(),
      assigned_sales_name: clampStr(currentUser.display_name, 120),
      cover_image_url: cover,
      gallery_urls: [cover, IMG_FACADE],
      created_by_email: currentUser.email.toLowerCase(),
      created_at: serverTimestamp(),
      updated_at: serverTimestamp(),
    });

    // Atomically write PII-isolated owner contact vault
    batch.set(doc(db, 'units', unitId, 'private', 'contact'), {
      owner_name: clampStr(payload.owner_name, 140),
      owner_phone: clampStr(payload.owner_phone, 40),
      private_admin_notes: 'تمت إضافة الوحدة عبر نموذج تسجيل الوحدات — رقم المالك محمي للأدمن فقط.',
      updated_at: serverTimestamp(),
    });

    await batch.commit();
    return { doc_id: unitId, code, district: payload.district, finishing: payload.finishing };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `units/${unitId}`);
  }
}

export async function updateUnitInFirestore(
  unitDocId: string,
  payload: { status?: UnitStatus; is_featured?: boolean }
): Promise<void> {
  const path = `units/${unitDocId}`;
  try {
    const updatePayload: Record<string, unknown> = { updated_at: serverTimestamp() };
    if (payload.status) updatePayload.status = payload.status;
    if (payload.is_featured !== undefined) updatePayload.is_featured = payload.is_featured;
    await updateDoc(doc(db, 'units', unitDocId), updatePayload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

// ---------------------------------------------------------------------------
// Phone Unlock Requests & Atomic Unit Unlock Grants
// ---------------------------------------------------------------------------
export interface PhoneRequestWithDocId extends PhoneAccessRequest {
  doc_id: string;
  unit_id: string;
  requested_by_email: string;
  requested_by_email_key: string;
}

export async function fetchPhoneRequestsForUser(
  effectiveUser: DemoUserProfile,
  realUser: DemoUserProfile
): Promise<{ results: PhoneRequestWithDocId[]; pending_count: number }> {
  const effectiveIsAdmin = effectiveUser.role === 'CEO' || effectiveUser.role === 'ADMIN';
  const realIsAdmin = realUser.role === 'CEO' || realUser.role === 'ADMIN';
  const email = effectiveUser.email.toLowerCase();

  try {
    const q = effectiveIsAdmin && realIsAdmin
      ? query(collection(db, 'phone_requests'), limit(150))
      : query(
          collection(db, 'phone_requests'),
          where('requested_by_email', '==', realIsAdmin ? email : realUser.email.toLowerCase()),
          limit(100)
        );

    const snap = await getDocs(q);
    const results: PhoneRequestWithDocId[] = snap.docs.map((d, idx) => {
      const data = d.data();
      return {
        doc_id: d.id,
        id: typeof data.numeric_id === 'number' ? data.numeric_id : idx + 1,
        request_code: clampStr(data.request_code, 40),
        requested_by_id: clampStr(data.requested_by_email_key, 128),
        requested_by_email: clampStr(data.requested_by_email, 160),
        requested_by_email_key: clampStr(data.requested_by_email_key, 128),
        requested_by_name: clampStr(data.requested_by_name, 120),
        target_type: data.target_type === 'LEAD' ? 'LEAD' : 'UNIT',
        unit_id: clampStr(data.unit_id, 128),
        target_ref: clampStr(data.target_ref, 40),
        target_label: clampStr(data.target_label, 200),
        reason: clampStr(data.reason, 600),
        status: (data.status as 'PENDING' | 'APPROVED' | 'REJECTED') || 'PENDING',
        decided_by_name: typeof data.decided_by_name === 'string' ? data.decided_by_name : null,
        created_at: toIsoString(data.created_at),
        decided_at: data.decided_at ? toIsoString(data.decided_at) : null,
      };
    });

    results.sort((a, b) => b.created_at.localeCompare(a.created_at));
    const pending_count = results.filter((r) => r.status === 'PENDING').length;
    return { results, pending_count };
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'phone_requests');
  }
}

export async function createUnitPhoneRequestInFirestore(params: {
  unitDocId: string;
  unitCode: string;
  unitLabel: string;
  reason: string;
  currentUser: DemoUserProfile;
  firebaseUid: string;
}): Promise<void> {
  const reqId = sanitizeId(`req_${Date.now()}_${Math.floor(Math.random() * 1000)}`);
  const reqCode = `PR-${new Date().getFullYear()}-${Math.floor(100 + Math.random() * 900)}`;
  const email = params.currentUser.email.toLowerCase();
  const emailKey = emailToKey(email);

  try {
    await setDoc(doc(db, 'phone_requests', reqId), {
      numeric_id: Date.now() % 10000000,
      request_code: reqCode,
      requested_by_uid: params.firebaseUid,
      requested_by_email: email,
      requested_by_email_key: emailKey,
      requested_by_name: clampStr(params.currentUser.display_name, 120),
      target_type: 'UNIT',
      unit_id: params.unitDocId,
      target_ref: clampStr(params.unitCode, 40),
      target_label: clampStr(params.unitLabel, 200),
      reason: clampStr(params.reason, 600),
      status: 'PENDING',
      decided_by_name: null,
      created_at: serverTimestamp(),
      decided_at: null,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `phone_requests/${reqId}`);
  }
}

export async function decidePhoneRequestInFirestore(
  request: PhoneRequestWithDocId,
  decision: 'APPROVED' | 'REJECTED',
  decidedBy: DemoUserProfile
): Promise<void> {
  const reqPath = `phone_requests/${request.doc_id}`;
  try {
    if (decision === 'APPROVED') {
      const unlockId = `${request.unit_id}__${request.requested_by_email_key}`;
      const batch = writeBatch(db);
      batch.set(doc(db, 'unit_unlocks', unlockId), {
        unit_id: request.unit_id,
        sales_email: request.requested_by_email.toLowerCase(),
        sales_email_key: request.requested_by_email_key,
        approved_by_name: clampStr(decidedBy.display_name, 120),
        approved_at: serverTimestamp(),
      });
      batch.update(doc(db, 'phone_requests', request.doc_id), {
        status: 'APPROVED',
        decided_by_name: clampStr(decidedBy.display_name, 120),
        decided_at: serverTimestamp(),
      });
      await batch.commit();
    } else {
      await updateDoc(doc(db, 'phone_requests', request.doc_id), {
        status: 'REJECTED',
        decided_by_name: clampStr(decidedBy.display_name, 120),
        decided_at: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, reqPath);
  }
}

// ---------------------------------------------------------------------------
// Distributed Leads & Clients (Direct Phone Visibility for Assigned Sales!)
// ---------------------------------------------------------------------------
export interface LeadWithDocId extends Lead {
  doc_id: string;
  assigned_sales_email: string;
}

export async function fetchLeadsForUser(
  effectiveUser: DemoUserProfile,
  realUser: DemoUserProfile
): Promise<LeadWithDocId[]> {
  const effectiveIsManager =
    effectiveUser.role === 'CEO' ||
    effectiveUser.role === 'ADMIN' ||
    effectiveUser.org_role === 'SALES_MANAGER';
  const realIsManager =
    realUser.role === 'CEO' ||
    realUser.role === 'ADMIN' ||
    realUser.org_role === 'SALES_MANAGER';
  const effectiveIsLeader = effectiveUser.org_role === 'TEAM_LEADER' && effectiveUser.team_id;
  const email = effectiveUser.email.toLowerCase();

  try {
    const q =
      effectiveIsManager && realIsManager
        ? query(collection(db, 'leads'), limit(250))
        : effectiveIsLeader && (realIsManager || realUser.id === effectiveUser.id)
          ? query(
              collection(db, 'leads'),
              where('team_id', '==', effectiveUser.team_id),
              limit(200)
            )
          : query(
              collection(db, 'leads'),
              where('assigned_sales_email', '==', realIsManager ? email : realUser.email.toLowerCase()),
              limit(150)
            );

    const snap = await getDocs(q);
    const results: LeadWithDocId[] = snap.docs.map((d, idx) => {
      const data = d.data();
      const assignedEmail = clampStr(data.assigned_sales_email, 160).toLowerCase();
      return {
        doc_id: d.id,
        id: typeof data.numeric_id === 'number' ? data.numeric_id : idx + 1,
        ref_code: clampStr(data.ref_code, 40),
        client_name: clampStr(data.client_name, 140),
        client_phone: clampStr(data.client_phone, 40),
        phone_unlocked: true,
        phone_request_status: 'APPROVED',
        interest_district: clampStr(data.interest_district, 120),
        budget_egp: Number(data.budget_egp) || 0,
        status: (data.status as LeadStatus) || 'جديد',
        assigned_sales_id: emailToKey(assignedEmail),
        assigned_sales_email: assignedEmail,
        assigned_sales_name: clampStr(data.assigned_sales_name, 120),
        notes: clampStr(data.notes, 1500),
        created_at: toIsoString(data.created_at),
        is_hot: Boolean(data.is_hot),
        is_near: Boolean(data.is_near),
        next_followup_at: typeof data.next_followup_at === 'string' ? data.next_followup_at : null,
        next_followup_type:
          typeof data.next_followup_type === 'string' ? data.next_followup_type : null,
        unit_summary: typeof data.unit_summary === 'string' ? data.unit_summary : undefined,
        feedback_history: Array.isArray(data.feedback_history)
          ? (data.feedback_history as LeadFeedbackEntry[])
          : [],
        team_id: (data.team_id as TeamId) || 'independent',
        assigned_by_name:
          typeof data.assigned_by_name === 'string' ? data.assigned_by_name : undefined,
        lead_date: typeof data.lead_date === 'string' ? data.lead_date : undefined,
        source_sheet:
          data.source_sheet === 'farah' || data.source_sheet === 'abdo' ? data.source_sheet : 'crm',
      };
    });

    results.sort((a, b) => b.created_at.localeCompare(a.created_at));
    return results;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'leads');
  }
}

export function subscribeLeadsForUser(
  effectiveUser: DemoUserProfile,
  realUser: DemoUserProfile,
  onChange: (leads: LeadWithDocId[]) => void
): Unsubscribe {
  const effectiveIsManager =
    effectiveUser.role === 'CEO' ||
    effectiveUser.role === 'ADMIN' ||
    effectiveUser.org_role === 'SALES_MANAGER';
  const realIsManager =
    realUser.role === 'CEO' ||
    realUser.role === 'ADMIN' ||
    realUser.org_role === 'SALES_MANAGER';
  const effectiveIsLeader = effectiveUser.org_role === 'TEAM_LEADER' && effectiveUser.team_id;
  const email = effectiveUser.email.toLowerCase();

  const q =
    effectiveIsManager && realIsManager
      ? query(collection(db, 'leads'), limit(250))
      : effectiveIsLeader && (realIsManager || realUser.id === effectiveUser.id)
        ? query(
            collection(db, 'leads'),
            where('team_id', '==', effectiveUser.team_id),
            limit(200)
          )
        : query(
            collection(db, 'leads'),
            where('assigned_sales_email', '==', realIsManager ? email : realUser.email.toLowerCase()),
            limit(150)
          );

  return onSnapshot(
    q,
    (snap) => {
      const results: LeadWithDocId[] = snap.docs.map((d, idx) => {
        const data = d.data();
        const assignedEmail = clampStr(data.assigned_sales_email, 160).toLowerCase();
        return {
          doc_id: d.id,
          id: typeof data.numeric_id === 'number' ? data.numeric_id : idx + 1,
          ref_code: clampStr(data.ref_code, 40),
          client_name: clampStr(data.client_name, 140),
          client_phone: clampStr(data.client_phone, 40),
          phone_unlocked: true,
          phone_request_status: 'APPROVED',
          interest_district: clampStr(data.interest_district, 120),
          budget_egp: Number(data.budget_egp) || 0,
          status: (data.status as LeadStatus) || 'جديد',
          assigned_sales_id: emailToKey(assignedEmail),
          assigned_sales_email: assignedEmail,
          assigned_sales_name: clampStr(data.assigned_sales_name, 120),
          notes: clampStr(data.notes, 1500),
          created_at: toIsoString(data.created_at),
          is_hot: Boolean(data.is_hot),
          is_near: Boolean(data.is_near),
          next_followup_at: typeof data.next_followup_at === 'string' ? data.next_followup_at : null,
          next_followup_type:
            typeof data.next_followup_type === 'string' ? data.next_followup_type : null,
          unit_summary: typeof data.unit_summary === 'string' ? data.unit_summary : undefined,
          feedback_history: Array.isArray(data.feedback_history)
            ? (data.feedback_history as LeadFeedbackEntry[])
            : [],
          team_id: (data.team_id as TeamId) || 'independent',
          assigned_by_name:
            typeof data.assigned_by_name === 'string' ? data.assigned_by_name : undefined,
          lead_date: typeof data.lead_date === 'string' ? data.lead_date : undefined,
          source_sheet:
            data.source_sheet === 'farah' || data.source_sheet === 'abdo' ? data.source_sheet : 'crm',
        };
      });
      results.sort((a, b) => b.created_at.localeCompare(a.created_at));
      onChange(results);
    },
    (error) => {
      console.warn('subscribeLeadsForUser listener warning:', error);
    }
  );
}

export async function createLeadInFirestore(
  payload: BuyerRequestPayload & {
    assigned_sales_email?: string;
    assigned_sales_name?: string;
    team_id?: TeamId;
  },
  currentUser: DemoUserProfile
): Promise<{ doc_id: string; ref_code: string; client_name: string }> {
  const leadId = sanitizeId(`lead_${Date.now()}_${Math.floor(Math.random() * 1000)}`);
  const refCode = `#${Math.floor(1000 + Math.random() * 8999)}`;
  const canAssign =
    currentUser.role === 'CEO' ||
    currentUser.role === 'ADMIN' ||
    currentUser.org_role === 'SALES_MANAGER' ||
    currentUser.org_role === 'TEAM_LEADER' ||
    Boolean(currentUser.can_add_sales_leads);
  const assignedEmail =
    canAssign && payload.assigned_sales_email
      ? payload.assigned_sales_email.trim().toLowerCase()
      : currentUser.email.toLowerCase();
  const assignedName =
    canAssign && payload.assigned_sales_name
      ? payload.assigned_sales_name.trim()
      : currentUser.display_name;
  const resolvedTeam: TeamId =
    payload.team_id || currentUser.team_id || 'independent';
  const budgetM =
    payload.budget_egp >= 1_000_000
      ? `${Number((payload.budget_egp / 1_000_000).toFixed(1))} مليون`
      : `${payload.budget_egp}`;

  try {
    await setDoc(doc(db, 'leads', leadId), {
      numeric_id: Date.now() % 10000000,
      ref_code: refCode,
      client_name: clampStr(payload.client_name, 140),
      client_phone: clampStr(payload.client_phone, 40),
      interest_district: clampStr(payload.interest_district, 120),
      budget_egp: clampNum(payload.budget_egp, 0, 1000000000, 0),
      status: 'جديد',
      assigned_sales_email: assignedEmail,
      assigned_sales_name: clampStr(assignedName, 120),
      notes: clampStr(payload.notes, 1500),
      is_hot: false,
      is_near: false,
      next_followup_at: null,
      next_followup_type: null,
      unit_summary: clampStr(`طلب شراء • ${payload.interest_district} • ${budgetM}`, 240),
      feedback_history: [],
      team_id: resolvedTeam,
      assigned_by_name: clampStr(currentUser.display_name, 120),
      lead_date: new Date().toISOString().slice(0, 10),
      source_sheet: 'crm',
      created_at: serverTimestamp(),
      updated_at: serverTimestamp(),
    });
    return { doc_id: leadId, ref_code: refCode, client_name: payload.client_name };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `leads/${leadId}`);
  }
}

export async function updateLeadStatusInFirestore(
  leadDocId: string,
  status: LeadStatus
): Promise<void> {
  const path = `leads/${leadDocId}`;
  try {
    await updateDoc(doc(db, 'leads', leadDocId), {
      status,
      updated_at: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateLeadFollowUpInFirestore(
  leadDocId: string,
  patch: {
    status?: LeadStatus;
    notes?: string;
    is_hot?: boolean;
    is_near?: boolean;
    next_followup_at?: string | null;
    next_followup_type?: string | null;
    feedback_history?: LeadFeedbackEntry[];
    assigned_sales_email?: string;
    assigned_sales_name?: string;
    team_id?: TeamId;
    assigned_by_name?: string;
  }
): Promise<void> {
  const path = `leads/${leadDocId}`;
  try {
    const cleanPatch: Record<string, unknown> = { updated_at: serverTimestamp() };
    if (patch.status !== undefined) cleanPatch.status = patch.status;
    if (patch.notes !== undefined) cleanPatch.notes = clampStr(patch.notes, 1500);
    if (patch.is_hot !== undefined) cleanPatch.is_hot = Boolean(patch.is_hot);
    if (patch.is_near !== undefined) cleanPatch.is_near = Boolean(patch.is_near);
    if (patch.next_followup_at !== undefined) cleanPatch.next_followup_at = patch.next_followup_at;
    if (patch.next_followup_type !== undefined) cleanPatch.next_followup_type = patch.next_followup_type;
    if (patch.feedback_history !== undefined) {
      cleanPatch.feedback_history = patch.feedback_history.slice(0, 25);
    }
    if (patch.assigned_sales_email !== undefined) {
      cleanPatch.assigned_sales_email = patch.assigned_sales_email.toLowerCase();
    }
    if (patch.assigned_sales_name !== undefined) {
      cleanPatch.assigned_sales_name = clampStr(patch.assigned_sales_name, 120);
    }
    if (patch.team_id !== undefined) cleanPatch.team_id = patch.team_id;
    if (patch.assigned_by_name !== undefined) {
      cleanPatch.assigned_by_name = clampStr(patch.assigned_by_name, 120);
    }
    await updateDoc(doc(db, 'leads', leadDocId), cleanPatch);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

// ---------------------------------------------------------------------------
// Master Mother Database (Sales Allocations + Forms + Real Sheet Importer)
// ---------------------------------------------------------------------------
export async function fetchMasterDatabaseFromFirestore(
  effectiveUser: DemoUserProfile
): Promise<MasterDatabasePayload> {
  try {
    const snap = await getDocs(
      query(collection(db, 'sales_allocations'), where('is_active_range', '==', true), limit(100))
    );
    let allocations: SalesRangeAllocation[] = snap.docs.map((d) => {
      const data = d.data();
      const assignedEmail = typeof data.assigned_email === 'string' ? data.assigned_email : '';
      return {
        id: d.id,
        sales_name: clampStr(data.sales_name, 120),
        report_label: clampStr(data.report_label, 120),
        range_start: Number(data.range_start) || 1,
        range_end: Number(data.range_end) || 50,
        used_slots: Number(data.used_slots) || 0,
        connection_status:
          data.connection_status === 'Connected' ? 'Connected' : 'Not Connected',
        responder_form_url: clampStr(data.responder_form_url, 500, DEFAULT_RESPONDER_FORM_URL),
        demo_user_id: assignedEmail ? emailToKey(assignedEmail) : undefined,
      };
    });

    allocations.sort((a, b) => a.range_start - b.range_start);

    if (effectiveUser.role === 'SALES') {
      const own = allocations.filter(
        (a) =>
          a.demo_user_id === effectiveUser.id ||
          a.sales_name.toLowerCase() === effectiveUser.sales_alias.toLowerCase()
      );
      if (own.length > 0) allocations = own;
    }

    return {
      allocations,
      prefix_legend: TOP_DEAL_PREFIX_LEGEND,
      code_matrix: TOP_DEAL_CODE_MATRIX,
      default_responder_form_url: DEFAULT_RESPONDER_FORM_URL,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'sales_allocations');
  }
}

export async function updateAllocationInFirestore(
  allocId: string,
  payload: { connection_status?: 'Connected' | 'Not Connected'; responder_form_url?: string }
): Promise<void> {
  const path = `sales_allocations/${allocId}`;
  try {
    const patch: Record<string, unknown> = { updated_at: serverTimestamp() };
    if (payload.connection_status) patch.connection_status = payload.connection_status;
    if (payload.responder_form_url) patch.responder_form_url = clampStr(payload.responder_form_url, 500);
    await updateDoc(doc(db, 'sales_allocations', allocId), patch);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function importMasterMotherDatabaseToFirestore(
  params: {
    allocations: Array<SalesRangeAllocation & { assigned_email?: string }>;
    units: SeedUnitItem[];
    sheetUrl: string;
  },
  currentUser: DemoUserProfile
): Promise<{ allocationsSaved: number; unitsSaved: number }> {
  try {
    let allocationsSaved = 0;
    let unitsSaved = 0;

    // Commit allocations in chunks of 100
    const CHUNK = 80;
    for (let i = 0; i < params.allocations.length; i += CHUNK) {
      const slice = params.allocations.slice(i, i + CHUNK);
      const batch = writeBatch(db);
      for (const alloc of slice) {
        const docId = sanitizeId(alloc.id);
        const data: Record<string, unknown> = {
          sales_name: clampStr(alloc.sales_name, 120),
          report_label: clampStr(alloc.report_label, 120),
          range_start: clampNum(alloc.range_start, 1, 100000, 1),
          range_end: clampNum(alloc.range_end, alloc.range_start, 100000, alloc.range_start + 49),
          used_slots: clampNum(alloc.used_slots, 0, 10000, 0),
          connection_status:
            alloc.connection_status === 'Connected' ? 'Connected' : 'Not Connected',
          responder_form_url: clampStr(alloc.responder_form_url, 500, DEFAULT_RESPONDER_FORM_URL),
          is_active_range: true,
          updated_at: serverTimestamp(),
        };
        if (alloc.assigned_email) data.assigned_email = alloc.assigned_email.toLowerCase();
        batch.set(doc(db, 'sales_allocations', docId), data);
        allocationsSaved++;
      }
      await batch.commit();
    }

    // Commit units + isolated private/contact vaults in chunks of 40 (80 writes per batch)
    const UNIT_CHUNK = 40;
    for (let i = 0; i < params.units.length; i += UNIT_CHUNK) {
      const slice = params.units.slice(i, i + UNIT_CHUNK);
      const batch = writeBatch(db);
      for (const u of slice) {
        const unitId = sanitizeId(u.doc_id);
        batch.set(doc(db, 'units', unitId), {
          numeric_id: clampNum(u.id, 1, 99999999, i + 1),
          code: clampStr(u.code, 40),
          title: clampStr(u.title, 220),
          unit_type: clampStr(u.unit_type, 80, 'شقة سكنية'),
          location_category: u.location_category,
          orientation: u.orientation,
          district: clampStr(u.district, 120, 'مدينة الشروق'),
          finishing: u.finishing,
          is_featured: Boolean(u.is_featured),
          is_public_catalog: true,
          status: u.status,
          price_rating: clampStr(u.price_rating, 60, 'سعر عادي (في المتوسط)'),
          area_sqm: clampNum(u.area_sqm, 10, 50000, 150),
          floor: clampStr(u.floor, 80, 'الأول'),
          rooms: clampNum(u.rooms, 0, 50, 3),
          bathrooms: clampNum(u.bathrooms, 0, 30, 2),
          price_egp: clampNum(u.price_egp, 0, 1000000000, 0),
          down_payment_egp: clampNum(u.down_payment_egp, 0, 1000000000, 0),
          installment_years: clampNum(u.installment_years, 0, 30, 0),
          utilities: {
            water: Boolean(u.utilities.water),
            water_meter_type: clampStr(u.utilities.water_meter_type || 'عداد عمومي', 40),
            electricity: Boolean(u.utilities.electricity),
            gas: Boolean(u.utilities.gas),
            elevator: Boolean(u.utilities.elevator),
            garage: Boolean(u.utilities.garage),
          },
          public_notes: clampStr(u.public_notes, 1500),
          assigned_sales_email: clampStr(
            u.assigned_sales_email || currentUser.email,
            160
          ).toLowerCase(),
          assigned_sales_name: clampStr(u.assigned_sales_name || currentUser.display_name, 120),
          cover_image_url: clampStr(u.cover_image_url, 500, IMG_LIVING),
          gallery_urls: u.gallery_urls.slice(0, 10),
          created_by_email: currentUser.email.toLowerCase(),
          created_at: serverTimestamp(),
          updated_at: serverTimestamp(),
        });

        batch.set(doc(db, 'units', unitId, 'private', 'contact'), {
          owner_name: clampStr(u.owner_name, 140),
          owner_phone: clampStr(u.owner_phone, 40),
          private_admin_notes: clampStr(u.private_admin_notes, 1500),
          updated_at: serverTimestamp(),
        });
        unitsSaved++;
      }
      await batch.commit();
    }

    await saveSheetUrlMeta({ master_mother_sheet_url: params.sheetUrl });
    return { allocationsSaved, unitsSaved };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'master_mother_import');
  }
}

// ---------------------------------------------------------------------------
// Sales Forms
// ---------------------------------------------------------------------------
export async function fetchSalesFormsForUser(
  effectiveUser: DemoUserProfile,
  realUser: DemoUserProfile
): Promise<SalesFormItem[]> {
  const effectiveIsAdmin = effectiveUser.role === 'CEO' || effectiveUser.role === 'ADMIN';
  const realIsAdmin = realUser.role === 'CEO' || realUser.role === 'ADMIN';
  const email = effectiveUser.email.toLowerCase();

  try {
    const q =
      effectiveIsAdmin && realIsAdmin
        ? query(collection(db, 'sales_forms'), limit(100))
        : query(
            collection(db, 'sales_forms'),
            where('assigned_user_email', 'in', ['ALL', realIsAdmin ? email : realUser.email.toLowerCase()]),
            limit(50)
          );

    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      const assignedEmail = clampStr(data.assigned_user_email, 160);
      return {
        id: d.id,
        title: clampStr(data.title, 180),
        description: clampStr(data.description, 500),
        mode: data.mode || 'GOOGLE_FORM',
        form_url: typeof data.form_url === 'string' ? data.form_url : null,
        assigned_user_id: assignedEmail === 'ALL' ? 'ALL' : emailToKey(assignedEmail),
        assigned_user_name: clampStr(data.assigned_user_name, 120),
        created_by_name: clampStr(data.created_by_name, 120),
        created_at: toIsoString(data.created_at),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'sales_forms');
  }
}

export async function createSalesFormInFirestore(
  payload: CreateSalesFormPayload,
  teamUsers: DemoUserProfile[],
  currentUser: DemoUserProfile
): Promise<{ title: string }> {
  const formId = sanitizeId(`form_${Date.now()}_${Math.floor(Math.random() * 1000)}`);
  const targetUser =
    payload.assigned_user_id === 'ALL'
      ? null
      : teamUsers.find((u) => u.id === payload.assigned_user_id);

  const assignedEmail = targetUser ? targetUser.email.toLowerCase() : 'ALL';
  const assignedName = targetUser ? targetUser.display_name : 'جميع فريق المبيعات';

  try {
    await setDoc(doc(db, 'sales_forms', formId), {
      title: clampStr(payload.title, 180),
      description: clampStr(payload.description, 500),
      mode: payload.mode,
      form_url: payload.mode === 'GOOGLE_FORM' ? clampStr(payload.form_url || '', 500) : null,
      assigned_user_email: assignedEmail,
      assigned_user_name: clampStr(assignedName, 120),
      created_by_name: clampStr(currentUser.display_name, 120),
      created_at: serverTimestamp(),
      updated_at: serverTimestamp(),
    });
    return { title: payload.title };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `sales_forms/${formId}`);
  }
}

export async function deleteSalesFormInFirestore(formId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'sales_forms', formId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `sales_forms/${formId}`);
  }
}

// ---------------------------------------------------------------------------
// Team Members & Per-Person Page Permissions
// ---------------------------------------------------------------------------
export async function fetchTeamMembersFromFirestore(): Promise<DemoUserProfile[]> {
  try {
    const snap = await getDocs(
      query(
        collection(db, 'team_members'),
        where('role', 'in', ['CEO', 'ADMIN', 'SALES', 'VIEWER']),
        limit(100)
      )
    );
    const list: DemoUserProfile[] = snap.docs.map((d) => {
      const data = d.data();
      const email = clampStr(data.email, 160).toLowerCase();
      const role = (data.role as UserRole) || 'SALES';
      const orgRole: OrgRole =
        (data.org_role as OrgRole) ||
        (role === 'CEO' || role === 'ADMIN' ? 'SALES_MANAGER' : 'SALES_REP');
      return {
        id: d.id,
        username: email.split('@')[0] || d.id,
        email,
        display_name: clampStr(data.display_name, 120),
        role,
        sales_alias: clampStr(data.sales_alias, 80),
        title_ar: clampStr(data.title_ar, 140),
        allowed_pages: sanitizePages(
          Array.isArray(data.allowed_pages) ? (data.allowed_pages as PageKey[]) : ROLE_DEFAULT_PAGES[role],
          role,
          orgRole
        ),
        is_active: Boolean(data.is_active),
        team_id: (data.team_id as TeamId) || 'independent',
        org_role: orgRole,
        range_start: typeof data.range_start === 'number' ? data.range_start : undefined,
        range_end: typeof data.range_end === 'number' ? data.range_end : undefined,
        responder_form_url:
          typeof data.responder_form_url === 'string' ? data.responder_form_url : undefined,
        can_add_sales_leads:
          typeof data.can_add_sales_leads === 'boolean'
            ? data.can_add_sales_leads
            : role === 'CEO' || role === 'ADMIN' || orgRole !== 'SALES_REP',
        allowed_report_emails: Array.isArray(data.allowed_report_emails)
          ? data.allowed_report_emails.filter((v): v is string => typeof v === 'string').slice(0, 30)
          : role === 'CEO' || role === 'ADMIN' || orgRole === 'SALES_MANAGER'
            ? ['ALL']
            : undefined,
      };
    });

    const roleOrder: Record<UserRole, number> = { CEO: 0, ADMIN: 1, SALES: 2, VIEWER: 3 };
    list.sort((a, b) => roleOrder[a.role] - roleOrder[b.role] || a.display_name.localeCompare(b.display_name));
    return list;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'team_members');
  }
}

export async function createTeamMemberInFirestore(
  payload: CreateTeamUserPayload
): Promise<DemoUserProfile> {
  const email = payload.email.trim().toLowerCase();
  const memberKey = emailToKey(email);
  const teamId: TeamId = payload.team_id || 'independent';
  const orgRole: OrgRole =
    payload.org_role ||
    (payload.role === 'CEO' || payload.role === 'ADMIN' ? 'SALES_MANAGER' : 'SALES_REP');
  const pages = sanitizePages(payload.allowed_pages, payload.role, orgRole);

  const defaultTitle =
    payload.role === 'VIEWER'
      ? 'مشاهد وحدات (عميل / ضيف)'
      : payload.role === 'ADMIN'
        ? 'مدير عمليات'
        : payload.role === 'CEO'
          ? 'المدير التنفيذي'
          : 'استشاري مبيعات';

  const docData: Record<string, unknown> = {
    email,
    display_name: clampStr(payload.display_name, 120),
    role: payload.role,
    sales_alias: clampStr(payload.display_name, 80),
    title_ar: clampStr(payload.title_ar || defaultTitle, 140),
    team_id: teamId,
    org_role: orgRole,
    allowed_pages: pages,
    is_active: true,
    created_at: serverTimestamp(),
    updated_at: serverTimestamp(),
  };
  if (payload.range_start !== undefined) docData.range_start = payload.range_start;
  if (payload.range_end !== undefined) docData.range_end = payload.range_end;
  if (payload.responder_form_url) {
    docData.responder_form_url = clampStr(payload.responder_form_url, 500);
  }
  if (payload.can_add_sales_leads !== undefined) {
    docData.can_add_sales_leads = Boolean(payload.can_add_sales_leads);
  }
  if (Array.isArray(payload.allowed_report_emails) && payload.allowed_report_emails.length > 0) {
    docData.allowed_report_emails = payload.allowed_report_emails.slice(0, 30);
  }

  try {
    await setDoc(doc(db, 'team_members', memberKey), docData);
    return {
      id: memberKey,
      username: email.split('@')[0] || memberKey,
      email,
      display_name: clampStr(payload.display_name, 120),
      role: payload.role,
      sales_alias: clampStr(payload.display_name, 80),
      title_ar: clampStr(payload.title_ar || defaultTitle, 140),
      team_id: teamId,
      org_role: orgRole,
      allowed_pages: pages,
      is_active: true,
      range_start: payload.range_start,
      range_end: payload.range_end,
      responder_form_url: payload.responder_form_url,
      can_add_sales_leads: payload.can_add_sales_leads,
      allowed_report_emails: payload.allowed_report_emails,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `team_members/${memberKey}`);
  }
}

export async function updateTeamMemberInFirestore(
  memberId: string,
  payload: {
    role?: UserRole;
    allowed_pages?: PageKey[];
    is_active?: boolean;
    team_id?: TeamId;
    org_role?: OrgRole;
    can_add_sales_leads?: boolean;
    allowed_report_emails?: string[];
  }
): Promise<void> {
  const path = `team_members/${memberId}`;
  try {
    const patch: Record<string, unknown> = { updated_at: serverTimestamp() };
    if (payload.role) patch.role = payload.role;
    if (payload.allowed_pages) {
      patch.allowed_pages = sanitizePages(
        payload.allowed_pages,
        payload.role || 'SALES',
        payload.org_role
      );
    }
    if (payload.is_active !== undefined) patch.is_active = payload.is_active;
    if (payload.team_id) patch.team_id = payload.team_id;
    if (payload.org_role) patch.org_role = payload.org_role;
    if (payload.can_add_sales_leads !== undefined) {
      patch.can_add_sales_leads = Boolean(payload.can_add_sales_leads);
    }
    if (payload.allowed_report_emails !== undefined) {
      patch.allowed_report_emails = payload.allowed_report_emails
        .map((v) => clampStr(v, 160).toLowerCase())
        .filter(Boolean)
        .map((v) => (v === 'all' ? 'ALL' : v))
        .slice(0, 30);
    }
    await updateDoc(doc(db, 'team_members', memberId), patch);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

// ---------------------------------------------------------------------------
// Monthly Master Data Center Dashboard (Fallback & Editable Firestore Storage)
// ---------------------------------------------------------------------------
function buildSummaryFromRows(
  month: number,
  year: number,
  leadsPerSales: LeadsPerSalesRow[],
  sqcReport: SqcReportRow[],
  counts: {
    pending_phone_requests: number;
    total_units: number;
    available_units: number;
    featured_units: number;
    total_leads: number;
  }
): DashboardSummary {
  const leadsTotals = leadsPerSales.reduce(
    (acc, r) => ({
      distributor_first_transfer: acc.distributor_first_transfer + (r.distributor_first_transfer || 0),
      distributor_transferred_to:
        acc.distributor_transferred_to + (r.distributor_transferred_to ?? 0),
      distributor_holding_now: acc.distributor_holding_now + (r.distributor_holding_now || 0),
      mother_base_clients: acc.mother_base_clients + (r.mother_base_clients || 0),
      mother_base_interested: acc.mother_base_interested + (r.mother_base_interested || 0),
      previews_visits: acc.previews_visits + (r.previews_visits || 0),
    }),
    {
      distributor_first_transfer: 0,
      distributor_transferred_to: 0,
      distributor_holding_now: 0,
      mother_base_clients: 0,
      mother_base_interested: 0,
      previews_visits: 0,
    }
  );

  const sqcTotals = sqcReport.reduce(
    (acc, r) => ({
      ads: acc.ads + (r.ads || 0),
      data: acc.data + (r.data ?? 0),
      clients: acc.clients + (r.clients ?? 0),
      visits: acc.visits + (r.visits ?? 0),
    }),
    { ads: 0, data: 0, clients: 0, visits: 0 }
  );

  return {
    month,
    year,
    available_years: [2025, 2026, 2027],
    distributor_leads: leadsTotals.distributor_holding_now,
    mother_base_clients: leadsTotals.mother_base_clients,
    previews: leadsTotals.previews_visits,
    sqc_ads: sqcTotals.ads,
    sqc_data: sqcTotals.data,
    sqc_clients: sqcTotals.clients,
    sqc_visits: sqcTotals.visits,
    pending_phone_requests: counts.pending_phone_requests,
    total_units: counts.total_units,
    available_units: counts.available_units,
    featured_units: counts.featured_units,
    total_leads: counts.total_leads,
    leads_per_sales: leadsPerSales,
    leads_totals: leadsTotals,
    sqc_report: sqcReport,
    sqc_totals: sqcTotals,
  };
}

export async function fetchMonthlyDashboardFromFirestore(
  month: number,
  year: number,
  counts: {
    pending_phone_requests: number;
    total_units: number;
    available_units: number;
    featured_units: number;
    total_leads: number;
  }
): Promise<DashboardSummary> {
  const paddedKey = `${year}_${String(month).padStart(2, '0')}`;
  const unpaddedKey = `${year}_${month}`;

  try {
    if (month === 0) {
      if (year < 2020) {
        const localAll = buildLocalPreviewDashboard(0, year, counts);
        return buildSummaryFromRows(0, year, localAll.leads_per_sales, localAll.sqc_report, counts);
      }

      // Constrain by year so the query strictly satisfies firestore.rules (resource.data.year >= 2020)
      const yearQuery = query(
        collection(db, 'monthly_dashboards'),
        where('year', '==', year)
      );
      const allSnap = await getDocs(yearQuery);
      const matchingDocs = allSnap.docs
        .map((d) => d.data())
        .filter((d) => Number(d.year) === year && Number(d.month) >= 1 && Number(d.month) <= 12);

      if (matchingDocs.length > 0) {
        const leadsMap = new Map<string, LeadsPerSalesRow>();
        const sqcMap = new Map<string, SqcReportRow>();
        for (const docData of matchingDocs) {
          for (const r of (docData.leads_per_sales as LeadsPerSalesRow[]) || []) {
            const existing = leadsMap.get(r.id);
            if (!existing) {
              leadsMap.set(r.id, { ...r });
            } else {
              existing.distributor_first_transfer += r.distributor_first_transfer;
              existing.distributor_transferred_to =
                existing.distributor_transferred_to === null &&
                r.distributor_transferred_to === null
                  ? null
                  : (existing.distributor_transferred_to ?? 0) +
                    (r.distributor_transferred_to ?? 0);
              existing.distributor_holding_now += r.distributor_holding_now;
              existing.mother_base_clients += r.mother_base_clients;
              existing.mother_base_interested += r.mother_base_interested;
              existing.previews_visits += r.previews_visits;
            }
          }
          for (const r of (docData.sqc_report as SqcReportRow[]) || []) {
            const existing = sqcMap.get(r.id);
            if (!existing) {
              sqcMap.set(r.id, { ...r });
            } else {
              existing.ads += r.ads;
              existing.data =
                existing.data === null && r.data === null
                  ? null
                  : (existing.data ?? 0) + (r.data ?? 0);
              existing.clients =
                existing.clients === null && r.clients === null
                  ? null
                  : (existing.clients ?? 0) + (r.clients ?? 0);
              existing.visits =
                existing.visits === null && r.visits === null
                  ? null
                  : (existing.visits ?? 0) + (r.visits ?? 0);
            }
          }
        }
        return buildSummaryFromRows(
          0,
          year,
          Array.from(leadsMap.values()),
          Array.from(sqcMap.values()),
          counts
        );
      }

      const localAll = buildLocalPreviewDashboard(0, year, counts);
      return buildSummaryFromRows(0, year, localAll.leads_per_sales, localAll.sqc_report, counts);
    }

    let snap = await getDoc(doc(db, 'monthly_dashboards', paddedKey));
    if (!snap.exists() && paddedKey !== unpaddedKey) {
      snap = await getDoc(doc(db, 'monthly_dashboards', unpaddedKey));
    }
    if (snap.exists()) {
      const data = snap.data();
      return buildSummaryFromRows(
        month,
        year,
        (data.leads_per_sales as LeadsPerSalesRow[]) || [],
        (data.sqc_report as SqcReportRow[]) || [],
        counts
      );
    }

    // Fallback cleanly: use exact seed if available, otherwise return clean zeroed rows for unsaved months
    const localMonth = buildLocalPreviewDashboard(month, year, counts);
    return buildSummaryFromRows(
      month,
      year,
      localMonth.leads_per_sales,
      localMonth.sqc_report,
      counts
    );
  } catch (error) {
    console.warn(`Monthly dashboard fallback for ${paddedKey}:`, error);
    const localFallback = buildLocalPreviewDashboard(month, year, counts);
    return buildSummaryFromRows(
      month,
      year,
      localFallback.leads_per_sales,
      localFallback.sqc_report,
      counts
    );
  }
}

export async function updateMonthlyDashboardSqcInFirestore(
  payload: {
    month: number;
    year: number;
    row_id: string;
    ads: number;
    data: number | null;
    clients: number | null;
    visits: number | null;
  },
  currentSummary: DashboardSummary
): Promise<DashboardSummary> {
  const periodKey = `${payload.year}_${String(payload.month).padStart(2, '0')}`;
  const updatedSqc = currentSummary.sqc_report.map((row) =>
    row.id === payload.row_id
      ? {
          ...row,
          ads: payload.ads,
          data: payload.data,
          clients: payload.clients,
          visits: payload.visits,
        }
      : row
  );

  try {
    const ref = doc(db, 'monthly_dashboards', periodKey);
    const snap = await getDoc(ref);
    if (snap.exists()) {
      await updateDoc(ref, {
        leads_per_sales: currentSummary.leads_per_sales,
        sqc_report: updatedSqc,
        updated_at: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        month: payload.month,
        year: payload.year,
        leads_per_sales: currentSummary.leads_per_sales,
        sqc_report: updatedSqc,
        updated_at: serverTimestamp(),
      });
    }

    return buildSummaryFromRows(
      payload.month,
      payload.year,
      currentSummary.leads_per_sales,
      updatedSqc,
      {
        pending_phone_requests: currentSummary.pending_phone_requests,
        total_units: currentSummary.total_units,
        available_units: currentSummary.available_units,
        featured_units: currentSummary.featured_units,
        total_leads: currentSummary.total_leads,
      }
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `monthly_dashboards/${periodKey}`);
  }
}

export async function saveSyncedMonthlyDashboardsToFirestore(
  items: Array<{
    month: number;
    year: number;
    leads_per_sales: LeadsPerSalesRow[];
    sqc_report: SqcReportRow[];
  }>
): Promise<number> {
  let savedCount = 0;
  for (const item of items) {
    if (item.month < 1 || item.month > 12 || item.year < 2020 || item.year > 2040) continue;
    const periodKey = `${item.year}_${String(item.month).padStart(2, '0')}`;
    const leadsSlice = item.leads_per_sales.slice(0, 60);
    const sqcSlice = item.sqc_report.slice(0, 60);
    try {
      const ref = doc(db, 'monthly_dashboards', periodKey);
      const snap = await getDoc(ref);
      if (snap.exists()) {
        await updateDoc(ref, {
          leads_per_sales: leadsSlice,
          sqc_report: sqcSlice,
          updated_at: serverTimestamp(),
        });
      } else {
        await setDoc(ref, {
          month: item.month,
          year: item.year,
          leads_per_sales: leadsSlice,
          sqc_report: sqcSlice,
          updated_at: serverTimestamp(),
        });
      }
      savedCount += 1;
    } catch (err) {
      console.warn(`Could not persist monthly_dashboards/${periodKey}:`, err);
    }
  }
  return savedCount;
}

// ---------------------------------------------------------------------------
// Sales Tasks & Leader-to-Leader / Leader-to-Sales Evaluations
// ---------------------------------------------------------------------------
export async function fetchSalesTasksForUser(
  effectiveUser: DemoUserProfile,
  realUser: DemoUserProfile
): Promise<SalesTaskItem[]> {
  const isManager =
    effectiveUser.role === 'CEO' ||
    effectiveUser.role === 'ADMIN' ||
    effectiveUser.org_role === 'SALES_MANAGER';
  const realIsManager =
    realUser.role === 'CEO' ||
    realUser.role === 'ADMIN' ||
    realUser.org_role === 'SALES_MANAGER';
  const isLeader = effectiveUser.org_role === 'TEAM_LEADER' && effectiveUser.team_id;

  try {
    const q =
      isManager && realIsManager
        ? query(collection(db, 'sales_tasks'), limit(200))
        : isLeader && (realIsManager || realUser.id === effectiveUser.id)
          ? query(
              collection(db, 'sales_tasks'),
              where('team_id', '==', effectiveUser.team_id),
              limit(150)
            )
          : query(
              collection(db, 'sales_tasks'),
              where('assigned_to_email', '==', (realIsManager ? effectiveUser.email : realUser.email).toLowerCase()),
              limit(100)
            );

    const snap = await getDocs(q);
    const list: SalesTaskItem[] = snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        title: clampStr(data.title, 180),
        description: clampStr(data.description, 1000),
        assigned_to_email: clampStr(data.assigned_to_email, 160).toLowerCase(),
        assigned_to_name: clampStr(data.assigned_to_name, 120),
        team_id: (data.team_id as TeamId) || 'independent',
        assigned_by_email: clampStr(data.assigned_by_email, 160).toLowerCase(),
        assigned_by_name: clampStr(data.assigned_by_name, 120),
        due_date: clampStr(data.due_date, 40),
        priority: (data.priority as TaskPriority) || 'MEDIUM',
        status: (data.status as TaskStatus) || 'PENDING',
        lead_ref: typeof data.lead_ref === 'string' ? data.lead_ref : null,
        created_at: toIsoString(data.created_at),
        updated_at: toIsoString(data.updated_at),
      };
    });
    list.sort((a, b) => b.created_at.localeCompare(a.created_at));
    return list;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'sales_tasks');
  }
}

export async function createSalesTaskInFirestore(
  payload: {
    title: string;
    description: string;
    assigned_to_email: string;
    assigned_to_name: string;
    team_id: TeamId;
    due_date: string;
    priority: TaskPriority;
    lead_ref?: string;
  },
  currentUser: DemoUserProfile
): Promise<SalesTaskItem> {
  const taskId = sanitizeId(`task_${Date.now()}_${Math.floor(Math.random() * 1000)}`);
  try {
    await setDoc(doc(db, 'sales_tasks', taskId), {
      title: clampStr(payload.title, 180),
      description: clampStr(payload.description, 1000),
      assigned_to_email: payload.assigned_to_email.trim().toLowerCase(),
      assigned_to_name: clampStr(payload.assigned_to_name, 120),
      team_id: payload.team_id,
      assigned_by_email: currentUser.email.toLowerCase(),
      assigned_by_name: clampStr(currentUser.display_name, 120),
      due_date: clampStr(payload.due_date, 40),
      priority: payload.priority,
      status: 'PENDING',
      lead_ref: payload.lead_ref ? clampStr(payload.lead_ref, 40) : null,
      created_at: serverTimestamp(),
      updated_at: serverTimestamp(),
    });
    return {
      id: taskId,
      title: payload.title,
      description: payload.description,
      assigned_to_email: payload.assigned_to_email.toLowerCase(),
      assigned_to_name: payload.assigned_to_name,
      team_id: payload.team_id,
      assigned_by_email: currentUser.email.toLowerCase(),
      assigned_by_name: currentUser.display_name,
      due_date: payload.due_date,
      priority: payload.priority,
      status: 'PENDING',
      lead_ref: payload.lead_ref || null,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `sales_tasks/${taskId}`);
  }
}

export async function updateSalesTaskStatusInFirestore(
  taskId: string,
  status: TaskStatus
): Promise<void> {
  try {
    await updateDoc(doc(db, 'sales_tasks', taskId), {
      status,
      updated_at: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `sales_tasks/${taskId}`);
  }
}

export async function fetchSalesEvaluationsForUser(
  effectiveUser: DemoUserProfile,
  realUser: DemoUserProfile
): Promise<SalesEvaluationItem[]> {
  const isManager =
    effectiveUser.role === 'CEO' ||
    effectiveUser.role === 'ADMIN' ||
    effectiveUser.org_role === 'SALES_MANAGER';
  const realIsManager =
    realUser.role === 'CEO' ||
    realUser.role === 'ADMIN' ||
    realUser.org_role === 'SALES_MANAGER';
  const isLeader = effectiveUser.org_role === 'TEAM_LEADER' && effectiveUser.team_id;

  try {
    const q =
      isManager && realIsManager
        ? query(collection(db, 'sales_evaluations'), limit(200))
        : isLeader && (realIsManager || realUser.id === effectiveUser.id)
          ? query(
              collection(db, 'sales_evaluations'),
              where('team_id', '==', effectiveUser.team_id),
              limit(150)
            )
          : query(
              collection(db, 'sales_evaluations'),
              where('target_email', '==', (realIsManager ? effectiveUser.email : realUser.email).toLowerCase()),
              limit(100)
            );

    const snap = await getDocs(q);
    const list: SalesEvaluationItem[] = snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        target_email: clampStr(data.target_email, 160).toLowerCase(),
        target_name: clampStr(data.target_name, 120),
        team_id: (data.team_id as TeamId) || 'independent',
        evaluator_email: clampStr(data.evaluator_email, 160).toLowerCase(),
        evaluator_name: clampStr(data.evaluator_name, 120),
        evaluator_role_label: clampStr(data.evaluator_role_label, 120),
        rating: clampNum(data.rating, 1, 5, 5),
        note: clampStr(data.note, 1500),
        eval_type: (data.eval_type as EvaluationType) || 'SALES_REVIEW',
        date_key: clampStr(data.date_key, 40),
        created_at: toIsoString(data.created_at),
      };
    });
    list.sort((a, b) => b.created_at.localeCompare(a.created_at));
    return list;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'sales_evaluations');
  }
}

export async function createSalesEvaluationInFirestore(
  payload: {
    target_email: string;
    target_name: string;
    team_id: TeamId;
    rating: number;
    note: string;
    eval_type: EvaluationType;
    date_key: string;
  },
  currentUser: DemoUserProfile
): Promise<SalesEvaluationItem> {
  const evalId = sanitizeId(`eval_${Date.now()}_${Math.floor(Math.random() * 1000)}`);
  const roleLabel =
    currentUser.role === 'CEO'
      ? 'المدير التنفيذي'
      : currentUser.org_role === 'SALES_MANAGER' || currentUser.role === 'ADMIN'
        ? 'مدير المبيعات'
        : 'تيم ليدر';
  try {
    await setDoc(doc(db, 'sales_evaluations', evalId), {
      target_email: payload.target_email.trim().toLowerCase(),
      target_name: clampStr(payload.target_name, 120),
      team_id: payload.team_id,
      evaluator_email: currentUser.email.toLowerCase(),
      evaluator_name: clampStr(currentUser.display_name, 120),
      evaluator_role_label: roleLabel,
      rating: clampNum(payload.rating, 1, 5, 5),
      note: clampStr(payload.note, 1500),
      eval_type: payload.eval_type,
      date_key: clampStr(payload.date_key, 40),
      created_at: serverTimestamp(),
    });
    return {
      id: evalId,
      target_email: payload.target_email.toLowerCase(),
      target_name: payload.target_name,
      team_id: payload.team_id,
      evaluator_email: currentUser.email.toLowerCase(),
      evaluator_name: currentUser.display_name,
      evaluator_role_label: roleLabel,
      rating: clampNum(payload.rating, 1, 5, 5),
      note: payload.note,
      eval_type: payload.eval_type,
      date_key: payload.date_key,
      created_at: new Date().toISOString(),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `sales_evaluations/${evalId}`);
  }
}

// ---------------------------------------------------------------------------
// Presentation & Viewing Bookings (حجز البرزنتيشن بتوقيت القاهرة)
// ---------------------------------------------------------------------------
export async function fetchPresentationBookingsFromFirestore(): Promise<PresentationBooking[]> {
  try {
    const snap = await getDocs(query(collection(db, 'presentation_bookings'), limit(200)));
    if (snap.empty) {
      return createSeedPresentationBookings();
    }
    const list: PresentationBooking[] = snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        booking_code: clampStr(data.booking_code, 40, 'PB-1000'),
        employee_email: clampStr(data.employee_email, 160).toLowerCase(),
        employee_name: clampStr(data.employee_name, 120),
        team_id: (data.team_id as TeamId) || 'independent',
        date_key: clampStr(data.date_key, 20),
        time_slot: clampStr(data.time_slot, 10),
        timezone: 'Africa/Cairo',
        unit_code: clampStr(data.unit_code, 40).toUpperCase(),
        client_name: typeof data.client_name === 'string' ? data.client_name.slice(0, 140) : '',
        notes: clampStr(data.notes, 1000),
        status: (data.status as PresentationBookingStatus) || 'CONFIRMED',
        created_at: toIsoString(data.created_at),
        updated_at: toIsoString(data.updated_at),
      };
    });
    list.sort((a, b) => `${b.date_key} ${b.time_slot}`.localeCompare(`${a.date_key} ${a.time_slot}`));
    return list;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'presentation_bookings');
  }
}

export async function createPresentationBookingInFirestore(
  payload: CreatePresentationBookingPayload,
  currentUser: DemoUserProfile
): Promise<PresentationBooking> {
  const bookingId = sanitizeId(`pb_${Date.now()}_${Math.floor(Math.random() * 1000)}`);
  const bookingCode = `PB-${String(Date.now()).slice(-4)}`;
  const cleanCode = clampStr(payload.unit_code, 40).toUpperCase();
  const cleanClient = clampStr(payload.client_name || '', 140);
  const cleanNotes = clampStr(payload.notes || '', 1000);
  const teamId: TeamId = currentUser.team_id || 'independent';

  try {
    await setDoc(doc(db, 'presentation_bookings', bookingId), {
      booking_code: bookingCode,
      employee_email: currentUser.email.trim().toLowerCase(),
      employee_name: clampStr(currentUser.display_name, 120),
      team_id: teamId,
      date_key: clampStr(payload.date_key, 20),
      time_slot: clampStr(payload.time_slot, 10),
      timezone: 'Africa/Cairo',
      unit_code: cleanCode,
      client_name: cleanClient,
      notes: cleanNotes,
      status: 'CONFIRMED',
      created_at: serverTimestamp(),
      updated_at: serverTimestamp(),
    });
    const nowIso = new Date().toISOString();
    return {
      id: bookingId,
      booking_code: bookingCode,
      employee_email: currentUser.email.trim().toLowerCase(),
      employee_name: currentUser.display_name,
      team_id: teamId,
      date_key: payload.date_key,
      time_slot: payload.time_slot,
      timezone: 'Africa/Cairo',
      unit_code: cleanCode,
      client_name: cleanClient || undefined,
      notes: cleanNotes,
      status: 'CONFIRMED',
      created_at: nowIso,
      updated_at: nowIso,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `presentation_bookings/${bookingId}`);
  }
}

export async function updatePresentationBookingStatusInFirestore(
  bookingId: string,
  status: PresentationBookingStatus
): Promise<void> {
  try {
    await updateDoc(doc(db, 'presentation_bookings', bookingId), {
      status,
      updated_at: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `presentation_bookings/${bookingId}`);
  }
}

// ---------------------------------------------------------------------------
// Per-Sales Inspections & Synced Fixed Report Configs (Real-time Listeners)
// ---------------------------------------------------------------------------
function mapInspectionDocs(docs: Array<{ id: string; data: () => Record<string, unknown> }>): SalesInspectionEntry[] {
  const list: SalesInspectionEntry[] = docs.map((d) => {
    const data = d.data();
    return {
      id: d.id,
      sales_email: clampStr(data.sales_email, 160).toLowerCase(),
      sales_name: clampStr(data.sales_name, 120),
      team_id: (data.team_id as TeamId) || 'independent',
      client_phone: clampStr(data.client_phone, 40),
      unit_code_or_details: clampStr(data.unit_code_or_details, 240),
      transport_mode: (data.transport_mode as TransportMode) || 'العميل',
      paid_amount_egp: clampNum(data.paid_amount_egp, 0, 100000, 0),
      date_key: clampStr(data.date_key, 20),
      notes: clampStr(data.notes, 1000),
      status: (data.status as SalesInspectionStatus) || 'CONFIRMED',
      created_by_email: clampStr(data.created_by_email, 160).toLowerCase(),
      created_by_name: clampStr(data.created_by_name, 120),
      created_at: toIsoString(data.created_at),
      updated_at: toIsoString(data.updated_at),
    };
  });
  list.sort((a, b) => b.date_key.localeCompare(a.date_key) || b.created_at.localeCompare(a.created_at));
  return list;
}

function buildSalesInspectionQuery(effectiveUser: DemoUserProfile, realUser: DemoUserProfile) {
  const effectiveIsManager =
    effectiveUser.role === 'CEO' ||
    effectiveUser.role === 'ADMIN' ||
    effectiveUser.org_role === 'SALES_MANAGER';
  const realIsManager =
    realUser.role === 'CEO' ||
    realUser.role === 'ADMIN' ||
    realUser.org_role === 'SALES_MANAGER';
  const effectiveIsLeader = effectiveUser.org_role === 'TEAM_LEADER' && effectiveUser.team_id;
  const email = effectiveUser.email.toLowerCase();

  if (effectiveIsManager && realIsManager) {
    return query(collection(db, 'sales_inspections'), limit(250));
  }
  if (effectiveIsLeader && (realIsManager || realUser.id === effectiveUser.id)) {
    return query(
      collection(db, 'sales_inspections'),
      where('team_id', '==', effectiveUser.team_id),
      limit(200)
    );
  }
  return query(
    collection(db, 'sales_inspections'),
    where('sales_email', '==', realIsManager ? email : realUser.email.toLowerCase()),
    limit(150)
  );
}

export async function fetchSalesInspectionsFromFirestore(
  effectiveUser: DemoUserProfile,
  realUser: DemoUserProfile
): Promise<SalesInspectionEntry[]> {
  try {
    const snap = await getDocs(buildSalesInspectionQuery(effectiveUser, realUser));
    if (snap.empty) {
      const targetEmail = effectiveUser.email.toLowerCase();
      const isMgr =
        effectiveUser.role === 'CEO' ||
        effectiveUser.role === 'ADMIN' ||
        effectiveUser.org_role === 'SALES_MANAGER';
      const seeds = createSeedSalesInspections();
      if (isMgr) return seeds;
      if (effectiveUser.org_role === 'TEAM_LEADER' && effectiveUser.team_id) {
        return seeds.filter((s) => s.team_id === effectiveUser.team_id);
      }
      return seeds.filter((s) => s.sales_email === targetEmail);
    }
    return mapInspectionDocs(snap.docs);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'sales_inspections');
  }
}

export function subscribeSalesInspectionsFromFirestore(
  effectiveUser: DemoUserProfile,
  realUser: DemoUserProfile,
  onChange: (items: SalesInspectionEntry[]) => void
): Unsubscribe {
  const q = buildSalesInspectionQuery(effectiveUser, realUser);
  return onSnapshot(
    q,
    (snap) => {
      if (!snap.empty) {
        onChange(mapInspectionDocs(snap.docs));
      }
    },
    (error) => {
      console.warn('subscribeSalesInspections listener warning:', error);
    }
  );
}

export async function createSalesInspectionInFirestore(
  payload: CreateSalesInspectionPayload,
  currentUser: DemoUserProfile
): Promise<SalesInspectionEntry> {
  const inspectionId = sanitizeId(`sinsp_${Date.now()}_${Math.floor(Math.random() * 1000)}`);
  const cleanPhone = clampStr(payload.client_phone, 40);
  const cleanUnit = clampStr(payload.unit_code_or_details, 240);
  const cleanNotes = clampStr(payload.notes || '', 1000);
  const paidAmount = clampNum(payload.paid_amount_egp, 0, 100000, 0);

  try {
    await setDoc(doc(db, 'sales_inspections', inspectionId), {
      sales_email: payload.sales_email.trim().toLowerCase(),
      sales_name: clampStr(payload.sales_name, 120),
      team_id: payload.team_id,
      client_phone: cleanPhone,
      unit_code_or_details: cleanUnit,
      transport_mode: payload.transport_mode,
      paid_amount_egp: paidAmount,
      date_key: clampStr(payload.date_key, 20),
      notes: cleanNotes,
      status: 'CONFIRMED',
      created_by_email: currentUser.email.trim().toLowerCase(),
      created_by_name: clampStr(currentUser.display_name, 120),
      created_at: serverTimestamp(),
      updated_at: serverTimestamp(),
    });
    const nowIso = new Date().toISOString();
    return {
      id: inspectionId,
      sales_email: payload.sales_email.trim().toLowerCase(),
      sales_name: payload.sales_name,
      team_id: payload.team_id,
      client_phone: cleanPhone,
      unit_code_or_details: cleanUnit,
      transport_mode: payload.transport_mode,
      paid_amount_egp: paidAmount,
      date_key: payload.date_key,
      notes: cleanNotes,
      status: 'CONFIRMED',
      created_by_email: currentUser.email.trim().toLowerCase(),
      created_by_name: currentUser.display_name,
      created_at: nowIso,
      updated_at: nowIso,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `sales_inspections/${inspectionId}`);
  }
}

export async function updateSalesInspectionStatusInFirestore(
  inspectionId: string,
  status: SalesInspectionStatus
): Promise<void> {
  try {
    await updateDoc(doc(db, 'sales_inspections', inspectionId), {
      status,
      updated_at: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `sales_inspections/${inspectionId}`);
  }
}

function mergeFixedConfigsWithDefaults(
  docs: Array<{ id: string; data: () => Record<string, unknown> }>
): SalesReportFixedConfig[] {
  const byKey = new Map<string, SalesReportFixedConfig>();
  for (const base of SALES_REPORT_FIXED_CONFIGS) {
    byKey.set(base.rep_key, { ...base });
  }
  for (const d of docs) {
    const data = d.data();
    const key = clampStr(data.rep_key || d.id, 80);
    const existing = byKey.get(key);
    byKey.set(key, {
      rep_key: key,
      sales_email: clampStr(data.sales_email, 160).toLowerCase(),
      sales_name: clampStr(data.sales_name, 120),
      display_name_ar: clampStr(data.display_name_ar, 140),
      team_id: (data.team_id as TeamId) || existing?.team_id || 'independent',
      range_start: clampNum(data.range_start, 1, 100000, existing?.range_start || 1),
      range_end: clampNum(data.range_end, 1, 100000, existing?.range_end || 50),
      inspection_form_url:
        clampStr(data.inspection_form_url, 500) || existing?.inspection_form_url || '',
      report_sheet_url: clampStr(data.report_sheet_url, 500) || existing?.report_sheet_url || '',
      is_fixed: true,
      updated_at: toIsoString(data.updated_at),
    });
  }
  return Array.from(byKey.values());
}

export async function fetchSalesReportConfigsFromFirestore(): Promise<SalesReportFixedConfig[]> {
  try {
    const snap = await getDocs(
      query(collection(db, 'sales_report_configs'), where('is_fixed', '==', true), limit(50))
    );
    if (snap.empty) {
      return [...SALES_REPORT_FIXED_CONFIGS];
    }
    return mergeFixedConfigsWithDefaults(snap.docs);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'sales_report_configs');
  }
}

export function subscribeSalesReportConfigsFromFirestore(
  onChange: (configs: SalesReportFixedConfig[]) => void
): Unsubscribe {
  const q = query(
    collection(db, 'sales_report_configs'),
    where('is_fixed', '==', true),
    limit(50)
  );
  return onSnapshot(
    q,
    (snap) => {
      if (!snap.empty) {
        onChange(mergeFixedConfigsWithDefaults(snap.docs));
      }
    },
    (error) => {
      console.warn('subscribeSalesReportConfigs listener warning:', error);
    }
  );
}

export async function saveSalesReportConfigInFirestore(
  config: SalesReportFixedConfig
): Promise<void> {
  const repId = sanitizeId(config.rep_key);
  const ref = doc(db, 'sales_report_configs', repId);
  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      await updateDoc(ref, {
        inspection_form_url: clampStr(config.inspection_form_url, 500),
        report_sheet_url: clampStr(config.report_sheet_url, 500),
        display_name_ar: clampStr(config.display_name_ar, 140),
        range_start: clampNum(config.range_start, 1, 100000, config.range_start),
        range_end: clampNum(config.range_end, 1, 100000, config.range_end),
        updated_at: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        rep_key: repId,
        sales_email: config.sales_email.trim().toLowerCase(),
        sales_name: clampStr(config.sales_name, 120),
        display_name_ar: clampStr(config.display_name_ar, 140),
        team_id: config.team_id,
        range_start: clampNum(config.range_start, 1, 100000, config.range_start),
        range_end: clampNum(config.range_end, 1, 100000, config.range_end),
        inspection_form_url: clampStr(config.inspection_form_url, 500),
        report_sheet_url: clampStr(config.report_sheet_url, 500),
        is_fixed: true,
        updated_at: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `sales_report_configs/${repId}`);
  }
}


