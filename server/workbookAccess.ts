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
    } catch {
      // colours are an extra — the values still sync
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
  flagsInFlight = readCellBackgrounds(id)
    .then((flags) => {
      flagsCache = { at: Date.now(), id, flags };
      return flags;
    })
    .finally(() => {
      flagsInFlight = null;
    });
  return flagsInFlight;
}
