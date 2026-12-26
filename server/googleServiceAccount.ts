/**
 * Google service-account access to Google Sheets (server-side only).
 *
 * One robot account (client_email from the JSON key) is shared as **Editor** on every
 * Top Deal sheet. The server then:
 *   - READS private sheets with no user logged in (60s background sync keeps working 24/7)
 *   - WRITES app entries (leads, inspections, ...) back into each rep's report sheet,
 *     because the sheets remain the company database / backup.
 *
 * Configure ONE of:
 *   GOOGLE_SERVICE_ACCOUNT_JSON  = the full JSON key (raw JSON or base64 of it)
 *   GOOGLE_SERVICE_ACCOUNT_FILE  = path to the JSON key file (local dev)
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import type { PublicWorkbookResponse } from './publicSheetsProxy.js';

const SHEETS_API = 'https://sheets.googleapis.com/v4/spreadsheets';
const TOKEN_URL = 'https://oauth2.googleapis.com/token';
const SCOPE = 'https://www.googleapis.com/auth/spreadsheets';
const FETCH_TIMEOUT_MS = 20_000;

interface ServiceAccountKey {
  client_email: string;
  private_key: string;
}

export class SheetsAccessError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

let cachedKey: ServiceAccountKey | null | undefined;

export function getServiceAccountKey(): ServiceAccountKey | null {
  if (cachedKey !== undefined) return cachedKey;
  cachedKey = null;
  try {
    let raw = (process.env.GOOGLE_SERVICE_ACCOUNT_JSON || '').trim();
    const file = (process.env.GOOGLE_SERVICE_ACCOUNT_FILE || '').trim();
    if (!raw && file && fs.existsSync(file)) raw = fs.readFileSync(file, 'utf8').trim();
    if (!raw) return null;
    if (!raw.startsWith('{')) raw = Buffer.from(raw, 'base64').toString('utf8');
    const parsed = JSON.parse(raw) as Partial<ServiceAccountKey>;
    if (parsed.client_email && parsed.private_key) {
      cachedKey = {
        client_email: parsed.client_email,
        // Env vars often store the key with literal "\n"
        private_key: parsed.private_key.replace(/\\n/g, '\n'),
      };
    }
  } catch {
    cachedKey = null;
  }
  return cachedKey;
}

export function isServiceAccountConfigured(): boolean {
  return getServiceAccountKey() !== null;
}

export function getServiceAccountEmail(): string | null {
  return getServiceAccountKey()?.client_email ?? null;
}

let tokenCache: { token: string; expiresAt: number } | null = null;

const b64url = (input: Buffer | string) =>
  Buffer.from(input).toString('base64').replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_');

async function getAccessToken(): Promise<string> {
  const key = getServiceAccountKey();
  if (!key) {
    throw new SheetsAccessError(503, 'حساب الخدمة (Service Account) غير مضبوط على السيرفر.');
  }
  if (tokenCache && tokenCache.expiresAt - 60_000 > Date.now()) return tokenCache.token;

  const now = Math.floor(Date.now() / 1000);
  const header = b64url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const claim = b64url(
    JSON.stringify({ iss: key.client_email, scope: SCOPE, aud: TOKEN_URL, iat: now, exp: now + 3600 })
  );
  const signature = b64url(
    crypto.createSign('RSA-SHA256').update(`${header}.${claim}`).sign(key.private_key)
  );
  const res = await fetch(TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion: `${header}.${claim}.${signature}`,
    }),
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
  });
  const data = (await res.json()) as { access_token?: string; expires_in?: number; error_description?: string };
  if (!res.ok || !data.access_token) {
    throw new SheetsAccessError(502, `فشل تسجيل دخول حساب الخدمة: ${data.error_description || res.status}`);
  }
  tokenCache = { token: data.access_token, expiresAt: Date.now() + (data.expires_in ?? 3600) * 1000 };
  return data.access_token;
}

async function sheetsFetch<T>(url: string, init?: RequestInit): Promise<T> {
  let res: Response | null = null;
  // Google allows ~60 reads/min per service account: back off and retry on 429 / 5xx.
  for (let attempt = 0; attempt < 4; attempt++) {
    const token = await getAccessToken();
    res = await fetch(url, {
      ...init,
      headers: { ...(init?.headers || {}), Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    });
    if (res.status !== 429 && res.status < 500) break;
    if (attempt < 3) await new Promise((r) => setTimeout(r, 1500 * 2 ** attempt + Math.random() * 500));
  }
  if (!res) throw new SheetsAccessError(502, 'Google Sheets API: no response');
  if (!res.ok) {
    const body = await res.text().catch(() => '');
    if (res.status === 403 || res.status === 404) {
      throw new SheetsAccessError(
        403,
        `الشيت غير مشارك مع حساب الخدمة ${getServiceAccountEmail() ?? ''} — شاركه كـ Editor.`
      );
    }
    if (res.status === 429) {
      throw new SheetsAccessError(
        429,
        'جوجل شيتس قافل القراءة مؤقتاً (الحد حوالي 60 قراءة في الدقيقة لكل الشيتات) — استنى دقيقة وحدّث.'
      );
    }
    throw new SheetsAccessError(502, `Google Sheets API ${res.status}: ${body.slice(0, 200)}`);
  }
  return (await res.json()) as T;
}

const quoteTab = (title: string) => `'${title.replace(/'/g, "''")}'`;

interface SpreadsheetMeta {
  properties?: { title?: string; locale?: string };
  sheets?: Array<{ properties?: { title?: string; sheetType?: string } }>;
}

// Archive / copy tabs are large and never counted — don't spend quota reading them.
const SKIP_TAB = /archive|archived|نسخة|نسخه/i;
const WORKBOOK_TTL_MS = 45_000;
const workbookCache = new Map<string, { at: number; wb: PublicWorkbookResponse }>();
const workbookInFlight = new Map<string, Promise<PublicWorkbookResponse>>();

/** Drop the cached copy (call after writing to the spreadsheet). */
export function invalidateWorkbookCache(spreadsheetId: string): void {
  workbookCache.delete(spreadsheetId);
}

