import 'dotenv/config';
import { bearerFromHeader } from './server/firebaseTokenVerify.ts';
import { getServiceAccountEmail, isServiceAccountConfigured } from './server/googleServiceAccount.ts';
import {
  appendRepSheetEntry,
  readRepMainReportGrid,
  type RepSheetAppendBody,
  updateRepMainReportCell,
} from './server/repSheetWriter.ts';
import { lookupUnitOwnerPhone } from './server/unitPhoneLookup.ts';
import { readGuestCatalogWorkbook, readWorkbookForRequest } from './server/workbookAccess.ts';
import { readRepBook, repSheetOp } from './server/repSheetMirror.ts';
import { presentationOp, readPresentationBoard } from './server/presentationBoard.ts';
import { distributedOp, readDistributedLeads } from './server/distributedLeads.ts';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import type {
  DashboardSummary,
  Lead,
  LeadStatus,
  LocationCategory,
  OrientationType,
  PageKey,
  PhoneAccessRequest,
  PropertyUnit,
  SalesFormItem,
  SalesFormMode,
  SalesRangeAllocation,
  UserRole,
} from './src/types.ts';
import { ROLE_DEFAULT_PAGES } from './src/types.ts';
import {
  createInitialAccounts,
  hashPassword,
  sanitizePageList,
  signBearerToken,
  toPublicUser,
  verifyBearerToken,
  verifyPassword,
  type StoredAccount,
} from './server/auth.ts';
import {
  createInitialLeads,
  createInitialPhoneRequests,
  createInitialSqcMetrics,
  createInitialUnits,
  type RawLead,
  type RawPropertyUnit,
} from './server/seedData.ts';
import {
  createInitialSalesAllocations,
  DEFAULT_RESPONDER_FORM_URL,
  generateTopDealUnitCode,
  TOP_DEAL_CODE_MATRIX,
  TOP_DEAL_PREFIX_LEGEND,
} from './server/topdealCodes.ts';
import {
  createInitialMonthlyDashboards,
  type MonthlyDashboardDataset,
} from './server/dashboardData.ts';
import {
  crawlPublicDriveCatalog,
  DEFAULT_PUBLIC_DRIVE_FOLDER_ID,
  fetchPublicDriveFolderMedia,
  fetchPublicDriveMediaBatch,
  sanitizeDriveFolderId,
} from './server/drivePublicProxy.ts';
import { AiMatcherHttpError, matchRequestWithGemini } from './server/aiMatcher.ts';
import { PublicSheetHttpError } from './server/publicSheetsProxy.ts';
import {
  getSheetsWebhookSnapshot,
  ingestSheetsWebhookPayload,
  verifySheetsWebhookSecret,
} from './server/sheetsWebhook.ts';
import { runWhatsAppMatchingBot } from './server/whatsappMatchBot.ts';
import { getBaileysBotStatus, startBaileysDataBot } from './server/whatsappBaileys.ts';
import QRCode from 'qrcode';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

// A background job (e.g. the WhatsApp bot's socket when a QR expires unscanned) must never take the
// whole site down: log it and keep serving.
process.on('unhandledRejection', (reason) => {
  console.error('[server] unhandled rejection (kept running):', reason instanceof Error ? reason.message : reason);
});
process.on('uncaughtException', (err) => {
  console.error('[server] uncaught exception (kept running):', err.message);
});

// In-memory store
let accounts: StoredAccount[] = createInitialAccounts();
let bootstrapClaimed = Boolean((process.env.ADMIN_INITIAL_PASSWORD || '').trim().length >= 6);
let units: RawPropertyUnit[] = createInitialUnits();
let leads: RawLead[] = createInitialLeads();
let phoneRequests: PhoneAccessRequest[] = createInitialPhoneRequests();
let salesAllocations: SalesRangeAllocation[] = createInitialSalesAllocations();
let salesForms: SalesFormItem[] = [
  {
    id: 'form_internal_unit',
    title: 'فورم تسجيل وحدة جديدة داخل النظام (كود توب ديل تلقائي)',
    description:
      'يسجل الوحدة مباشرة في كتالوج الشروق ويولّد الكود الرسمي من نطاق السيلز مع إخفاء رقم المالك تلقائياً.',
    mode: 'INTERNAL_UNIT',
    form_url: null,
    assigned_user_id: 'ALL',
    assigned_user_name: 'جميع فريق المبيعات',
    created_by_name: 'م. عماد الهواري',
    created_at: '2026-10-01T09:00:00.000Z',
  },
  {
    id: 'form_mahmoud_google',
    title: 'Google Form — داتا وحدات الشروق (Mahmoud Tawfik)',
    description: 'رابط Responder Link الرسمي لتسجيل وحدات نطاق 801–850 في شيت Mahmoud Tawfik.',
    mode: 'GOOGLE_FORM',
    form_url: DEFAULT_RESPONDER_FORM_URL,
    assigned_user_id: 'mahmoud_sales',
    assigned_user_name: 'Mahmoud (مبيعات)',
    created_by_name: 'م. عماد الهواري',
    created_at: '2026-10-02T10:00:00.000Z',
  },
  {
    id: 'form_ayman_google',
    title: 'Google Form — داتا وحدات الشروق (M.Ayman)',
    description: 'رابط Responder Link المخصص لنطاق 101–150 لتسجيل داتا المبيعات اليومية.',
    mode: 'GOOGLE_FORM',
    form_url: `${DEFAULT_RESPONDER_FORM_URL}&entry.sales=M.Ayman`,
    assigned_user_id: 'mohamed_ayman',
    assigned_user_name: 'محمد أيمن',
    created_by_name: 'م. عماد الهواري',
    created_at: '2026-10-02T10:05:00.000Z',
  },
  {
    id: 'form_seif_google',
    title: 'Google Form — داتا وحدات الشروق (سيف الدين)',
    description: 'رابط Responder Link المخصص لنطاق 201–250 لتسجيل الفيلات والكمبوندات.',
    mode: 'GOOGLE_FORM',
    form_url: `${DEFAULT_RESPONDER_FORM_URL}&entry.sales=saif`,
    assigned_user_id: 'seif_eldin',
    assigned_user_name: 'م. سيف الدين',
    created_by_name: 'م. عماد الهواري',
    created_at: '2026-10-02T10:10:00.000Z',
  },
  {
    id: 'form_internal_lead',
    title: 'فورم تسجيل عميل / طلب شراء جديد (CRM)',
    description: 'يسجل بيانات العميل والميزانية والمنطقة المطلوبة في الشروق مباشرة في جدول العملاء.',
    mode: 'INTERNAL_LEAD',
    form_url: null,
    assigned_user_id: 'ALL',
    assigned_user_name: 'جميع فريق المبيعات',
    created_by_name: 'م. عماد الهواري',
    created_at: '2026-10-03T11:00:00.000Z',
  },
];
const monthlyDashboards: Record<string, MonthlyDashboardDataset> =
  createInitialMonthlyDashboards();
void createInitialSqcMetrics;

const VALID_ROLES = new Set<UserRole>(['CEO', 'ADMIN', 'SALES']);
const VALID_FORM_MODES = new Set<SalesFormMode>(['GOOGLE_FORM', 'INTERNAL_UNIT', 'INTERNAL_LEAD']);
const VALID_LEAD_STATUSES = new Set<LeadStatus>(['جديد', 'متابعة', 'معاينة', 'تم البيع']);
const VALID_FINISHINGS = new Set(['متشطب', 'نصف تشطيب']);
const VALID_UNIT_STATUSES = new Set(['متاح', 'إيقاف بيع', 'مباع']);
const VALID_LOCATIONS = new Set<LocationCategory>(['أحياء', 'مناطق', 'كمبوند', 'إسكان']);
const VALID_ORIENTATIONS = new Set<OrientationType>(['أمامي', 'خلفي']);

