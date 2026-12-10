import type { User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  buildLocalPreviewDashboard,
  createSeedLeads,
  createSeedMonthlyDashboards,
  createSeedSalesAllocations,
  createSeedTeamMembers,
  createSeedUnits,
  DEFAULT_RESPONDER_FORM_URL,
  generateTopDealUnitCode,
  IMG_FACADE,
  IMG_HALF,
  IMG_LIVING,
  IMG_VILLA,
  TOP_DEAL_CODE_MATRIX,
  TOP_DEAL_PREFIX_LEGEND,
  type SeedUnitItem,
} from '../data/topdealDefaults';
import {
  ROLE_DEFAULT_PAGES,
  type BuyerRequestPayload,
  type CreateSalesFormPayload,
  type CreateTeamUserPayload,
  type DashboardSummary,
  type DemoUserProfile,
  type Lead,
  type LeadStatus,
  type LeadsPerSalesRow,
  type MasterDatabasePayload,
  type PageKey,
  type PhoneAccessRequest,
  type PropertyUnit,
  type SalesFormItem,
  type SalesRangeAllocation,
  type SellerUnitPayload,
  type SqcReportRow,
  type UnitStatus,
  type UserRole,
} from '../types';
import {
  BOOTSTRAPPED_CEO_EMAIL,
  db,
  emailToKey,
  handleFirestoreError,
  OperationType,
} from './firebaseClient';

const VALID_PAGES: PageKey[] = [
  'dashboard',
  'admin_sheet',
  'admin_audit',
  'admin_analysis',
  'featured',
  'finished',
  'half_finished',
  'leads',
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

function sanitizePages(pages: PageKey[], role: UserRole): PageKey[] {
  const filtered = pages.filter((p) => {
    if (!VALID_PAGES.includes(p)) return false;
    if (role === 'VIEWER') {
      return p === 'featured' || p === 'finished' || p === 'half_finished';
    }
    if ((p === 'admin_sheet' || p === 'admin_analysis' || p === 'admin_audit') && role === 'SALES')
      return false;
    return true;
  });
  const unique = Array.from(new Set(filtered)).slice(0, 15);
  return unique.length > 0 ? unique : [...ROLE_DEFAULT_PAGES[role]];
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
      const rawPages = Array.isArray(data.allowed_pages)
        ? (data.allowed_pages as PageKey[])
        : ROLE_DEFAULT_PAGES[role];
      const mergedPages: PageKey[] = [...rawPages];
      if (role === 'CEO' || role === 'ADMIN') {
        if (!mergedPages.includes('admin_sheet')) mergedPages.push('admin_sheet');
        if (!mergedPages.includes('admin_audit')) mergedPages.push('admin_audit');
        if (!mergedPages.includes('admin_analysis')) mergedPages.push('admin_analysis');
      }
      const allowedPages = sanitizePages(mergedPages, role);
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
          range_start: typeof data.range_start === 'number' ? data.range_start : undefined,
          range_end: typeof data.range_end === 'number' ? data.range_end : undefined,
          responder_form_url:
            typeof data.responder_form_url === 'string' ? data.responder_form_url : undefined,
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
          allowed_pages: ceoPayload.allowed_pages,
          is_active: true,
        },
      };
    }

    return { status: 'UNAUTHORIZED', email, displayName };
  } catch (error) {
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
      };
    }
    const d = snap.data();
    return {
      initialized: Boolean(d.initialized),
      master_mother_sheet_url: clampStr(d.master_mother_sheet_url, 500),
      master_dashboard_sheet_url: clampStr(d.master_dashboard_sheet_url, 500),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, docPath);
  }
}

export async function saveSheetUrlMeta(patch: {
  master_mother_sheet_url?: string;
  master_dashboard_sheet_url?: string;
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
        allowed_pages: sanitizePages(member.allowed_pages, member.role),
        is_active: member.is_active,
        created_at: serverTimestamp(),
        updated_at: serverTimestamp(),
      };
      if (member.range_start !== undefined) data.range_start = member.range_start;
      if (member.range_end !== undefined) data.range_end = member.range_end;
      if (member.responder_form_url) data.responder_form_url = clampStr(member.responder_form_url, 500);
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
        created_at: serverTimestamp(),
        updated_at: serverTimestamp(),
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
    ? Math.min(rangeAlloc.range_start + rangeAlloc.used_slots + 1, rangeAlloc.range_end)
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
  const effectiveIsAdmin = effectiveUser.role === 'CEO' || effectiveUser.role === 'ADMIN';
  const realIsAdmin = realUser.role === 'CEO' || realUser.role === 'ADMIN';
  const email = effectiveUser.email.toLowerCase();

  try {
    const q =
      effectiveIsAdmin && realIsAdmin
        ? query(collection(db, 'leads'), limit(200))
        : query(
            collection(db, 'leads'),
            where('assigned_sales_email', '==', realIsAdmin ? email : realUser.email.toLowerCase()),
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
        // Sales agents directly see phone numbers for leads specifically distributed to them!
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
      };
    });

    results.sort((a, b) => b.created_at.localeCompare(a.created_at));
    return results;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'leads');
  }
}

export async function createLeadInFirestore(
  payload: BuyerRequestPayload & { assigned_sales_email?: string; assigned_sales_name?: string },
  currentUser: DemoUserProfile
): Promise<{ doc_id: string; ref_code: string; client_name: string }> {
  const leadId = sanitizeId(`lead_${Date.now()}_${Math.floor(Math.random() * 1000)}`);
  const refCode = `TD-${Math.floor(1000 + Math.random() * 8999)}`;
  const isAdmin = currentUser.role === 'CEO' || currentUser.role === 'ADMIN';
  const assignedEmail =
    isAdmin && payload.assigned_sales_email
      ? payload.assigned_sales_email.trim().toLowerCase()
      : currentUser.email.toLowerCase();
  const assignedName =
    isAdmin && payload.assigned_sales_name
      ? payload.assigned_sales_name.trim()
      : currentUser.display_name;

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
          role
        ),
        is_active: Boolean(data.is_active),
        range_start: typeof data.range_start === 'number' ? data.range_start : undefined,
        range_end: typeof data.range_end === 'number' ? data.range_end : undefined,
        responder_form_url:
          typeof data.responder_form_url === 'string' ? data.responder_form_url : undefined,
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
  const pages = sanitizePages(payload.allowed_pages, payload.role);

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
      allowed_pages: pages,
      is_active: true,
      range_start: payload.range_start,
      range_end: payload.range_end,
      responder_form_url: payload.responder_form_url,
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
  }
): Promise<void> {
  const path = `team_members/${memberId}`;
  try {
    const patch: Record<string, unknown> = { updated_at: serverTimestamp() };
    if (payload.role) patch.role = payload.role;
    if (payload.allowed_pages) {
      patch.allowed_pages = sanitizePages(payload.allowed_pages, payload.role || 'SALES');
    }
    if (payload.is_active !== undefined) patch.is_active = payload.is_active;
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
