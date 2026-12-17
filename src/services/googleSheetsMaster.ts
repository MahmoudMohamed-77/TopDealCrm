import type { DashboardSummary, LeadsPerSalesRow, SqcReportRow } from '../types';
import { clearCachedGoogleAccessToken } from './googleAuth';

export const DEFAULT_MASTER_DASHBOARD_SHEET_URL =
  'https://docs.google.com/spreadsheets/d/1YNJNWZ-Z7yVsQFZskrSq82P2ilPODE_5qS1zjpcGQ0g/edit?gid=900001#gid=900001';

export interface LoadedSheetTab {
  title: string;
  rows: string[][];
  unformattedRows?: unknown[][];
}

export interface LoadedMasterWorkbook {
  spreadsheetId: string;
  spreadsheetTitle: string;
  locale?: string;
  tabs: LoadedSheetTab[];
  dashboardFormulas?: string[][];
  fetchedAt: string;
}

export interface SheetTabMapping {
  dashboardTab: string;
  adsLogTab: string;
  distributorTab: string;
  motherBaseTab: string;
  previewsTab: string;
  sqcTab: string;
}

export interface ComputedSheetDashboard {
  summary: DashboardSummary;
  sourceMode: 'DYNAMIC_RAW_TABS' | 'MONTH_NAMED_TAB' | 'DASHBOARD_TAB_SNAPSHOT';
  sourceNoteAr: string;
  sheetDetectedMonth?: number | null;
  sheetDetectedYear?: number | null;
}

const masterWorkbookMemoryCache = new Map<string, LoadedMasterWorkbook>();

export function getCachedMasterWorkbook(urlOrId: string): LoadedMasterWorkbook | null {
  const id = extractSpreadsheetId(urlOrId);
  if (!id) return null;
  return masterWorkbookMemoryCache.get(id) ?? null;
}

export function setCachedMasterWorkbook(workbook: LoadedMasterWorkbook | null, urlOrId?: string): void {
  if (!workbook) {
    if (urlOrId) {
      const id = extractSpreadsheetId(urlOrId);
      if (id) masterWorkbookMemoryCache.delete(id);
    }
    return;
  }
  masterWorkbookMemoryCache.set(workbook.spreadsheetId, workbook);
  if (urlOrId) {
    const id = extractSpreadsheetId(urlOrId);
    if (id && id !== workbook.spreadsheetId) {
      masterWorkbookMemoryCache.set(id, workbook);
    }
  }
}

export function isPublishedWebSheetUrl(input: string): boolean {
  const trimmed = input.trim();
  return /\/spreadsheets\/d\/e\/2PACX-[a-zA-Z0-9-_]{20,}/.test(trimmed) || /^2PACX-[a-zA-Z0-9-_]{20,}$/.test(trimmed);
}

export function extractSpreadsheetId(input: string): string | null {
  const trimmed = input.trim();
  if (!trimmed) return null;
  const pubMatch = trimmed.match(/\/spreadsheets\/d\/e\/(2PACX-[a-zA-Z0-9-_]{20,})/);
  if (pubMatch) return pubMatch[1];
  const urlMatch = trimmed.match(/\/spreadsheets\/d\/([a-zA-Z0-9-_]{20,})/);
  if (urlMatch) return urlMatch[1];
  if (/^2PACX-[a-zA-Z0-9-_]{20,}$/.test(trimmed)) return trimmed;
  if (/^[a-zA-Z0-9-_]{20,}$/.test(trimmed)) return trimmed;
  return null;
}

function normalizeText(value: unknown): string {
  return String(value ?? '')
    .trim()
    .toLowerCase()
    .replace(/[أإآ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/\s+/g, ' ');
}

function parseNumberCell(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return Math.round(value);
  }
  const raw = String(value ?? '').trim();
  if (!raw || raw === '-' || raw === '—' || raw === 'لا يوجد' || raw === 'فارغ') return null;
  const normalized = raw
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/,/g, '')
    .replace(/[^\d.-]/g, '');
  if (!normalized) return null;
  const num = Number(normalized);
  return Number.isFinite(num) ? Math.round(num) : null;
}

/**
 * Converts a Google Sheets serial date number (epoch Dec 30, 1899) into exact month & year.
 * Avoids all DD/MM/YYYY vs MM/DD/YYYY locale ambiguity.
 */
function serialNumberToMonthYear(raw: unknown): { month: number; year: number } | null {
  if (typeof raw !== 'number' || !Number.isFinite(raw)) return null;
  // Valid Google Sheets dates from year ~1995 (34700) to ~2064 (60000)
  if (raw < 34700 || raw > 60000) return null;
  const wholeDays = Math.floor(raw);
  const utcMs = Date.UTC(1899, 11, 30) + wholeDays * 86400000;
  const dt = new Date(utcMs);
  if (Number.isNaN(dt.getTime())) return null;
  const year = dt.getUTCFullYear();
  const month = dt.getUTCMonth() + 1;
  if (year < 2015 || year > 2040 || month < 1 || month > 12) return null;
  return { month, year };
}

const MONTH_KEYWORDS: Record<number, string[]> = {
  1: ['jan', 'january', 'يناير', 'شهر 1', 'month 1'],
  2: ['feb', 'february', 'فبراير', 'شهر 2', 'month 2'],
  3: ['mar', 'march', 'مارس', 'شهر 3', 'month 3'],
  4: ['apr', 'april', 'ابريل', 'أبريل', 'شهر 4', 'month 4'],
  5: ['may', 'مايو', 'شهر 5', 'month 5'],
  6: ['jun', 'june', 'يونيو', 'شهر 6', 'month 6'],
  7: ['jul', 'july', 'يوليو', 'شهر 7', 'month 7'],
  8: ['aug', 'august', 'اغسطس', 'أغسطس', 'شهر 8', 'month 8'],
  9: ['sep', 'september', 'سبتمبر', 'شهر 9', 'month 9'],
  10: ['oct', 'october', 'اكتوبر', 'أكتوبر', 'شهر 10', 'month 10'],
  11: ['nov', 'november', 'نوفمبر', 'شهر 11', 'month 11'],
  12: ['dec', 'december', 'ديسمبر', 'شهر 12', 'month 12'],
};

function detectColumnDateOrder(
  rows: string[][],
  startRow: number,
  colIdx: number,
  sheetLocale?: string
): 'DMY' | 'MDY' {
  let dmyEvidence = 0;
  let mdyEvidence = 0;
  const sampleLimit = Math.min(rows.length, startRow + 600);
  for (let r = startRow; r < sampleLimit; r++) {
    const raw = String(rows[r]?.[colIdx] ?? '')
      .trim()
      .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660));
    const m = raw.match(/(\d{1,2})[/-](\d{1,2})[/-](\d{4})/);
    if (!m) continue;
    const first = Number(m[1]);
    const second = Number(m[2]);
    if (first > 12 && second <= 12) dmyEvidence++;
    else if (second > 12 && first <= 12) mdyEvidence++;
  }
  if (dmyEvidence > mdyEvidence) return 'DMY';
  if (mdyEvidence > dmyEvidence) return 'MDY';
  const loc = (sheetLocale || '').toLowerCase();
  if (loc.startsWith('ar') || loc === 'en_gb' || loc === 'en_au') return 'DMY';
  return 'MDY';
}

