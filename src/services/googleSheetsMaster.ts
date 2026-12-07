import type { DashboardSummary, LeadsPerSalesRow, SqcReportRow } from '../types';

export interface LoadedSheetTab {
  title: string;
  rows: string[][];
}

export interface LoadedMasterWorkbook {
  spreadsheetId: string;
  spreadsheetTitle: string;
  tabs: LoadedSheetTab[];
  fetchedAt: string;
}

export interface SheetTabMapping {
  dashboardTab: string;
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

export function extractSpreadsheetId(input: string): string | null {
  const trimmed = input.trim();
  if (!trimmed) return null;
  const urlMatch = trimmed.match(/\/spreadsheets\/d\/([a-zA-Z0-9-_]{20,})/);
  if (urlMatch) return urlMatch[1];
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
  const raw = String(value ?? '').trim();
  if (!raw || raw === '-' || raw === '—' || raw === 'لا يوجد' || raw === 'فارغ') return null;
  // Convert Arabic-Indic digits if present
  const normalized = raw
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/,/g, '')
    .replace(/[^\d.-]/g, '');
  if (!normalized) return null;
  const num = Number(normalized);
  return Number.isFinite(num) ? Math.round(num) : null;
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

function parseMonthYearFromCell(rawValue: unknown): { month: number; year: number | null } | null {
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

  // DD/MM/YYYY or MM/DD/YYYY
  const dmy = raw.match(/(\d{1,2})[/-](\d{1,2})[/-](\d{4})/);
  if (dmy) {
    const first = Number(dmy[1]);
    const second = Number(dmy[2]);
    const year = Number(dmy[3]);
    if (first > 12 && second >= 1 && second <= 12) {
      return { month: second, year };
    }
    if (second > 12 && first >= 1 && first <= 12) {
      return { month: first, year };
    }
    // In Egyptian sheets DD/MM/YYYY is standard when both <= 12, unless second <= 12
    if (second >= 1 && second <= 12) {
      return { month: second, year };
    }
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

  // Month name text (e.g. "November 2026", "نوفمبر", "December")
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

export async function fetchMasterWorkbookFromGoogleSheets(
  spreadsheetId: string,
  accessToken: string
): Promise<LoadedMasterWorkbook> {
  const metaRes = await fetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
      spreadsheetId
    )}?fields=properties.title,sheets.properties(title,sheetId,gridProperties)`,
    {
      headers: { Authorization: `Bearer ${accessToken}` },
    }
  );

  if (!metaRes.ok) {
    const errText = await metaRes.text();
    if (metaRes.status === 401 || metaRes.status === 403) {
      throw new Error(
        'لا يملك الحساب المسجّل صلاحية قراءة هذا الشيت، أو انتهت الجلسة. أعد تسجيل الدخول بحساب Google.'
      );
    }
    if (metaRes.status === 404) {
      throw new Error('لم يتم العثور على جدول البيانات. تأكد من رابط Google Sheet الصحيح.');
    }
    throw new Error(`تعذر قراءة بيانات الشيت (${metaRes.status}): ${errText.slice(0, 140)}`);
  }

  const metaJson = (await metaRes.json()) as {
    properties?: { title?: string };
    sheets?: Array<{ properties?: { title?: string } }>;
  };

  const spreadsheetTitle = metaJson.properties?.title || 'Master Data Center';
  const tabTitles = (metaJson.sheets || [])
    .map((s) => s.properties?.title)
    .filter((t): t is string => Boolean(t))
    .slice(0, 40);

  if (tabTitles.length === 0) {
    throw new Error('لم يتم العثور على أي تبويبات داخل جدول البيانات.');
  }

  const rangesQuery = tabTitles
    .map((t) => `ranges=${encodeURIComponent(`'${t.replace(/'/g, "''")}'!A1:AZ2500`)}`)
    .join('&');

  const batchRes = await fetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
      spreadsheetId
    )}/values:batchGet?${rangesQuery}&valueRenderOption=FORMATTED_VALUE`,
    {
      headers: { Authorization: `Bearer ${accessToken}` },
    }
  );

