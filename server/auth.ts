import crypto from 'crypto';
import type { DemoUserProfile, PageKey, UserRole } from '../src/types.ts';
import { ROLE_DEFAULT_PAGES } from '../src/types.ts';
import { DEFAULT_RESPONDER_FORM_URL } from './topdealCodes.ts';

const SESSION_SECRET =
  process.env.SESSION_SECRET && process.env.SESSION_SECRET.trim().length >= 16
    ? process.env.SESSION_SECRET.trim()
    : crypto.randomBytes(32).toString('hex');

const TOKEN_TTL_MS = 1000 * 60 * 60 * 12; // 12 hours

export interface StoredAccount extends DemoUserProfile {
  password_hash: string | null; // "salt:hexDerivedKey" via scrypt
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string | null): boolean {
  if (!storedHash || !storedHash.includes(':')) return false;
  const [salt, keyHex] = storedHash.split(':');
  if (!salt || !keyHex) return false;
  const derived = crypto.scryptSync(password, salt, 64);
  const expected = Buffer.from(keyHex, 'hex');
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

interface TokenPayload {
  sub: string;
  email: string;
  role: UserRole;
  exp: number;
}

export function signBearerToken(account: StoredAccount): string {
  const payload: TokenPayload = {
    sub: account.id,
    email: account.email,
    role: account.role,
    exp: Date.now() + TOKEN_TTL_MS,
  };
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(encoded)
    .digest('base64url');
  return `${encoded}.${sig}`;
}

export function verifyBearerToken(token: string): TokenPayload | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  const expectedSig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(encoded)
    .digest('base64url');

  const sigBuf = Buffer.from(sig, 'utf8');
  const expBuf = Buffer.from(expectedSig, 'utf8');
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }

  try {
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as TokenPayload;
    if (!parsed.sub || !parsed.exp || parsed.exp < Date.now()) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function toPublicUser(account: StoredAccount): DemoUserProfile {
  return {
    id: account.id,
    username: account.username,
    email: account.email,
    display_name: account.display_name,
    role: account.role,
    sales_alias: account.sales_alias,
    title_ar: account.title_ar,
    allowed_pages: [...account.allowed_pages],
    is_active: account.is_active,
    range_start: account.range_start,
    range_end: account.range_end,
    responder_form_url: account.responder_form_url,
  };
}

export function createInitialAccounts(): StoredAccount[] {
  const envPass = (process.env.ADMIN_INITIAL_PASSWORD || '').trim();
  const initialHash = envPass.length >= 6 ? hashPassword(envPass) : null;

  return [
    {
      id: 'eng_emad',
      username: 'emad.hawary',
      email: 'topdealrealestate1@gmail.com',
      display_name: 'م. عماد الهواري',
      role: 'CEO',
      sales_alias: 'CEO',
      title_ar: 'المدير التنفيذي',
      allowed_pages: [...ROLE_DEFAULT_PAGES.CEO],
      is_active: true,
      password_hash: initialHash,
    },
    {
      id: 'mahmoud_admin',
      username: 'mahmoud.admin',
      email: 'admin@topdeal.investments',
      display_name: 'Mahmoud - Admin',
      role: 'ADMIN',
      sales_alias: 'Administration',
      title_ar: 'مدير العمليات والبيانات',
      allowed_pages: [...ROLE_DEFAULT_PAGES.ADMIN],
      is_active: true,
      range_start: 901,
      range_end: 950,
      responder_form_url: DEFAULT_RESPONDER_FORM_URL,
      password_hash: initialHash,
    },
    {
      id: 'mahmoud_sales',
      username: 'mahmoud.tawfik',
      email: 'mahmoud@topdeal.investments',
      display_name: 'Mahmoud Tawfik',
      role: 'SALES',
      sales_alias: 'Mahmoud Tawfik',
      title_ar: 'استشاري مبيعات أول (نطاق 801–850)',
      allowed_pages: [...ROLE_DEFAULT_PAGES.SALES],
      is_active: true,
      range_start: 801,
      range_end: 850,
      responder_form_url: DEFAULT_RESPONDER_FORM_URL,
      password_hash: initialHash,
    },
    {
      id: 'mohamed_ayman',
      username: 'm.ayman',
      email: 'ayman@topdeal.investments',
      display_name: 'M.Ayman (محمد أيمن)',
      role: 'SALES',
      sales_alias: 'M.Ayman',
      title_ar: 'استشاري مبيعات (نطاق 101–150)',
      allowed_pages: ['featured', 'finished', 'leads', 'phone_requests', 'master_db'],
      is_active: true,
      range_start: 101,
      range_end: 150,
      responder_form_url: `${DEFAULT_RESPONDER_FORM_URL}&entry.sales=M.Ayman`,
      password_hash: initialHash,
    },
    {
      id: 'seif_eldin',
      username: 'saif',
      email: 'saif@topdeal.investments',
      display_name: 'م. سيف الدين (saif)',
      role: 'SALES',
      sales_alias: 'saif',
      title_ar: 'قائد فريق مبيعات (نطاق 201–250)',
      allowed_pages: [...ROLE_DEFAULT_PAGES.SALES],
      is_active: true,
      range_start: 201,
      range_end: 250,
      responder_form_url: `${DEFAULT_RESPONDER_FORM_URL}&entry.sales=saif`,
      password_hash: initialHash,
    },
  ];
}

export const VALID_PAGE_KEYS = new Set<PageKey>([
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
]);

export function sanitizePageList(pages: unknown, role: UserRole): PageKey[] {
  if (!Array.isArray(pages)) return [...ROLE_DEFAULT_PAGES[role]];
  const filtered = Array.from(
    new Set(pages.filter((p): p is PageKey => typeof p === 'string' && VALID_PAGE_KEYS.has(p as PageKey)))
  );
  if (filtered.length === 0) return [...ROLE_DEFAULT_PAGES[role]];
  return filtered;
}