function parseMonthYearFromCell(
  rawValue: unknown,
  unformattedValue?: unknown,
  dateOrder: 'DMY' | 'MDY' = 'MDY'
): { month: number; year: number | null } | null {
  // 1. Prefer exact Google Sheets serial date number when available
  const fromSerial = serialNumberToMonthYear(unformattedValue);
  if (fromSerial) return fromSerial;

  const raw = String(rawValue ?? '')
    .trim()
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660));
  if (!raw) return null;

  // YYYY/MM/DD or YYYY-MM-DD (also handles Google Forms Arabic timestamps like "2026/11/03 4:45:42 م")
  const ymd = raw.match(/(\d{4})[/-](\d{1,2})[/-](\d{1,2})/);
  if (ymd) {
    const year = Number(ymd[1]);
    const month = Number(ymd[2]);
    if (month >= 1 && month <= 12) return { month, year };
  }

  // DD/MM/YYYY or MM/DD/YYYY using detected column order
  const dmy = raw.match(/(\d{1,2})[/-](\d{1,2})[/-](\d{4})/);
  if (dmy) {
    const first = Number(dmy[1]);
    const second = Number(dmy[2]);
    const year = Number(dmy[3]);
    if (first > 12 && second >= 1 && second <= 12) return { month: second, year };
    if (second > 12 && first >= 1 && first <= 12) return { month: first, year };
    if (dateOrder === 'DMY' && second >= 1 && second <= 12) return { month: second, year };
    if (first >= 1 && first <= 12) return { month: first, year };
  }

  // YYYY-MM or MM/YYYY
  const ym = raw.match(/^(\d{4})[/-](\d{1,2})$/);
  if (ym) {
    const month = Number(ym[2]);
    if (month >= 1 && month <= 12) return { month, year: Number(ym[1]) };
  }
  const my = raw.match(/^(\d{1,2})[/-](\d{4})$/);
  if (my) {
    const month = Number(my[1]);
    if (month >= 1 && month <= 12) return { month, year: Number(my[2]) };
  }

  // Month name text (e.g. "September 2026", "سبتمبر", "شهر 9")
  const lower = normalizeText(raw);
  const yearMatch = lower.match(/(20\d{2})/);
  const detectedYear = yearMatch ? Number(yearMatch[1]) : null;
  for (const [mStr, keywords] of Object.entries(MONTH_KEYWORDS)) {
    if (keywords.some((kw) => lower.includes(normalizeText(kw)))) {
      return { month: Number(mStr), year: detectedYear };
    }
  }

  // Plain numeric month 1..12
  if (/^\d{1,2}$/.test(raw)) {
    const m = Number(raw);
    if (m >= 1 && m <= 12) return { month: m, year: null };
  }

  return null;
}

function colLettersToIndex(letters: string): number {
  const clean = letters.replace(/\$/g, '').toUpperCase();
  let index = 0;
  for (let i = 0; i < clean.length; i++) {
    index = index * 26 + (clean.charCodeAt(i) - 64);
  }
  return index - 1;
}

export async function fetchMasterWorkbookFromGoogleSheets(
  spreadsheetId: string,
  accessToken: string
): Promise<LoadedMasterWorkbook> {
  if (isPublishedWebSheetUrl(spreadsheetId)) {
    return fetchPublicGoogleWorkbookFromServer(spreadsheetId);
  }

  const metaRes = await fetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
      spreadsheetId
    )}?fields=properties(title,locale),sheets.properties(title,sheetId,sheetType,gridProperties)`,
    {
      headers: { Authorization: `Bearer ${accessToken}` },
    }
  );

  if (!metaRes.ok) {
    const errText = await metaRes.text();
    if (metaRes.status === 401) {
      clearCachedGoogleAccessToken();
      throw new Error(
        'انتهت صلاحية جلسة Google Sheets. اضغط "دخول Google للشيت الخاص" لتجديد الصلاحية.'
      );
    }
    if (metaRes.status === 403) {
      throw new Error(
        'لا يملك الحساب المسجّل صلاحية قراءة هذا الشيت. تأكد من مشاركة الشيت مع نفس بريد Google أو أعد تسجيل الدخول.'
      );
    }
    if (metaRes.status === 404) {
      throw new Error('لم يتم العثور على جدول البيانات. تأكد من رابط Google Sheet الصحيح.');
    }
    throw new Error(`تعذر قراءة بيانات الشيت (${metaRes.status}): ${errText.slice(0, 140)}`);
  }

  const metaJson = (await metaRes.json()) as {
    properties?: { title?: string; locale?: string };
    sheets?: Array<{ properties?: { title?: string; sheetType?: string } }>;
  };

  const spreadsheetTitle = metaJson.properties?.title || 'Master Data Center';
  const locale = metaJson.properties?.locale || 'en_US';
  // Only query GRID sheets (chart/object sheets cause batchGet HTTP 400 errors!)
  const tabTitles = (metaJson.sheets || [])
    .filter((s) => !s.properties?.sheetType || s.properties.sheetType === 'GRID')
    .map((s) => s.properties?.title)
    .filter((t): t is string => Boolean(t))
    .slice(0, 40);

  if (tabTitles.length === 0) {
    throw new Error('لم يتم العثور على أي تبويبات بيانات داخل جدول البيانات.');
  }

  const quoteRange = (title: string) => `'${title.replace(/'/g, "''")}'`;

  const fetchBatchValues = async (
    titles: string[],
    extraParams: string
  ): Promise<Array<unknown[][] | undefined>> => {
    const rangesQuery = titles.map((t) => `ranges=${encodeURIComponent(quoteRange(t))}`).join('&');
    const url = `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
      spreadsheetId
    )}/values:batchGet?${rangesQuery}&${extraParams}`;
    const res = await fetch(url, { headers: { Authorization: `Bearer ${accessToken}` } });
    if (res.ok) {
      const json = (await res.json()) as {
        valueRanges?: Array<{ values?: unknown[][] }>;
      };
      return titles.map((_t, idx) => json.valueRanges?.[idx]?.values);
    }
    if (res.status === 401) {
      clearCachedGoogleAccessToken();
      throw new Error('انتهت صلاحية جلسة Google Sheets. أعد تسجيل الدخول بحساب Google.');
    }
    // Fallback: fetch each tab individually so a single problematic tab never breaks the whole sync
    const individual = await Promise.allSettled(
      titles.map(async (t) => {
        const singleRes = await fetch(
          `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
            spreadsheetId
          )}/values/${encodeURIComponent(quoteRange(t))}?${extraParams}`,
          { headers: { Authorization: `Bearer ${accessToken}` } }
        );
        if (!singleRes.ok) return undefined;
        const json = (await singleRes.json()) as { values?: unknown[][] };
        return json.values;
      })
    );
    return individual.map((r) => (r.status === 'fulfilled' ? r.value : undefined));
  };

  // Chunk into batches of 6 tabs to avoid URI length limits with Arabic tab names
  const BATCH_SIZE = 6;
  const formattedByTab: string[][][] = [];
  const unformattedByTab: Array<unknown[][] | undefined> = [];

  for (let i = 0; i < tabTitles.length; i += BATCH_SIZE) {
    const chunk = tabTitles.slice(i, i + BATCH_SIZE);
    const [fmtChunk, unfmtChunk] = await Promise.all([
      fetchBatchValues(chunk, 'valueRenderOption=FORMATTED_VALUE'),
      fetchBatchValues(chunk, 'valueRenderOption=UNFORMATTED_VALUE&dateTimeRenderOption=SERIAL_NUMBER').catch(
        () => chunk.map(() => undefined)
      ),
    ]);
    for (let j = 0; j < chunk.length; j++) {
      const rows = (fmtChunk[j] as string[][] | undefined) || [];
      formattedByTab.push(rows);
      unformattedByTab.push(unfmtChunk[j]);
    }
  }

  const dashTabCandidate =
    tabTitles.find((t) => normalizeText(t) === 'dashboard') ||
    tabTitles.find((t) => normalizeText(t).includes('dashboard')) ||
    tabTitles[0];

  let dashboardFormulas: string[][] | undefined;
  try {
    const formulaRes = await fetch(
      `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
        spreadsheetId
      )}/values/${encodeURIComponent(
        `${quoteRange(dashTabCandidate)}!A1:J120`
      )}?valueRenderOption=FORMULA`,
      { headers: { Authorization: `Bearer ${accessToken}` } }
    );
    if (formulaRes.ok) {
      const fJson = (await formulaRes.json()) as { values?: string[][] };
      dashboardFormulas = fJson.values || undefined;
    }
  } catch {
    // Optional formula inspection
  }

  const tabs: LoadedSheetTab[] = tabTitles.map((title, idx) => ({
    title,
    rows: formattedByTab[idx] || [],
    unformattedRows: unformattedByTab[idx],
  }));

  if (tabs.every((t) => t.rows.length === 0)) {
    throw new Error('تعذر تحميل محتوى التبويبات من Google Sheets — جميع التبويبات فارغة.');
  }

  const loaded: LoadedMasterWorkbook = {
    spreadsheetId,
    spreadsheetTitle,
    locale,
    tabs,
    dashboardFormulas,
    fetchedAt: new Date().toISOString(),
  };
  setCachedMasterWorkbook(loaded);
  return loaded;
}

