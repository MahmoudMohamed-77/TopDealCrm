/**
 * The in-app MIRROR of a rep's own report sheet: the same visible tabs in the same order, the same
 * columns, the same dropdowns / checkboxes (read from the sheet's data validation), and the same
 * archive checkbox. The sheet stays the database — every change is written straight into it.
 *
 * Who may do what: see reportMirrorAccess (rep + admin edit; CEO / sales manager / team leader view).
 * Formula cells and whole-column formulas are never written (they would break the sheet).
 */
import { REP_REPORT_SHEETS, reportMirrorAccess, type RepReportSheet } from '../src/data/repReportSheets.js';
import {
  appendRowByHeaders,
  deleteRowChecked,
  normHeader,
  readSpreadsheetLayout,
  readTabGrid,
  readTabGridFull,
  readTabValues,
  SheetsAccessError,
  updateCellChecked,
  type ColumnValidation,
} from './googleServiceAccount.js';
import { AuthError, verifyFirebaseIdToken } from './firebaseTokenVerify.js';

type Result = { status: number; json: Record<string, unknown> };

const MAX_COL = 51; // grids are read up to AZ
const cache = new Map<string, { at: number; json: Record<string, unknown> }>();
const CACHE_MS = 30_000;
const cacheKey = (sheetId: string, tab: string) => `${sheetId}::${tab}`;
// After a write the cached copy is only marked old (kept as a fallback if Google refuses the next read).
const dropCache = (sheetId: string) => {
  for (const [k, v] of cache) if (k.startsWith(`${sheetId}::`)) v.at = 0;
};

function sheetError(err: unknown): Result {
  if (err instanceof AuthError) return { status: 401, json: { error: err.message } };
  if (err instanceof SheetsAccessError) return { status: err.status, json: { error: err.message } };
  return { status: 500, json: { error: err instanceof Error ? err.message : 'تعذر قراءة الشيت.' } };
}

async function authorize(authorization: string, repKey: unknown, need: 'view' | 'edit') {
  const user = await verifyFirebaseIdToken(authorization);
  const rep = REP_REPORT_SHEETS.find((r) => r.rep_key === repKey);
  if (!rep) return { error: { status: 404, json: { error: 'السيلز غير معروف.' } } as Result };
  const access = reportMirrorAccess(user.email, rep);
  if (access === 'none' || (need === 'edit' && access !== 'edit')) {
    return {
      error: {
        status: 403,
        json: { error: need === 'edit' ? 'صلاحيتك على الريبورت ده مشاهدة بس.' : 'ليس لديك صلاحية على ريبورت هذا السيلز.' },
      } as Result,
    };
  }
  return { rep, access };
}

/** Visible tabs in sheet order; the tab must be one of them (hidden tabs stay hidden in the app too). */
async function visibleTabs(rep: RepReportSheet) {
  const layout = await readSpreadsheetLayout(rep.report_sheet_id);
  return { title: layout.title, tabs: layout.tabs.filter((t) => !t.hidden) };
}

const isArchiveHeader = (h: string) => /^(ارشف|ارشفه|archive)$/.test(normHeader(h).replace(/\s+/g, ''));

/** Where the archive checkbox sends a row: the tab named "Archived" (else "ARCHIVE"). */
function archiveTargetOf(tabTitles: string[], fromTab: string): string | null {
  const t =
    tabTitles.find((x) => /^archived$/i.test(x.trim())) || tabTitles.find((x) => /^archive$/i.test(x.trim())) || null;
  return t && t !== fromTab ? t : null;
}

/** Most used short values of a free-text column — offered as suggestions, like the sheet's autocomplete. */
function columnSuggestions(values: string[][], headerIdx: number, col: number): string[] {
  const counts = new Map<string, number>();
  for (let r = headerIdx + 1; r < values.length; r++) {
    const v = String(values[r]?.[col] ?? '').trim();
    if (!v || v.length > 40 || /^\d[\d\s,.:/+-]*$/.test(v)) continue;
    counts.set(v, (counts.get(v) || 0) + 1);
  }
  return [...counts.entries()]
    .filter(([, n]) => n >= 3)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 15)
    .map(([v]) => v);
}