/**
 * Read every grid tab of a spreadsheet (same shape as the public proxy).
 * Shared by all users: cached ~45s and de-duplicated while in flight, so ten open browsers
 * cost Google the same quota as one. Two API calls per spreadsheet (metadata + all tabs).
 */
export async function readWorkbookWithServiceAccount(
  spreadsheetId: string
): Promise<PublicWorkbookResponse> {
  const hit = workbookCache.get(spreadsheetId);
  if (hit && Date.now() - hit.at < WORKBOOK_TTL_MS) return hit.wb;
  const running = workbookInFlight.get(spreadsheetId);
  if (running) return running;
  const p = fetchWorkbook(spreadsheetId)
    .then((wb) => {
      workbookCache.set(spreadsheetId, { at: Date.now(), wb });
      return wb;
    })
    .finally(() => workbookInFlight.delete(spreadsheetId));
  workbookInFlight.set(spreadsheetId, p);
  return p;
}

async function fetchWorkbook(spreadsheetId: string): Promise<PublicWorkbookResponse> {
  const sid = encodeURIComponent(spreadsheetId);
  const meta = await sheetsFetch<SpreadsheetMeta>(
    `${SHEETS_API}/${sid}?fields=properties(title,locale),sheets.properties(title,sheetType)`
  );
  const titles = (meta.sheets || [])
    .filter((x) => (x.properties?.sheetType || 'GRID') === 'GRID' && x.properties?.title)
    .map((x) => x.properties!.title!)
    .filter((t) => !SKIP_TAB.test(t));

  const byTitle = new Map<string, string[][]>();
  if (titles.length) {
    // POST — all tabs in one call, no URL-length limit for long Arabic tab names.
    const data = await sheetsFetch<{
      valueRanges?: Array<{ valueRange?: { range?: string; values?: string[][] } }>;
    }>(`${SHEETS_API}/${sid}/values:batchGetByDataFilter`, {
      method: 'POST',
      body: JSON.stringify({
        dataFilters: titles.map((t) => ({ a1Range: quoteTab(t) })),
        valueRenderOption: 'FORMATTED_VALUE',
        majorDimension: 'ROWS',
      }),
    });
    (data.valueRanges || []).forEach((vr, idx) => {
      const range = vr.valueRange?.range || '';
      const bang = range.lastIndexOf('!');
      let title = bang === -1 ? range : range.slice(0, bang);
      if (title.startsWith("'") && title.endsWith("'")) title = title.slice(1, -1).replace(/''/g, "'");
      if (!titles.includes(title)) title = titles[idx];
      byTitle.set(title, (vr.valueRange?.values || []).map((r) => r.map((c) => String(c ?? ''))));
    });
  }

  return {
    spreadsheetId,
    spreadsheetTitle: meta.properties?.title || 'Google Sheet',
    locale: meta.properties?.locale || 'en_US',
    tabs: titles.map((title) => ({ title, rows: byTitle.get(title) || [] })),
    fetchedAt: new Date().toISOString(),
  };
}