export function autoDetectSheetTabs(workbook: LoadedMasterWorkbook): SheetTabMapping {
  const findByPattern = (patterns: RegExp[], exclude?: RegExp): string => {
    for (const pattern of patterns) {
      const match = workbook.tabs.find((t) => {
        const norm = normalizeText(t.title);
        if (exclude && exclude.test(norm)) return false;
        return pattern.test(norm);
      });
      if (match) return match.title;
    }
    return '';
  };

  const dashboardTab =
    findByPattern([/^dashboard$/]) ||
    findByPattern([/dashboard/, /لوح/, /ملخص/, /summary/], /kpi/) ||
    workbook.tabs.find((t) =>
      t.rows.slice(0, 50).some((r) =>
        r.some((c) => {
          const n = normalizeText(c);
          return n.includes('leads per sales') || n.includes('report sqc') || n.includes('distributor leads');
        })
      )
    )?.title ||
    workbook.tabs[0]?.title ||
    '';

  const adsLogTab = findByPattern([/ads[_\s-]?log/, /^ads$/, /سجل الاعلان/, /اعلانات/]);

  const distributorTab = findByPattern([
    /leads?\s*distributor/,
    /distributor/,
    /موزع/,
    /توزيع/,
  ]);

  const motherBaseTab = findByPattern(
    [/report\s*mother\s*base/, /mother\s*base/, /mother/, /عملاء/, /قاعده/],
    /preview|visit|معاين/
  );

  const previewsTab = findByPattern([/previews?\s*mother\s*base/, /preview/, /visit/, /معاين/]);

  const sqcTab = findByPattern([/report\s*sqc/, /\bsqc\b/, /تقرير sqc/]);

  return {
    dashboardTab,
    adsLogTab: adsLogTab === dashboardTab ? '' : adsLogTab,
    distributorTab: distributorTab === dashboardTab ? '' : distributorTab,
    motherBaseTab: motherBaseTab === dashboardTab ? '' : motherBaseTab,
    previewsTab: previewsTab === dashboardTab ? '' : previewsTab,
    sqcTab: sqcTab === dashboardTab ? '' : sqcTab,
  };
}

function findHeaderRowAndCols(rows: string[][], requiredAny: RegExp[]) {
  for (let r = 0; r < Math.min(rows.length, 25); r++) {
    const row = rows[r] || [];
    const normCells = row.map(normalizeText);
    const hits = requiredAny.filter((rx) => normCells.some((c) => rx.test(c))).length;
    if (hits >= Math.min(2, requiredAny.length)) {
      return { headerIndex: r, normCells };
    }
  }
  return null;
}

function findColIndex(normHeaders: string[], patterns: RegExp[]): number {
  for (const rx of patterns) {
    const idx = normHeaders.findIndex((h) => rx.test(h));
    if (idx !== -1) return idx;
  }
  return -1;
}

function rowMatchesMonthYear(
  row: string[],
  unformattedRow: unknown[] | undefined,
  dateCol: number,
  monthCol: number,
  yearCol: number,
  targetMonth: number,
  targetYear: number,
  dateOrder: 'DMY' | 'MDY'
): boolean {
  const isAllMonths = targetMonth === 0;

  if (monthCol !== -1) {
    const parsedM = parseMonthYearFromCell(row[monthCol], unformattedRow?.[monthCol], dateOrder);
    if (!parsedM) return false;
    if (!isAllMonths && parsedM.month !== targetMonth) return false;
    if (yearCol !== -1) {
      const y = parseNumberCell(unformattedRow?.[yearCol] ?? row[yearCol]);
      if (y !== null && y !== targetYear) return false;
    } else if (parsedM.year !== null && parsedM.year !== targetYear) {
      return false;
    }
    return true;
  }

  if (dateCol !== -1) {
    const parsed = parseMonthYearFromCell(row[dateCol], unformattedRow?.[dateCol], dateOrder);
    if (!parsed) return false;
    if (!isAllMonths && parsed.month !== targetMonth) return false;
    if (parsed.year !== null && parsed.year !== targetYear) return false;
    return true;
  }

  // Fallback: scan first 6 columns for any serial date or date string
  for (let c = 0; c < Math.min(Math.max(row.length, unformattedRow?.length ?? 0), 6); c++) {
    const parsed = parseMonthYearFromCell(row[c], unformattedRow?.[c], dateOrder);
    if (parsed && parsed.year !== null) {
      if (!isAllMonths && parsed.month !== targetMonth) return false;
      if (parsed.year !== targetYear) return false;
      return true;
    }
  }
  return false;
}

interface ParsedFormulaRefs {
  sheetName: string;
  fn: 'SUMIFS' | 'COUNTIFS' | 'OTHER';
  cols: number[];
}

function extractFormulaRefs(formula: string | undefined): ParsedFormulaRefs | null {
  if (!formula || !formula.startsWith('=')) return null;
  const upper = formula.toUpperCase();
  const fn: 'SUMIFS' | 'COUNTIFS' | 'OTHER' = upper.includes('SUMIFS')
    ? 'SUMIFS'
    : upper.includes('COUNTIFS')
      ? 'COUNTIFS'
      : 'OTHER';

  const refRegex = /(?:'([^']+)'|([A-Za-z0-9_\u0600-\u06FF]+))!\$?([A-Z]{1,3})(?:\$?\d+)?(?::\$?([A-Z]{1,3})(?:\$?\d+)?)?/g;
  let sheetName = '';
  const cols: number[] = [];
  let match: RegExpExecArray | null;
  while ((match = refRegex.exec(formula)) !== null) {
    const foundSheet = (match[1] || match[2] || '').trim();
    if (!foundSheet) continue;
    if (!sheetName) sheetName = foundSheet;
    if (foundSheet === sheetName) {
      cols.push(colLettersToIndex(match[3]));
    }
  }
  if (!sheetName || cols.length === 0) return null;
  return { sheetName, fn, cols };
}

function isDateColumnInTab(tab: LoadedSheetTab, colIdx: number, startRow: number): boolean {
  let hits = 0;
  let checked = 0;
  for (let r = startRow; r < Math.min(tab.rows.length, startRow + 120); r++) {
    const fmt = tab.rows[r]?.[colIdx];
    const unf = tab.unformattedRows?.[r]?.[colIdx];
    if (!fmt && unf === undefined) continue;
    checked++;
    if (serialNumberToMonthYear(unf)) {
      hits++;
      continue;
    }
    const raw = String(fmt || '').trim();
    if (/\d{4}[/-]\d{1,2}[/-]\d{1,2}/.test(raw) || /\d{1,2}[/-]\d{1,2}[/-]\d{4}/.test(raw)) {
      hits++;
    }
  }
  return checked > 0 && hits / checked >= 0.4;
}

function isNumericColumnInTab(tab: LoadedSheetTab, colIdx: number, startRow: number): boolean {
  let hits = 0;
  let checked = 0;
  for (let r = startRow; r < Math.min(tab.rows.length, startRow + 120); r++) {
    const unf = tab.unformattedRows?.[r]?.[colIdx];
    const fmt = tab.rows[r]?.[colIdx];
    if (!fmt && unf === undefined) continue;
    checked++;
    if (typeof unf === 'number' && !serialNumberToMonthYear(unf)) {
      hits++;
    } else if (/^\d+(\.\d+)?$/.test(String(fmt || '').trim().replace(/,/g, ''))) {
      hits++;
    }
  }
  return checked > 0 && hits / checked >= 0.5;
}