export async function readRepBook(
  authorization: string,
  query: { rep_key?: string; tab?: string; fresh?: boolean }
): Promise<Result> {
  try {
    const a = await authorize(authorization, query.rep_key, 'view');
    if ('error' in a) return a.error!;
    const { rep, access } = a;
    const book = await visibleTabs(rep);
    const tabTitles = book.tabs.map((t) => t.title);
    const base = {
      rep_key: rep.rep_key,
      sheet_title: book.title,
      sheet_url: `https://docs.google.com/spreadsheets/d/${rep.report_sheet_id}/edit`,
      access,
      tabs: book.tabs.map((t) => ({ title: t.title, gid: t.sheetId })),
    };
    const tab = query.tab && tabTitles.includes(query.tab) ? query.tab : '';
    if (!tab) return { status: 200, json: base };

    const key = cacheKey(rep.report_sheet_id, tab);
    const hit = cache.get(key);
    if (!query.fresh && hit && Date.now() - hit.at < CACHE_MS) return { status: 200, json: { ...base, tab: hit.json } };

    let full;
    try {
      full = await readTabGridFull(rep.report_sheet_id, tab);
    } catch (err) {
      // Google's read quota is shared with the 60s sync: show the last copy instead of an error.
      if (err instanceof SheetsAccessError && err.status === 429 && hit) {
        return { status: 200, json: { ...base, tab: { ...hit.json, stale: true } } };
      }
      throw err;
    }
    const structured = full.headerIdx !== -1;
    const grid = structured ? full : { ...full, headerIdx: -1, lockedCols: [], formulaCells: [] };
    const validations: Record<number, ColumnValidation> = structured ? full.validations : {};
    const header = structured ? grid.values[grid.headerIdx] || [] : [];
    const width = Math.min(MAX_COL + 1, Math.max(header.length, ...grid.values.map((r) => r.length), 0));
    const suggestions: Record<number, string[]> = {};
    let archiveCol = -1;
    for (let c = 0; c < width && structured; c++) {
      if (!validations[c]) {
        const s = columnSuggestions(grid.values, grid.headerIdx, c);
        if (s.length) suggestions[c] = s;
      }
      if (archiveCol === -1 && isArchiveHeader(header[c] || '') && validations[c]?.kind === 'checkbox') archiveCol = c;
    }
    const archiveTo = archiveCol !== -1 ? archiveTargetOf(tabTitles, tab) : null;
    const json = {
      title: tab,
      structured,
      values: grid.values.map((r) => r.slice(0, width)),
      headerIdx: grid.headerIdx,
      width,
      lockedCols: grid.lockedCols,
      formulaCells: grid.formulaCells,
      validations,
      suggestions,
      archive: archiveTo ? { col: archiveCol, to: archiveTo } : null,
      fetchedAt: new Date().toISOString(),
    };
    cache.set(key, { at: Date.now(), json });
    return { status: 200, json: { ...base, tab: json } };
  } catch (err) {
    return sheetError(err);
  }
}

export interface RepOpBody {
  rep_key?: string;
  tab?: string;
  op?: 'set' | 'add' | 'delete' | 'archive';
  /** 0-based grid row / column (as returned by readRepBook) */
  row?: number;
  col?: number;
  value?: string;
  expected?: string;
  /** add: values by 0-based column */
  values?: Record<string, string>;
  /** delete / archive: the whole row as the user saw it */
  expectedRow?: string[];
}

function cairoNowText(): string {
  const p = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Africa/Cairo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(new Date());
  const g = (t: string) => p.find((x) => x.type === t)?.value || '';
  return `${g('year')}-${g('month')}-${g('day')} ${g('hour')}:${g('minute')}:${g('second')}`;
}

