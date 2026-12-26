/**
 * Presentation follow-up: the "Presentation Booking" Google Sheet (the bookings the reps register)
 * checked against the marketing Drive folder, where every presentation is uploaded into a folder
 * named by the unit code.
 *
 *   code has a Drive folder  → presentation done  (files, uploader, montage status from the sheet)
 *   no folder yet            → "Missing Presentation"
 *
 * The sheet stays the database: bookings made in the app are appended to it, and edits from the app
 * are written straight into it (booking fields: the rep who owns the booking + admin; montage
 * columns: admin).
 */
import { isLoginEmailForSalesEmail, REPORT_MIRROR_EDIT_ADMINS, REPORT_MIRROR_VIEW_ONLY } from '../src/data/repReportSheets.js';
import {
  appendRowByHeaders,
  normHeader,
  readSpreadsheetLayout,
  readTabGridFull,
  SheetsAccessError,
  updateCellChecked,
  type ColumnValidation,
  type SheetTabInfo,
} from './googleServiceAccount.js';
import { AuthError, verifyFirebaseIdToken } from './firebaseTokenVerify.js';
import { isAdminEmail, isStaffEmail } from './workbookAccess.js';

type Result = { status: number; json: Record<string, unknown> };

const SHEET_ID = (process.env.PRESENTATION_SHEET_ID || '1HbMQrOMW9-ybE6RGqWHDVUbnPYccoLvRKYrB4UpBELc').trim();
const BOOKING_GID = Number(process.env.PRESENTATION_BOOKING_GID || 795518571);
const FOLDER_ID = (process.env.PRESENTATION_FOLDER_ID || '1vj1e0zmsaLvAdHZJnkI915h4Q7xCwkoH').trim();
/** Marketing's own sheet (Matched / Missing tabs, montage status). Optional — set when shared. */
const MARKETING_SHEET_ID = (process.env.PRESENTATION_MARKETING_SHEET_ID || '').trim().match(/[\w-]{25,}/)?.[0] || '';

export const PRESENTATION_SHEET_URL = `https://docs.google.com/spreadsheets/d/${SHEET_ID}/edit`;
export const PRESENTATION_FOLDER_URL = `https://drive.google.com/drive/folders/${FOLDER_ID}`;

// ---------------------------------------------------------------- columns

type Field =
  | 'code'
  | 'bookedAt'
  | 'date'
  | 'time'
  | 'employee'
  | 'email'
  | 'client'
  | 'notes'
  | 'status'
  | 'filesCount'
  | 'folderLink'
  | 'uploadedBy'
  | 'firstUpload'
  | 'lastUpload'
  | 'lastChecked'
  | 'montageStatus'
  | 'montageNotes'
  | 'editor'
  | 'publisher';

// Order matters: the more specific headers are claimed first (e.g. "ملاحظات المونتاج" before "Notes").
const FIELD_PATTERNS: Array<[Field, RegExp]> = [
  ['montageStatus', /حاله المونتاج|montage status|editing status/],
  ['montageNotes', /ملاحظات المونتاج|montage notes|editing notes/],
  ['editor', /^المونتير|مين هيمنتج|اللي هيمنتج|^editor$|^montage by|^monteur/],
  ['publisher', /الناشر|publisher|^posted by|^published by/],
  ['code', /^code$|^unit code$|^كود|^الكود/],
  ['bookedAt', /تاكيد الحجز|booked at|confirmed at|^timestamp/],
  ['date', /presentation d|^موعد|^date$|^تاريخ|^التاريخ|^booking date/],
  ['time', /^time$|^الساعه|^الوقت|^ميعاد|time slot/],
  ['email', /email|e-mail|الايميل|ايميل/],
  ['employee', /^employee|^sales|^السيلز|^الموظف|^الاسم|^اسم/],
  ['client', /client|العميل/],
  ['notes', /^notes?$|^ملاحظات$|^ملاحظه$/],
  ['status', /^status$|^الحاله$/],
  ['filesCount', /files count|عدد الملفات/],
  ['folderLink', /folder link|لينك الفولدر/],
  ['uploadedBy', /uploaded by|رفعه|اللي رفع/],
  ['firstUpload', /first upload/],
  ['lastUpload', /last upload/],
  ['lastChecked', /last checked/],
];