function parseDashboardLayoutFromTab(tab: LoadedSheetTab): {
  detectedMonth: number | null;
  detectedYear: number | null;
  kpiOverrides: {
    distributor_leads?: number | null;
    mother_base_clients?: number | null;
    previews?: number | null;
    sqc_ads?: number | null;
    sqc_data?: number | null;
    sqc_clients?: number | null;
    sqc_visits?: number | null;
  };
  leadsHeaderIdx: number;
  sqcHeaderIdx: number;
  leadsRows: LeadsPerSalesRow[];
  sqcRows: SqcReportRow[];
} {
  const rows = tab.rows;
  let detectedMonth: number | null = null;
  let detectedYear: number | null = null;

  // Detect Month & Year cells (e.g. Row 3: "Month / الشهر", "9", "Year / السنة", "2026")
  for (let r = 0; r < Math.min(rows.length, 10); r++) {
    const row = rows[r] || [];
    for (let c = 0; c < row.length; c++) {
      const cell = normalizeText(row[c]);
      if ((cell.includes('month') || cell.includes('الشهر')) && row[c + 1]) {
        const parsed = parseMonthYearFromCell(row[c + 1]);
        if (parsed) detectedMonth = parsed.month;
      }
      if ((cell.includes('year') || cell.includes('السنه')) && row[c + 1]) {
        const y = parseNumberCell(row[c + 1]);
        if (y && y >= 2020 && y <= 2035) detectedYear = y;
      }
    }
  }

  // Detect KPI strip values (Row 5 headers / Row 6 numbers in Master Data Center)
  const kpiOverrides: {
    distributor_leads?: number | null;
    mother_base_clients?: number | null;
    previews?: number | null;
    sqc_ads?: number | null;
    sqc_data?: number | null;
    sqc_clients?: number | null;
    sqc_visits?: number | null;
  } = {};

  for (let r = 0; r < Math.min(rows.length - 1, 10); r++) {
    const row = rows[r] || [];
    const nextRow = rows[r + 1] || [];
    for (let c = 0; c < row.length; c++) {
      const h = normalizeText(row[c]);
      const val = parseNumberCell(nextRow[c]);
      if (val === null) continue;
      if (h === 'distributor leads') kpiOverrides.distributor_leads = val;
      else if (h === 'mother base clients') kpiOverrides.mother_base_clients = val;
      else if (h === 'previews') kpiOverrides.previews = val;
      else if (h === 'sqc ads') kpiOverrides.sqc_ads = val;
      else if (h === 'sqc data') kpiOverrides.sqc_data = val;
      else if (h === 'sqc clients') kpiOverrides.sqc_clients = val;
      else if (h === 'sqc visits') kpiOverrides.sqc_visits = val;
    }
  }

  // Parse Leads per sales table
  const leadsRows: LeadsPerSalesRow[] = [];
  let leadsHeaderIdx = -1;
  for (let r = 0; r < rows.length; r++) {
    const row = rows[r] || [];
    const norm = row.map(normalizeText);
    if (
      norm.some((c) => c === 'sales' || c.includes('اسم السيلز')) &&
      norm.some((c) => c.includes('distributor') || c.includes('mother base') || c.includes('previews'))
    ) {
      leadsHeaderIdx = r;
      break;
    }
  }

  if (leadsHeaderIdx !== -1) {
    const hdr = rows[leadsHeaderIdx].map(normalizeText);
    const salesCol = Math.max(findColIndex(hdr, [/^sales$/, /سيلز/]), 0);
    const firstTransferCol = findColIndex(hdr, [/first transfer/, /اول تحويل/]);
    const transferredToCol = findColIndex(hdr, [/transferred to/, /محول/]);
    const holdingCol = findColIndex(hdr, [/holding/, /حالي/]);
    const mbClientsCol = findColIndex(hdr, [/mother base clients/, /عملاء/]);
    const mbInterestedCol = findColIndex(hdr, [/interested/, /مهتم/]);
    const previewsCol = findColIndex(hdr, [/preview/, /visit/, /معاين/]);

    for (let r = leadsHeaderIdx + 1; r < rows.length; r++) {
      const row = rows[r] || [];
      const name = String(row[salesCol] || '').trim();
      const normName = normalizeText(name);
      if (normName.includes('total') || normName.includes('الاجمالي') || normName.includes('report sqc')) {
        break;
      }
      if (!name) continue;
      leadsRows.push({
        id: `sheet_lps_${r}`,
        sales_name: name,
        distributor_first_transfer:
          firstTransferCol !== -1 ? parseNumberCell(row[firstTransferCol]) ?? 0 : 0,
        distributor_transferred_to:
          transferredToCol !== -1 ? parseNumberCell(row[transferredToCol]) : 0,
        distributor_holding_now: holdingCol !== -1 ? parseNumberCell(row[holdingCol]) ?? 0 : 0,
        mother_base_clients: mbClientsCol !== -1 ? parseNumberCell(row[mbClientsCol]) ?? 0 : 0,
        mother_base_interested:
          mbInterestedCol !== -1 ? parseNumberCell(row[mbInterestedCol]) ?? 0 : 0,
        previews_visits: previewsCol !== -1 ? parseNumberCell(row[previewsCol]) ?? 0 : 0,
      });
    }
  }

  // Parse Report SQC table
  const sqcRows: SqcReportRow[] = [];
  let sqcHeaderIdx = -1;
  for (let r = 0; r < rows.length; r++) {
    const row = rows[r] || [];
    const norm = row.map(normalizeText);
    if (
      norm.some((c) => c.includes('sales r') || c.includes('sales d') || c === 'sales') &&
      norm.some((c) => c.includes('ads') || c.includes('اعلان')) &&
      norm.some((c) => c.includes('data') || c.includes('داتا'))
    ) {
      sqcHeaderIdx = r;
      break;
    }
  }

  if (sqcHeaderIdx !== -1) {
    const hdr = rows[sqcHeaderIdx].map(normalizeText);
    const salesRCol = Math.max(findColIndex(hdr, [/sales r/, /^sales$/, /سيلز/]), 0);
    const salesDCol = findColIndex(hdr, [/sales d/]);
    const adsCol = findColIndex(hdr, [/ads/, /اعلان/]);
    const dataCol = findColIndex(hdr, [/data/, /داتا/]);
    const clientsCol = findColIndex(hdr, [/client/, /عملاء/]);
    const visitsCol = findColIndex(hdr, [/visit/, /معاين/]);

    for (let r = sqcHeaderIdx + 1; r < rows.length; r++) {
      const row = rows[r] || [];
      const salesR = String(row[salesRCol] || '').trim();
      const normName = normalizeText(salesR);
      if (normName.includes('total') || normName.includes('الاجمالي')) break;
      if (!salesR) continue;
      const salesD = salesDCol !== -1 ? String(row[salesDCol] || salesR).trim() : salesR;
      const rawDataText = dataCol !== -1 ? String(row[dataCol] || '').trim() : '';

      sqcRows.push({
        id: `sheet_sqc_${r}`,
        sales_r: salesR,
        sales_d: salesD,
        ads: adsCol !== -1 ? parseNumberCell(row[adsCol]) ?? 0 : 0,
        data: dataCol !== -1 ? parseNumberCell(row[dataCol]) : null,
        clients: clientsCol !== -1 ? parseNumberCell(row[clientsCol]) : null,
        visits: visitsCol !== -1 ? parseNumberCell(row[visitsCol]) : null,
        empty_label: rawDataText === 'فارغ' ? 'فارغ' : undefined,
      });
    }
  }

  return {
    detectedMonth,
    detectedYear,
    kpiOverrides,
    leadsHeaderIdx,
    sqcHeaderIdx,
    leadsRows,
    sqcRows,
  };
}