  if (!batchRes.ok) {
    throw new Error(`تعذر تحميل محتوى التبويبات من Google Sheets (${batchRes.status}).`);
  }

  const batchJson = (await batchRes.json()) as {
    valueRanges?: Array<{ range?: string; values?: string[][] }>;
  };

  const tabs: LoadedSheetTab[] = tabTitles.map((title, idx) => ({
    title,
    rows: batchJson.valueRanges?.[idx]?.values || [],
  }));

  return {
    spreadsheetId,
    spreadsheetTitle,
    tabs,
    fetchedAt: new Date().toISOString(),
  };
}

export function autoDetectSheetTabs(workbook: LoadedMasterWorkbook): SheetTabMapping {
  const findByPattern = (patterns: RegExp[]): string => {
    for (const pattern of patterns) {
      const match = workbook.tabs.find((t) => pattern.test(normalizeText(t.title)));
      if (match) return match.title;
    }
    return '';
  };

  const dashboardTab =
    findByPattern([/dashboard/, /لوح/, /ملخص/, /summary/]) ||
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

  const distributorTab = findByPattern([
    /distributor/,
    /موزع/,
    /توزيع/,
    /leads? dist/,
    /lead/,
  ]);
  const motherBaseTab = findByPattern([
    /mother/,
    /عملاء/,
    /clients?/,
    /قاعده/,
    /base/,
    /crm/,
  ]);
  const previewsTab = findByPattern([/preview/, /visit/, /معاين/]);
  const sqcTab = findByPattern([/sqc/, /تقرير/, /report/, /analysis/, /اداء/]);

  return {
    dashboardTab,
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
  dateCol: number,
  monthCol: number,
  yearCol: number,
  targetMonth: number,
  targetYear: number
): boolean {
  if (monthCol !== -1) {
    const parsedM = parseMonthYearFromCell(row[monthCol]);
    if (!parsedM || parsedM.month !== targetMonth) return false;
    if (yearCol !== -1) {
      const y = parseNumberCell(row[yearCol]);
      if (y !== null && y !== targetYear) return false;
    } else if (parsedM.year !== null && parsedM.year !== targetYear) {
      return false;
    }
    return true;
  }

  if (dateCol !== -1) {
    const parsed = parseMonthYearFromCell(row[dateCol]);
    if (!parsed) return false;
    if (parsed.month !== targetMonth) return false;
    if (parsed.year !== null && parsed.year !== targetYear) return false;
    return true;
  }

  // Try scanning first 4 columns for any date cell
  for (let c = 0; c < Math.min(row.length, 5); c++) {
    const parsed = parseMonthYearFromCell(row[c]);
    if (parsed) {
      if (parsed.month !== targetMonth) return false;
      if (parsed.year !== null && parsed.year !== targetYear) return false;
      return true;
    }
  }
  return false;
}

function parseDashboardLayoutFromTab(tab: LoadedSheetTab): {
  detectedMonth: number | null;
  detectedYear: number | null;
  leadsRows: LeadsPerSalesRow[];
  sqcRows: SqcReportRow[];
} {
  const rows = tab.rows;
  let detectedMonth: number | null = null;
  let detectedYear: number | null = null;

  // Detect Month & Year cells (e.g. Row 3: "الشهر / Month", "12", "السنة / Year", "2026")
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

  return { detectedMonth, detectedYear, leadsRows, sqcRows };
}

function aggregateFromRawTabs(
  workbook: LoadedMasterWorkbook,
  mapping: SheetTabMapping,
  month: number,
  year: number
): { leadsRows: LeadsPerSalesRow[]; sqcRows: SqcReportRow[]; matchedAnyRow: boolean } {
  const leadsMap = new Map<string, LeadsPerSalesRow>();
  const sqcMap = new Map<string, SqcReportRow>();
  let matchedAnyRow = false;

  const ensureLeadRep = (rawName: string): LeadsPerSalesRow => {
    const clean = rawName.trim() || 'Blank / unknown name';
    const key = normalizeText(clean);
    let entry = leadsMap.get(key);
    if (!entry) {
      entry = {
        id: `raw_lps_${key}`,
        sales_name: clean,
        distributor_first_transfer: 0,
        distributor_transferred_to: 0,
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
        data: 0,
        clients: 0,
        visits: 0,
      };
      sqcMap.set(key, entry);
    }
    return entry;
  };

  const getTab = (name: string) => workbook.tabs.find((t) => t.title === name);

  // 1. Distributor Leads tab
  const distTab = getTab(mapping.distributorTab);
  if (distTab && distTab.rows.length > 1) {
    const found = findHeaderRowAndCols(distTab.rows, [
      /sales|سيلز|موظف|agent|holding|transfer/,
      /date|تاريخ|طابع|month|شهر|client|عميل|phone|هاتف/,
    ]);
    if (found) {
      const { headerIndex, normCells } = found;
      const dateCol = findColIndex(normCells, [/date/, /تاريخ/, /طابع/, /timestamp/]);
      const monthCol = findColIndex(normCells, [/^month$/, /الشهر/, /^شهر$/]);
      const yearCol = findColIndex(normCells, [/^year$/, /السنه/, /^سنه$/]);
      const firstCol = findColIndex(normCells, [/first/, /اول/, /sales/, /سيلز/, /agent/]);
      const transferredCol = findColIndex(normCells, [/transfer.*to/, /محول الي/, /reassigned/]);
      const holdingCol = findColIndex(normCells, [/holding/, /حالي/, /current/, /owner/]);

      for (let r = headerIndex + 1; r < distTab.rows.length; r++) {
        const row = distTab.rows[r] || [];
        if (row.every((c) => !String(c || '').trim())) continue;
        if (!rowMatchesMonthYear(row, dateCol, monthCol, yearCol, month, year)) continue;
        matchedAnyRow = true;

        const firstRep = firstCol !== -1 ? String(row[firstCol] || '').trim() : '';
        const holdRep =
          holdingCol !== -1 ? String(row[holdingCol] || '').trim() : firstRep;
        const transRep = transferredCol !== -1 ? String(row[transferredCol] || '').trim() : '';

        ensureLeadRep(firstRep).distributor_first_transfer += 1;
        ensureLeadRep(holdRep).distributor_holding_now += 1;
        if (transRep) {
          const entry = ensureLeadRep(transRep);
          entry.distributor_transferred_to = (entry.distributor_transferred_to ?? 0) + 1;
        }
      }
    }
  }

  // 2. Mother Base Clients tab
  const mbTab = getTab(mapping.motherBaseTab);
  if (mbTab && mbTab.rows.length > 1) {
    const found = findHeaderRowAndCols(mbTab.rows, [
      /sales|سيلز|موظف|agent|اسم السيلز/,
      /date|تاريخ|طابع|month|شهر|client|عميل|status|حاله/,
    ]);
    if (found) {
      const { headerIndex, normCells } = found;
      const dateCol = findColIndex(normCells, [/date/, /تاريخ/, /طابع/, /timestamp/]);
      const monthCol = findColIndex(normCells, [/^month$/, /الشهر/, /^شهر$/]);
      const yearCol = findColIndex(normCells, [/^year$/, /السنه/, /^سنه$/]);
      const salesCol = findColIndex(normCells, [/sales/, /سيلز/, /agent/, /موظف/]);
      const statusCol = findColIndex(normCells, [/interest/, /مهتم/, /status/, /حاله/]);

      for (let r = headerIndex + 1; r < mbTab.rows.length; r++) {
        const row = mbTab.rows[r] || [];
        if (row.every((c) => !String(c || '').trim())) continue;
        if (!rowMatchesMonthYear(row, dateCol, monthCol, yearCol, month, year)) continue;
        matchedAnyRow = true;

        const repName = salesCol !== -1 ? String(row[salesCol] || '').trim() : '';
        const entry = ensureLeadRep(repName);
        entry.mother_base_clients += 1;
        if (statusCol !== -1) {
          const st = normalizeText(row[statusCol]);
          if (st.includes('interest') || st.includes('مهتم') || st.includes('نعم') || st === 'yes') {
            entry.mother_base_interested += 1;
          }
        }
      }
    }
  }

  // 3. Previews / Visits tab
  const prevTab = getTab(mapping.previewsTab);
  if (prevTab && prevTab.rows.length > 1) {
    const found = findHeaderRowAndCols(prevTab.rows, [
      /sales|سيلز|موظف|agent/,
      /date|تاريخ|طابع|month|شهر|preview|visit|معاين/,
    ]);
    if (found) {
      const { headerIndex, normCells } = found;
      const dateCol = findColIndex(normCells, [/date/, /تاريخ/, /طابع/, /timestamp/]);
      const monthCol = findColIndex(normCells, [/^month$/, /الشهر/, /^شهر$/]);
      const yearCol = findColIndex(normCells, [/^year$/, /السنه/, /^سنه$/]);
      const salesCol = findColIndex(normCells, [/sales/, /سيلز/, /agent/, /موظف/]);

      for (let r = headerIndex + 1; r < prevTab.rows.length; r++) {
        const row = prevTab.rows[r] || [];
        if (row.every((c) => !String(c || '').trim())) continue;
        if (!rowMatchesMonthYear(row, dateCol, monthCol, yearCol, month, year)) continue;
        matchedAnyRow = true;

        const repName = salesCol !== -1 ? String(row[salesCol] || '').trim() : '';
        ensureLeadRep(repName).previews_visits += 1;
      }
    }
  }

  // 4. SQC raw tab (either dated logs or explicit Month/Year rows)
  const sqcTab = getTab(mapping.sqcTab);
  if (sqcTab && sqcTab.rows.length > 1) {
    const found = findHeaderRowAndCols(sqcTab.rows, [
      /sales|سيلز|موظف|agent/,
      /ads|اعلان|data|داتا|client|عملاء|visit|معاين/,
    ]);
    if (found) {
      const { headerIndex, normCells } = found;
      const dateCol = findColIndex(normCells, [/date/, /تاريخ/, /طابع/, /timestamp/]);
      const monthCol = findColIndex(normCells, [/^month$/, /الشهر/, /^شهر$/]);
      const yearCol = findColIndex(normCells, [/^year$/, /السنه/, /^سنه$/]);
      const salesCol = findColIndex(normCells, [/sales r/, /sales/, /سيلز/, /agent/]);
      const adsCol = findColIndex(normCells, [/ads/, /اعلان/]);
      const dataCol = findColIndex(normCells, [/data/, /داتا/]);
      const clientsCol = findColIndex(normCells, [/client/, /عملاء/]);
      const visitsCol = findColIndex(normCells, [/visit/, /معاين/]);

      if (dateCol !== -1 || monthCol !== -1) {
        for (let r = headerIndex + 1; r < sqcTab.rows.length; r++) {
          const row = sqcTab.rows[r] || [];
          if (row.every((c) => !String(c || '').trim())) continue;
          const salesName = salesCol !== -1 ? String(row[salesCol] || '').trim() : '';
          const normSales = normalizeText(salesName);
          if (!salesName || normSales.includes('total') || normSales.includes('الاجمالي')) continue;
          if (!rowMatchesMonthYear(row, dateCol, monthCol, yearCol, month, year)) continue;
          matchedAnyRow = true;

          const entry = ensureSqcRep(salesName);
          entry.ads += adsCol !== -1 ? parseNumberCell(row[adsCol]) ?? 0 : 0;
          entry.data = (entry.data ?? 0) + (dataCol !== -1 ? parseNumberCell(row[dataCol]) ?? 0 : 0);
          entry.clients =
            (entry.clients ?? 0) + (clientsCol !== -1 ? parseNumberCell(row[clientsCol]) ?? 0 : 0);
          entry.visits =
            (entry.visits ?? 0) + (visitsCol !== -1 ? parseNumberCell(row[visitsCol]) ?? 0 : 0);
        }
      }
    }
  }

  return {
    leadsRows: Array.from(leadsMap.values()),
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
    available_years: [2026, 2025],
    distributor_leads: leadsTotals.distributor_holding_now,
    mother_base_clients: leadsTotals.mother_base_clients,
    previews: leadsTotals.previews_visits,
    sqc_ads: sqcTotals.ads,
    sqc_data: sqcTotals.data,
    sqc_clients: sqcTotals.clients,
    sqc_visits: sqcTotals.visits,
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
  // Strategy 1: Check for a month-named tab (e.g. "November", "December", "11", "12")
  const monthKeywords = MONTH_KEYWORDS[month] || [];
  const monthNamedTab = workbook.tabs.find((t) => {
    const n = normalizeText(t.title);
    if (n === String(month) || n === `${month}-${year}` || n === `${year}-${month}`) return true;
    return monthKeywords.some((kw) => n.includes(normalizeText(kw)));
  });

  if (monthNamedTab) {
    const parsedMonthTab = parseDashboardLayoutFromTab(monthNamedTab);
    if (parsedMonthTab.leadsRows.length > 0 || parsedMonthTab.sqcRows.length > 0) {
      return {
        summary: buildSummaryFromRows(
          month,
          year,
          parsedMonthTab.leadsRows,
          parsedMonthTab.sqcRows,
          fallbackMeta
        ),
        sourceMode: 'MONTH_NAMED_TAB',
        sourceNoteAr: `تمت القراءة مباشرة من تبويب الشهر "${monthNamedTab.title}" داخل "${workbook.spreadsheetTitle}".`,
        sheetDetectedMonth: month,
        sheetDetectedYear: year,
      };
    }
  }

  // Strategy 2: Aggregate dynamically from raw dated tabs (Distributor, Mother Base, Previews, SQC)
  const rawAgg = aggregateFromRawTabs(workbook, mapping, month, year);
  const dashboardTabObj =
    workbook.tabs.find((t) => t.title === mapping.dashboardTab) || workbook.tabs[0];
  const parsedDash = dashboardTabObj
    ? parseDashboardLayoutFromTab(dashboardTabObj)
    : { detectedMonth: null, detectedYear: null, leadsRows: [], sqcRows: [] };

  if (rawAgg.matchedAnyRow) {
    // Combine dynamically computed raw tables (falling back per-section if one raw tab wasn't present)
    const leadsRows = rawAgg.leadsRows.length > 0 ? rawAgg.leadsRows : parsedDash.leadsRows;
    const sqcRows = rawAgg.sqcRows.length > 0 ? rawAgg.sqcRows : parsedDash.sqcRows;
    return {
      summary: buildSummaryFromRows(month, year, leadsRows, sqcRows, fallbackMeta),
      sourceMode: 'DYNAMIC_RAW_TABS',
      sourceNoteAr: `تمت التصفية الديناميكية لشهر ${month}/${year} من تبويبات البيانات الخام داخل "${workbook.spreadsheetTitle}".`,
      sheetDetectedMonth: month,
      sheetDetectedYear: year,
    };
  }

  // Strategy 3: Read the Master Dashboard tab directly (preserves exact live sheet numbers)
  const noteSuffix =
    parsedDash.detectedMonth && parsedDash.detectedMonth !== month
      ? ` (ملاحظة: تبويب Dashboard داخل الشيت مضبوط حالياً على شهر ${parsedDash.detectedMonth}/${parsedDash.detectedYear || year} — لتصفية الشهور ديناميكياً اختر تبويبات البيانات الخام من زر "تحديد التبويبات")`
      : '';

  return {
    summary: buildSummaryFromRows(
      month,
      year,
      parsedDash.leadsRows,
      parsedDash.sqcRows,
      fallbackMeta
    ),
    sourceMode: 'DASHBOARD_TAB_SNAPSHOT',
    sourceNoteAr: `تمت القراءة المباشرة من تبويب "${dashboardTabObj?.title || 'Dashboard'}" في "${workbook.spreadsheetTitle}"${noteSuffix}.`,
    sheetDetectedMonth: parsedDash.detectedMonth,
    sheetDetectedYear: parsedDash.detectedYear,
  };
}