type ColMap = Partial<Record<Field, number>>;

export function mapColumns(header: string[]): ColMap {
  const out: ColMap = {};
  const used = new Set<number>();
  const norm = header.map((h) => normHeader(h));
  for (const [field, re] of FIELD_PATTERNS) {
    const col = norm.findIndex((h, i) => h && !used.has(i) && re.test(h));
    if (col !== -1) {
      out[field] = col;
      used.add(col);
    }
  }
  return out;
}

/** Codes look like FA100514 / DFA500102 / KF300049. */
const CODE_RE = /\b([A-Z]{1,4}\d{4,8})\b/g;
const normCode = (v: string) => String(v || '').trim().toUpperCase().replace(/\s+/g, '');
function codesIn(v: string): string[] {
  return [...String(v || '').toUpperCase().matchAll(CODE_RE)].map((m) => m[1]);
}

/** "2026-12-19 13:00" → "13:00" ("" when the cell holds no time). */
function timeOf(raw: string): string {
  const m = String(raw || '').match(/\b(\d{1,2}):(\d{2})(?::\d{2})?\s*(am|pm|ص|م)?/i);
  if (!m) return '';
  let h = Number(m[1]);
  const ap = (m[3] || '').toLowerCase();
  if ((ap === 'pm' || ap === 'م') && h < 12) h += 12;
  if ((ap === 'am' || ap === 'ص') && h === 12) h = 0;
  return `${String(h).padStart(2, '0')}:${m[2]}`;
}

function cairoNowText(): string {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Africa/Cairo',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
    })
      .formatToParts(new Date())
      .map((x) => [x.type, x.value])
  );
  return `${p.year}-${p.month}-${p.day} ${p.hour}:${p.minute}:${p.second}`;
}

/** "2026/12/20", "20/12/2026", "2026-12-20 …" → "2026-12-20" ("" when not a date). */
export function dateKeyOf(raw: string): string {
  const s = String(raw || '').trim();
  let m = s.match(/^(\d{4})[/-](\d{1,2})[/-](\d{1,2})/);
  if (m) return `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`;
  m = s.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})/);
  if (m) return `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  return '';
}

// ---------------------------------------------------------------- Drive

interface DriveFolder {
  name: string;
  id: string;
  url: string;
  modified: string;
  codes: string[];
}

let driveCache: { at: number; folders: DriveFolder[] } | null = null;
const DRIVE_MS = 2 * 60_000;

async function fetchFolderHtml(folderId: string): Promise<string> {
  const res = await fetch(`https://drive.google.com/embeddedfolderview?id=${encodeURIComponent(folderId)}#list`, {
    headers: {
      'User-Agent':
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
      'Accept-Language': 'en-US,en;q=0.9',
    },
  });
  if (!res.ok) throw new Error(`Google Drive ${res.status}`);
  return res.text();
}

function parseEntries(html: string): Array<{ href: string; title: string; modified: string }> {
  const out: Array<{ href: string; title: string; modified: string }> = [];
  const re = /<a href="([^"]+)"[^>]*>[\s\S]*?flip-entry-title">([^<]*)<[\s\S]*?flip-entry-last-modified"><div>([^<]*)</g;
  for (const m of html.matchAll(re)) {
    out.push({ href: m[1].replace(/&amp;/g, '&'), title: m[2].replace(/&amp;/g, '&').trim(), modified: m[3].trim() });
  }
  return out;
}

