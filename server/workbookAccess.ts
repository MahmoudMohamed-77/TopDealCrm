/**
 * Access control for reading Google Sheets through the server.
 *  - Anonymous callers: only sheets that are already public ("Anyone with the link").
 *  - Signed-in staff: also PRIVATE sheets shared with the service account.
 *  - Admin Master Mother Database for non-admins: owner name / phone columns are removed here,
 *    on the server, so phones never reach a sales browser in bulk.
 */
import { PRESENTATION_EMPLOYEES_DIRECTORY } from '../src/data/topdealDefaults.ts';
import { REP_REPORT_SHEETS, SHEET_WRITE_ADMIN_EMAILS } from '../src/data/repReportSheets.ts';
import { verifyFirebaseIdToken } from './firebaseTokenVerify.ts';
import {
  isServiceAccountConfigured,
  normHeader,
  readCellBackgrounds,
  type TabCellFlags,
} from './googleServiceAccount.ts';
import {
  extractGoogleSpreadsheetId,
  fetchPublicGoogleWorkbook,
  PublicSheetHttpError,
  type PublicWorkbookResponse,
} from './publicSheetsProxy.ts';

export function motherSheetId(): string {
  const raw = (process.env.MASTER_MOTHER_SHEET_ID || process.env.MASTER_MOTHER_SHEET_URL || '').trim();
  return raw.match(/\/d\/([a-zA-Z0-9-_]{20,})/)?.[1] || raw;
}

function extraEmails(name: string): string[] {
  return (process.env[name] || '')
    .split(',')
    .map((x) => x.trim().toLowerCase())
    .filter(Boolean);
}

export function isAdminEmail(email: string): boolean {
  const e = email.toLowerCase();
  return SHEET_WRITE_ADMIN_EMAILS.includes(e) || extraEmails('ADMIN_EMAILS').includes(e);
}

/** Everyone who works at Top Deal (admins, reps, leaders). Viewers are not in these lists. */
export function isStaffEmail(email: string): boolean {
  const e = email.toLowerCase();
  return (
    isAdminEmail(e) ||
    extraEmails('STAFF_EMAILS').includes(e) ||
    Object.keys(PRESENTATION_EMPLOYEES_DIRECTORY).some((k) => k.toLowerCase() === e) ||
    REP_REPORT_SHEETS.some((r) => r.login_emails.some((x) => x.toLowerCase() === e))
  );
}

// Mother DB headers are e.g. "اسم المالك:" / "رقم التواصل:" / "رقم تواصل". ("المعلومات الخاصة بالسيلز"
// is information meant FOR the sales team, so it stays visible.)
const PII_HEADER = /اسم المالك|^المالك|owner|رقم المالك|تواصل|تليفون|موبايل|الهاتف|phone|mobile|واتس|whats/;

// Egyptian mobile anywhere in a cell (01xxxxxxxxx, 1xxxxxxxxx, +20 / 0020 prefixes, spaces allowed).
const EG_MOBILE = /(?:\+?\s*20|0020)?\s*0?\s*1\s*[0125](?:\s*\d){8}(?!\d)/g;

/**
 * Hides owner PII from a workbook for non-admins:
 *  1) any column under a PII header ("اسم المالك" / "رقم التواصل" / …) — header rows are detected
 *     anywhere in a tab, because some tabs (e.g. "Analysis Control") embed tables lower down;
 *  2) a value backstop: any Egyptian mobile number left in any cell is masked.
 */
export function redactOwnerColumns(wb: PublicWorkbookResponse): PublicWorkbookResponse {
  return {
    ...wb,
    tabs: wb.tabs.map((tab) => {
      let piiCols: number[] = [];
      const rows = tab.rows.map((r) => {
        const cells = r.map((c) => String(c ?? ''));
        const headerPii = cells
          .map((h, i) => (h.trim().length > 0 && h.length <= 40 && PII_HEADER.test(normHeader(h)) ? i : -1))
          .filter((i) => i !== -1);
        // A real table header also has a code column ("Code" / "Codes:" / "الكود") — a data row whose
        // notes merely mention "تواصل" must NOT be mistaken for a header (it would stay unredacted).
        const hasCodeCell = cells.some((h) => /^(code|codes|كود|الكود)\s*:?$/.test(normHeader(h)));
        if (headerPii.length > 0 && hasCodeCell && cells.filter((c) => c.trim()).length >= 3) {
          piiCols = headerPii; // a new table header: its PII columns apply to the rows below it
          return cells;
        }
        return cells.map((c, ci) => {
          if (!c) return c;
          if (piiCols.includes(ci)) return '•••';
          return c.replace(EG_MOBILE, (m) => (m.replace(/\D/g, '').length >= 10 ? '•••' : m));
        });
      });
      return { ...tab, rows };
    }),
  };
}