function findColumnByRoleFromFormula(
  tab: LoadedSheetTab,
  formulaRef: ParsedFormulaRefs | null,
  startRow: number
): { dateCol: number; salesCol: number; sumCol: number } {
  let dateCol = -1;
  let salesCol = -1;
  let sumCol = -1;
  if (!formulaRef || formulaRef.sheetName !== tab.title) {
    return { dateCol, salesCol, sumCol };
  }

  const cols = formulaRef.cols;
  if (formulaRef.fn === 'SUMIFS' && cols.length >= 2) {
    sumCol = cols[0];
    for (let i = 1; i < cols.length; i++) {
      const c = cols[i];
      if (dateCol === -1 && isDateColumnInTab(tab, c, startRow)) {
        dateCol = c;
      } else if (salesCol === -1 && !isNumericColumnInTab(tab, c, startRow)) {
        salesCol = c;
      }
    }
  } else {
    for (const c of cols) {
      if (dateCol === -1 && isDateColumnInTab(tab, c, startRow)) {
        dateCol = c;
      } else if (salesCol === -1 && !isNumericColumnInTab(tab, c, startRow)) {
        salesCol = c;
      }
    }
  }

  return { dateCol, salesCol, sumCol };
}

function aggregateFromRawTabs(
  workbook: LoadedMasterWorkbook,
  mapping: SheetTabMapping,
  month: number,
  year: number,
  parsedDash: ReturnType<typeof parseDashboardLayoutFromTab>
): { leadsRows: LeadsPerSalesRow[]; sqcRows: SqcReportRow[]; matchedAnyRow: boolean } {
  const leadsMap = new Map<string, LeadsPerSalesRow>();
  const sqcMap = new Map<string, SqcReportRow>();
  let matchedAnyRow = false;

  // Seed canonical sales order from the Dashboard tab so every rep appears in the exact sheet order
  for (const r of parsedDash.leadsRows) {
    if (normalizeText(r.sales_name).includes('blank')) continue;
    const key = normalizeText(r.sales_name);
    if (!key) continue;
    leadsMap.set(key, {
      id: `raw_lps_${key}`,
      sales_name: r.sales_name,
      distributor_first_transfer: 0,
      distributor_transferred_to: 0,
      distributor_holding_now: 0,
      mother_base_clients: 0,
      mother_base_interested: 0,
      previews_visits: 0,
    });
  }

  for (const r of parsedDash.sqcRows) {
    const key = normalizeText(r.sales_r);
    if (!key) continue;
    sqcMap.set(key, {
      id: `raw_sqc_${key}`,
      sales_r: r.sales_r,
      sales_d: r.sales_d,
      ads: 0,
      data: null,
      clients: null,
      visits: null,
    });
  }

  const ensureLeadRep = (rawName: string): LeadsPerSalesRow => {
    const clean = rawName.trim() || 'Blank / unknown name';
    const key = normalizeText(clean);
    let entry = leadsMap.get(key);
    if (!entry) {
      entry = {
        id: `raw_lps_${key}`,
        sales_name: clean,
        distributor_first_transfer: 0,
        distributor_transferred_to: clean === 'Blank / unknown name' ? null : 0,
        distributor_holding_now: 0,
        mother_base_clients: 0,
        mother_base_interested: 0,
        previews_visits: 0,
      };
      leadsMap.set(key, entry);
    }
    return entry;
  };

  const ensureSqcRep = (rawName: string): SqcReportRow => {
    const clean = rawName.trim() || 'Unknown';
    const key = normalizeText(clean);
    let entry = sqcMap.get(key);
    if (!entry) {
      entry = {
        id: `raw_sqc_${key}`,
        sales_r: clean,
        sales_d: clean,
        ads: 0,
        data: null,
        clients: null,
        visits: null,
      };
      sqcMap.set(key, entry);
    }
    return entry;
  };

  const getTab = (name: string) => workbook.tabs.find((t) => t.title === name);

  // Extract formula hints from Dashboard's first data rows if available
  const formulas = workbook.dashboardFormulas;
  const leadsSampleRow =
    formulas && parsedDash.leadsHeaderIdx !== -1 ? formulas[parsedDash.leadsHeaderIdx + 1] : undefined;
  const sqcSampleRow =
    formulas && parsedDash.sqcHeaderIdx !== -1 ? formulas[parsedDash.sqcHeaderIdx + 1] : undefined;

  const fFirstTransfer = extractFormulaRefs(leadsSampleRow?.[1]);
  const fTransferredTo = extractFormulaRefs(leadsSampleRow?.[2]);
  const fHoldingNow = extractFormulaRefs(leadsSampleRow?.[3]);
  const fMbClients = extractFormulaRefs(leadsSampleRow?.[4]);
  const fMbInterested = extractFormulaRefs(leadsSampleRow?.[5]);
  const fPreviews = extractFormulaRefs(leadsSampleRow?.[6]);

  const fSqcAds = extractFormulaRefs(sqcSampleRow?.[2]);
  const fSqcData = extractFormulaRefs(sqcSampleRow?.[3]);
  const fSqcClients = extractFormulaRefs(sqcSampleRow?.[4]);
  const fSqcVisits = extractFormulaRefs(sqcSampleRow?.[5]);

  // 1. Distributor Leads tab
  const distTab =
    getTab(fFirstTransfer?.sheetName || '') ||
    getTab(fHoldingNow?.sheetName || '') ||
    getTab(mapping.distributorTab);

  if (distTab && distTab.rows.length > 1) {
    const found = findHeaderRowAndCols(distTab.rows, [
      /sales|سيلز|موظف|agent|holding|transfer|محول|اول|مسؤول|مع مين/,
      /date|تاريخ|طابع|month|شهر|client|عميل|phone|هاتف|رقم/,
    ]);
    const headerIndex = found?.headerIndex ?? 0;
    const normCells = found?.normCells ?? (distTab.rows[0] || []).map(normalizeText);
    const fHintFirst = findColumnByRoleFromFormula(distTab, fFirstTransfer, headerIndex + 1);
    const fHintTrans = findColumnByRoleFromFormula(distTab, fTransferredTo, headerIndex + 1);
    const fHintHold = findColumnByRoleFromFormula(distTab, fHoldingNow, headerIndex + 1);

    const dateCol =
      fHintFirst.dateCol !== -1
        ? fHintFirst.dateCol
        : findColIndex(normCells, [/date/, /تاريخ/, /طابع/, /timestamp/]);
    const monthCol = findColIndex(normCells, [/^month$/, /الشهر/, /^شهر$/]);
    const yearCol = findColIndex(normCells, [/^year$/, /السنه/, /^سنه$/]);
    const firstCol =
      fHintFirst.salesCol !== -1
        ? fHintFirst.salesCol
        : findColIndex(normCells, [/first/, /اول/, /sales/, /سيلز/, /agent/, /موظف/]);
    const transferredCol =
      fHintTrans.salesCol !== -1
        ? fHintTrans.salesCol
        : findColIndex(normCells, [/transfer.*to/, /محول الي/, /تحويل ثاني/, /reassigned/]);
    const holdingCol =
      fHintHold.salesCol !== -1
        ? fHintHold.salesCol
        : findColIndex(normCells, [/holding/, /حالي/, /current/, /مع مين/, /owner/]);

    const dateOrder =
      dateCol !== -1 ? detectColumnDateOrder(distTab.rows, headerIndex + 1, dateCol, workbook.locale) : 'MDY';

    for (let r = headerIndex + 1; r < distTab.rows.length; r++) {
      const row = distTab.rows[r] || [];
      if (row.every((c) => !String(c || '').trim())) continue;
      if (
        !rowMatchesMonthYear(
          row,
          distTab.unformattedRows?.[r],
          dateCol,
          monthCol,
          yearCol,
          month,
          year,
          dateOrder
        )
      ) {
        continue;
      }
      matchedAnyRow = true;

      const firstRep = firstCol !== -1 ? String(row[firstCol] || '').trim() : '';
      const transRep = transferredCol !== -1 ? String(row[transferredCol] || '').trim() : '';
      const holdRep =
        holdingCol !== -1 && String(row[holdingCol] || '').trim()
          ? String(row[holdingCol] || '').trim()
          : transRep || firstRep;

      ensureLeadRep(firstRep).distributor_first_transfer += 1;
      ensureLeadRep(holdRep).distributor_holding_now += 1;
      if (transRep && normalizeText(transRep) !== normalizeText(firstRep)) {
        const entry = ensureLeadRep(transRep);
        entry.distributor_transferred_to = (entry.distributor_transferred_to ?? 0) + 1;
      }
    }
  }

  // 2. Mother Base Clients tab
  const mbTab =
    getTab(fMbClients?.sheetName || '') ||
    getTab(fMbInterested?.sheetName || '') ||
    getTab(mapping.motherBaseTab);

  if (mbTab && mbTab.rows.length > 1) {
    const found = findHeaderRowAndCols(mbTab.rows, [
      /sales|سيلز|موظف|agent|اسم السيلز|المسؤول/,
      /date|تاريخ|طابع|month|شهر|client|عميل|status|حاله|مهتم/,
    ]);
    const headerIndex = found?.headerIndex ?? 0;
    const normCells = found?.normCells ?? (mbTab.rows[0] || []).map(normalizeText);
    const fHintMb = findColumnByRoleFromFormula(mbTab, fMbClients, headerIndex + 1);

    const dateCol =
      fHintMb.dateCol !== -1
        ? fHintMb.dateCol
        : findColIndex(normCells, [/date/, /تاريخ/, /طابع/, /timestamp/]);
    const monthCol = findColIndex(normCells, [/^month$/, /الشهر/, /^شهر$/]);
    const yearCol = findColIndex(normCells, [/^year$/, /السنه/, /^سنه$/]);
    const salesCol =
      fHintMb.salesCol !== -1
        ? fHintMb.salesCol
        : findColIndex(normCells, [/sales/, /سيلز/, /agent/, /موظف/, /مسؤول/]);
    const statusCol = findColIndex(normCells, [/interest/, /مهتم/, /اهتمام/, /status/, /حاله/, /تقييم/]);

    const dateOrder =
      dateCol !== -1 ? detectColumnDateOrder(mbTab.rows, headerIndex + 1, dateCol, workbook.locale) : 'MDY';

    for (let r = headerIndex + 1; r < mbTab.rows.length; r++) {
      const row = mbTab.rows[r] || [];
      if (row.every((c) => !String(c || '').trim())) continue;
      if (
        !rowMatchesMonthYear(
          row,
          mbTab.unformattedRows?.[r],
          dateCol,
          monthCol,
          yearCol,
          month,
          year,
          dateOrder
        )
      ) {
        continue;
      }
      matchedAnyRow = true;

      const repName = salesCol !== -1 ? String(row[salesCol] || '').trim() : '';
      const entry = ensureLeadRep(repName);
      entry.mother_base_clients += 1;
      if (statusCol !== -1) {
        const st = normalizeText(row[statusCol]);
        const isNotInterested =
          st.includes('غير مهتم') || st.includes('مش مهتم') || st.includes('not interest') || st === 'no' || st === 'لا';
        if (
          !isNotInterested &&
          (st.includes('interest') || st.includes('مهتم') || st.includes('نعم') || st === 'yes' || st.includes('جاد'))
        ) {
          entry.mother_base_interested += 1;
        }
      }
    }
  }

  // 3. Previews / Visits tab
  const prevTab = getTab(fPreviews?.sheetName || '') || getTab(mapping.previewsTab);
  if (prevTab && prevTab.rows.length > 1) {
    const found = findHeaderRowAndCols(prevTab.rows, [
      /sales|سيلز|موظف|agent|مسؤول/,
      /date|تاريخ|طابع|month|شهر|preview|visit|معاين|عميل/,
    ]);
    const headerIndex = found?.headerIndex ?? 0;
    const normCells = found?.normCells ?? (prevTab.rows[0] || []).map(normalizeText);
    const fHintPrev = findColumnByRoleFromFormula(prevTab, fPreviews, headerIndex + 1);

    const dateCol =
      fHintPrev.dateCol !== -1
        ? fHintPrev.dateCol
        : findColIndex(normCells, [/date/, /تاريخ/, /طابع/, /timestamp/]);
    const monthCol = findColIndex(normCells, [/^month$/, /الشهر/, /^شهر$/]);
    const yearCol = findColIndex(normCells, [/^year$/, /السنه/, /^سنه$/]);
    const salesCol =
      fHintPrev.salesCol !== -1
        ? fHintPrev.salesCol
        : findColIndex(normCells, [/sales/, /سيلز/, /agent/, /موظف/, /مسؤول/]);

    const dateOrder =
      dateCol !== -1 ? detectColumnDateOrder(prevTab.rows, headerIndex + 1, dateCol, workbook.locale) : 'MDY';

    for (let r = headerIndex + 1; r < prevTab.rows.length; r++) {
      const row = prevTab.rows[r] || [];
      if (row.every((c) => !String(c || '').trim())) continue;
      if (
        !rowMatchesMonthYear(
          row,
          prevTab.unformattedRows?.[r],
          dateCol,
          monthCol,
          yearCol,
          month,
          year,
          dateOrder
        )
      ) {
        continue;
      }
      matchedAnyRow = true;

      const repName = salesCol !== -1 ? String(row[salesCol] || '').trim() : '';
      ensureLeadRep(repName).previews_visits += 1;
    }
  }

  // 4. Ads_Log tab (dedicated SQC Ads log in Master Data Center!)
  let adsMatchedFromAdsLog = false;
  const adsTab = getTab(fSqcAds?.sheetName || '') || getTab(mapping.adsLogTab);
  if (adsTab && adsTab.rows.length > 1) {
    const found = findHeaderRowAndCols(adsTab.rows, [
      /sales|سيلز|موظف|agent|اسم/,
      /date|تاريخ|طابع|month|شهر|ads|اعلان|count|عدد/,
    ]);
    const headerIndex = found?.headerIndex ?? 0;
    const normCells = found?.normCells ?? (adsTab.rows[0] || []).map(normalizeText);
    const fHintAds = findColumnByRoleFromFormula(adsTab, fSqcAds, headerIndex + 1);

    const dateCol =
      fHintAds.dateCol !== -1
        ? fHintAds.dateCol
        : findColIndex(normCells, [/date/, /تاريخ/, /طابع/, /timestamp/]);
    const monthCol = findColIndex(normCells, [/^month$/, /الشهر/, /^شهر$/]);
    const yearCol = findColIndex(normCells, [/^year$/, /السنه/, /^سنه$/]);
    const salesCol =
      fHintAds.salesCol !== -1
        ? fHintAds.salesCol
        : findColIndex(normCells, [/sales r/, /sales/, /سيلز/, /agent/, /موظف/, /اسم/]);
    const countCol =
      fHintAds.sumCol !== -1
        ? fHintAds.sumCol
        : findColIndex(normCells, [/ads/, /اعلان/, /count/, /عدد/, /total/, /qty/]);

    const dateOrder =
      dateCol !== -1 ? detectColumnDateOrder(adsTab.rows, headerIndex + 1, dateCol, workbook.locale) : 'MDY';

    if (dateCol !== -1 || monthCol !== -1) {
      for (let r = headerIndex + 1; r < adsTab.rows.length; r++) {
        const row = adsTab.rows[r] || [];
        if (row.every((c) => !String(c || '').trim())) continue;
        if (
          !rowMatchesMonthYear(
            row,
            adsTab.unformattedRows?.[r],
            dateCol,
            monthCol,
            yearCol,
            month,
            year,
            dateOrder
          )
        ) {
          continue;
        }
        const salesName = salesCol !== -1 ? String(row[salesCol] || '').trim() : '';
        const normSales = normalizeText(salesName);
        if (!salesName || normSales.includes('total') || normSales.includes('الاجمالي')) continue;

        const addAmount =
          countCol !== -1
            ? parseNumberCell(adsTab.unformattedRows?.[r]?.[countCol] ?? row[countCol]) ?? 1
            : 1;
        ensureSqcRep(salesName).ads += addAmount;
        matchedAnyRow = true;
        adsMatchedFromAdsLog = true;
      }
    }
  }

  // 5. Report SQC tab (Data / Clients / Visits, plus Ads if not already loaded from Ads_Log)
  const sqcTab =
    getTab(fSqcData?.sheetName || '') ||
    getTab(fSqcClients?.sheetName || '') ||
    getTab(fSqcVisits?.sheetName || '') ||
    getTab(mapping.sqcTab);

  if (sqcTab && sqcTab.rows.length > 1) {
    const found = findHeaderRowAndCols(sqcTab.rows, [
      /sales|سيلز|موظف|agent|اسم/,
      /ads|اعلان|data|داتا|client|عملاء|visit|معاين|date|تاريخ|month|شهر/,
    ]);
    const headerIndex = found?.headerIndex ?? 0;
    const normCells = found?.normCells ?? (sqcTab.rows[0] || []).map(normalizeText);
    const fHintData = findColumnByRoleFromFormula(sqcTab, fSqcData, headerIndex + 1);
    const fHintClients = findColumnByRoleFromFormula(sqcTab, fSqcClients, headerIndex + 1);
    const fHintVisits = findColumnByRoleFromFormula(sqcTab, fSqcVisits, headerIndex + 1);

    const dateCol =
      fHintData.dateCol !== -1
        ? fHintData.dateCol
        : fHintClients.dateCol !== -1
          ? fHintClients.dateCol
          : findColIndex(normCells, [/date/, /تاريخ/, /طابع/, /timestamp/]);
    const monthCol = findColIndex(normCells, [/^month$/, /الشهر/, /^شهر$/]);
    const yearCol = findColIndex(normCells, [/^year$/, /السنه/, /^سنه$/]);
    const salesCol =
      fHintData.salesCol !== -1
        ? fHintData.salesCol
        : findColIndex(normCells, [/sales r/, /sales d/, /sales/, /سيلز/, /agent/, /موظف/, /اسم/]);
    const adsCol = findColIndex(normCells, [/ads/, /اعلان/]);
    const dataCol =
      fHintData.sumCol !== -1 ? fHintData.sumCol : findColIndex(normCells, [/data/, /داتا/]);
    const clientsCol =
      fHintClients.sumCol !== -1
        ? fHintClients.sumCol
        : findColIndex(normCells, [/client/, /عملاء/]);
    const visitsCol =
      fHintVisits.sumCol !== -1
        ? fHintVisits.sumCol
        : findColIndex(normCells, [/visit/, /معاين/]);

    const dateOrder =
      dateCol !== -1 ? detectColumnDateOrder(sqcTab.rows, headerIndex + 1, dateCol, workbook.locale) : 'MDY';

    if (dateCol !== -1 || monthCol !== -1) {
      for (let r = headerIndex + 1; r < sqcTab.rows.length; r++) {
        const row = sqcTab.rows[r] || [];
        if (row.every((c) => !String(c || '').trim())) continue;
        const salesName = salesCol !== -1 ? String(row[salesCol] || '').trim() : '';
        const normSales = normalizeText(salesName);
        if (!salesName || normSales.includes('total') || normSales.includes('الاجمالي')) continue;
        if (
          !rowMatchesMonthYear(
            row,
            sqcTab.unformattedRows?.[r],
            dateCol,
            monthCol,
            yearCol,
            month,
            year,
            dateOrder
          )
        ) {
          continue;
        }
        matchedAnyRow = true;

        const entry = ensureSqcRep(salesName);
        if (!adsMatchedFromAdsLog && adsCol !== -1) {
          entry.ads += parseNumberCell(sqcTab.unformattedRows?.[r]?.[adsCol] ?? row[adsCol]) ?? 0;
        }
        if (dataCol !== -1) {
          const v = parseNumberCell(sqcTab.unformattedRows?.[r]?.[dataCol] ?? row[dataCol]);
          if (v !== null) entry.data = (entry.data ?? 0) + v;
        }
        if (clientsCol !== -1) {
          const v = parseNumberCell(sqcTab.unformattedRows?.[r]?.[clientsCol] ?? row[clientsCol]);
          if (v !== null) entry.clients = (entry.clients ?? 0) + v;
        }
        if (visitsCol !== -1) {
          const v = parseNumberCell(sqcTab.unformattedRows?.[r]?.[visitsCol] ?? row[visitsCol]);
          if (v !== null) entry.visits = (entry.visits ?? 0) + v;
        }
      }
    }
  }

  // Keep Blank / unknown name at the bottom just like Master Data Center
  const allLeadRows = Array.from(leadsMap.values()).filter(
    (r) =>
      r.sales_name !== 'Blank / unknown name' ||
      r.distributor_first_transfer > 0 ||
      r.distributor_holding_now > 0 ||
      r.mother_base_clients > 0 ||
      r.previews_visits > 0
  );
  allLeadRows.sort((a, b) => {
    const aBlank = a.sales_name === 'Blank / unknown name' ? 1 : 0;
    const bBlank = b.sales_name === 'Blank / unknown name' ? 1 : 0;
    return aBlank - bBlank;
  });

  return {
    leadsRows: allLeadRows,
    sqcRows: Array.from(sqcMap.values()),
    matchedAnyRow,
  };
}