/** The marketing folder's sub-folders (one per unit code). Public folder: no API quota used. */
async function readDriveFolders(fresh = false): Promise<DriveFolder[]> {
  if (!fresh && driveCache && Date.now() - driveCache.at < DRIVE_MS) return driveCache.folders;
  try {
    const entries = parseEntries(await fetchFolderHtml(FOLDER_ID));
    const folders = entries
      .map((e) => ({ ...e, id: e.href.match(/\/folders\/([\w-]+)/)?.[1] || '' }))
      .filter((e) => e.id)
      .map((e) => ({
        name: e.title,
        id: e.id,
        url: `https://drive.google.com/drive/folders/${e.id}`,
        modified: e.modified,
        codes: codesIn(e.title),
      }));
    driveCache = { at: Date.now(), folders };
    return folders;
  } catch (err) {
    if (driveCache) return driveCache.folders; // keep the last good list
    throw err;
  }
}

const countCache = new Map<string, { at: number; n: number }>();
/** Number of files in one presentation folder (cached 10 min). */
async function folderFileCount(folderId: string): Promise<number | null> {
  const hit = countCache.get(folderId);
  if (hit && Date.now() - hit.at < 10 * 60_000) return hit.n;
  try {
    const n = parseEntries(await fetchFolderHtml(folderId)).length;
    countCache.set(folderId, { at: Date.now(), n });
    return n;
  } catch {
    return hit?.n ?? null;
  }
}