function normHeader(v: string): string {
  return String(v || '')
    .trim()
    .toLowerCase()
    .replace(/[أإآ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/\s+/g, ' ')
    .replace(/[\s:؟?]+$/u, '');
}

/**
 * Append one row to a tab, placing each value under the column whose header matches.
 * `fields` maps a list of header aliases → value, e.g. { 'اسم السيلز|السيلز': 'Adam' }.
 * Unknown columns stay empty, so the sheet's own formulas/columns are never overwritten.
 */
/**
 * Places field values under the matching header columns. Keys are alias lists separated by "|".
 * Exact header match first, then "contains" — but never into update/follow-up columns
 * (e.g. "date" must not land in "Last Update").
 */
export function mapFieldsToHeaders(
  headerRow: string[],
  fields: Record<string, string>,
  excludedCols: Set<number> = new Set()
): { out: string[]; matched: number; placed: Record<string, string> } {
  const headers = headerRow.map((h, i) => (excludedCols.has(i) ? '' : normHeader(h)));
  const out: string[] = new Array(headers.length).fill('');
  const placed: Record<string, string> = {};
  let matched = 0;
  const notMeta = (h: string) => !/update|تحديث|follow|متابعه|deadline|assigned|sce |sec |2nd|3th|3rd|second|third/.test(h);
  for (const [aliases, value] of Object.entries(fields)) {
    const list = aliases.split('|').map(normHeader).filter(Boolean);
    let col = headers.findIndex((h, i) => h && !out[i] && list.includes(h));
    if (col === -1) col = headers.findIndex((h, i) => !out[i] && h && notMeta(h) && list.some((a) => h.includes(a)));
    if (col !== -1) {
      out[col] = value;
      placed[headerRow[col]] = value;
      matched += 1;
    }
  }
  return { out, matched, placed };
}

// Columns filled by a whole-column formula: writing a value into them breaks the formula (#REF!).
const SPILL_FORMULA = /ARRAYFORMULA|^=\s*\{|\bQUERY\(|\bFILTER\(|\bSORT\(|\bUNIQUE\(|\bIMPORTRANGE\(|\bBYROW\(|\bMAP\(/i;
const colLetter = (i: number) => {
  let n = i + 1;
  let out = '';
  while (n > 0) {
    const m = (n - 1) % 26;
    out = String.fromCharCode(65 + m) + out;
    n = Math.floor((n - 1) / 26);
  }
  return out;
};
const colIndexOf = (a1: string) => {
  const letters = (a1.split('!')[1] || '').replace(/[0-9]/g, '');
  return letters.split('').reduce((n, ch) => n * 26 + (ch.charCodeAt(0) - 64), 0) - 1;
};
// One write at a time per spreadsheet (two reps saving at once must not pick the same row).
const sheetLocks = new Map<string, Promise<unknown>>();
function withSheetLock<T>(spreadsheetId: string, fn: () => Promise<T>): Promise<T> {
  const prev = sheetLocks.get(spreadsheetId) || Promise.resolve();
  const next = prev.catch(() => undefined).then(fn);
  sheetLocks.set(spreadsheetId, next.catch(() => undefined));
  return next;
}

/**
 * Writes one entry into the first empty row of a tab, the way a rep would type it:
 *  - each value goes under the column whose header matches (see mapFieldsToHeaders);
 *  - whole-column formula columns (ARRAYFORMULA / QUERY — e.g. "SALES NAME") are never written;
 *  - a cell that already holds a per-row formula in that row is kept (e.g. "+20" country code),
 *    except the date column, which gets the entry's real date;
 *  - per-row formulas of the row above (WhatsApp link, follow-up…) are copied into the new row
 *    when it has none, so the sheet's own columns keep working.
 */
export async function appendRowByHeaders(params: {
  spreadsheetId: string;
  tabTitle: string;
  fields: Record<string, string>;
  /** alias key (as in `fields`) of the date column — always written, even over a formula */
  dateKey?: string;
  /** plan only: return what would be written, change nothing */
  dryRun?: boolean;
  /** values by 0-based column instead of by header (the in-app sheet mirror) — `fields` is ignored */
  byColumn?: Record<number, string>;
  /** find the next free row by these columns only (when empty rows are pre-filled, e.g. with dates) */
  anchorCols?: number[];
}): Promise<{ updatedRange: string; matchedColumns: number; row: number; plan?: Record<string, unknown> }> {
  return withSheetLock(params.spreadsheetId, () => writeEntryRow(params));
}

async function writeEntryRow(params: {
  spreadsheetId: string;
  tabTitle: string;
  fields: Record<string, string>;
  dateKey?: string;
  dryRun?: boolean;
  byColumn?: Record<number, string>;
  anchorCols?: number[];
}): Promise<{ updatedRange: string; matchedColumns: number; row: number; plan?: Record<string, unknown> }> {
  const { spreadsheetId, tabTitle } = params;
  const sid = encodeURIComponent(spreadsheetId);
  const meta = await sheetsFetch<{
    sheets?: Array<{ properties?: { sheetId?: number; title?: string; gridProperties?: { rowCount?: number } } }>;
  }>(`${SHEETS_API}/${sid}?fields=sheets.properties(sheetId,title,gridProperties)`);
  const props = meta.sheets?.find((x) => x.properties?.title === tabTitle)?.properties;
  if (!props || props.sheetId === undefined) {
    throw new SheetsAccessError(422, `لم يتم العثور على تبويب "${tabTitle}".`);
  }
  const values = await readTabValues(spreadsheetId, tabTitle);
  const headerIdx = values.slice(0, 10).findIndex((r) => r.filter((c) => String(c || '').trim()).length >= 3);
  if (headerIdx === -1) {
    throw new SheetsAccessError(422, `لم يتم العثور على صف العناوين في تبويب "${tabTitle}".`);
  }
  const headerRow = values[headerIdx];

  // Whole-column formulas live in the header row or the first data rows.
  const topFormulas = await readTabFormulas(spreadsheetId, tabTitle, `A${headerIdx + 1}:AZ${headerIdx + 6}`);
  const spillCols = new Set<number>();
  for (const r of topFormulas) r.forEach((c, ci) => SPILL_FORMULA.test(c) && spillCols.add(ci));

  const mapped = params.byColumn
    ? (() => {
        const width = Math.max(headerRow.length, ...Object.keys(params.byColumn).map((k) => Number(k) + 1));
        const o: string[] = new Array(width).fill('');
        let n = 0;
        for (const [k, v] of Object.entries(params.byColumn)) {
          const ci = Number(k);
          if (!Number.isInteger(ci) || ci < 0 || spillCols.has(ci) || !String(v ?? '').trim()) continue;
          o[ci] = String(v);
          n += 1;
        }
        return { out: o, matched: n };
      })()
    : mapFieldsToHeaders(headerRow, params.fields, spillCols);
  const { out, matched } = mapped;
  if (matched === 0) {
    throw new SheetsAccessError(422, `لم تتطابق أي خانة مع عناوين تبويب "${tabTitle}".`);
  }
  const dateCol = params.dateKey
    ? mapFieldsToHeaders(headerRow, { [params.dateKey]: 'x' }, spillCols).out.findIndex((v) => v === 'x')
    : -1;

  // First empty row = after the last row that has data in any of the columns we fill.
  const writeCols = params.anchorCols?.length
    ? params.anchorCols
    : out.map((v, i) => (v ? i : -1)).filter((i) => i !== -1);
  let last = headerIdx;
  for (let r = values.length - 1; r > headerIdx; r--) {
    if (writeCols.some((ci) => String(values[r]?.[ci] ?? '').trim())) {
      last = r;
      break;
    }
  }
  const targetRow = last + 2; // 1-based sheet row
  const requests: Record<string, unknown>[] = [];
  if (targetRow > (props.gridProperties?.rowCount ?? 0)) {
    requests.push({ appendDimension: { sheetId: props.sheetId, dimension: 'ROWS', length: 50 } });
  }

  // Formulas of the row above and of the target row.
  const near = await readTabFormulas(spreadsheetId, tabTitle, `A${Math.max(headerIdx + 1, targetRow - 1)}:AZ${targetRow}`);
  const prevF = targetRow - 1 > headerIdx + 1 ? near[0] || [] : [];
  const targetF = near[1] || []; // the range always starts one row above the target
  const isRowFormula = (c?: string) => Boolean(c && c.startsWith('=') && !SPILL_FORMULA.test(c));

  const data: Array<{ range: string; values: string[][] }> = [];
  out.forEach((v, ci) => {
    if (!v) return;
    if (isRowFormula(targetF[ci]) && ci !== dateCol) return; // keep the sheet's own formula
    data.push({ range: `${quoteTab(tabTitle)}!${colLetter(ci)}${targetRow}`, values: [[v]] });
  });
  // Copy per-row formulas down where the new row has none and we didn't write a value.
  prevF.forEach((f, ci) => {
    if (!isRowFormula(f) || spillCols.has(ci) || out[ci] || targetF[ci]) return;
    requests.push({
      copyPaste: {
        source: { sheetId: props.sheetId, startRowIndex: targetRow - 2, endRowIndex: targetRow - 1, startColumnIndex: ci, endColumnIndex: ci + 1 },
        destination: { sheetId: props.sheetId, startRowIndex: targetRow - 1, endRowIndex: targetRow, startColumnIndex: ci, endColumnIndex: ci + 1 },
        pasteType: 'PASTE_FORMULA',
      },
    });
  });

  if (params.dryRun) {
    return {
      updatedRange: `${tabTitle}!${targetRow}`,
      matchedColumns: matched,
      row: targetRow,
      plan: {
        cells: data.map((d) => `${d.range.split('!')[1]} [${headerRow[colIndexOf(d.range)] ?? ''}] = ${d.values[0][0]}`),
        skippedSpillCols: [...spillCols].map((ci) => `${colLetter(ci)} [${headerRow[ci] ?? ''}]`),
        formulaCopies: requests
          .filter((r) => 'copyPaste' in r)
          .map((r) => {
            const ci = (r as { copyPaste: { destination: { startColumnIndex: number } } }).copyPaste.destination.startColumnIndex;
            return `${colLetter(ci)} [${headerRow[ci] ?? ''}]`;
          }),
        lastDataRow: last + 1,
      },
    };
  }
  if (requests.length) {
    await sheetsFetch(`${SHEETS_API}/${sid}:batchUpdate`, { method: 'POST', body: JSON.stringify({ requests }) });
  }
  if (data.length) {
    await sheetsFetch(`${SHEETS_API}/${sid}/values:batchUpdate`, {
      method: 'POST',
      body: JSON.stringify({ valueInputOption: 'USER_ENTERED', data }),
    });
  }
  invalidateWorkbookCache(spreadsheetId);
  return { updatedRange: `${tabTitle}!${targetRow}`, matchedColumns: matched, row: targetRow };
}

/** The spreadsheet's file title. */
export async function getSpreadsheetTitle(spreadsheetId: string): Promise<string> {
  const meta = await sheetsFetch<SpreadsheetMeta>(
    `${SHEETS_API}/${encodeURIComponent(spreadsheetId)}?fields=properties.title`
  );
  return meta.properties?.title || '';
}

/** All grid tab titles of a spreadsheet. */
export async function listTabTitles(spreadsheetId: string): Promise<string[]> {
  const meta = await sheetsFetch<SpreadsheetMeta>(
    `${SHEETS_API}/${encodeURIComponent(spreadsheetId)}?fields=sheets.properties(title,sheetType)`
  );
  return (meta.sheets || [])
    .filter((s) => (s.properties?.sheetType || 'GRID') === 'GRID' && s.properties?.title)
    .map((s) => s.properties!.title!);
}

/** Values of one tab (formatted). */
export async function readTabValues(spreadsheetId: string, tabTitle: string): Promise<string[][]> {
  const data = await sheetsFetch<{ values?: string[][] }>(
    `${SHEETS_API}/${encodeURIComponent(spreadsheetId)}/values/${encodeURIComponent(quoteTab(tabTitle))}`
  );
  return (data.values || []).map((r) => r.map((c) => String(c ?? '')));
}

type Rgb = { red?: number; green?: number; blue?: number };
// The mother sheet's own Apps Script functions count coloured cells:
//   DUPLICATE(tab, phoneCol, "#f4cccc")  → pink cells in the phone column (pairs counted as ½ each)
//   COUNT_ERRORS(tab, "A:W", "#ff0000")  → red cells
const near = (c: Rgb, r: number, g: number, b: number) =>
  Math.abs((c.red ?? 0) - r) < 0.03 && Math.abs((c.green ?? 0) - g) < 0.03 && Math.abs((c.blue ?? 0) - b) < 0.03;
const isPink = (c?: Rgb) => Boolean(c && near(c, 244 / 255, 204 / 255, 204 / 255));
const isRed = (c?: Rgb) => Boolean(c && near(c, 1, 0, 0));

export interface TabCellFlags {
  title: string;
  /** 0-based row/col of cells coloured like the sheet's duplicate (pink) / error (red) marks */
  cells: Array<{ row: number; col: number; kind: 'dup' | 'err' }>;
}

/**
 * Background-colour flags (incl. conditional formatting) of the unit tabs, limited to each tab's
 * real rows and columns A:Z. Tabs are fetched in parallel batches (effective formats are heavy).
 */
export async function readCellBackgrounds(spreadsheetId: string): Promise<TabCellFlags[]> {
  const sid = encodeURIComponent(spreadsheetId);
  const wb = await readWorkbookWithServiceAccount(spreadsheetId);
  const tabs = wb.tabs.filter((t) => !/index|analysis|archive/i.test(t.title) && t.rows.length > 1);
  const out: TabCellFlags[] = [];
  const BATCH = 6;
  const batches: (typeof tabs)[] = [];
  for (let i = 0; i < tabs.length; i += BATCH) batches.push(tabs.slice(i, i + BATCH));
  await Promise.all(
    batches.map(async (chunk) => {
      const params = new URLSearchParams({
        fields: 'sheets(properties(title),data(startRow,startColumn,rowData(values(effectiveFormat(backgroundColor)))))',
      });
      for (const t of chunk) params.append('ranges', `${quoteTab(t.title)}!A1:Z${t.rows.length}`);
      const data = await sheetsFetch<{
        sheets?: Array<{
          properties?: { title?: string };
          data?: Array<{
            startRow?: number;
            startColumn?: number;
            rowData?: Array<{ values?: Array<{ effectiveFormat?: { backgroundColor?: Rgb } }> }>;
          }>;
        }>;
      }>(`${SHEETS_API}/${sid}?${params.toString()}`);
      for (const sh of data.sheets || []) {
        const cells: TabCellFlags['cells'] = [];
        for (const grid of sh.data || []) {
          (grid.rowData || []).forEach((rd, ri) => {
            (rd.values || []).forEach((v, ci) => {
              const bg = v.effectiveFormat?.backgroundColor; // includes conditional formatting
              const row = (grid.startRow ?? 0) + ri;
              const col = (grid.startColumn ?? 0) + ci;
              if (row === 0) return; // header row
              if (isPink(bg)) cells.push({ row, col, kind: 'dup' });
              else if (isRed(bg)) cells.push({ row, col, kind: 'err' });
            });
          });
        }
        out.push({ title: sh.properties?.title || '', cells });
      }
    })
  );
  return out;
}

/** Raw formulas of a range of one tab (e.g. "A1:AZ5"). */
export async function readTabFormulas(spreadsheetId: string, tabTitle: string, a1: string): Promise<string[][]> {
  const data = await sheetsFetch<{ values?: string[][] }>(
    `${SHEETS_API}/${encodeURIComponent(spreadsheetId)}/values/${encodeURIComponent(
      `${quoteTab(tabTitle)}!${a1}`
    )}?valueRenderOption=FORMULA`
  );
  return (data.values || []).map((r) => r.map((c) => String(c ?? '')));
}

/**
 * One tab as an editable grid: values + which cells hold formulas (never editable from the CRM).
 * Whole-column formulas (ARRAYFORMULA / QUERY …) lock their whole column; per-row formulas lock their cell.
 */
export async function readTabGrid(
  spreadsheetId: string,
  tabTitle: string
): Promise<{ values: string[][]; headerIdx: number; lockedCols: number[]; formulaCells: Array<[number, number]> }> {
  const values = await readTabValues(spreadsheetId, tabTitle);
  const headerIdx = values.slice(0, 10).findIndex((r) => r.filter((c) => String(c || '').trim()).length >= 3);
  if (headerIdx === -1) throw new SheetsAccessError(422, `لم يتم العثور على صف العناوين في تبويب "${tabTitle}".`);
  const formulas = await readTabFormulas(spreadsheetId, tabTitle, `A1:AZ${Math.max(values.length, headerIdx + 2) + 1}`);
  const locked = new Set<number>();
  for (const r of formulas.slice(headerIdx, headerIdx + 6)) r.forEach((c, ci) => SPILL_FORMULA.test(c) && locked.add(ci));
  const formulaCells: Array<[number, number]> = [];
  formulas.forEach((r, ri) => {
    if (ri <= headerIdx) return;
    r.forEach((c, ci) => {
      if (c && c.startsWith('=') && !locked.has(ci)) formulaCells.push([ri, ci]);
    });
  });
  return { values, headerIdx, lockedCols: [...locked], formulaCells };
}

/**
 * Writes ONE cell, only if it still holds `expected` (rows can move in the sheet between the
 * read and the save) and is not a formula cell. `row` / `col` are 0-based grid indexes.
 */
export async function updateCellChecked(params: {
  spreadsheetId: string;
  tabTitle: string;
  row: number;
  col: number;
  value: string;
  expected: string;
}): Promise<{ updatedRange: string }> {
  return withSheetLock(params.spreadsheetId, async () => {
    const { spreadsheetId, tabTitle, row, col } = params;
    const grid = await readTabGrid(spreadsheetId, tabTitle);
    if (row <= grid.headerIdx) throw new SheetsAccessError(422, 'لا يمكن تعديل صف العناوين.');
    if (grid.lockedCols.includes(col) || grid.formulaCells.some(([r, c]) => r === row && c === col)) {
      throw new SheetsAccessError(422, 'هذه الخانة محسوبة بمعادلة في الشيت ولا تُعدّل من التطبيق.');
    }
    const current = String(grid.values[row]?.[col] ?? '').trim();
    if (current !== String(params.expected ?? '').trim()) {
      throw new SheetsAccessError(409, 'الخانة اتغيرت في الشيت من وقت ما فتحتها — حدّث الجدول وحاول تاني.');
    }
    const range = `${quoteTab(tabTitle)}!${colLetter(col)}${row + 1}`;
    await sheetsFetch(`${SHEETS_API}/${encodeURIComponent(spreadsheetId)}/values/${encodeURIComponent(range)}?valueInputOption=USER_ENTERED`, {
      method: 'PUT',
      body: JSON.stringify({ range, values: [[params.value]] }),
    });
    invalidateWorkbookCache(spreadsheetId);
    return { updatedRange: range };
  });
}

export interface SheetTabInfo {
  title: string;
  sheetId: number;
  index: number;
  hidden: boolean;
  rowCount: number;
  columnCount: number;
}

/** Every grid tab with its order and whether it is hidden in the sheet (one API call). */
const layoutCache = new Map<string, { at: number; v: { title: string; tabs: SheetTabInfo[] } }>();

/** Cached 5 min: tab names / order / hidden flags rarely change, and every read counts against the quota. */
export async function readSpreadsheetLayout(spreadsheetId: string, fresh = false): Promise<{ title: string; tabs: SheetTabInfo[] }> {
  const hit = layoutCache.get(spreadsheetId);
  if (!fresh && hit && Date.now() - hit.at < 5 * 60_000) return hit.v;
  const v = await readSpreadsheetLayoutUncached(spreadsheetId);
  layoutCache.set(spreadsheetId, { at: Date.now(), v });
  return v;
}

async function readSpreadsheetLayoutUncached(spreadsheetId: string): Promise<{ title: string; tabs: SheetTabInfo[] }> {
  const meta = await sheetsFetch<{
    properties?: { title?: string };
    sheets?: Array<{
      properties?: {
        sheetId?: number;
        title?: string;
        index?: number;
        hidden?: boolean;
        sheetType?: string;
        gridProperties?: { rowCount?: number; columnCount?: number };
      };
    }>;
  }>(
    `${SHEETS_API}/${encodeURIComponent(spreadsheetId)}?fields=properties.title,sheets.properties(sheetId,title,index,hidden,sheetType,gridProperties)`
  );
  const tabs = (meta.sheets || [])
    .map((s) => s.properties || {})
    .filter((p) => (p.sheetType || 'GRID') === 'GRID' && p.title)
    .map((p) => ({
      title: p.title!,
      sheetId: p.sheetId ?? 0,
      index: p.index ?? 0,
      hidden: Boolean(p.hidden),
      rowCount: p.gridProperties?.rowCount ?? 0,
      columnCount: p.gridProperties?.columnCount ?? 0,
    }))
    .sort((a, b) => a.index - b.index);
  return { title: meta.properties?.title || '', tabs };
}

export interface ColumnValidation {
  kind: 'list' | 'checkbox';
  options: string[];
  /** list validation that refuses other values */
  strict: boolean;
}

const validationCache = new Map<string, { at: number; v: Record<number, ColumnValidation> }>();

/**
 * The dropdown / checkbox rule of each column, as set in the sheet (Data → Data validation),
 * read from the first data rows. Options that come from a range are resolved to their values.
 */
export async function readTabValidations(
  spreadsheetId: string,
  tabTitle: string,
  firstDataRow: number
): Promise<Record<number, ColumnValidation>> {
  const key = `${spreadsheetId}::${tabTitle}`;
  const hit = validationCache.get(key);
  if (hit && Date.now() - hit.at < 5 * 60_000) return hit.v;
  const range = `${quoteTab(tabTitle)}!A${firstDataRow}:AZ${firstDataRow + 4}`;
  type Cond = { type?: string; values?: Array<{ userEnteredValue?: string }> };
  const data = await sheetsFetch<{
    sheets?: Array<{ data?: Array<{ rowData?: Array<{ values?: Array<{ dataValidation?: { condition?: Cond; strict?: boolean } }> }> }> }>;
  }>(
    `${SHEETS_API}/${encodeURIComponent(spreadsheetId)}?includeGridData=true&ranges=${encodeURIComponent(range)}&fields=sheets.data.rowData.values.dataValidation`
  );
  const raw = new Map<number, { condition?: Cond; strict?: boolean }>();
  for (const row of data.sheets?.[0]?.data?.[0]?.rowData || []) {
    (row.values || []).forEach((cell, ci) => {
      if (cell?.dataValidation && !raw.has(ci)) raw.set(ci, cell.dataValidation);
    });
  }
  const out: Record<number, ColumnValidation> = {};
  for (const [ci, dv] of raw) {
    const type = dv.condition?.type || '';
    const vals = (dv.condition?.values || []).map((v) => String(v.userEnteredValue ?? ''));
    if (type === 'BOOLEAN') {
      out[ci] = { kind: 'checkbox', options: [], strict: true };
    } else if (type === 'ONE_OF_LIST') {
      out[ci] = { kind: 'list', options: vals.filter(Boolean), strict: Boolean(dv.strict) };
    } else if (type === 'ONE_OF_RANGE' && vals[0]) {
      const ref = vals[0].replace(/^=/, '');
      try {
        const res = await sheetsFetch<{ values?: string[][] }>(
          `${SHEETS_API}/${encodeURIComponent(spreadsheetId)}/values/${encodeURIComponent(ref)}`
        );
        const options = [...new Set((res.values || []).flat().map((x) => String(x ?? '').trim()).filter(Boolean))];
        out[ci] = { kind: 'list', options, strict: Boolean(dv.strict) };
      } catch {
        // range in another file / not readable: leave the column as free text
      }
    }
  }
  validationCache.set(key, { at: Date.now(), v: out });
  return out;
}

/**
 * Deletes ONE row (1-based), only if it still holds the values the user saw — rows move when others
 * edit the sheet, and deleting the wrong client cannot be undone from the CRM.
 */
export async function deleteRowChecked(params: {
  spreadsheetId: string;
  tabTitle: string;
  row: number;
  expected: string[];
}): Promise<void> {
  return withSheetLock(params.spreadsheetId, async () => {
    const { spreadsheetId, tabTitle, row } = params;
    const layout = await readSpreadsheetLayout(spreadsheetId);
    const tab = layout.tabs.find((t) => t.title === tabTitle);
    if (!tab) throw new SheetsAccessError(422, `لم يتم العثور على تبويب "${tabTitle}".`);
    const current = await sheetsFetch<{ values?: string[][] }>(
      `${SHEETS_API}/${encodeURIComponent(spreadsheetId)}/values/${encodeURIComponent(`${quoteTab(tabTitle)}!A${row}:AZ${row}`)}`
    );
    const cur = (current.values?.[0] || []).map((c) => String(c ?? '').trim());
    const exp = params.expected.map((c) => String(c ?? '').trim());
    const len = Math.max(cur.length, exp.length);
    for (let i = 0; i < len; i++) {
      if ((cur[i] || '') !== (exp[i] || '')) {
        throw new SheetsAccessError(409, 'الصف اتغير في الشيت من وقت ما فتحته — حدّث الجدول وحاول تاني.');
      }
    }
    await sheetsFetch(`${SHEETS_API}/${encodeURIComponent(spreadsheetId)}:batchUpdate`, {
      method: 'POST',
      body: JSON.stringify({
        requests: [
          { deleteDimension: { range: { sheetId: tab.sheetId, dimension: 'ROWS', startIndex: row - 1, endIndex: row } } },
        ],
      }),
    });
    invalidateWorkbookCache(spreadsheetId);
  });
}

/**
 * One tab in ONE API read: values (as shown), which cells are formulas, and the dropdown / checkbox
 * rules — what readTabGrid + readTabValidations do in three reads. Used by the in-app sheet mirror.
 */
export async function readTabGridFull(
  spreadsheetId: string,
  tabTitle: string
): Promise<{
  values: string[][];
  headerIdx: number;
  lockedCols: number[];
  formulaCells: Array<[number, number]>;
  validations: Record<number, ColumnValidation>;
}> {
  type Cond = { type?: string; values?: Array<{ userEnteredValue?: string }> };
  type Cell = {
    formattedValue?: string;
    userEnteredValue?: { formulaValue?: string };
    dataValidation?: { condition?: Cond; strict?: boolean };
  };
  const range = `${quoteTab(tabTitle)}!A1:AZ`;
  const data = await sheetsFetch<{ sheets?: Array<{ data?: Array<{ rowData?: Array<{ values?: Cell[] }> }> }> }>(
    `${SHEETS_API}/${encodeURIComponent(spreadsheetId)}?includeGridData=true&ranges=${encodeURIComponent(range)}` +
      `&fields=${encodeURIComponent('sheets.data.rowData.values(formattedValue,userEnteredValue.formulaValue,dataValidation)')}`
  );
  const rowData = data.sheets?.[0]?.data?.[0]?.rowData || [];
  const values: string[][] = [];
  const formulas: string[][] = [];
  const rules: Array<{ condition?: Cond; strict?: boolean } | undefined> = [];
  rowData.forEach((row, ri) => {
    const cells = row.values || [];
    values[ri] = cells.map((c) => String(c?.formattedValue ?? ''));
    formulas[ri] = cells.map((c) => String(c?.userEnteredValue?.formulaValue ?? ''));
    cells.forEach((c, ci) => {
      if (c?.dataValidation && !rules[ci] && ri <= 12) rules[ci] = c.dataValidation;
    });
  });
  // Drop trailing empty rows (pre-formatted / pre-filled formula rows are kept only if they show a value).
  let last = values.length - 1;
  while (last >= 0 && !values[last].some((v) => v.trim())) last--;
  values.length = last + 1;
  for (let i = 0; i < values.length; i++) {
    let e = values[i].length - 1;
    while (e >= 0 && !values[i][e]) e--;
    values[i].length = e + 1;
  }

  const headerIdx = values.slice(0, 10).findIndex((r) => r.filter((c) => String(c || '').trim()).length >= 3);
  const locked = new Set<number>();
  const formulaCells: Array<[number, number]> = [];
  if (headerIdx !== -1) {
    for (const r of formulas.slice(headerIdx, headerIdx + 6)) (r || []).forEach((c, ci) => SPILL_FORMULA.test(c) && locked.add(ci));
    formulas.forEach((r, ri) => {
      if (ri <= headerIdx || ri >= values.length) return;
      (r || []).forEach((c, ci) => {
        if (c && c.startsWith('=') && !locked.has(ci)) formulaCells.push([ri, ci]);
      });
    });
  }

  const key = `${spreadsheetId}::${tabTitle}`;
  let validations: Record<number, ColumnValidation> = {};
  const cached = validationCache.get(key);
  if (cached && Date.now() - cached.at < 10 * 60_000) {
    validations = cached.v;
  } else {
    for (const [ci, dv] of rules.entries()) {
      if (!dv) continue;
      const type = dv.condition?.type || '';
      const vals = (dv.condition?.values || []).map((v) => String(v.userEnteredValue ?? ''));
      if (type === 'BOOLEAN') validations[ci] = { kind: 'checkbox', options: [], strict: true };
      else if (type === 'ONE_OF_LIST') validations[ci] = { kind: 'list', options: vals.filter(Boolean), strict: Boolean(dv.strict) };
      else if (type === 'ONE_OF_RANGE' && vals[0]) {
        try {
          const res = await sheetsFetch<{ values?: string[][] }>(
            `${SHEETS_API}/${encodeURIComponent(spreadsheetId)}/values/${encodeURIComponent(vals[0].replace(/^=/, ''))}`
          );
          const options = [...new Set((res.values || []).flat().map((x) => String(x ?? '').trim()).filter(Boolean))];
          validations[ci] = { kind: 'list', options, strict: Boolean(dv.strict) };
        } catch {
          // not readable: free text
        }
      }
    }
    validationCache.set(key, { at: Date.now(), v: validations });
  }
  return { values, headerIdx, lockedCols: [...locked], formulaCells, validations };
}

/** "A" → 0, "AB" → 27 */
export function columnLetterToIndex(letters: string): number {
  return letters
    .toUpperCase()
    .replace(/[^A-Z]/g, '')
    .split('')
    .reduce((n, ch) => n * 26 + (ch.charCodeAt(0) - 64), 0) - 1;
}

/**
 * Writes one new row of raw cells (0-based column → value) after the last row that has data in
 * column A or B — for a form-responses tab, whose columns are known by position, not by header.
 * Refuses when `keyValue` is already in column A (the same unit code sent twice).
 */
export async function appendRowCells(params: {
  spreadsheetId: string;
  tabTitle: string;
  cells: Map<number, string | number>;
  keyValue?: string;
  dryRun?: boolean;
}): Promise<{ row: number; updatedRange: string; duplicate?: boolean }> {
  return withSheetLock(params.spreadsheetId, async () => {
    const { spreadsheetId, tabTitle } = params;
    const sid = encodeURIComponent(spreadsheetId);
    const meta = await sheetsFetch<{
      sheets?: Array<{ properties?: { sheetId?: number; title?: string; gridProperties?: { rowCount?: number } } }>;
    }>(`${SHEETS_API}/${sid}?fields=sheets.properties(sheetId,title,gridProperties)`);
    const props = meta.sheets?.find((x) => x.properties?.title === tabTitle)?.properties;
    if (!props || props.sheetId === undefined) {
      throw new SheetsAccessError(422, `لم يتم العثور على تبويب "${tabTitle}".`);
    }
    const ab = await sheetsFetch<{ values?: string[][] }>(
      `${SHEETS_API}/${sid}/values/${encodeURIComponent(`${quoteTab(tabTitle)}!A:B`)}`
    );
    const rows = ab.values || [];
    const key = String(params.keyValue || '').trim().toUpperCase();
    if (key && rows.some((r) => String(r?.[0] ?? '').trim().toUpperCase() === key)) {
      return { row: -1, updatedRange: '', duplicate: true };
    }
    let last = 0; // 1-based last row with data (row 1 = headers)
    for (let i = rows.length - 1; i >= 0; i--) {
      if (String(rows[i]?.[0] ?? '').trim() || String(rows[i]?.[1] ?? '').trim()) {
        last = i + 1;
        break;
      }
    }
    const targetRow = Math.max(2, last + 1);
    if (params.dryRun) return { row: targetRow, updatedRange: `${tabTitle}!${targetRow}` };

    if (targetRow > (props.gridProperties?.rowCount ?? 0)) {
      await sheetsFetch(`${SHEETS_API}/${sid}:batchUpdate`, {
        method: 'POST',
        body: JSON.stringify({ requests: [{ appendDimension: { sheetId: props.sheetId, dimension: 'ROWS', length: 50 } }] }),
      });
    }
    const data = [...params.cells.entries()]
      .filter(([, v]) => v !== '' && v !== undefined && v !== null)
      .map(([ci, v]) => ({ range: `${quoteTab(tabTitle)}!${colLetter(ci)}${targetRow}`, values: [[v]] }));
    if (data.length) {
      await sheetsFetch(`${SHEETS_API}/${sid}/values:batchUpdate`, {
        method: 'POST',
        body: JSON.stringify({ valueInputOption: 'USER_ENTERED', data }),
      });
    }
    invalidateWorkbookCache(spreadsheetId);
    return { row: targetRow, updatedRange: `${tabTitle}!${targetRow}` };
  });
}

export { normHeader };