function buildSummaryFromRows(
  month: number,
  year: number,
  leadsRows: LeadsPerSalesRow[],
  sqcRows: SqcReportRow[],
  fallbackMeta: {
    pending_phone_requests: number;
    total_units: number;
    available_units: number;
    featured_units: number;
    total_leads: number;
  },
  kpiOverrides?: {
    distributor_leads?: number | null;
    mother_base_clients?: number | null;
    previews?: number | null;
    sqc_ads?: number | null;
    sqc_data?: number | null;
    sqc_clients?: number | null;
    sqc_visits?: number | null;
  }
): DashboardSummary {
  const leadsTotals = leadsRows.reduce(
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

  const sqcTotals = sqcRows.reduce(
    (acc, r) => ({
      ads: acc.ads + r.ads,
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
    distributor_leads: kpiOverrides?.distributor_leads ?? leadsTotals.distributor_holding_now,
    mother_base_clients: kpiOverrides?.mother_base_clients ?? leadsTotals.mother_base_clients,
    previews: kpiOverrides?.previews ?? leadsTotals.previews_visits,
    sqc_ads: kpiOverrides?.sqc_ads ?? sqcTotals.ads,
    sqc_data: kpiOverrides?.sqc_data ?? sqcTotals.data,
    sqc_clients: kpiOverrides?.sqc_clients ?? sqcTotals.clients,
    sqc_visits: kpiOverrides?.sqc_visits ?? sqcTotals.visits,
    ...fallbackMeta,
    leads_per_sales: leadsRows,
    leads_totals: leadsTotals,
    sqc_report: sqcRows,
    sqc_totals: sqcTotals,
  };
}

export function computeMasterDashboardFromWorkbook(
  workbook: LoadedMasterWorkbook,
  mapping: SheetTabMapping,
  month: number,
  year: number,
  fallbackMeta: {
    pending_phone_requests: number;
    total_units: number;
    available_units: number;
    featured_units: number;
    total_leads: number;
  }
): ComputedSheetDashboard {
  const dashboardTabObj =
    workbook.tabs.find((t) => t.title === mapping.dashboardTab) || workbook.tabs[0];
  const parsedDash = dashboardTabObj
    ? parseDashboardLayoutFromTab(dashboardTabObj)
    : {
        detectedMonth: null,
        detectedYear: null,
        kpiOverrides: {},
        leadsHeaderIdx: -1,
        sqcHeaderIdx: -1,
        leadsRows: [],
        sqcRows: [],
      };

  // Strategy 1 (EXACT MATCH): If the sheet's Dashboard tab is currently calculated for the exact requested Month/Year,
  // use Google Sheets' exact calculated KPIs, Leads table, and Report SQC table directly!
  if (
    month > 0 &&
    parsedDash.detectedMonth === month &&
    (!parsedDash.detectedYear || parsedDash.detectedYear === year) &&
    (parsedDash.leadsRows.length > 0 || parsedDash.sqcRows.length > 0)
  ) {
    return {
      summary: buildSummaryFromRows(
        month,
        year,
        parsedDash.leadsRows,
        parsedDash.sqcRows,
        fallbackMeta,
        parsedDash.kpiOverrides
      ),
      sourceMode: 'DASHBOARD_TAB_SNAPSHOT',
      sourceNoteAr: `تمت القراءة المطابقة 100% من تبويب "${dashboardTabObj?.title || 'Dashboard'}" لشهر ${month}/${year} في "${workbook.spreadsheetTitle}".`,
      sheetDetectedMonth: parsedDash.detectedMonth,
      sheetDetectedYear: parsedDash.detectedYear,
    };
  }

  // Strategy 2: Check for a month-named tab ONLY if it has a complete Dashboard layout (Leads or SQC table)
  if (month > 0) {
    const monthKeywords = MONTH_KEYWORDS[month] || [];
    const monthNamedTab = workbook.tabs.find((t) => {
      if (t.title === dashboardTabObj?.title) return false;
      const n = normalizeText(t.title);
      if (n === String(month) || n === `${month}-${year}` || n === `${year}-${month}`) return true;
      return monthKeywords.some((kw) => n === normalizeText(kw));
    });

    if (monthNamedTab) {
      const parsedMonthTab = parseDashboardLayoutFromTab(monthNamedTab);
      if (parsedMonthTab.leadsRows.length > 0 && parsedMonthTab.sqcRows.length > 0) {
        return {
          summary: buildSummaryFromRows(
            month,
            year,
            parsedMonthTab.leadsRows,
            parsedMonthTab.sqcRows,
            fallbackMeta,
            parsedMonthTab.kpiOverrides
          ),
          sourceMode: 'MONTH_NAMED_TAB',
          sourceNoteAr: `تمت القراءة مباشرة من تبويب الشهر "${monthNamedTab.title}" داخل "${workbook.spreadsheetTitle}".`,
          sheetDetectedMonth: month,
          sheetDetectedYear: year,
        };
      }
    }
  }

  // Strategy 3: Dynamically aggregate from raw dated tabs (Leads Distributor, Report Mother Base, Previews Mother Base, Ads_Log, Report SQC)
  const hasRawTabsConfigured = Boolean(
    mapping.distributorTab ||
      mapping.motherBaseTab ||
      mapping.previewsTab ||
      mapping.adsLogTab ||
      mapping.sqcTab
  );
  const rawAgg = aggregateFromRawTabs(workbook, mapping, month, year, parsedDash);
  const periodLabel = month === 0 ? `سنة ${year}` : `شهر ${month}/${year}`;

  if (rawAgg.matchedAnyRow || hasRawTabsConfigured) {
    return {
      summary: buildSummaryFromRows(month, year, rawAgg.leadsRows, rawAgg.sqcRows, fallbackMeta),
      sourceMode: 'DYNAMIC_RAW_TABS',
      sourceNoteAr: rawAgg.matchedAnyRow
        ? `تمت التصفية الديناميكية لـ ${periodLabel} مباشرة من تبويبات "${workbook.spreadsheetTitle}" (Leads Distributor · Mother Base · Previews · Ads_Log · Report SQC).`
        : `لا توجد صفوف مسجلة لـ ${periodLabel} داخل تبويبات "${workbook.spreadsheetTitle}".`,
      sheetDetectedMonth: month,
      sheetDetectedYear: year,
    };
  }

  return {
    summary: buildSummaryFromRows(month, year, [], [], fallbackMeta),
    sourceMode: 'DASHBOARD_TAB_SNAPSHOT',
    sourceNoteAr: `تبويب Dashboard مضبوط على ${parsedDash.detectedMonth}/${parsedDash.detectedYear || year} ولا توجد بيانات منفصلة لـ ${periodLabel}.`,
    sheetDetectedMonth: parsedDash.detectedMonth,
    sheetDetectedYear: parsedDash.detectedYear,
  };
}

async function safeReadJson<T>(res: Response): Promise<T | null> {
  const text = await res.text();
  if (!text.trim()) return null;
  try {
    return JSON.parse(text) as T;
  } catch {
    return null;
  }
}

export async function fetchPublicGoogleWorkbookFromServer(
  urlOrId: string
): Promise<LoadedMasterWorkbook> {
  const res = await fetch(
    `/api/sheets/public-workbook?url=${encodeURIComponent(urlOrId.trim())}`
  );
  const data = await safeReadJson<LoadedMasterWorkbook & { error?: string }>(res);
  if (!res.ok) {
    throw new Error(
      data?.error ||
        (res.status === 404
          ? 'خدمة قراءة Google Sheets غير متاحة على الخادم حالياً (404).'
          : `تعذر قراءة الشيت المشترك من Google Sheets (${res.status}).`)
    );
  }
  if (!data || !Array.isArray(data.tabs)) {
    throw new Error('استجابة غير صالحة من خدمة مزامنة Google Sheets.');
  }
  return data;
}

export interface WebhookWorkbookSnapshot extends LoadedMasterWorkbook {
  source_type: 'master' | 'farah' | 'abdo' | 'sales_rep' | 'form';
  key: string;
  salesEmail?: string;
  salesName?: string;
  seq: number;
}

export interface WebhookSheetEvent {
  seq: number;
  receivedAt: string;
  source_type: 'master' | 'farah' | 'abdo' | 'sales_rep' | 'form';
  spreadsheet_id?: string;
  spreadsheet_title?: string;
  tab_title?: string;
  sales_email?: string;
  sales_name?: string;
  event_type: 'workbook_snapshot' | 'row_edit' | 'form_submit' | 'batch_rows';
  rows: Record<string, string>[];
}

export interface SheetsWebhookUpdatesResponse {
  seq: number;
  lastUpdatedAt: string | null;
  secretRequired: boolean;
  workbooks: {
    master: WebhookWorkbookSnapshot | null;
    farah: WebhookWorkbookSnapshot | null;
    abdo: WebhookWorkbookSnapshot | null;
    salesReps: WebhookWorkbookSnapshot[];
  };
  events: WebhookSheetEvent[];
}

export async function fetchSheetsWebhookUpdates(
  sinceSeq = 0
): Promise<SheetsWebhookUpdatesResponse> {
  const res = await fetch(
    `/api/sheets/webhook-events?since=${encodeURIComponent(String(sinceSeq))}`
  );
  const data = await safeReadJson<SheetsWebhookUpdatesResponse>(res);
  if (!res.ok || !data) {
    throw new Error('تعذر فحص تحديثات المزامنة اللحظية.');
  }
  return data;
}

export function buildGoogleAppsScriptAutoSyncCode(
  webhookUrl: string,
  sourceType: 'master' | 'farah' | 'abdo' | 'sales_rep' = 'master'
): string {
  const safeUrl = webhookUrl.trim() || 'https://YOUR_APP_URL/api/sheets/webhook';
  return `// 1. افتح Google Sheet الخاص بك ← Extensions ← Apps Script
// 2. الصق هذا الكود واحفظه، ثم أضف Trigger (من علامة الساعة ⏰) على الدالة syncTopDealNow
//    أو onSheetEdit / onFormSubmit لتعمل المزامنة دائماً تلقائياً حتى لو الشيت خاص!

const TOPDEAL_WEBHOOK_URL = '${safeUrl}';
const TOPDEAL_SOURCE_TYPE = '${sourceType}'; // master | farah | abdo | sales_rep

function syncTopDealNow() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sheets = ss.getSheets();
  const tabs = sheets.map(function (sh) {
    const lastRow = Math.min(sh.getLastRow(), 5000);
    const lastCol = Math.min(sh.getLastColumn(), 40);
    const values = lastRow > 0 && lastCol > 0
      ? sh.getRange(1, 1, lastRow, lastCol).getDisplayValues()
      : [];
    return { title: sh.getName(), rows: values };
  });

  const payload = {
    source_type: TOPDEAL_SOURCE_TYPE,
    spreadsheet_id: ss.getId(),
    spreadsheet_title: ss.getName(),
    event_type: 'workbook_snapshot',
    tabs: tabs,
  };

  UrlFetchApp.fetch(TOPDEAL_WEBHOOK_URL, {
    method: 'post',
    contentType: 'application/json',
    payload: JSON.stringify(payload),
    muteHttpExceptions: true,
  });
}

function onSheetEdit(e) {
  syncTopDealNow();
}

function onFormSubmit(e) {
  syncTopDealNow();
}
`;
}