export async function readWorkbookForRequest(
  authorization: string,
  urlOrId: string
): Promise<PublicWorkbookResponse> {
  let email = '';
  let why = '';
  if (authorization) {
    try {
      email = (await verifyFirebaseIdToken(authorization)).email;
    } catch (err) {
      email = '';
      why = err instanceof Error ? err.message : String(err);
    }
  } else {
    why = 'no login token sent';
  }
  const staff = Boolean(email) && isStaffEmail(email);
  if (!staff) {
    const id0 = extractGoogleSpreadsheetId(urlOrId).spreadsheetId;
    console.warn(`[sheets-access] ${String(id0 || "").slice(0, 8)}… as ${email || 'anonymous'} → public only (${why || 'email not in staff list'})`);
  }
  let wb: PublicWorkbookResponse;
  try {
    wb = await fetchPublicGoogleWorkbook(urlOrId, { allowServiceAccount: staff });
  } catch (err) {
    // Say exactly why the private read was not possible (deploy misconfig vs. login vs. sharing).
    if (err instanceof PublicSheetHttpError && err.status === 403) {
      let reason: string;
      if (!staff && !email) {
        reason = `السيرفر لم يتعرف على تسجيل دخولك (${why || 'بدون توكن'}) — سجّل خروج ثم دخول مرة أخرى.`;
      } else if (!staff) {
        reason = `الحساب ${email} غير موجود في قائمة الموظفين — أضفه في متغير STAFF_EMAILS أو ADMIN_EMAILS على السيرفر.`;
      } else if (!isServiceAccountConfigured()) {
        reason =
          'مفتاح Service Account غير مضبوط على السيرفر — أضف المتغير GOOGLE_SERVICE_ACCOUNT_JSON (محتوى ملف service-account.json) في Vercel ← Settings ← Environment Variables ثم Redeploy.';
      } else {
        reason = err.message;
      }
      throw new PublicSheetHttpError(403, reason);
    }
    throw err;
  }
  const id = extractGoogleSpreadsheetId(urlOrId).spreadsheetId;
  const mother = motherSheetId();
  if (mother && id === mother && staff) {
    try {
      const flags = await getMotherCellFlags(mother);
      wb.cellFlags = flags;
    } catch (err) {
      // colours are an extra — the values still sync
      console.warn('[mother flags] no colour marks this sync:', err instanceof Error ? err.message : err);
    }
  }
  if (mother && id === mother && !isAdminEmail(email)) return redactOwnerColumns(wb);
  return wb;
}

let flagsCache: { at: number; id: string; flags: TabCellFlags[] } | null = null;
let flagsInFlight: Promise<TabCellFlags[]> | null = null;
/** Duplicate / error colour marks of the mother sheet, shared by all users for ~45s. */
async function getMotherCellFlags(id: string): Promise<TabCellFlags[]> {
  if (flagsCache && flagsCache.id === id && Date.now() - flagsCache.at < 45_000) return flagsCache.flags;
  if (flagsInFlight) return flagsInFlight;
  // One retry (a 429 right after a burst of reads is common), then the last good marks — without
  // them the app falls back to its own duplicate rule and the numbers stop matching the sheet.
  flagsInFlight = readCellBackgrounds(id)
    .catch(async (err) => {
      console.warn('[mother flags] read failed, retrying:', err instanceof Error ? err.message : err);
      await new Promise((r) => setTimeout(r, 2_500));
      return readCellBackgrounds(id);
    })
    .then((flags) => {
      flagsCache = { at: Date.now(), id, flags };
      return flags;
    })
    .catch((err) => {
      if (flagsCache && flagsCache.id === id) {
        console.warn('[mother flags] using last good marks:', err instanceof Error ? err.message : err);
        return flagsCache.flags;
      }
      throw err;
    })
    .finally(() => {
      flagsInFlight = null;
    });
  return flagsInFlight;
}