async function mapLimit<T, R>(items: T[], limit: number, fn: (x: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let i = 0;
  await Promise.all(
    Array.from({ length: Math.min(limit, items.length) }, async () => {
      while (i < items.length) {
        const k = i++;
        out[k] = await fn(items[k]);
      }
    })
  );
  return out;
}

// ---------------------------------------------------------------- sheet

interface TabRead {
  sid: string;
  title: string;
  sheetId: number;
  values: string[][];
  headerIdx: number;
  cols: ColMap;
  formulaCells: Array<[number, number]>;
  lockedCols: number[];
  validations: Record<number, ColumnValidation>;
}

async function readTab(sid: string, tab: SheetTabInfo): Promise<TabRead | null> {
  const g = await readTabGridFull(sid, tab.title);
  if (g.headerIdx === -1) return null;
  return {
    sid,
    title: tab.title,
    sheetId: tab.sheetId,
    values: g.values,
    headerIdx: g.headerIdx,
    cols: mapColumns(g.values[g.headerIdx] || []),
    formulaCells: g.formulaCells,
    lockedCols: g.lockedCols,
    validations: g.validations,
  };
}

/**
 * Which tab is which:
 *  - booking  = the tab of the shared link (gid), or one named "booking"/"حجز", holding Code + Employee
 *  - matched  = the marketing tab with Folder Link / Files Count (montage status lives there)
 *  - missing  = the tab named "missing"
 */
function classify(tabs: TabRead[]) {
  const isMatched = (t: TabRead) => t.cols.folderLink !== undefined || t.cols.filesCount !== undefined;
  const isMissing = (t: TabRead) => /missing/i.test(t.title);
  const matched = tabs.find(isMatched) || null;
  const missing = tabs.find((t) => isMissing(t) && t !== matched) || null;
  const bookingCandidates = tabs.filter((t) => t !== matched && t !== missing && t.cols.code !== undefined);
  const booking =
    bookingCandidates.find((t) => t.sid === SHEET_ID && t.sheetId === BOOKING_GID) ||
    bookingCandidates.find((t) => t.sid === SHEET_ID) ||
    bookingCandidates.find((t) => /booking|حجز|بوكينج/i.test(t.title)) ||
    bookingCandidates.find((t) => t.cols.employee !== undefined || t.cols.email !== undefined) ||
    null;
  return { booking, matched, missing };
}

/** Visible tabs of the booking sheet (+ marketing's sheet when configured). */
async function readAllTabs(fresh: boolean): Promise<TabRead[]> {
  const read = async (sid: string, optional: boolean) => {
    try {
      const layout = await readSpreadsheetLayout(sid, fresh);
      const tabs = await Promise.all(layout.tabs.filter((t) => !t.hidden).map((t) => readTab(sid, t).catch(() => null)));
      return tabs.filter(Boolean) as TabRead[];
    } catch (err) {
      if (optional) return []; // marketing sheet not shared yet: the board still works from Drive
      throw err;
    }
  };
  const own = await read(SHEET_ID, false);
  const mkt = MARKETING_SHEET_ID && MARKETING_SHEET_ID !== SHEET_ID ? await read(MARKETING_SHEET_ID, true) : [];
  return [...own, ...mkt];
}

// ---------------------------------------------------------------- board

export interface PresentationRow {
  key: string;
  tab: string;
  row: number; // 0-based grid row in `tab`
  code: string;
  date: string; // as shown in the sheet
  date_key: string; // YYYY-MM-DD
  time: string;
  booked_at: string;
  employee: string;
  email: string;
  client: string;
  notes: string;
  done: boolean;
  folder: { name: string; url: string; modified: string } | null;
  files_count: number | null;
  uploaded_by: string;
  first_upload: string;
  last_upload: string;
  montage_status: string;
  montage_notes: string;
  editor: string;
  publisher: string;
  /** where each editable value lives (tab/row/col/current value) */
  cells: Partial<Record<Field, { sid: string; tab: string; row: number; col: number; value: string; locked: boolean }>>;
  can_edit: boolean;
}

const cache: { at: number; json: Record<string, unknown> | null } = { at: 0, json: null };
const CACHE_MS = 45_000;

function sheetError(err: unknown): Result {
  if (err instanceof AuthError) return { status: 401, json: { error: err.message } };
  if (err instanceof SheetsAccessError) {
    if (err.status === 403)
      return {
        status: 403,
        json: {
          error:
            'شيت البرزنتيشن مش متشارك مع حساب الخدمة — اعمل Share للإيميل topdeal-sheets@gen-lang-client-0292060553.iam.gserviceaccount.com كـ Editor.',
          sheet_url: PRESENTATION_SHEET_URL,
        },
      };
    return { status: err.status, json: { error: err.message } };
  }
  return { status: 500, json: { error: err instanceof Error ? err.message : 'تعذر قراءة شيت البرزنتيشن.' } };
}

type Role = 'admin' | 'manager' | 'staff';
async function whoIs(authorization: string): Promise<{ email: string; role: Role } | Result> {
  const user = await verifyFirebaseIdToken(authorization);
  const email = (user.email || '').toLowerCase();
  if (isAdminEmail(email) || REPORT_MIRROR_EDIT_ADMINS.includes(email)) return { email, role: 'admin' };
  if (REPORT_MIRROR_VIEW_ONLY.includes(email)) return { email, role: 'manager' };
  if (isStaffEmail(email)) return { email, role: 'staff' };
  return { status: 403, json: { error: 'ليس لديك صلاحية على متابعة البرزنتيشن.' } };
}

const cellAt = (t: TabRead, r: number, f: Field) => {
  const c = t.cols[f];
  return c === undefined ? '' : String(t.values[r]?.[c] ?? '').trim();
};
const isLocked = (t: TabRead, r: number, c: number) =>
  t.lockedCols.includes(c) || t.formulaCells.some(([fr, fc]) => fr === r && fc === c);

/** Reads the sheet + Drive and builds the board (shared by all users, ~45 s). */
export async function buildBoard(fresh: boolean): Promise<Record<string, unknown>> {
  if (!fresh && cache.json && Date.now() - cache.at < CACHE_MS) return cache.json;
  const tabs = await readAllTabs(fresh);
  const { booking, matched, missing } = classify(tabs);
  const folders = await readDriveFolders(fresh);

  const folderByCode = new Map<string, DriveFolder>();
  for (const f of folders) for (const c of f.codes) if (!folderByCode.has(c)) folderByCode.set(c, f);

  // marketing details (montage status, uploader…) by code, from the matched tab
  const matchedByCode = new Map<string, number>();
  if (matched && matched.cols.code !== undefined) {
    for (let r = matched.headerIdx + 1; r < matched.values.length; r++) {
      const c = normCode(cellAt(matched, r, 'code'));
      if (c && !matchedByCode.has(c)) matchedByCode.set(c, r);
    }
  }

  // The bookings: the booking tab when there is one, otherwise matched + missing together.
  const sources = booking ? [booking] : ([matched, missing].filter(Boolean) as TabRead[]);
  const rows: Omit<PresentationRow, 'can_edit'>[] = [];
  const seen = new Set<string>();
  for (const t of sources) {
    for (let r = t.headerIdx + 1; r < t.values.length; r++) {
      const code = normCode(cellAt(t, r, 'code'));
      if (!code) continue;
      const dateRaw = cellAt(t, r, 'date');
      const dupKey = `${code}|${dateKeyOf(dateRaw)}|${cellAt(t, r, 'email').toLowerCase()}`;
      if (!booking && seen.has(dupKey)) continue;
      seen.add(dupKey);

      const folder = folderByCode.get(code) || null;
      const mr = matchedByCode.get(code);
      const m = mr !== undefined && matched ? { t: matched, r: mr } : null;
      const fromM = (f: Field) => (m ? cellAt(m.t, m.r, f) : '');

      const cells: PresentationRow['cells'] = {};
      for (const f of ['date', 'time', 'client', 'notes'] as Field[]) {
        const c = t.cols[f];
        if (c !== undefined) cells[f] = { sid: t.sid, tab: t.title, row: r, col: c, value: cellAt(t, r, f), locked: isLocked(t, r, c) };
      }
      if (m) {
        for (const f of ['montageStatus', 'montageNotes', 'editor', 'publisher'] as Field[]) {
          const c = m.t.cols[f];
          if (c !== undefined)
            cells[f] = { sid: m.t.sid, tab: m.t.title, row: m.r, col: c, value: cellAt(m.t, m.r, f), locked: isLocked(m.t, m.r, c) };
        }
      }
      const filesRaw = fromM('filesCount');
      rows.push({
        key: `${t.title}:${r}`,
        tab: t.title,
        row: r,
        code,
        date: dateRaw,
        date_key: dateKeyOf(dateRaw),
        time: cellAt(t, r, 'time') || timeOf(dateRaw),
        booked_at: cellAt(t, r, 'bookedAt'),
        employee: cellAt(t, r, 'employee'),
        email: cellAt(t, r, 'email').toLowerCase(),
        client: cellAt(t, r, 'client'),
        notes: cellAt(t, r, 'notes'),
        done: Boolean(folder),
        folder: folder ? { name: folder.name, url: folder.url, modified: folder.modified } : null,
        files_count: filesRaw && /^\d+$/.test(filesRaw) ? Number(filesRaw) : null,
        uploaded_by: fromM('uploadedBy'),
        first_upload: fromM('firstUpload'),
        last_upload: fromM('lastUpload'),
        montage_status: fromM('montageStatus'),
        montage_notes: fromM('montageNotes'),
        editor: fromM('editor'),
        publisher: fromM('publisher'),
        cells,
      });
    }
  }

  // Files count straight from Drive for done rows the marketing tab has not counted yet.
  const needCount = rows.filter((r) => r.done && r.files_count === null && r.folder).slice(0, 40);
  const folderIdOf = (url: string) => url.split('/folders/')[1] || '';
  const counts = await mapLimit(needCount, 4, (r) => folderFileCount(folderIdOf(r.folder!.url)));
  needCount.forEach((r, i) => (r.files_count = counts[i]));

  // Folders uploaded for a code nobody booked (or booked under another code spelling)
  const bookedCodes = new Set(rows.map((r) => r.code));
  const unbooked = folders
    .filter((f) => !f.codes.some((c) => bookedCodes.has(c)))
    .map((f) => ({ name: f.name, url: f.url, modified: f.modified }));

  // dropdown options of the montage columns (from the sheet's data validation)
  const options: Partial<Record<Field, string[]>> = {};
  if (matched) {
    for (const f of ['montageStatus', 'editor', 'publisher'] as Field[]) {
      const c = matched.cols[f];
      const v = c !== undefined ? matched.validations[c] : undefined;
      if (v && v.kind === 'list' && v.options.length) options[f] = v.options;
    }
  }

  const json = {
    sheet_url: PRESENTATION_SHEET_URL,
    marketing_sheet_url: MARKETING_SHEET_ID ? `https://docs.google.com/spreadsheets/d/${MARKETING_SHEET_ID}/edit` : null,
    folder_url: PRESENTATION_FOLDER_URL,
    tabs: { booking: booking?.title || null, matched: matched?.title || null, missing: missing?.title || null },
    booking_gid: booking?.sheetId ?? null,
    rows,
    unbooked,
    options,
    folders_count: folders.length,
    fetched_at: new Date().toISOString(),
  };
  cache.at = Date.now();
  cache.json = json;
  return json;
}

const ownsRow = (email: string, row: { email: string }) => Boolean(row.email) && isLoginEmailForSalesEmail(email, row.email);

export async function readPresentationBoard(authorization: string, opts: { fresh?: boolean }): Promise<Result> {
  try {
    const who = await whoIs(authorization);
    if ('status' in who) return who;
    let json: Record<string, unknown>;
    try {
      json = await buildBoard(Boolean(opts.fresh));
    } catch (err) {
      if (err instanceof SheetsAccessError && err.status === 429 && cache.json) json = { ...cache.json, stale: true };
      else throw err;
    }
    const rows = (json.rows as Omit<PresentationRow, 'can_edit'>[]).map((r) => ({
      ...r,
      can_edit: who.role === 'admin' || ownsRow(who.email, r),
    }));
    return { status: 200, json: { ...json, rows, role: who.role, can_edit_montage: who.role === 'admin' } };
  } catch (err) {
    return sheetError(err);
  }
}

// ---------------------------------------------------------------- writes

export type PresentationOpBody =
  | { op: 'set'; key: string; field: Field; value: string; expected: string }
  | {
      op: 'add';
      code: string;
      date_key: string;
      time?: string;
      employee: string;
      email: string;
      client?: string;
      notes?: string;
    };

const BOOKING_FIELDS: Field[] = ['date', 'time', 'client', 'notes'];
const MONTAGE_FIELDS: Field[] = ['montageStatus', 'montageNotes', 'editor', 'publisher'];

/** Appends one booking to the booking tab (skips when the same code + date is already there). */
export async function appendBooking(
  entry: { code: string; date_key: string; time?: string; employee: string; email: string; client?: string; notes?: string },
  dryRun = false
): Promise<Result> {
  const code = normCode(entry.code);
  const tabs = await readAllTabs(false);
  const { booking, missing } = classify(tabs);
  const target = booking || (missing && missing.sid === SHEET_ID ? missing : null);
  if (!target || target.cols.code === undefined) return { status: 422, json: { error: 'مش لاقي تاب الحجوزات في الشيت.' } };
  for (let r = target.headerIdx + 1; r < target.values.length; r++) {
    if (normCode(cellAt(target, r, 'code')) === code && dateKeyOf(cellAt(target, r, 'date')) === entry.date_key) {
      return { status: 200, json: { ok: true, duplicate: true, tab: target.title } };
    }
  }
  const byColumn: Record<number, string> = {};
  const put = (f: Field, v: string | undefined) => {
    const c = target.cols[f];
    if (c !== undefined && v) byColumn[c] = v;
  };
  // same shape as the sheet's own rows: "20/12/2026" (+ " 13:00" when there is no time column)
  const [y, mo, d] = entry.date_key.split('-');
  const time = /^\d{1,2}:\d{2}$/.test(entry.time || '') ? entry.time! : '';
  const client = (entry.client || '').trim();
  const notes = (entry.notes || '').trim();
  put('code', code);
  put('date', `${d}/${mo}/${y}${time && target.cols.time === undefined ? ` ${time}` : ''}`);
  put('time', time);
  put('bookedAt', cairoNowText());
  put('employee', entry.employee);
  put('email', entry.email);
  put('client', client);
  // no client column in the sheet: keep the client name inside the notes
  put('notes', client && target.cols.client === undefined ? [`العميل: ${client}`, notes].filter(Boolean).join(' — ') : notes);
  const out = await appendRowByHeaders({ spreadsheetId: SHEET_ID, tabTitle: target.title, fields: {}, byColumn, dryRun });
  if (!dryRun) cache.at = 0;
  return { status: 200, json: { ok: true, tab: target.title, row: out.row, ...(dryRun ? { plan: out.plan, byColumn } : {}) } };
}

export async function presentationOp(authorization: string, body: PresentationOpBody): Promise<Result> {
  try {
    const who = await whoIs(authorization);
    if ('status' in who) return who;
    if (who.role === 'manager') return { status: 403, json: { error: 'صلاحيتك على البرزنتيشن مشاهدة بس.' } };

    if (body?.op === 'set') {
      const board = await buildBoard(false);
      const row = (board.rows as PresentationRow[]).find((r) => r.key === body.key);
      if (!row) return { status: 409, json: { error: 'الصف اتغير في الشيت — حدّث الصفحة وحاول تاني.', conflict: true } };
      const isMontage = MONTAGE_FIELDS.includes(body.field);
      if (!isMontage && !BOOKING_FIELDS.includes(body.field)) return { status: 422, json: { error: 'الخانة دي مش بتتعدل من التطبيق.' } };
      if (isMontage ? who.role !== 'admin' : who.role !== 'admin' && !ownsRow(who.email, row)) {
        return { status: 403, json: { error: isMontage ? 'خانات المونتاج بيعدلها الأدمن.' : 'التعديل للسيلز صاحب البرزنتيشن والأدمن بس.' } };
      }
      const cell = row.cells[body.field];
      if (!cell) return { status: 422, json: { error: 'الخانة دي مش موجودة في الشيت للصف ده.' } };
      if (cell.locked) return { status: 422, json: { error: 'الخانة دي محسوبة بمعادلة في الشيت.' } };
      const value = String(body.value ?? '');
      try {
        await updateCellChecked({ spreadsheetId: cell.sid, tabTitle: cell.tab, row: cell.row, col: cell.col, value, expected: body.expected });
      } catch (err) {
        if (err instanceof SheetsAccessError && err.status === 409) cache.at = 0;
        throw err;
      }
      cache.at = 0;
      return { status: 200, json: { ok: true } };
    }

    if (body?.op === 'add') {
      const code = normCode(body.code);
      if (!/^[A-Z]{1,4}\d{3,8}$/.test(code)) return { status: 422, json: { error: 'كود الوحدة غير صحيح.' } };
      if (!/^\d{4}-\d{2}-\d{2}$/.test(body.date_key || '')) return { status: 422, json: { error: 'تاريخ البرزنتيشن غير صحيح.' } };
      const email = String(body.email || '').trim().toLowerCase();
      // a rep registers for themself; the admin may register for anyone
      if (who.role !== 'admin' && !isLoginEmailForSalesEmail(who.email, email) && who.email !== email) {
        return { status: 403, json: { error: 'تقدر تسجل برزنتيشن باسمك بس.' } };
      }
      return await appendBooking({ ...body, code, email });
    }

    return { status: 400, json: { error: 'عملية غير معروفة.' } };
  } catch (err) {
    return sheetError(err);
  }
}