export async function repSheetOp(authorization: string, body: RepOpBody): Promise<Result> {
  try {
    const a = await authorize(authorization, body.rep_key, 'edit');
    if ('error' in a) return a.error!;
    const { rep } = a;
    const sheetId = rep.report_sheet_id;
    const book = await visibleTabs(rep);
    const tabTitles = book.tabs.map((t) => t.title);
    const tab = String(body.tab || '');
    if (!tabTitles.includes(tab)) return { status: 400, json: { error: 'تبويب غير موجود.' } };

    const row = Number(body.row);
    const col = Number(body.col);
    const validRow = Number.isInteger(row) && row >= 1;

    if (body.op === 'set') {
      if (!validRow || !Number.isInteger(col) || col < 0 || col > MAX_COL) {
        return { status: 400, json: { error: 'خانة غير صالحة.' } };
      }
      const res = await updateCellChecked({
        spreadsheetId: sheetId,
        tabTitle: tab,
        row,
        col,
        value: String(body.value ?? '').slice(0, 5000),
        expected: String(body.expected ?? ''),
      });
      dropCache(sheetId);
      return { status: 200, json: { ok: true, ...res } };
    }

    if (body.op === 'add') {
      const byColumn: Record<number, string> = {};
      for (const [k, v] of Object.entries(body.values || {})) {
        const ci = Number(k);
        if (Number.isInteger(ci) && ci >= 0 && ci <= MAX_COL && String(v ?? '').trim()) byColumn[ci] = String(v).slice(0, 5000);
      }
      if (!Object.keys(byColumn).length) return { status: 400, json: { error: 'املا خانة واحدة على الأقل.' } };
      const res = await appendRowByHeaders({ spreadsheetId: sheetId, tabTitle: tab, fields: {}, byColumn });
      dropCache(sheetId);
      return { status: 200, json: { ok: true, ...res } };
    }

    if (body.op === 'delete' || body.op === 'archive') {
      if (!validRow) return { status: 400, json: { error: 'صف غير صالح.' } };
      const expectedRow = (body.expectedRow || []).map((x) => String(x ?? ''));
      if (!expectedRow.some((x) => x.trim())) return { status: 400, json: { error: 'الصف فاضي.' } };

      if (body.op === 'archive') {
        const target = archiveTargetOf(tabTitles, tab);
        if (!target) return { status: 422, json: { error: 'مفيش تبويب أرشيف في الشيت ده.' } };
        // The row must still be the one the user saw before anything is copied.
        const grid = await readTabGrid(sheetId, tab);
        const cur = (grid.values[row] || []).map((x) => String(x ?? '').trim());
        const len = Math.max(cur.length, expectedRow.length);
        for (let i = 0; i < len; i++) {
          if ((cur[i] || '') !== (expectedRow[i] || '').trim()) {
            return { status: 409, json: { error: 'الصف اتغير في الشيت من وقت ما فتحته — حدّث الجدول وحاول تاني.' } };
          }
        }
        const srcHeader = (grid.values[grid.headerIdx] || []).map((h) => normHeader(String(h || '')));
        const dstValues = await readTabValues(sheetId, target);
        const dstHi = dstValues.slice(0, 10).findIndex((r) => r.filter((c) => String(c || '').trim()).length >= 3);
        if (dstHi === -1) return { status: 422, json: { error: `تبويب «${target}» مالوش صف عناوين.` } };
        const dstHeader = dstValues[dstHi].map((h) => normHeader(String(h || '')));
        const byColumn: Record<number, string> = {};
        const used = new Set<number>();
        srcHeader.forEach((h, si) => {
          if (!h || isArchiveHeader(h)) return;
          const di = dstHeader.findIndex((d, i) => d === h && !used.has(i));
          const v = cur[si];
          if (di !== -1 && v) {
            byColumn[di] = v;
            used.add(di);
          }
        });
        const dateCol = dstHeader.findIndex((d) => /تاريخ الارشفه|archived at|archive date/.test(d));
        if (dateCol !== -1) byColumn[dateCol] = cairoNowText();
        if (!Object.keys(byColumn).length) {
          return { status: 422, json: { error: `أعمدة «${target}» مش زي أعمدة «${tab}».` } };
        }
        await appendRowByHeaders({ spreadsheetId: sheetId, tabTitle: target, fields: {}, byColumn });
      }

      await deleteRowChecked({ spreadsheetId: sheetId, tabTitle: tab, row: row + 1, expected: expectedRow });
      dropCache(sheetId);
      return { status: 200, json: { ok: true } };
    }

    return { status: 400, json: { error: 'عملية غير معروفة.' } };
  } catch (err) {
    return sheetError(err);
  }
}