// ---------------------------------------------------------------------------------------------
// Guest (VIEWER) catalog: the mother sheet's INVENTORY tabs only, with an allow-list of columns.
// Owner name / phone / notes / sales names never leave the server. Reads only the configured
// mother sheet (no caller-supplied id), so it cannot be used to read any other private sheet.
// ---------------------------------------------------------------------------------------------
const GUEST_ALLOWED_HEADER =
  /^(code|codes|كود|الكود)|نوع الوحدة|نوع الوحده|الحاله|المساحه|مساحه|غرفه|نوع العقار|type|الموقع|location|المكان|العنوان|الشقة في منطقة|المنطقة|منطقة|الحي|الكمبوند|district|الاتجاه|الواجهة|orientation|التشطيب|نوع الشقة|finishing|ميا|water|كهرب|electric|غاز|gas|اسانسير|أسانسير|مصعد|elevator|جراج|garage|الدور|الادوار|floor|غرف|غرفة|rooms|حمام|bath|المساحة|مساحة|area|السعر|سعر|price|الحالة|status|صور|photo|drive|تقييم|مميز|لقطة|featured|rating/;
const GUEST_BLOCKED_HEADER = /المالك|owner|تواصل|تليفون|موبايل|الهاتف|phone|mobile|واتس|whats|ملاحظ|notes|ملحوظ|تفاصيل|وصف|السيلز|sales|توكيل|خاص|alert|update/;

function guestFilterTab(rows: string[][]): string[][] {
  let headerIdx = -1;
  for (let i = 0; i < Math.min(rows.length, 10); i++) {
    if ((rows[i] || []).some((c) => /^(code|codes|كود|الكود)\s*:?$/.test(normHeader(String(c ?? ''))) || normHeader(String(c ?? '')).includes('الكود'))) {
      headerIdx = i;
      break;
    }
  }
  if (headerIdx === -1) return [];
  // Test both the raw and the normalised header (normHeader turns «ة» into «ه», «أ» into «ا»).
  const header = rows[headerIdx].map((h) => {
    const raw = String(h ?? '').trim().toLowerCase();
    return [raw, normHeader(raw)];
  });
  const allowed = new Set(
    header
      .map(([raw, norm], i) =>
        // The rep's name (not "المعلومات الخاصة بالسيلز") — guests contact that rep.
        raw && /^اسم السيلز/.test(norm) ? i :
        raw &&
        (GUEST_ALLOWED_HEADER.test(raw) || GUEST_ALLOWED_HEADER.test(norm)) &&
        !GUEST_BLOCKED_HEADER.test(raw) &&
        !GUEST_BLOCKED_HEADER.test(norm)
          ? i
          : -1
      )
      .filter((i) => i !== -1)
  );
  return rows.slice(headerIdx).map((r, ri) =>
    (r || []).map((c, ci) => {
      if (!allowed.has(ci)) return '';
      const v = String(c ?? '');
      return ri === 0 ? v : v.replace(EG_MOBILE, (m) => (m.replace(/\D/g, '').length >= 10 ? '•••' : m));
    })
  );
}

let guestCache: { at: number; wb: PublicWorkbookResponse } | null = null;
let guestInFlight: Promise<PublicWorkbookResponse> | null = null;

/** Safe, cached (~60s) unit list of the mother sheet for guests. */
export async function readGuestCatalogWorkbook(): Promise<PublicWorkbookResponse> {
  const id = motherSheetId();
  if (!id) throw new PublicSheetHttpError(503, 'MASTER_MOTHER_SHEET_ID غير مضبوط على السيرفر.');
  if (!isServiceAccountConfigured()) {
    throw new PublicSheetHttpError(503, 'مفتاح Service Account غير مضبوط على السيرفر.');
  }
  if (guestCache && Date.now() - guestCache.at < 60_000) return guestCache.wb;
  if (guestInFlight) return guestInFlight;
  guestInFlight = fetchPublicGoogleWorkbook(id, { allowServiceAccount: true })
    .then((full) => {
      const tabs = full.tabs
        .filter((t) => !/index|analysis|dashboard/i.test(t.title))
        .map((t) => ({ title: t.title, rows: guestFilterTab(t.rows) }))
        .filter((t) => t.rows.length > 1);
      const wb: PublicWorkbookResponse = {
        spreadsheetId: 'guest',
        spreadsheetTitle: 'Top Deal Catalog',
        locale: full.locale,
        tabs,
        fetchedAt: full.fetchedAt,
      };
      guestCache = { at: Date.now(), wb };
      return wb;
    })
    .finally(() => {
      guestInFlight = null;
    });
  return guestInFlight;
}