function validateHttpsUrl(raw: unknown): string | null {
  const str = String(raw || '').trim();
  if (!str) return null;
  try {
    const parsed = new URL(str);
    if (parsed.protocol !== 'https:') return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

const DEFAULT_IMG_FINISHED = '/src/assets/images/shorouk_luxury_living_1796560041409.jpg';
const DEFAULT_IMG_HALF = '/src/assets/images/shorouk_halffinished_interior_1796560044876.jpg';
const DEFAULT_IMG_FACADE = '/src/assets/images/shorouk_compound_facade_1796560042065.jpg';

const PHONE_REGEX_LATIN = /(?:\+?2)?0?1[0125][\s.-]?\d{3,4}[\s.-]?\d{4}/g;
const PHONE_REGEX_ARABIC = /(?:\+?٢)?٠?١[٠١٢٥][\s.-]?[٠-٩]{3,4}[\s.-]?[٠-٩]{4}/g;

function sanitizeNotesForSales(text: string): string {
  return text
    .replace(PHONE_REGEX_LATIN, '[رقم مخفي - اطلبه من الأدمن]')
    .replace(PHONE_REGEX_ARABIC, '[رقم مخفي - اطلبه من الأدمن]');
}

interface AuthContext {
  realUser: StoredAccount;
  effectiveUser: StoredAccount;
  isPreviewing: boolean;
}

function authenticateRequest(req: express.Request): AuthContext | null {
  const authHeader = String(req.header('Authorization') || '');
  if (!authHeader.startsWith('Bearer ')) return null;
  const token = authHeader.slice(7).trim();
  const payload = verifyBearerToken(token);
  if (!payload) return null;

  const realUser = accounts.find((a) => a.id === payload.sub && a.is_active);
  if (!realUser) return null;

  // Only an authenticated CEO may preview the workspace as another team member
  const previewId = String(req.header('X-Preview-User-Id') || '').trim();
  if (realUser.role === 'CEO' && previewId && previewId !== realUser.id) {
    const target = accounts.find((a) => a.id === previewId && a.is_active);
    if (target) {
      return { realUser, effectiveUser: target, isPreviewing: true };
    }
  }

  return { realUser, effectiveUser: realUser, isPreviewing: false };
}

function requireAuth(req: express.Request, res: express.Response): AuthContext | null {
  const ctx = authenticateRequest(req);
  if (!ctx) {
    res.status(401).json({ error: 'يرجى تسجيل الدخول بالبريد الإلكتروني أولاً.' });
    return null;
  }
  return ctx;
}

function hasAnyPage(user: StoredAccount, pages: PageKey[]): boolean {
  return pages.some((p) => user.allowed_pages.includes(p));
}

function getRequestStatusForActor(
  userId: string,
  targetType: 'UNIT' | 'LEAD',
  targetRef: string
): PhoneAccessRequest['status'] | null {
  const matching = phoneRequests
    .filter(
      (r) =>
        r.requested_by_id === userId &&
        r.target_type === targetType &&
        r.target_ref === targetRef
    )
    .sort((a, b) => b.created_at.localeCompare(a.created_at));
  return matching.length > 0 ? matching[0].status : null;
}

function serializeUnitForActor(unit: RawPropertyUnit, actor: StoredAccount): PropertyUnit {
  if (actor.role === 'CEO' || actor.role === 'ADMIN') {
    return {
      ...unit,
      phone_unlocked: true,
      phone_request_status: null,
    };
  }

  const reqStatus = getRequestStatusForActor(actor.id, 'UNIT', unit.code);
  const unlocked = reqStatus === 'APPROVED';

  return {
    ...unit,
    public_notes: sanitizeNotesForSales(unit.public_notes),
    private_admin_notes: null,
    owner_name: unlocked ? unit.owner_name : null,
    owner_phone: unlocked ? unit.owner_phone : null,
    phone_unlocked: unlocked,
    phone_request_status: reqStatus,
  };
}

function serializeLeadForActor(lead: RawLead, actor: StoredAccount): Lead {
  if (actor.role === 'CEO' || actor.role === 'ADMIN') {
    return {
      ...lead,
      phone_unlocked: true,
      phone_request_status: null,
    };
  }

  const reqStatus = getRequestStatusForActor(actor.id, 'LEAD', lead.ref_code);
  const unlocked = reqStatus === 'APPROVED';

  return {
    ...lead,
    notes: sanitizeNotesForSales(lead.notes),
    client_phone: unlocked ? lead.client_phone : null,
    phone_unlocked: unlocked,
    phone_request_status: reqStatus,
  };
}

function getOrCreateMonthlyDataset(month: number, year: number): MonthlyDashboardDataset {
  const safeMonth = Number.isInteger(month) && month >= 1 && month <= 12 ? month : 12;
  const safeYear = Number.isInteger(year) && year >= 2024 && year <= 2030 ? year : 2026;
  const key = `${safeYear}-${safeMonth}`;
  if (monthlyDashboards[key]) {
    return monthlyDashboards[key];
  }
  // Generate a clean zeroed dataset for any newly selected month/year so filtering never breaks
  const template = monthlyDashboards['2026-12'];
  const created: MonthlyDashboardDataset = {
    month: safeMonth,
    year: safeYear,
    leads_per_sales: template.leads_per_sales.map((r) => ({
      ...r,
      distributor_first_transfer: 0,
      distributor_transferred_to: r.distributor_transferred_to === null ? null : 0,
      distributor_holding_now: 0,
      mother_base_clients: 0,
      mother_base_interested: 0,
      previews_visits: 0,
    })),
    sqc_report: template.sqc_report.map((r) => ({
      ...r,
      ads: 0,
      data: null,
      clients: null,
      visits: null,
    })),
  };
  monthlyDashboards[key] = created;
  return created;
}

function buildDashboardSummary(month = 12, year = 2026): DashboardSummary {
  const availableUnits = units.filter((u) => u.status === 'متاح');
  const featuredUnits = units.filter((u) => u.is_featured && u.status === 'متاح');
  const pendingRequests = phoneRequests.filter((r) => r.status === 'PENDING').length;

  const dataset = getOrCreateMonthlyDataset(month, year);

  const leadsTotals = dataset.leads_per_sales.reduce(
    (acc, r) => ({
      distributor_first_transfer: acc.distributor_first_transfer + r.distributor_first_transfer,
      distributor_transferred_to:
        acc.distributor_transferred_to + (r.distributor_transferred_to ?? 0),
      distributor_holding_now: acc.distributor_holding_now + r.distributor_holding_now,
      mother_base_clients: acc.mother_base_clients + r.mother_base_clients,
      mother_base_interested: acc.mother_base_interested + r.mother_base_interested,
      previews_visits: acc.previews_visits + r.previews_visits,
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

  const sqcTotals = dataset.sqc_report.reduce(
    (acc, r) => ({
      ads: acc.ads + r.ads,
      data: acc.data + (r.data ?? 0),
      clients: acc.clients + (r.clients ?? 0),
      visits: acc.visits + (r.visits ?? 0),
    }),
    { ads: 0, data: 0, clients: 0, visits: 0 }
  );

  return {
    month: dataset.month,
    year: dataset.year,
    available_years: [2026, 2025],
    distributor_leads: leadsTotals.distributor_holding_now,
    mother_base_clients: leadsTotals.mother_base_clients,
    previews: leadsTotals.previews_visits,
    sqc_ads: sqcTotals.ads,
    sqc_data: sqcTotals.data,
    sqc_clients: sqcTotals.clients,
    sqc_visits: sqcTotals.visits,
    pending_phone_requests: pendingRequests,
    total_units: units.length,
    available_units: availableUnits.length,
    featured_units: featuredUnits.length,
    total_leads: leads.length,
    leads_per_sales: dataset.leads_per_sales,
    leads_totals: leadsTotals,
    sqc_report: dataset.sqc_report,
    sqc_totals: sqcTotals,
  };
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '8mb' }));
  app.use(express.urlencoded({ extended: true }));

  // --- Authentication & First-Run Setup Routes ---
  // Uptime ping (hosting health check / keep-alive cron). No data, no auth.
  app.get('/api/health', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json({ ok: true, at: new Date().toISOString() });
  });

  app.get('/api/auth/status', (_req, res) => {
    const envPassConfigured = Boolean((process.env.ADMIN_INITIAL_PASSWORD || '').trim().length >= 6);
    const setupRequired = !envPassConfigured && !bootstrapClaimed;
    const primaryCeo = accounts.find((a) => a.role === 'CEO') || accounts[0];
    res.json({
      setup_required: setupRequired,
      admin_email_hint: setupRequired ? primaryCeo.email : '',
      seeded_emails: [],
    });
  });

  // One-time atomic first-run admin password setup (locks itself permanently once claimed)
  app.post('/api/auth/bootstrap', (req, res) => {
    const envPassConfigured = Boolean((process.env.ADMIN_INITIAL_PASSWORD || '').trim().length >= 6);
    if (envPassConfigured || bootstrapClaimed) {
      res.status(403).json({ error: 'تم تفعيل كلمة المرور التنفيذية مسبقاً. يرجى تسجيل الدخول.' });
      return;
    }

    const email = String(req.body?.email || '').trim().toLowerCase();
    const password = String(req.body?.password || '');
    const applyToTeam = req.body?.apply_to_team !== false;

    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      res.status(400).json({ error: 'يرجى إدخال بريد إلكتروني صحيح.' });
      return;
    }
    if (password.length < 6 || password.length > 128) {
      res.status(400).json({ error: 'يجب أن تكون كلمة المرور 6 أحرف على الأقل.' });
      return;
    }

    const hashed = hashPassword(password);
    const ceoIdx = accounts.findIndex((a) => a.role === 'CEO');
    if (ceoIdx === -1) {
      res.status(500).json({ error: 'تعذر تهيئة حساب المدير التنفيذي.' });
      return;
    }

    accounts[ceoIdx].email = email;
    accounts[ceoIdx].password_hash = hashed;

    if (applyToTeam) {
      accounts = accounts.map((acc) => ({
        ...acc,
        password_hash: acc.password_hash || hashPassword(password),
      }));
    }

    bootstrapClaimed = true;
    const token = signBearerToken(accounts[ceoIdx]);
    res.status(201).json({
      token,
      user: toPublicUser(accounts[ceoIdx]),
    });
  });

  // Email + Password Login
  app.post('/api/auth/login', (req, res) => {
    const email = String(req.body?.email || '').trim().toLowerCase();
    const password = String(req.body?.password || '');

    if (!email || !password) {
      res.status(400).json({ error: 'يرجى إدخال البريد الإلكتروني وكلمة المرور.' });
      return;
    }

    const account = accounts.find((a) => a.email.toLowerCase() === email);
    if (!account || !account.is_active) {
      res.status(401).json({ error: 'البريد الإلكتروني أو كلمة المرور غير صحيحة.' });
      return;
    }

    const envPass = (process.env.ADMIN_INITIAL_PASSWORD || '').trim();
    let valid = false;
    if (account.id === 'eng_emad' && envPass.length >= 6) {
      // Configured env passcode always overrides claimed fallback hash
      const a = Buffer.from(password, 'utf8');
      const b = Buffer.from(envPass, 'utf8');
      valid = a.length === b.length && verifyPassword(password, hashPassword(envPass));
    } else {
      valid = verifyPassword(password, account.password_hash);
    }

    if (!valid) {
      res.status(401).json({ error: 'البريد الإلكتروني أو كلمة المرور غير صحيحة.' });
      return;
    }

    const token = signBearerToken(account);
    res.json({
      token,
      user: toPublicUser(account),
    });
  });

  app.get('/api/auth/me', (req, res) => {
    const ctx = requireAuth(req, res);
    if (!ctx) return;
    res.json({
      user: toPublicUser(ctx.realUser),
      impersonated_user: ctx.isPreviewing ? toPublicUser(ctx.effectiveUser) : null,
    });
  });

  // --- Team Users & Per-Person Page Permissions ---
  app.get('/api/users', (req, res) => {
    const ctx = requireAuth(req, res);
    if (!ctx) return;

    // CEO can also list users for the live preview switcher; otherwise require permissions page
    const canViewAll =
      ctx.realUser.role === 'CEO' || hasAnyPage(ctx.effectiveUser, ['permissions']);
    if (!canViewAll) {
      res.status(403).json({ error: 'ليس لديك صلاحية عرض صفحة إدارة المستخدمين والصلاحيات.' });
      return;
    }

    res.json({ users: accounts.map(toPublicUser) });
  });

  app.post('/api/users', (req, res) => {
    const ctx = requireAuth(req, res);
    if (!ctx) return;
    if (!hasAnyPage(ctx.effectiveUser, ['permissions']) || ctx.effectiveUser.role === 'SALES') {
      res.status(403).json({ error: 'إضافة المستخدمين متاحة للإدارة فقط.' });
      return;
    }

    const body = req.body ?? {};
    const email = String(body.email || '').trim().toLowerCase();
    const password = String(body.password || '');
    const displayName = String(body.display_name || '').trim().slice(0, 120);
    const role = String(body.role || 'SALES').toUpperCase() as UserRole;
    const titleAr = String(body.title_ar || '').trim().slice(0, 120);

    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      res.status(400).json({ error: 'يرجى إدخال بريد إلكتروني صحيح.' });
      return;
    }
    if (accounts.some((a) => a.email.toLowerCase() === email)) {
      res.status(409).json({ error: 'هذا البريد الإلكتروني مسجل بالفعل لمستخدم آخر.' });
      return;
    }
    if (password.length < 6 || password.length > 128) {
      res.status(400).json({ error: 'كلمة المرور يجب أن تكون 6 أحرف على الأقل.' });
      return;
    }
    if (!displayName || !VALID_ROLES.has(role)) {
      res.status(400).json({ error: 'يرجى إدخال الاسم والدور الوظيفي بشكل صحيح.' });
      return;
    }
    if (role === 'CEO' && ctx.realUser.role !== 'CEO') {
      res.status(403).json({ error: 'إنشاء حساب بصلاحية مدير تنفيذي متاح للمدير التنفيذي فقط.' });
      return;
    }

    const allowedPages = sanitizePageList(body.allowed_pages, role);
    const rangeStart = Number(body.range_start) || undefined;
    const rangeEnd = Number(body.range_end) || undefined;
    const newId = `user_${Date.now()}`;

    const customResponderUrl = body.responder_form_url
      ? validateHttpsUrl(body.responder_form_url)
      : null;
    if (body.responder_form_url && !customResponderUrl) {
      res.status(400).json({ error: 'رابط الفورم غير صالح. يجب أن يبدأ بـ https://' });
      return;
    }

    const created: StoredAccount = {
      id: newId,
      username: email.split('@')[0],
      email,
      display_name: displayName,
      role,
      sales_alias: displayName,
      title_ar:
        titleAr ||
        (role === 'CEO' ? 'المدير التنفيذي' : role === 'ADMIN' ? 'مدير عمليات' : 'استشاري مبيعات'),
      allowed_pages: allowedPages,
      is_active: true,
      range_start: rangeStart,
      range_end: rangeEnd,
      responder_form_url:
        customResponderUrl ||
        `${DEFAULT_RESPONDER_FORM_URL}&entry.sales=${encodeURIComponent(displayName)}`,
      password_hash: hashPassword(password),
    };

    accounts = [...accounts, created];

    // If a custom Google Form link was provided for this new member, register a dedicated form card too
    if (customResponderUrl) {
      salesForms = [
        {
          id: `form_${Date.now()}`,
          title: `Google Form — تسجيل داتا (${displayName})`,
          description: `رابط الفورم المخصص لعضو المبيعات ${displayName} لتسجيل الداتا الجديدة.`,
          mode: 'GOOGLE_FORM',
          form_url: customResponderUrl,
          assigned_user_id: created.id,
          assigned_user_name: created.display_name,
          created_by_name: ctx.effectiveUser.display_name,
          created_at: new Date().toISOString(),
        },
        ...salesForms,
      ];
    }

    res.status(201).json(toPublicUser(created));
  });

  app.patch('/api/users/:id', (req, res) => {
    const ctx = requireAuth(req, res);
    if (!ctx) return;
    if (!hasAnyPage(ctx.effectiveUser, ['permissions']) || ctx.effectiveUser.role === 'SALES') {
      res.status(403).json({ error: 'تعديل صلاحيات المستخدمين متاح للإدارة فقط.' });
      return;
    }

    const targetId = String(req.params.id || '');
    const idx = accounts.findIndex((a) => a.id === targetId);
    if (idx === -1) {
      res.status(404).json({ error: 'المستخدم غير موجود.' });
      return;
    }

    const target = accounts[idx];
    if (target.role === 'CEO' && ctx.realUser.role !== 'CEO') {
      res.status(403).json({ error: 'لا يمكن تعديل حساب المدير التنفيذي إلا بواسطته.' });
      return;
    }

    const body = req.body ?? {};
    const nextRole: UserRole =
      body.role && VALID_ROLES.has(body.role) ? (body.role as UserRole) : target.role;

    if (nextRole === 'CEO' && ctx.realUser.role !== 'CEO') {
      res.status(403).json({ error: 'ترقية حساب إلى مدير تنفيذي متاحة للمدير التنفيذي فقط.' });
      return;
    }

    let nextPages =
      body.allowed_pages !== undefined
        ? sanitizePageList(body.allowed_pages, nextRole)
        : target.allowed_pages;

    // Prevent the primary CEO from removing their own permissions tab
    if (target.id === 'eng_emad' && !nextPages.includes('permissions')) {
      nextPages = [...nextPages, 'permissions'];
    }

    const nextActive =
      typeof body.is_active === 'boolean' && target.id !== 'eng_emad'
        ? body.is_active
        : target.is_active;

    let nextHash = target.password_hash;
    if (typeof body.password === 'string' && body.password.trim().length > 0) {
      if (body.password.length < 6) {
        res.status(400).json({ error: 'كلمة المرور الجديدة يجب أن تكون 6 أحرف على الأقل.' });
        return;
      }
      nextHash = hashPassword(body.password);
    }

    let nextResponderUrl = target.responder_form_url;
    if (typeof body.responder_form_url === 'string' && body.responder_form_url.trim().length > 0) {
      const validated = validateHttpsUrl(body.responder_form_url);
      if (!validated) {
        res.status(400).json({ error: 'رابط الفورم غير صالح. يجب أن يبدأ بـ https://' });
        return;
      }
      nextResponderUrl = validated;
    }

    accounts[idx] = {
      ...target,
      display_name:
        typeof body.display_name === 'string' && body.display_name.trim()
          ? body.display_name.trim().slice(0, 120)
          : target.display_name,
      title_ar:
        typeof body.title_ar === 'string' && body.title_ar.trim()
          ? body.title_ar.trim().slice(0, 120)
          : target.title_ar,
      role: nextRole,
      allowed_pages: nextPages,
      is_active: nextActive,
      responder_form_url: nextResponderUrl,
      password_hash: nextHash,
    };

    res.json(toPublicUser(accounts[idx]));
  });

  // --- Master Mother Database ---
  app.get('/api/master-db', (req, res) => {
    const ctx = requireAuth(req, res);
    if (!ctx) return;
    if (!hasAnyPage(ctx.effectiveUser, ['master_db', 'featured', 'finished', 'half_finished'])) {
      res.status(403).json({ error: 'ليس لديك صلاحية الوصول لقاعدة الأكواد ونطاقات السيلز.' });
      return;
    }

    const actor = ctx.effectiveUser;
    const allocations =
      actor.role === 'SALES'
        ? salesAllocations.filter((a) => a.demo_user_id === actor.id)
        : salesAllocations;

    res.json({
      allocations,
      prefix_legend: TOP_DEAL_PREFIX_LEGEND,
      code_matrix: TOP_DEAL_CODE_MATRIX,
      default_responder_form_url: DEFAULT_RESPONDER_FORM_URL,
    });
  });

  app.patch('/api/master-db/allocations/:id', (req, res) => {
    const ctx = requireAuth(req, res);
    if (!ctx) return;
    const actor = ctx.effectiveUser;
    if (
      (actor.role !== 'CEO' && actor.role !== 'ADMIN') ||
      !hasAnyPage(actor, ['master_db'])
    ) {
      res.status(403).json({ error: 'تعديل حالة اتصال السيلز متاح للإدارة فقط.' });
      return;
    }
    const allocId = String(req.params.id || '');
    const idx = salesAllocations.findIndex((a) => a.id === allocId);
    if (idx === -1) {
      res.status(404).json({ error: 'النطاق الرقمي غير موجود.' });
      return;
    }
    const nextStatus =
      req.body?.connection_status === 'Connected' || req.body?.connection_status === 'Not Connected'
        ? req.body.connection_status
        : salesAllocations[idx].connection_status;

    let nextUrl = salesAllocations[idx].responder_form_url;
    if (req.body?.responder_form_url !== undefined) {
      const validated = validateHttpsUrl(req.body.responder_form_url);
      if (!validated) {
        res.status(400).json({ error: 'رابط الفورم غير صالح. يجب إدخال رابط يبدأ بـ https://' });
        return;
      }
      nextUrl = validated;
    }

    salesAllocations[idx] = {
      ...salesAllocations[idx],
      connection_status: nextStatus,
      responder_form_url: nextUrl,
    };

    // Keep linked account responder_form_url in sync
    const linkedUserId = salesAllocations[idx].demo_user_id;
    if (linkedUserId && req.body?.responder_form_url !== undefined) {
      accounts = accounts.map((a) =>
        a.id === linkedUserId ? { ...a, responder_form_url: nextUrl } : a
      );
    }

    res.json(salesAllocations[idx]);
  });

  // --- Sales Registration Forms (Per-Sales Custom Forms & Responder Links) ---
  app.get('/api/forms', (req, res) => {
    const ctx = requireAuth(req, res);
    if (!ctx) return;
    const actor = ctx.effectiveUser;

    const visibleForms =
      actor.role === 'SALES'
        ? salesForms.filter(
            (f) => f.assigned_user_id === 'ALL' || f.assigned_user_id === actor.id
          )
        : salesForms;

    res.json({ results: visibleForms });
  });

  app.post('/api/forms', (req, res) => {
    const ctx = requireAuth(req, res);
    if (!ctx) return;
    const actor = ctx.effectiveUser;
    if ((actor.role !== 'CEO' && actor.role !== 'ADMIN') || !hasAnyPage(actor, ['master_db'])) {
      res.status(403).json({ error: 'إضافة فورمات تسجيل الداتا متاحة للمدير التنفيذي والأدمن فقط.' });
      return;
    }

    const body = req.body ?? {};
    const title = String(body.title || '').trim().slice(0, 140);
    const description = String(body.description || '').trim().slice(0, 320);
    const mode = String(body.mode || 'GOOGLE_FORM').toUpperCase() as SalesFormMode;
    const assignedUserId = String(body.assigned_user_id || 'ALL').trim();

    if (!title || !VALID_FORM_MODES.has(mode)) {
      res.status(400).json({ error: 'يرجى إدخال عنوان الفورم وتحديد نوعه بشكل صحيح.' });
      return;
    }

    let validatedUrl: string | null = null;
    if (mode === 'GOOGLE_FORM') {
      validatedUrl = validateHttpsUrl(body.form_url);
      if (!validatedUrl) {
        res.status(400).json({
          error: 'يرجى إدخال رابط Google Form صحيح يبدأ بـ https://',
        });
        return;
      }
    }

    let assignedUserName = 'جميع فريق المبيعات';
    if (assignedUserId !== 'ALL') {
      const targetUser = accounts.find((a) => a.id === assignedUserId);
      const targetAlloc = salesAllocations.find((a) => a.id === assignedUserId);
      if (!targetUser && !targetAlloc) {
        res.status(404).json({ error: 'عضو المبيعات المحدد غير موجود.' });
        return;
      }
      assignedUserName = targetUser ? targetUser.display_name : targetAlloc!.sales_name;
    }

    const created: SalesFormItem = {
      id: `form_${Date.now()}_${Math.floor(Math.random() * 1000)}`,
      title,
      description:
        description ||
        (mode === 'GOOGLE_FORM'
          ? 'رابط Google Form مخصص لتسجيل الداتا الجديدة.'
          : 'نموذج تسجيل بيانات مباشر داخل النظام.'),
      mode,
      form_url: validatedUrl,
      assigned_user_id: assignedUserId,
      assigned_user_name: assignedUserName,
      created_by_name: actor.display_name,
      created_at: new Date().toISOString(),
    };

    salesForms = [created, ...salesForms];

    // If it's a Google Form assigned to a specific user, also update their default responder link
    if (mode === 'GOOGLE_FORM' && validatedUrl && assignedUserId !== 'ALL') {
      accounts = accounts.map((a) =>
        a.id === assignedUserId ? { ...a, responder_form_url: validatedUrl! } : a
      );
      salesAllocations = salesAllocations.map((alloc) =>
        alloc.demo_user_id === assignedUserId || alloc.id === assignedUserId
          ? { ...alloc, responder_form_url: validatedUrl!, connection_status: 'Connected' }
          : alloc
      );
    }

    res.status(201).json(created);
  });

  app.delete('/api/forms/:id', (req, res) => {
    const ctx = requireAuth(req, res);
    if (!ctx) return;
    const actor = ctx.effectiveUser;
    if ((actor.role !== 'CEO' && actor.role !== 'ADMIN') || !hasAnyPage(actor, ['master_db'])) {
      res.status(403).json({ error: 'حذف الفورمات متاح للإدارة فقط.' });
      return;
    }
    const formId = String(req.params.id || '');
    const before = salesForms.length;
    salesForms = salesForms.filter((f) => f.id !== formId);
    if (salesForms.length === before) {
      res.status(404).json({ error: 'الفورم غير موجود.' });
      return;
    }
    res.json({ deleted: true, id: formId });
  });

  // --- Units API (Role & Page-Permission Enforced) ---
  app.get('/api/units', (req, res) => {
    const ctx = requireAuth(req, res);
    if (!ctx) return;
    const actor = ctx.effectiveUser;
    if (!hasAnyPage(actor, ['dashboard', 'featured', 'finished', 'half_finished'])) {
      res.status(403).json({ error: 'ليس لديك صلاحية استعراض كتالوج الوحدات.' });
      return;
    }

    // Filter unit visibility based on allowed catalog pages
    const canSeeFinished =
      hasAnyPage(actor, ['finished', 'dashboard']) || hasAnyPage(actor, ['featured']);
    const canSeeHalf =
      hasAnyPage(actor, ['half_finished', 'dashboard']) || hasAnyPage(actor, ['featured']);

    const filteredUnits = units.filter((u) => {
      if (hasAnyPage(actor, ['dashboard'])) return true;
      if (u.is_featured && hasAnyPage(actor, ['featured'])) return true;
      if (u.finishing === 'متشطب' && hasAnyPage(actor, ['finished'])) return true;
      if (u.finishing === 'نصف تشطيب' && hasAnyPage(actor, ['half_finished'])) return true;
      return canSeeFinished && canSeeHalf;
    });

    const serialized = filteredUnits.map((u) => serializeUnitForActor(u, actor));
    res.json({
      results: serialized,
      count: serialized.length,
      role: actor.role,
    });
  });

  app.post('/api/units', (req, res) => {
    const ctx = requireAuth(req, res);
    if (!ctx) return;
    const actor = ctx.effectiveUser;
    if (!hasAnyPage(actor, ['featured', 'finished', 'half_finished', 'dashboard'])) {
      res.status(403).json({ error: 'ليس لديك صلاحية إضافة وحدات.' });
      return;
    }

    const body = req.body ?? {};
    const district = String(body.district || '').trim();
    const finishing = String(body.finishing || '').trim();
    const locationCategory = VALID_LOCATIONS.has(body.location_category)
      ? (body.location_category as LocationCategory)
      : district.includes('كمبوند') || district.includes('سوديك') || district.includes('المعادي')
        ? 'كمبوند'
        : district.includes('المنطقة')
          ? 'مناطق'
          : 'أحياء';
    const orientation: OrientationType = VALID_ORIENTATIONS.has(body.orientation)
      ? (body.orientation as OrientationType)
      : 'أمامي';
    const ownerName = String(body.owner_name || '').trim();
    const ownerPhone = String(body.owner_phone || '').trim();
    const areaSqm = Number(body.area_sqm);
    const priceEgp = Number(body.price_egp);
    const rooms = Number(body.rooms) || 3;
    const bathrooms = Number(body.bathrooms) || 2;

    if (!district || !VALID_FINISHINGS.has(finishing)) {
      res.status(400).json({ error: 'يرجى تحديد المنطقة ونوع التشطيب بشكل صحيح.' });
      return;
    }
    if (!ownerName || ownerPhone.length < 8) {
      res.status(400).json({ error: 'يرجى إدخال اسم المالك ورقم هاتف صحيح.' });
      return;
    }
    if (!Number.isFinite(areaSqm) || areaSqm < 40 || !Number.isFinite(priceEgp) || priceEgp < 500000) {
      res.status(400).json({ error: 'يرجى إدخال مساحة وسعر صحيحين للوحدة.' });
      return;
    }

    const requestedAlloc = salesAllocations.find((a) => a.id === body.sales_range_id);
    const actorAlloc = salesAllocations.find((a) => a.demo_user_id === actor.id);
    const fallbackAlloc =
      salesAllocations.find((a) => a.demo_user_id === 'mahmoud_sales') || salesAllocations[0];
    const targetAlloc =
      actor.role === 'SALES' ? actorAlloc || fallbackAlloc : requestedAlloc || actorAlloc || fallbackAlloc;

    const seqNum = Math.min(
      targetAlloc.range_start + targetAlloc.used_slots,
      targetAlloc.range_end
    );
    targetAlloc.used_slots = Math.min(
      targetAlloc.used_slots + 1,
      targetAlloc.range_end - targetAlloc.range_start + 1
    );

    const unitType = String(body.unit_type || 'شقة سكنية').trim().slice(0, 50);
    const nextCode = generateTopDealUnitCode({
      locationCategory,
      unitType,
      finishing: finishing as 'متشطب' | 'نصف تشطيب',
      orientation,
      sequenceNumber: seqNum,
    });

    const floor = String(body.floor || 'الدور الثاني').trim().slice(0, 50);
    const publicNotes = String(body.public_notes || 'وحدة مضافة حديثاً عبر بوابة توب ديل الشروق.')
      .trim()
      .slice(0, 600);

    const cover = finishing === 'متشطب' ? DEFAULT_IMG_FINISHED : DEFAULT_IMG_HALF;
    const waterMeter =
      body.utilities?.water_meter_type === 'عداد خاص' ||
      body.utilities?.water_meter_type === 'عداد عمومي' ||
      body.utilities?.water_meter_type === 'لا يوجد'
        ? body.utilities.water_meter_type
        : 'عداد عمومي';

    const newUnit: RawPropertyUnit = {
      id: units.length > 0 ? Math.max(...units.map((u) => u.id)) + 1 : 1,
      code: nextCode,
      title: `${unitType} ${finishing} (${orientation}) في ${district}`,
      unit_type: unitType,
      location_category: locationCategory,
      orientation,
      district,
      finishing: finishing as 'متشطب' | 'نصف تشطيب',
      is_featured: Boolean(body.is_featured),
      status: 'متاح',
      price_rating: 'سعر مميز',
      area_sqm: Math.round(areaSqm),
      floor,
      rooms: Math.min(Math.max(Math.round(rooms), 1), 10),
      bathrooms: Math.min(Math.max(Math.round(bathrooms), 1), 8),
      price_egp: Math.round(priceEgp),
      down_payment_egp: Math.round(priceEgp),
      installment_years: 0,
      utilities: {
        water: waterMeter !== 'لا يوجد',
        water_meter_type: waterMeter,
        electricity: Boolean(body.utilities?.electricity ?? true),
        gas: Boolean(body.utilities?.gas ?? false),
        elevator: Boolean(body.utilities?.elevator ?? true),
        garage: Boolean(body.utilities?.garage ?? true),
      },
      public_notes: publicNotes,
      private_admin_notes: `تم توليد الكود (${nextCode}) تلقائياً من نطاق ${targetAlloc.sales_name} (${targetAlloc.range_start}–${targetAlloc.range_end}) بواسطة ${actor.display_name}.`,
      owner_name: ownerName.slice(0, 120),
      owner_phone: ownerPhone.slice(0, 25),
      assigned_sales_id: targetAlloc.demo_user_id || actor.id,
      assigned_sales_name: targetAlloc.sales_name,
      cover_image_url: cover,
      gallery_urls: [cover, DEFAULT_IMG_FACADE],
      created_at: new Date().toISOString(),
    };

    units = [newUnit, ...units];
    res.status(201).json(serializeUnitForActor(newUnit, actor));
  });

  app.patch('/api/units/:id', (req, res) => {
    const ctx = requireAuth(req, res);
    if (!ctx) return;
    const actor = ctx.effectiveUser;
    if (actor.role === 'SALES') {
      res.status(403).json({ error: 'صلاحية تعديل حالة الوحدة متاحة للإدارة فقط.' });
      return;
    }

    const id = Number(req.params.id);
    const idx = units.findIndex((u) => u.id === id);
    if (idx === -1) {
      res.status(404).json({ error: 'الوحدة غير موجودة.' });
      return;
    }

    const { status, is_featured } = req.body ?? {};
    if (status !== undefined) {
      if (!VALID_UNIT_STATUSES.has(status)) {
        res.status(400).json({ error: 'حالة الوحدة غير صالحة.' });
        return;
      }
      units[idx].status = status;
    }
    if (is_featured !== undefined) {
      units[idx].is_featured = Boolean(is_featured);
    }

    res.json(serializeUnitForActor(units[idx], actor));
  });

  // --- Leads API ---
  app.get('/api/leads', (req, res) => {
    const ctx = requireAuth(req, res);
    if (!ctx) return;
    const actor = ctx.effectiveUser;
    if (!hasAnyPage(actor, ['leads', 'dashboard'])) {
      res.status(403).json({ error: 'ليس لديك صلاحية استعراض صفحة الليدز والعملاء.' });
      return;
    }

    const filtered =
      actor.role === 'SALES' ? leads.filter((l) => l.assigned_sales_id === actor.id) : leads;
    const serialized = filtered.map((l) => serializeLeadForActor(l, actor));
    res.json({
      results: serialized,
      count: serialized.length,
      role: actor.role,
    });
  });

  app.post('/api/leads', (req, res) => {
    const ctx = requireAuth(req, res);
    if (!ctx) return;
    const actor = ctx.effectiveUser;
    if (!hasAnyPage(actor, ['leads', 'dashboard'])) {
      res.status(403).json({ error: 'ليس لديك صلاحية إضافة عملاء في CRM.' });
      return;
    }

    const body = req.body ?? {};
    const clientName = String(body.client_name || '').trim();
    const clientPhone = String(body.client_phone || '').trim();
    const district = String(body.interest_district || '').trim();
    const budgetEgp = Number(body.budget_egp);
    const notes = String(body.notes || '').trim().slice(0, 500);

    if (!clientName || clientPhone.length < 8 || !district) {
      res.status(400).json({ error: 'يرجى إدخال اسم العميل ورقم الهاتف والمنطقة المطلوبة.' });
      return;
    }
    if (!Number.isFinite(budgetEgp) || budgetEgp < 500000) {
      res.status(400).json({ error: 'يرجى إدخال ميزانية صحيحة.' });
      return;
    }

    const assignedAcc =
      actor.role === 'SALES'
        ? actor
        : accounts.find((a) => a.id === 'mahmoud_sales') || accounts[2];

    const newLead: RawLead = {
      id: leads.length > 0 ? Math.max(...leads.map((l) => l.id)) + 1 : 1,
      ref_code: `TD-${Math.floor(9210 + Math.random() * 780)}`,
      client_name: clientName.slice(0, 120),
      client_phone: clientPhone.slice(0, 25),
      interest_district: district,
      budget_egp: Math.round(budgetEgp),
      status: 'جديد',
      assigned_sales_id: assignedAcc.id,
      assigned_sales_name: assignedAcc.display_name,
      notes: notes || 'طلب شراء جديد مسجل من بوابة توب ديل الشروق.',
      created_at: new Date().toISOString(),
    };

    leads = [newLead, ...leads];
    res.status(201).json(serializeLeadForActor(newLead, actor));
  });

  app.patch('/api/leads/:id', (req, res) => {
    const ctx = requireAuth(req, res);
    if (!ctx) return;
    const actor = ctx.effectiveUser;
    if (!hasAnyPage(actor, ['leads'])) {
      res.status(403).json({ error: 'ليس لديك صلاحية تعديل حالة العملاء.' });
      return;
    }

    const id = Number(req.params.id);
    const idx = leads.findIndex((l) => l.id === id);
    if (idx === -1) {
      res.status(404).json({ error: 'العميل غير موجود.' });
      return;
    }

    if (actor.role === 'SALES' && leads[idx].assigned_sales_id !== actor.id) {
      res.status(403).json({ error: 'غير مصرح لك بتعديل عميل غير مسند إليك.' });
      return;
    }

    const status = String(req.body?.status || '').trim() as LeadStatus;
    if (!VALID_LEAD_STATUSES.has(status)) {
      res.status(400).json({ error: 'حالة العميل غير صالحة.' });
      return;
    }

    leads[idx].status = status;
    res.json(serializeLeadForActor(leads[idx], actor));
  });

  // --- Phone Requests API ---
  app.get('/api/phone-requests', (req, res) => {
    const ctx = requireAuth(req, res);
    if (!ctx) return;
    const actor = ctx.effectiveUser;
    if (!hasAnyPage(actor, ['phone_requests', 'dashboard'])) {
      res.status(403).json({ error: 'ليس لديك صلاحية عرض طلبات الأرقام.' });
      return;
    }

    const visible =
      actor.role === 'SALES'
        ? phoneRequests.filter((r) => r.requested_by_id === actor.id)
        : phoneRequests;
    const sorted = [...visible].sort((a, b) => {
      if (a.status === 'PENDING' && b.status !== 'PENDING') return -1;
      if (a.status !== 'PENDING' && b.status === 'PENDING') return 1;
      return b.created_at.localeCompare(a.created_at);
    });
    res.json({
      results: sorted,
      pending_count: phoneRequests.filter((r) => r.status === 'PENDING').length,
    });
  });

  app.post('/api/phone-requests', (req, res) => {
    const ctx = requireAuth(req, res);
    if (!ctx) return;
    const actor = ctx.effectiveUser;

    const targetType = String(req.body?.target_type || '').toUpperCase();
    const targetRef = String(req.body?.target_ref || '').trim();
    const reason = String(req.body?.reason || '').trim().slice(0, 400);

    if (targetType !== 'UNIT' && targetType !== 'LEAD') {
      res.status(400).json({ error: 'نوع الطلب غير صالح.' });
      return;
    }
    if (!targetRef || reason.length < 4) {
      res.status(400).json({ error: 'يرجى كتابة سبب واضح لطلب الرقم.' });
      return;
    }

    let targetLabel = targetRef;
    if (targetType === 'UNIT') {
      const unit = units.find((u) => u.code === targetRef);
      if (!unit) {
        res.status(404).json({ error: 'كود الوحدة غير موجود.' });
        return;
      }
      targetLabel = `${unit.district} — ${unit.unit_type} ${unit.area_sqm}م²`;
    } else {
      const lead = leads.find((l) => l.ref_code === targetRef);
      if (!lead) {
        res.status(404).json({ error: 'كود العميل غير موجود.' });
        return;
      }
      targetLabel = `العميل ${lead.client_name} — ${lead.interest_district}`;
    }

    const existingPending = phoneRequests.find(
      (r) =>
        r.requested_by_id === actor.id &&
        r.target_type === targetType &&
        r.target_ref === targetRef &&
        r.status === 'PENDING'
    );
    if (existingPending) {
      res.status(200).json(existingPending);
      return;
    }

    const newReq: PhoneAccessRequest = {
      id: phoneRequests.length > 0 ? Math.max(...phoneRequests.map((r) => r.id)) + 1 : 1,
      request_code: `PR-2026-${104 + phoneRequests.length}`,
      requested_by_id: actor.id,
      requested_by_name: actor.display_name,
      target_type: targetType,
      target_ref: targetRef,
      target_label: targetLabel,
      reason,
      status: 'PENDING',
      decided_by_name: null,
      created_at: new Date().toISOString(),
      decided_at: null,
    };

    phoneRequests = [newReq, ...phoneRequests];
    res.status(201).json(newReq);
  });

  app.post('/api/phone-requests/:id/approve', (req, res) => {
    const ctx = requireAuth(req, res);
    if (!ctx) return;
    const actor = ctx.effectiveUser;
    if (
      (actor.role !== 'CEO' && actor.role !== 'ADMIN') ||
      !hasAnyPage(actor, ['phone_requests'])
    ) {
      res.status(403).json({ error: 'الموافقة على طلبات الأرقام متاحة للمدير التنفيذي والأدمن فقط.' });
      return;
    }

    const id = Number(req.params.id);
    const idx = phoneRequests.findIndex((r) => r.id === id);
    if (idx === -1) {
      res.status(404).json({ error: 'الطلب غير موجود.' });
      return;
    }

    phoneRequests[idx] = {
      ...phoneRequests[idx],
      status: 'APPROVED',
      decided_by_name: actor.display_name,
      decided_at: new Date().toISOString(),
    };
    res.json(phoneRequests[idx]);
  });

  app.post('/api/phone-requests/:id/reject', (req, res) => {
    const ctx = requireAuth(req, res);
    if (!ctx) return;
    const actor = ctx.effectiveUser;
    if (
      (actor.role !== 'CEO' && actor.role !== 'ADMIN') ||
      !hasAnyPage(actor, ['phone_requests'])
    ) {
      res.status(403).json({ error: 'رفض طلبات الأرقام متاحة للمدير التنفيذي والأدمن فقط.' });
      return;
    }

    const id = Number(req.params.id);
    const idx = phoneRequests.findIndex((r) => r.id === id);
    if (idx === -1) {
      res.status(404).json({ error: 'الطلب غير موجود.' });
      return;
    }

    phoneRequests[idx] = {
      ...phoneRequests[idx],
      status: 'REJECTED',
      decided_by_name: actor.display_name,
      decided_at: new Date().toISOString(),
    };
    res.json(phoneRequests[idx]);
  });

  // --- Executive Dashboard (Master Data Center) ---
  app.get('/api/dashboard', (req, res) => {
    const ctx = requireAuth(req, res);
    if (!ctx) return;
    const actor = ctx.effectiveUser;
    if (!hasAnyPage(actor, ['dashboard'])) {
      res.status(403).json({ error: 'لوحة المتابعة التنفيذية متاحة لمن يمتلك صلاحية لوحة المتابعة فقط.' });
      return;
    }
    const month = Number(req.query.month) || 12;
    const year = Number(req.query.year) || 2026;
    res.json(buildDashboardSummary(month, year));
  });

  app.patch('/api/dashboard/sqc', (req, res) => {
    const ctx = requireAuth(req, res);
    if (!ctx) return;
    const actor = ctx.effectiveUser;
    if (
      (actor.role !== 'CEO' && actor.role !== 'ADMIN') ||
      !hasAnyPage(actor, ['dashboard'])
    ) {
      res.status(403).json({ error: 'تعديل أرقام تقرير SQC متاح للمدير التنفيذي والأدمن فقط.' });
      return;
    }

    const body = req.body ?? {};
    const month = Number(body.month) || 12;
    const year = Number(body.year) || 2026;
    const rowId = String(body.row_id || '').trim();
    const dataset = getOrCreateMonthlyDataset(month, year);

    const idx = dataset.sqc_report.findIndex((r) => r.id === rowId);
    if (idx === -1) {
      res.status(404).json({ error: 'سجل السيلز غير موجود في تقرير SQC.' });
      return;
    }

    const parseNullableNum = (val: unknown): number | null => {
      if (val === null || val === '' || val === undefined) return null;
      const n = Number(val);
      return Number.isFinite(n) && n >= 0 ? Math.round(n) : 0;
    };

    const current = dataset.sqc_report[idx];
    const nextAds = Math.max(0, Math.round(Number(body.ads ?? current.ads) || 0));
    dataset.sqc_report[idx] = {
      ...current,
      ads: nextAds,
      data: body.data !== undefined ? parseNullableNum(body.data) : current.data,
      clients: body.clients !== undefined ? parseNullableNum(body.clients) : current.clients,
      visits: body.visits !== undefined ? parseNullableNum(body.visits) : current.visits,
    };

    res.json(buildDashboardSummary(month, year));
  });

  // --- Public Google Drive Folder Crawler & Photos/Videos Media Proxy ---
  app.get('/api/drive/public-catalog', async (req, res) => {
    try {
      const requested = String(req.query.folderId || req.query.url || '').trim();
      const folderId = sanitizeDriveFolderId(requested) || DEFAULT_PUBLIC_DRIVE_FOLDER_ID;
      const forceRefresh = req.query.refresh === '1' || req.query.refresh === 'true';
      const data = await crawlPublicDriveCatalog(folderId, forceRefresh);
      res.json(data);
    } catch (err) {
      res.status(502).json({
        error:
          err instanceof Error
            ? err.message
            : 'تعذر قراءة مجلد Google Drive. تأكد من أن المجلد مشترك للقراءة أو سجل الدخول بحساب Google.',
      });
    }
  });

  app.get('/api/drive/public-folder-media/:folderId', async (req, res) => {
    try {
      const folderId = sanitizeDriveFolderId(req.params.folderId);
      if (!folderId) {
        res.status(400).json({ error: 'معرّف مجلد Google Drive غير صالح.' });
        return;
      }
      const data = await fetchPublicDriveFolderMedia(folderId);
      res.json(data);
    } catch (err) {
      res.status(502).json({
        error: err instanceof Error ? err.message : 'تعذر تحميل الصور والفيديوهات من Google Drive.',
      });
    }
  });

  app.get('/api/drive/public-media-batch', async (req, res) => {
    try {
      const idsParam = String(req.query.ids || '').trim();
      const folderIds = idsParam
        .split(',')
        .map((x) => x.trim())
        .filter(Boolean)
        .slice(0, 24);
      const fast = req.query.fast === '1' || req.query.fast === 'true';
      const results = await fetchPublicDriveMediaBatch(folderIds, fast);
      res.setHeader('Cache-Control', 'public, max-age=300, stale-while-revalidate=600');
      res.json({ results });
    } catch (err) {
      res.status(502).json({
        error: err instanceof Error ? err.message : 'تعذر تحميل دفعة الوسائط من Google Drive.',
      });
    }
  });

  app.post('/api/drive/public-media-batch', async (req, res) => {
    try {
      const rawIds = Array.isArray(req.body?.folderIds) ? req.body.folderIds : [];
      const folderIds = rawIds.map((x: unknown) => String(x || '')).slice(0, 24);
      const fast = Boolean(req.body?.fast);
      const results = await fetchPublicDriveMediaBatch(folderIds, fast);
      res.json({ results });
    } catch (err) {
      res.status(502).json({
        error: err instanceof Error ? err.message : 'تعذر تحميل دفعة الوسائط من Google Drive.',
      });
    }
  });

  // --- Shared/Public Google Sheets Multi-Tab Workbook Proxy ---
  app.get('/api/sheets/public-workbook', async (req, res) => {
    try {
      const urlOrId = String(req.query.url || req.query.spreadsheetId || '').trim();
      const workbook = await readWorkbookForRequest(bearerFromHeader(req.headers.authorization), urlOrId);
      res.setHeader('Cache-Control', 'no-store');
      res.json(workbook);
    } catch (err) {
      if (err instanceof PublicSheetHttpError) {
        res.status(err.status).json({ error: err.message });
        return;
      }
      res.status(502).json({
        error:
          err instanceof Error
            ? err.message
            : 'تعذر قراءة جدول البيانات من Google Sheets.',
      });
    }
  });

  // --- Guest catalog: mother sheet inventory, allow-listed columns only (no owner data) ---
  app.get('/api/sheets/guest-catalog', async (_req, res) => {
    try {
      const workbook = await readGuestCatalogWorkbook();
      res.setHeader('Cache-Control', 'no-store');
      res.json(workbook);
    } catch (err) {
      const status = err instanceof PublicSheetHttpError ? err.status : 502;
      res.status(status).json({ error: err instanceof Error ? err.message : 'تعذر تحميل الوحدات.' });
    }
  });

  // --- Service account status (which email to share the sheets with) ---
  app.get('/api/sheets/service-account', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json({ configured: isServiceAccountConfigured(), email: getServiceAccountEmail() });
  });

  // --- Instant (auto-approved) owner phone reveal from the Admin Master Mother Database ---
  app.post('/api/units/owner-phone', express.json({ limit: '16kb' }), async (req, res) => {
    const out = await lookupUnitOwnerPhone(bearerFromHeader(req.headers.authorization), req.body || {});
    res.setHeader('Cache-Control', 'no-store');
    res.status(out.status).json(out.json);
  });

  // --- CRM entry → append a row into the rep's own report Google Sheet ---
  app.post('/api/sheets/rep-append', express.json({ limit: '64kb' }), async (req, res) => {
    const out = await appendRepSheetEntry(
      bearerFromHeader(req.headers.authorization),
      (req.body || {}) as RepSheetAppendBody
    );
    res.status(out.status).json(out.json);
  });

  // --- Rep Main Report as an editable grid (read tab / edit one cell) ---
  app.get('/api/sheets/rep-grid', async (req, res) => {
    const out = await readRepMainReportGrid(
      bearerFromHeader(req.headers.authorization),
      String(req.query.rep_key || ''),
      req.query.fresh === '1'
    );
    res.setHeader('Cache-Control', 'no-store');
    res.status(out.status).json(out.json);
  });
  app.post('/api/sheets/rep-cell', express.json({ limit: '16kb' }), async (req, res) => {
    const out = await updateRepMainReportCell(bearerFromHeader(req.headers.authorization), req.body || {});
    res.status(out.status).json(out.json);
  });

  // In-app mirror of a rep's report sheet (all visible tabs; rep/admin edit, managers view).
  app.get('/api/sheets/rep-book', async (req, res) => {
    const out = await readRepBook(bearerFromHeader(req.headers.authorization), {
      rep_key: String(req.query.rep_key || ''),
      tab: String(req.query.tab || ''),
      fresh: req.query.fresh === '1',
    });
    res.setHeader('Cache-Control', 'no-store');
    res.status(out.status).json(out.json);
  });
  app.post('/api/sheets/rep-op', express.json({ limit: '64kb' }), async (req, res) => {
    const out = await repSheetOp(bearerFromHeader(req.headers.authorization), req.body || {});
    res.status(out.status).json(out.json);
  });

  // Distributed leads: the sales manager's distribution sheet («العملاء»)
  app.get('/api/sheets/distributed-leads', async (req, res) => {
    const out = await readDistributedLeads(bearerFromHeader(req.headers.authorization), { fresh: req.query.fresh === '1' });
    res.setHeader('Cache-Control', 'no-store');
    res.status(out.status).json(out.json);
  });
  app.post('/api/sheets/distributed-op', express.json({ limit: '32kb' }), async (req, res) => {
    const out = await distributedOp(bearerFromHeader(req.headers.authorization), req.body || {});
    res.status(out.status).json(out.json);
  });

  // Presentation follow-up: booking sheet × marketing Drive folder
  app.get('/api/sheets/presentation-board', async (req, res) => {
    const out = await readPresentationBoard(bearerFromHeader(req.headers.authorization), { fresh: req.query.fresh === '1' });
    res.setHeader('Cache-Control', 'no-store');
    res.status(out.status).json(out.json);
  });
  app.post('/api/sheets/presentation-op', express.json({ limit: '32kb' }), async (req, res) => {
    const out = await presentationOp(bearerFromHeader(req.headers.authorization), req.body || {});
    res.status(out.status).json(out.json);
  });

  // --- Always-On Google Sheets / Forms Push Webhook (Google Apps Script) ---
  app.post('/api/sheets/webhook', (req, res) => {
    const check = verifySheetsWebhookSecret(req.headers);
    if (!check.ok) {
      res.status(check.status || 401).json({ error: check.error || 'Unauthorized' });
      return;
    }
    try {
      const summary = ingestSheetsWebhookPayload(req.body);
      res.json({ ok: true, ...summary });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'تعذر معالجة تحديث الشيت الوارد.',
      });
    }
  });

  app.get('/api/sheets/webhook-events', (req, res) => {
    const since = String(req.query.since || '').trim();
    res.json(getSheetsWebhookSnapshot(since));
  });

  // --- Gemini AI Request Matching for طلبات العملاء ---
  app.post('/api/ai/match-request', async (req, res) => {
    try {
      const body = req.body ?? {};
      const clientUnits = Array.isArray(body.units) && body.units.length > 0 ? body.units : units;
      const result = await matchRequestWithGemini({
        request_text: String(body.request_text || ''),
        client_name: body.client_name ? String(body.client_name) : undefined,
        interest_district: body.interest_district ? String(body.interest_district) : undefined,
        budget_egp: body.budget_egp !== undefined ? Number(body.budget_egp) : undefined,
        finishing: body.finishing ? String(body.finishing) : undefined,
        unit_type: body.unit_type ? String(body.unit_type) : undefined,
        min_area_sqm: body.min_area_sqm !== undefined ? Number(body.min_area_sqm) : undefined,
        rooms: body.rooms !== undefined ? Number(body.rooms) : undefined,
        units: clientUnits,
      });
      res.json(result);
    } catch (err) {
      if (err instanceof AiMatcherHttpError) {
        res.status(err.status).json({ error: err.message });
        return;
      }
      res.status(500).json({
        error:
          err instanceof Error
            ? err.message
            : 'حدث خطأ غير متوقع أثناء مطابقة الطلب بالذكاء الاصطناعي.',
      });
    }
  });

  // --- 2nd WhatsApp Bot: Weighted Priority Database Matching & Webhook ---
  app.post('/api/whatsapp/matching-bot', async (req, res) => {
    try {
      const body = req.body ?? {};
      const clientUnits = Array.isArray(body.units) && body.units.length > 0 ? body.units : units;
      const result = await runWhatsAppMatchingBot({
        message: String(body.message || ''),
        budget_egp: body.budget_egp !== undefined ? Number(body.budget_egp) : undefined,
        district: body.district ? String(body.district) : undefined,
        rooms: body.rooms !== undefined ? Number(body.rooms) : undefined,
        finishing: body.finishing ? String(body.finishing) : undefined,
        unit_type: body.unit_type ? String(body.unit_type) : undefined,
        area_sqm: body.area_sqm !== undefined ? Number(body.area_sqm) : undefined,
        bathrooms: body.bathrooms !== undefined ? Number(body.bathrooms) : undefined,
        location_category: body.location_category ? String(body.location_category) : undefined,
        weights: {
          price: Number(body.weights?.price ?? 40),
          location: Number(body.weights?.location ?? 35),
          rooms: Number(body.weights?.rooms ?? 25),
        },
        units: clientUnits,
        use_ai: body.use_ai !== false,
      });
      res.json(result);
    } catch (err) {
      res.status(500).json({
        error:
          err instanceof Error
            ? err.message
            : 'تعذر تشغيل بوت مطابقة الطلبات حالياً.',
      });
    }
  });

  // Meta WhatsApp Cloud API Webhook Verification
  // Data bot (Baileys) connection state — no QR here: the QR links the company number, it is shown only in the server terminal.
  app.get('/api/whatsapp/data-bot-status', (_req, res) => {
    const st = getBaileysBotStatus();
    res.json({ state: st.state, connected_as: st.me, handled: st.handled, last_error: st.lastError });
  });

  // QR to link the bot number — only from this computer (http://localhost:PORT/api/whatsapp/data-bot-qr).
  app.get(['/api/whatsapp/data-bot-qr', '/api/whatsapp/data-bot-q', '/qr'], async (req, res) => {
    const ip = req.socket.remoteAddress || '';
    const local = ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(ip) && !req.headers['x-forwarded-for'] && !req.headers['cf-connecting-ip'];
    if (!local) {
      res.status(403).send('Open this page on the server computer only.');
      return;
    }
    const st = getBaileysBotStatus();
    const img = st.qr ? await QRCode.toDataURL(st.qr, { width: 320, margin: 2 }) : '';
    res.type('html').send(`<!DOCTYPE html><html dir="rtl" lang="ar"><head><meta charset="utf-8"><meta http-equiv="refresh" content="15"><title>ربط بوت واتساب</title></head>
<body style="font-family:system-ui,sans-serif;text-align:center;padding:32px;background:#f8fafc">
<h2>ربط بوت واتساب — توب ديل</h2>
<p>الحالة: <b>${st.state}</b>${st.me ? ` · متصل على ${st.me}` : ''}</p>
${img ? `<img src="${img}" alt="QR"/><p>من موبايل رقم البوت: واتساب ← الأجهزة المرتبطة ← ربط جهاز ← امسح الكود. الصفحة بتتحدث كل 15 ثانية.</p>` : st.state === 'open' ? '<p>✅ البوت متصل وشغال.</p>' : st.state === 'off' ? '<p>البوت مش شغال — حط WHATSAPP_DATA_BOT=baileys في .env وأعد تشغيل السيرفر.</p>' : '<p>استنى ثواني…</p>'}
</body></html>`);
  });

  app.get('/api/whatsapp/webhook', (req, res) => {
    const mode = req.query['hub.mode'];
    const token = req.query['hub.verify_token'];
    const challenge = req.query['hub.challenge'];
    const expectedToken = (process.env.WHATSAPP_VERIFY_TOKEN || 'topdeal_match_bot').trim();
    if (mode === 'subscribe' && token === expectedToken) {
      res.status(200).send(String(challenge || 'OK'));
      return;
    }
    res.status(403).json({ error: 'Invalid WhatsApp webhook verify token' });
  });

  // Universal WhatsApp Bot Webhook (Meta Cloud API / Twilio / Evolution / n8n / Make)
  app.post('/api/whatsapp/webhook', async (req, res) => {
    try {
      const body = req.body ?? {};
      const metaMessage =
        body?.entry?.[0]?.changes?.[0]?.value?.messages?.[0]?.text?.body || '';
      const metaFrom =
        body?.entry?.[0]?.changes?.[0]?.value?.messages?.[0]?.from || '';
      const incomingText = String(
        metaMessage || body.Body || body.text || body.message || ''
      ).trim();
      const senderPhone = String(metaFrom || body.From || body.from || '').trim();

      if (!incomingText) {
        res.status(200).json({ ok: true, ignored: true });
        return;
      }

      const result = await runWhatsAppMatchingBot({
        message: incomingText,
        weights: {
          price: Number(body.weights?.price ?? 40),
          location: Number(body.weights?.location ?? 35),
          rooms: Number(body.weights?.rooms ?? 25),
        },
        units,
        use_ai: true,
      });

      // If Meta WhatsApp Cloud API credentials are configured, send outbound reply automatically
      const waToken = (process.env.WHATSAPP_ACCESS_TOKEN || '').trim();
      const waPhoneId = (process.env.WHATSAPP_PHONE_NUMBER_ID || '').trim();
      let sentViaCloudApi = false;
      if (waToken && waPhoneId && senderPhone) {
        const apiResp = await fetch(
          `https://graph.facebook.com/v21.0/${encodeURIComponent(waPhoneId)}/messages`,
          {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${waToken}`,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({
              messaging_product: 'whatsapp',
              to: senderPhone.replace(/\D/g, ''),
              type: 'text',
              text: { body: result.whatsapp_reply_text },
            }),
          }
        );
        sentViaCloudApi = apiResp.ok;
      }

      res.json({
        ok: true,
        from: senderPhone || null,
        sent_via_cloud_api: sentViaCloudApi,
        reply_text: result.whatsapp_reply_text,
        matches: result.matches,
        parsed_criteria: result.parsed_criteria,
      });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Webhook matching error',
      });
    }
  });

  // Vite dev middleware or production static assets
  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Top Deal Hub server running at http://0.0.0.0:${PORT}`);
    if (process.env.WHATSAPP_DATA_BOT === 'baileys') {
      startBaileysDataBot().catch((err) => console.error('[WhatsApp bot] failed to start:', err));
    }
  });
}

startServer();
