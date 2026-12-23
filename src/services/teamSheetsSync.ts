import {
  DEFAULT_FARAH_SHEET_URL,
  repairKnownSheetUrl,
  resolveSalesTeamByName,
} from '../data/topdealDefaults';
import type {
  DemoUserProfile,
  LeadFeedbackEntry,
  LeadOrigin,
  LeadStatus,
  SalesReportFixedConfig,
  TeamId,
  TeamInspectionRecord,
  TeamPerformanceRepRow,
} from '../types';
import type { LeadWithDocId } from './firestoreData';
import { classifySourceCell } from '../utils/leadOrigin';
import {
  extractSpreadsheetId,
  fetchMasterWorkbookFromGoogleSheets,
  fetchPublicGoogleWorkbookFromServer,
  type LoadedMasterWorkbook,
  type LoadedSheetTab,
  type WebhookSheetEvent,
  type WebhookWorkbookSnapshot,
} from './googleSheetsMaster';

export interface SheetRepAggregate {
  sales_name: string;
  team_id: TeamId;
  ads: number;
  data: number;
  clients: number;
  visits: number;
  hot_count?: number;
  /** Resolved rep email, so the UI can match by email instead of fuzzy names. */
  sales_email?: string;
  /** Month / year chosen in the sheet's Dashboard dropdowns ("الشهر" / "اختار السنة"). */
  sheet_month?: number;
  sheet_year?: number;
}

/**
 * One row of a lead tab (Interested / Hot Case / Focus / Low Budget / Not Interested / Done Deal)
 * with its date and rep — counted exactly like the sheet's "عملاء جدد" so any day/month can be
 * filtered without the lead de-duplication changing the numbers.
 */
export interface SheetClientRow {
  id: string;
  date_key: string;
  sales_name: string;
  sales_email?: string;
  team_id: TeamId;
  tab_title: string;
}

export interface DualTeamSyncResult {
  syncedAt: string;
  farahTitle: string | null;
  abdoTitle: string | null;
  leads: LeadWithDocId[];
  inspections: TeamInspectionRecord[];
  clientRows: SheetClientRow[];
  sheetRepRows: SheetRepAggregate[];
  warnings: string[];
  /** Spreadsheet IDs that were read live from Google (so webhook copies of them are skipped). */
  fetchedSpreadsheetIds: string[];
}

function norm(value: unknown): string {
  return String(value ?? '')
    .trim()
    .toLowerCase()
    .replace(/[أإآ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/\s+/g, ' ');
}

function parseArabicDigits(raw: string): string {
  return raw.replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660));
}

function parseNum(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) return Math.round(value);
  const raw = parseArabicDigits(String(value ?? '').trim());
  if (!raw || raw === '-' || raw === '—') return null;
  const cleaned = raw.replace(/,/g, '').replace(/[^\d.-]/g, '');
  if (!cleaned) return null;
  const n = Number(cleaned);
  return Number.isFinite(n) ? Math.round(n) : null;
}

function parseBudgetToEgp(value: unknown): number {
  const raw = parseArabicDigits(String(value ?? '').trim()).toLowerCase();
  if (!raw || raw === '-' || raw === '—') return 0;
  const numMatch = raw.match(/[\d]+(?:[.,]\d+)?/);
  if (!numMatch) return 0;
  const num = Number(numMatch[0].replace(/,/g, ''));
  if (!Number.isFinite(num)) return 0;
  if (raw.includes('مليون') || raw.includes('m')) return Math.round(num * 1_000_000);
  if (raw.includes('الف') || raw.includes('ألف') || raw.includes('k')) return Math.round(num * 1_000);
  if (num > 0 && num < 200) return Math.round(num * 1_000_000);
  return Math.round(num);
}

function serialToIsoDateKey(raw: unknown): string | null {
  if (typeof raw !== 'number' || !Number.isFinite(raw)) return null;
  if (raw < 36500 || raw > 60000) return null;
  const utcMs = Date.UTC(1899, 11, 30) + Math.floor(raw) * 86400000;
  const d = new Date(utcMs);
  if (Number.isNaN(d.getTime())) return null;
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function parseCellToDateKey(
  formatted: unknown,
  unformatted?: unknown,
  preferDmy = true
): string {
  const serial = serialToIsoDateKey(unformatted);
  if (serial) return serial;

  const raw = parseArabicDigits(String(formatted ?? '').trim());
  if (!raw) return '';

  const ymd = raw.match(/(\d{4})[/-](\d{1,2})[/-](\d{1,2})/);
  if (ymd) {
    return `${ymd[1]}-${ymd[2].padStart(2, '0')}-${ymd[3].padStart(2, '0')}`;
  }

  const dmy = raw.match(/(\d{1,2})[/-](\d{1,2})[/-](\d{4})/);
  if (dmy) {
    const a = Number(dmy[1]);
    const b = Number(dmy[2]);
    const year = dmy[3];
    let day = a;
    let month = b;
    if (a > 12 && b <= 12) {
      day = a;
      month = b;
    } else if (b > 12 && a <= 12) {
      day = b;
      month = a;
    } else if (!preferDmy) {
      month = a;
      day = b;
    }
    if (month >= 1 && month <= 12 && day >= 1 && day <= 31) {
      return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    }
  }

  // Day/Month short format without year (e.g., 15/12) -> assume 2026
  const dmShort = raw.match(/^(\d{1,2})[/-](\d{1,2})(?:\s|$)/);
  if (dmShort) {
    const a = Number(dmShort[1]);
    const b = Number(dmShort[2]);
    const month = preferDmy ? b : a;
    const day = preferDmy ? a : b;
    if (month >= 1 && month <= 12 && day >= 1 && day <= 31) {
      return `2026-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    }
  }

  return '';
}

function findCol(headers: string[], patterns: RegExp[]): number {
  for (const rx of patterns) {
    const idx = headers.findIndex((h) => rx.test(h));
    if (idx !== -1) return idx;
  }
  return -1;
}

function findColWhere(headers: string[], patterns: RegExp[], accept: (h: string) => boolean): number {
  for (const rx of patterns) {
    const idx = headers.findIndex((h) => rx.test(h) && accept(h));
    if (idx !== -1) return idx;
  }
  return -1;
}

function mapTabTitleToLeadDefaults(
  title: string,
  rowStatusText: string
): { status: LeadStatus; isHot: boolean; isInspectionTab: boolean } {
  const t = norm(title);
  const s = norm(rowStatusText);

  // "ترتيب معاينات" is a schedule of upcoming visits, not completed inspections.
  if (
    (t.includes('معاين') || t.includes('visit') || t.includes('preview')) &&
    !t.includes('ترتيب') &&
    !t.includes('schedule') &&
    !t.includes('نسخه') &&
    !t.includes('archive')
  ) {
    return { status: 'معاينة', isHot: s.includes('hot'), isInspectionTab: true };
  }
  if (t.includes('done') || t.includes('deal') || t.includes('بيع')) {
    return { status: 'تم البيع', isHot: false, isInspectionTab: false };
  }
  if (t.includes('not interest') || t.includes('غير مهتم') || t.includes('مش مهتم')) {
    return { status: 'غير مهتم', isHot: false, isInspectionTab: false };
  }
  if (t.includes('low budget') || t.includes('ميزانيه') || t.includes('قليله')) {
    return { status: 'ميزانية قليلة', isHot: false, isInspectionTab: false };
  }
  if (t.includes('hot')) {
    return { status: 'تفاوض', isHot: true, isInspectionTab: false };
  }
  if (t.includes('interest') || t.includes('مهتم')) {
    if (s.includes('معاين')) return { status: 'معاينة', isHot: false, isInspectionTab: false };
    if (s.includes('تفاوض')) return { status: 'تفاوض', isHot: false, isInspectionTab: false };
    return { status: 'متابعة', isHot: false, isInspectionTab: false };
  }

  if (s.includes('تم البيع') || s.includes('done')) {
    return { status: 'تم البيع', isHot: false, isInspectionTab: false };
  }
  if (s.includes('معاين')) {
    return { status: 'معاينة', isHot: false, isInspectionTab: false };
  }
  if (s.includes('تفاوض')) {
    return { status: 'تفاوض', isHot: true, isInspectionTab: false };
  }
  if (s.includes('غير مهتم') || s.includes('مش مهتم')) {
    return { status: 'غير مهتم', isHot: false, isInspectionTab: false };
  }
  if (s.includes('ميزانيه') || s.includes('قليله')) {
    return { status: 'ميزانية قليلة', isHot: false, isInspectionTab: false };
  }
  if (s.includes('متابع')) {
    return { status: 'متابعة', isHot: false, isInspectionTab: false };
  }
  return { status: 'جديد', isHot: false, isInspectionTab: false };
}

const ARABIC_TO_EMAIL_HINTS: Array<{ patterns: string[]; email: string }> = [
  { patterns: ['شيماء', 'shimaa', 'shaimaa'], email: 'shimaa@topdeal.investments' },
  { patterns: ['محمد ايمن', 'ايمن', 'ayman', 'm.ayman'], email: 'ayman@topdeal.investments' },
  { patterns: ['محمد محمود', 'mohamed m', 'mohamed.m'], email: 'mohamed.m@topdeal.investments' },
  { patterns: ['جني', 'جنا', 'jana'], email: 'jana@topdeal.investments' },
  { patterns: ['دسوقي', 'desoky', 'desouky'], email: 'desoky@topdeal.investments' },
  { patterns: ['عبده', 'abdo'], email: 'abdo@topdeal.investments' },
  { patterns: ['فرح', 'farah'], email: 'farah@topdeal.investments' },
  { patterns: ['محمود توفيق', 'توفيق', 'mahmoud tawfik'], email: 'mahmoud@topdeal.investments' },
  { patterns: ['ادم', 'ادهم', 'adam'], email: 'adam@topdeal.investments' },
  { patterns: ['مهره', 'muhra'], email: 'muhra@topdeal.investments' },
  { patterns: ['محمود ماهر', 'ماهر', 'maher'], email: 'maher@topdeal.investments' },
  { patterns: ['محمد اسماعيل', 'اسماعيل', 'ismail'], email: 'ismail@topdeal.investments' },
  // Two Seifs: Seif El-Din = sales manager; Seif Ahmed = sales rep ("saif" / plain "سيف" in sheets).
  { patterns: ['سيف الدين', 'seif eldin', 'saif eldin', 'seif el din', 'saif el din'], email: 'saif@topdeal.investments' },
  { patterns: ['سيف احمد', 'seif ahmed', 'saif ahmed', 'سيف', 'saif', 'seif'], email: 'seif.ahmed@topdeal.investments' },
];

function matchUserForSalesName(
  salesName: string,
  teamUsers: DemoUserProfile[]
): DemoUserProfile | undefined {
  const n = norm(salesName);
  if (!n) return undefined;
  const keys = (u: DemoUserProfile) =>
    [norm(u.sales_alias), norm(u.display_name)].filter((k) => k.length >= 3);
  // 1) exact name, 2) the cell contains a rep's full name — strongest first.
  const exact = teamUsers.find((u) => keys(u).some((k) => k === n));
  if (exact) return exact;
  const contains = teamUsers.find((u) => keys(u).some((k) => n.includes(k)));
  if (contains) return contains;

  // 3) known nicknames (e.g. "سيف" alone = Seif Ahmed, not Seif El-Din).
  for (const hint of ARABIC_TO_EMAIL_HINTS) {
    if (hint.patterns.some((p) => n.includes(norm(p)))) {
      const found = teamUsers.find((u) => u.email.toLowerCase() === hint.email);
      if (found) return found;
    }
  }

  // 4) a short name inside a rep's full name — only when exactly one rep fits.
  const partial = teamUsers.filter((u) => keys(u).some((k) => k.includes(n)));
  return partial.length === 1 ? partial[0] : undefined;
}

/** Resolve a sheet sales name to a rep email: team user first, then the alias hint table. */
export function resolveSalesEmailForName(
  salesName: string,
  teamUsers: DemoUserProfile[]
): string | undefined {
  const user = matchUserForSalesName(salesName, teamUsers);
  if (user?.email) return user.email.toLowerCase();
  const n = norm(salesName);
  if (!n) return undefined;
  for (const hint of ARABIC_TO_EMAIL_HINTS) {
    if (hint.patterns.some((p) => n.includes(norm(p)))) return hint.email;
  }
  return undefined;
}

/**
 * Drop the SAME sheet row read twice (e.g. live read + webhook copy). Never merges two
 * different rows — a client who visits two units on one day is two inspections, exactly
 * as the sheet's Dashboard counts them.
 */
export function dedupeTeamInspections(items: TeamInspectionRecord[]): TeamInspectionRecord[] {
  const seen = new Map<string, TeamInspectionRecord>();
  for (const it of items) {
    if (!seen.has(it.id)) seen.set(it.id, it);
  }
  return Array.from(seen.values());
}

/** One aggregate row per rep. Later rows win (per-rep sheets are passed after team sheets). */
export function dedupeSheetRepRows(rows: SheetRepAggregate[]): SheetRepAggregate[] {
  const byKey = new Map<string, SheetRepAggregate>();
  for (const r of rows) {
    const period = r.sheet_month && r.sheet_year ? `@${r.sheet_year}-${r.sheet_month}` : '';
    const key = (r.sales_email ? `e:${r.sales_email}` : `n:${r.team_id}:${norm(r.sales_name)}`) + period;
    byKey.set(key, r);
  }
  return Array.from(byKey.values());
}

function parseDashboardTabMetrics(
  tab: LoadedSheetTab,
  defaultTeam: 'farah' | 'abdo',
  teamUsers: DemoUserProfile[]
): SheetRepAggregate[] {
  const rows = tab.rows || [];
  const byRep = new Map<string, SheetRepAggregate>();

  // 0) Read the month/year dropdowns at the top of the Dashboard (e.g. "الشهر ◂ | 11 | اختار السنة ◂ | 2026").
  //    The per-rep table shows numbers for THAT selected month, not necessarily the current one.
  let sheetMonth: number | undefined;
  let sheetYear: number | undefined;
  for (let r = 0; r < Math.min(rows.length, 12); r++) {
    const row = rows[r] || [];
    for (let c = 0; c < row.length; c++) {
      const label = norm(row[c]);
      if (!label || label.length > 30) continue;
      const neighbours = [row[c + 1], row[c - 1]].map((v) => parseNum(v));
      if (sheetYear === undefined && (label.includes('سنه') || label.includes('year'))) {
        const y = neighbours.find((n) => n !== null && n >= 2020 && n <= 2100);
        if (y != null) sheetYear = y;
      } else if (sheetMonth === undefined && (label.includes('شهر') || label === 'month')) {
        const m = neighbours.find((n) => n !== null && n >= 1 && n <= 12);
        if (m != null) sheetMonth = m;
      }
    }
  }

  // 1) Find Table 1 header: السيلز | الإعلانات | الداتا | العملاء | المعاينات
  let monthlyHeaderIdx = -1;
  for (let r = 0; r < Math.min(rows.length, 45); r++) {
    const hdr = (rows[r] || []).map(norm);
    // Header cells are short and separate. A title like "الإعلانات والداتا لكل سيلز" holds
    // both words in ONE cell and must not be taken as the header row.
    const salesIdx = hdr.findIndex((c) => c.length <= 20 && (c.includes('سيلز') || c === 'sales'));
    const adsIdx = hdr.findIndex((c) => c.length <= 20 && (c.includes('اعلان') || c.includes('ads')));
    if (salesIdx !== -1 && adsIdx !== -1 && salesIdx !== adsIdx) {
      monthlyHeaderIdx = r;
      break;
    }
  }

  if (monthlyHeaderIdx !== -1) {
    const hdr = rows[monthlyHeaderIdx].map(norm);
    const salesCol = Math.max(findCol(hdr, [/^السيلز$/, /سيلز/, /sales/]), 0);
    const adsCol = findCol(hdr, [/اعلان/, /ads/]);
    const dataCol = findCol(hdr, [/داتا/, /data/]);
    const clientsCol = findCol(hdr, [/عملاء/, /client/]);
    const visitsCol = findCol(hdr, [/معاين/, /visit/, /preview/]);

    for (let r = monthlyHeaderIdx + 1; r < rows.length; r++) {
      const row = rows[r] || [];
      const rowNorm = row.map(norm);
      // Stop cleanly before Table 2 ("حالة العملاء لكل سيلز" / Hot Case / Focus / Interested)
      if (
        rowNorm.some(
          (c) =>
            c.includes('حاله العملاء') ||
            c === 'hot case' ||
            c === 'focus' ||
            c === 'interested'
        )
      ) {
        break;
      }
      const name = String(row[salesCol] || '').trim();
      const nName = norm(name);
      if (!name) continue;
      if (nName === 'السيلز' || nName === 'sales') continue;
      if (nName.includes('اجمالي') || nName.includes('total')) break;

      const ads =
        adsCol !== -1 ? parseNum(tab.unformattedRows?.[r]?.[adsCol] ?? row[adsCol]) ?? 0 : 0;
      const data =
        dataCol !== -1 ? parseNum(tab.unformattedRows?.[r]?.[dataCol] ?? row[dataCol]) ?? 0 : 0;
      const clients =
        clientsCol !== -1
          ? parseNum(tab.unformattedRows?.[r]?.[clientsCol] ?? row[clientsCol]) ?? 0
          : 0;
      const visits =
        visitsCol !== -1
          ? parseNum(tab.unformattedRows?.[r]?.[visitsCol] ?? row[visitsCol]) ?? 0
          : 0;

      const resolvedTeam = resolveSalesTeamByName(name);
      byRep.set(nName, {
        sales_name: name,
        team_id: resolvedTeam === 'independent' ? defaultTeam : resolvedTeam,
        ads,
        data,
        clients,
        visits,
        sales_email: resolveSalesEmailForName(name, teamUsers),
      });
    }
  }

  // 2) Find Table 2 header ("حالة العملاء لكل سيلز"): السيلز | Hot Case | Focus | Interested ...
  let statusHeaderIdx = -1;
  for (let r = monthlyHeaderIdx + 1; r < Math.min(rows.length, 60); r++) {
    const hdr = (rows[r] || []).map(norm);
    const salesIdx = hdr.findIndex((c) => c.length <= 20 && (c.includes('سيلز') || c === 'sales'));
    const statusIdx = hdr.findIndex(
      (c) => c.length <= 20 && (c.includes('hot') || c.includes('focus') || c.includes('interested'))
    );
    if (salesIdx !== -1 && statusIdx !== -1 && salesIdx !== statusIdx) {
      statusHeaderIdx = r;
      break;
    }
  }

  if (statusHeaderIdx !== -1) {
    const hdr = rows[statusHeaderIdx].map(norm);
    const salesCol = Math.max(findCol(hdr, [/^السيلز$/, /سيلز/, /sales/]), 0);
    const hotCol = findCol(hdr, [/hot/]);
    const totalCol = findCol(hdr, [/اجمالي/, /total/]);
    const visitsCol = findCol(hdr, [/معاين/, /visit/]);

    for (let r = statusHeaderIdx + 1; r < rows.length; r++) {
      const row = rows[r] || [];
      const name = String(row[salesCol] || '').trim();
      const nName = norm(name);
      if (!name) continue;
      if (nName.includes('اجمالي') || nName.includes('total')) break;

      const hotCount =
        hotCol !== -1 ? parseNum(tab.unformattedRows?.[r]?.[hotCol] ?? row[hotCol]) ?? 0 : 0;
      const existing = byRep.get(nName);
      if (existing) {
        existing.hot_count = hotCount;
      } else {
        const clientsAll =
          totalCol !== -1
            ? parseNum(tab.unformattedRows?.[r]?.[totalCol] ?? row[totalCol]) ?? 0
            : 0;
        const visitsAll =
          visitsCol !== -1
            ? parseNum(tab.unformattedRows?.[r]?.[visitsCol] ?? row[visitsCol]) ?? 0
            : 0;
        const resolvedTeam = resolveSalesTeamByName(name);
        byRep.set(nName, {
          sales_name: name,
          team_id: resolvedTeam === 'independent' ? defaultTeam : resolvedTeam,
          ads: 0,
          data: 0,
          clients: clientsAll,
          visits: visitsAll,
          hot_count: hotCount,
          sales_email: resolveSalesEmailForName(name, teamUsers),
        });
      }
    }
  }

  return Array.from(byRep.values()).map((r) => ({
    ...r,
    sheet_month: sheetMonth,
    sheet_year: sheetYear,
  }));
}

function parseLeadsAndInspectionsFromTab(params: {
  tab: LoadedSheetTab;
  sourceSheet: 'farah' | 'abdo';
  teamUsers: DemoUserProfile[];
  startId: number;
  /** Set when reading a rep's OWN report sheet: rows without a sales name belong to this rep. */
  ownerRep?: { name: string; email: string };
}): {
  leads: LeadWithDocId[];
  inspections: TeamInspectionRecord[];
  clientRows: SheetClientRow[];
} {
  const { tab, sourceSheet, teamUsers, startId, ownerRep } = params;
  const rows = tab.rows || [];
  const leads: LeadWithDocId[] = [];
  const inspections: TeamInspectionRecord[] = [];
  const clientRows: SheetClientRow[] = [];
  const titleNorm = norm(tab.title);
  const isScheduleTab = titleNorm.includes('ترتيب') || titleNorm.includes('schedule');
  if (rows.length < 2) return { leads, inspections, clientRows };

  // Find header row matching screenshot columns: السيلز / Date / العميل / رقم التواصل / الموقع / الحالة / نوع الطلب / البادجيت / شرح الطلب / FeedBack...
  let headerIdx = -1;
  for (let r = 0; r < Math.min(rows.length, 15); r++) {
    const hdr = (rows[r] || []).map(norm);
    // Interested/Hot/... tabs use "الاسم"; the معاينات tab uses "اسم العميل" / "رقم العميل".
    const hasClient = hdr.some(
      (c) =>
        c.includes('عميل') ||
        /^(ال)?اسم\s*:?$/.test(c) ||
        c.includes('client') ||
        c.includes('clint') ||
        c.includes('name')
    );
    const hasPhoneOrSales = hdr.some(
      (c) => c.includes('سيلز') || c.includes('sales') || c.includes('رقم') || c.includes('تواصل') || c.includes('whatsapp')
    );
    if (hasClient && hasPhoneOrSales) {
      headerIdx = r;
      break;
    }
  }
  if (headerIdx === -1) return { leads, inspections, clientRows };

  const hdr = rows[headerIdx].map(norm);
  const salesCol = findCol(hdr, [/^السيلز$/, /سيلز/, /sales/, /مسؤول/]);
  // NB: plain /date/ would also hit "Last Update" — keep it last and exclude update columns.
  const dateCol = findColWhere(
    hdr,
    [/^date$/, /^(ال)?تاريخ\s*:?$/, /طابع/, /timestamp/, /تاريخ/, /date/],
    (h) => !/update|تحديث|follow|متابعه|deadline|assigned/.test(h)
  );
  // Never take the sales column ("اسم السيلز") or a phone column ("رقم العميل") as the client name.
  const notSalesOrPhone = (h: string) => !/سيلز|sales|رقم|phone|تواصل/.test(h);
  const clientCol = findColWhere(
    hdr,
    [/^الاسم\s*:?$/, /اسم العميل/, /^العميل$/, /clint name/, /client name/, /عميل/, /client/, /^name$/, /اسم/],
    notSalesOrPhone
  );
  const phoneCol = findCol(hdr, [
    /رقم التواصل/,
    /رقمالتواصل/,
    /رقم العميل/,
    /clint number/,
    /client number/,
    /تواصل/,
    /phone/,
    /موبايل/,
    /هاتف/,
    /^رقم/,
  ]);
  const waCol = findCol(hdr, [/whatsapp/, /واتس/]);
  const locationCol = findCol(hdr, [/الموقع/, /موقع/, /منطقه/, /district/, /location/]);
  const finishingOrStatusCol = findCol(hdr, [/^الحاله$/, /الحاله/, /تشطيب/, /status/]);
  const requestTypeCol = findCol(hdr, [/نوع الطلب/, /نوع الوحده/, /نوع/, /type/]);
  const budgetCol = findCol(hdr, [/بادجيت/, /ميزانيه/, /budget/, /سعر/]);
  const notesCol = findCol(hdr, [/شرح الطلب/, /شرح/, /تفاصيل/, /ملاحظات/, /notes/]);
  const floorCol = findCol(hdr, [/دور معين/, /دور/, /floor/]);
  const fb1Col = findCol(hdr, [/^feedback$/, /فيدباك/, /fb/]);
  const fb2Col = findCol(hdr, [/sec feedback/, /ثاني/, /feedback 2/]);
  const fb3Col = findCol(hdr, [/3th feedback/, /3rd feedback/, /ثالث/, /feedback 3/]);
  const updateCol = findCol(hdr, [/^update$/, /تحديث/, /موعد/, /متابعه/]);
  const sourceCol = findCol(hdr, [/^(ال)?مصدر/, /مصدر الليد/, /^source$/, /lead source/, /جاي منين/, /طريقه التواصل/]);

  // Where the tab's leads came from. A rep's own report: "Main Report" = leads he brought
  // himself; "Main Leads" / "Sales Lead" = leads the sales manager distributed to him.
  // Team (Farah / Abdo) sheets track distributed leads. A "source" column always wins.
  const tabOrigin: LeadOrigin | undefined = ownerRep
    ? titleNorm === 'main report'
      ? 'OWN'
      : titleNorm === 'main leads' || titleNorm === 'sales lead'
        ? 'DISTRIBUTED'
        : undefined
    : 'DISTRIBUTED';
  const distributorName =
    teamUsers.find((u) => u.org_role === 'SALES_MANAGER' && /seif|saif|سيف/i.test(u.display_name))
      ?.display_name || 'سيف الدين';

  let seq = startId;
  for (let r = headerIdx + 1; r < rows.length; r++) {
    const row = rows[r] || [];
    if (row.every((c) => !String(c || '').trim())) continue;

    const clientName = clientCol !== -1 ? String(row[clientCol] || '').trim() : '';
    const rawPhone =
      (phoneCol !== -1 ? String(row[phoneCol] || '').trim() : '') ||
      (waCol !== -1 ? String(row[waCol] || '').trim() : '');
    if (!clientName && !rawPhone) continue;

    const leaderName = sourceSheet === 'farah' ? 'Farah Hammam' : 'Abdo Taha';
    // Empty sales cell → attribute to the sheet's team leader (an empty name used to match EVERY rep).
    const salesCell = salesCol !== -1 ? String(row[salesCol] || '').trim() : '';
    const salesNameRaw = salesCell || ownerRep?.name || leaderName;
    const matchedUser = matchUserForSalesName(salesNameRaw, teamUsers);
    const rowSalesEmail =
      !salesCell && ownerRep
        ? ownerRep.email
        : matchedUser?.email?.toLowerCase() || resolveSalesEmailForName(salesNameRaw, teamUsers);
    const resolvedTeam =
      matchedUser?.team_id ||
      (() => {
        const t = resolveSalesTeamByName(salesNameRaw);
        return t === 'independent' ? sourceSheet : t;
      })();

    const rawDateKey =
      dateCol !== -1
        ? parseCellToDateKey(row[dateCol], tab.unformattedRows?.[r]?.[dateCol], true)
        : '';
    // "1899-12-30" etc. = an empty/time-only cell, not a real date
    const dateKey = rawDateKey && Number(rawDateKey.slice(0, 4)) >= 2020 ? rawDateKey : '';
    const location = locationCol !== -1 ? String(row[locationCol] || '').trim() : 'مدينة الشروق';
    const finishingOrStatus =
      finishingOrStatusCol !== -1 ? String(row[finishingOrStatusCol] || '').trim() : '';
    const reqType = requestTypeCol !== -1 ? String(row[requestTypeCol] || '').trim() : 'شقة';
    const budgetRaw = budgetCol !== -1 ? String(row[budgetCol] || '').trim() : '';
    const budgetEgp = parseBudgetToEgp(budgetRaw);
    const reqNotes = notesCol !== -1 ? String(row[notesCol] || '').trim() : '';
    const floorPref = floorCol !== -1 ? String(row[floorCol] || '').trim() : '';

    const fbEntries: LeadFeedbackEntry[] = [];
    const pushFb = (colIdx: number, suffix: string) => {
      if (colIdx === -1) return;
      const txt = String(row[colIdx] || '').trim();
      if (!txt || txt === '-' || txt === '—') return;
      fbEntries.push({
        id: `sh_${sourceSheet}_${r}_${suffix}`,
        text: txt,
        status: 'متابعة',
        author_name: salesNameRaw || (sourceSheet === 'farah' ? 'فريق فرح' : 'فريق عبده'),
        created_at: dateKey ? `${dateKey}T12:00:00Z` : new Date().toISOString(),
      });
    };
    pushFb(fb3Col, '3');
    pushFb(fb2Col, '2');
    pushFb(fb1Col, '1');
    pushFb(updateCol, 'upd');

    const { status, isHot, isInspectionTab } = mapTabTitleToLeadDefaults(tab.title, finishingOrStatus);
    if (fbEntries.length > 0) {
      fbEntries[0].status = status;
    }

    const budgetLabel =
      budgetEgp >= 1_000_000
        ? `${Number((budgetEgp / 1_000_000).toFixed(1))} مليون`
        : budgetRaw || '—';

    const unitSummary = [reqType, location, finishingOrStatus, budgetLabel]
      .filter((x) => x && x !== '—')
      .join(' • ');

    const combinedNotes = [reqNotes, floorPref ? `الدور: ${floorPref}` : '', fbEntries[0]?.text]
      .filter(Boolean)
      .join(' — ');

    const cleanPhone = parseArabicDigits(rawPhone).replace(/[^\d+]/g, '') || '01000000000';
    const assignedEmail =
      rowSalesEmail ||
      (sourceSheet === 'farah' ? 'farah@topdeal.investments' : 'abdo@topdeal.investments');

    const fromSourceCell = sourceCol !== -1 ? classifySourceCell(String(row[sourceCol] || '')) : null;
    const leadOrigin = fromSourceCell?.origin || tabOrigin;
    const originChannel =
      fromSourceCell?.channel || (ownerRep && tabOrigin ? tab.title.trim() : undefined);

    const leadId = seq++;
    leads.push({
      doc_id: `sheet_${ownerRep ? `rep_${ownerRep.email}` : sourceSheet}_${sanitizeKey(tab.title)}_${r}`,
      id: leadId,
      ref_code: `#${leadId}`,
      client_name: clientName || `عميل ${leadId}`,
      client_phone: cleanPhone,
      phone_unlocked: true,
      phone_request_status: 'APPROVED',
      interest_district: location || 'مدينة الشروق',
      budget_egp: budgetEgp,
      status,
      assigned_sales_id: assignedEmail.replace(/[^a-z0-9]/gi, '_'),
      assigned_sales_email: assignedEmail,
      assigned_sales_name: matchedUser?.display_name || salesNameRaw,
      notes: combinedNotes || 'مستورد من شيت المبيعات',
      created_at: dateKey ? `${dateKey}T10:00:00Z` : new Date().toISOString(),
      is_hot: isHot,
      is_near: status === 'معاينة' || status === 'تفاوض',
      next_followup_at: null,
      next_followup_type: null,
      unit_summary: unitSummary,
      feedback_history: fbEntries,
      team_id: resolvedTeam,
      assigned_by_name: leadOrigin === 'DISTRIBUTED' ? distributorName : undefined,
      lead_date: dateKey || undefined,
      source_sheet: sourceSheet,
      lead_origin: leadOrigin,
      origin_channel: originChannel,
    });

    // Count inspections exactly like the sheet's Dashboard: one per row of the معاينات tab.
    // (A lead whose status is "معاينة" in Interested etc. is not a separate inspection.)
    // Counted records follow the sheet's own formulas: a row without a sales name or a date
    // is not counted there, so it is not counted here either (and never gets "today" as date).
    const salesCellFilled = salesCol === -1 || salesCell !== '' || Boolean(ownerRep);
    const countable = Boolean(dateKey) && salesCellFilled;

    // Team sheets: every lead tab row is a client. A rep's OWN sheet: only "Main Report"
    // (Main Leads / Sales Lead are distributed leads, not the rep's client count).
    const countsAsClient = ownerRep ? titleNorm === 'main report' : true;
    if (countable && countsAsClient && !isInspectionTab && !isScheduleTab) {
      clientRows.push({
        id: `cli_${ownerRep ? `rep_${ownerRep.email}` : sourceSheet}_${sanitizeKey(tab.title)}_${r}`,
        date_key: dateKey,
        sales_name: salesNameRaw,
        sales_email: rowSalesEmail,
        team_id: resolvedTeam,
        tab_title: tab.title,
      });
    }

    if (countable && isInspectionTab) {
      inspections.push({
        // Stable per sheet row → the same row read twice is dropped, real visits never are.
        id: `insp_${ownerRep ? `rep_${ownerRep.email}` : sourceSheet}_${sanitizeKey(tab.title)}_${r}`,
        date_key: dateKey,
        sales_name: matchedUser?.sales_alias || salesNameRaw,
        team_id: resolvedTeam,
        client_name: clientName || `عميل ${leadId}`,
        client_phone: cleanPhone,
        district: location || 'مدينة الشروق',
        notes: combinedNotes || 'معاينة من شيت الفريق',
        status: finishingOrStatus || 'معاينة مسجلة',
        source: sourceSheet === 'farah' ? 'farah_sheet' : 'abdo_sheet',
        sales_email: rowSalesEmail,
      });
    }
  }

  return { leads, inspections, clientRows };
}

/** Same id → same sheet row read twice. */
export function dedupeClientRows(items: SheetClientRow[]): SheetClientRow[] {
  const seen = new Map<string, SheetClientRow>();
  for (const it of items) if (!seen.has(it.id)) seen.set(it.id, it);
  return Array.from(seen.values());
}

const LEAD_STATUS_RANK: Record<string, number> = {
  'تم البيع': 6,
  'تفاوض': 5,
  'معاينة': 4,
  'متابعة': 3,
  'جديد': 2,
  'ميزانية قليلة': 1,
  'غير مهتم': 0,
};

/**
 * One lead per client (phone + name). When a client appears in several tabs, keep the
 * FIRST row's identity and date (when they became a client) and upgrade status / hot flag.
 * (Previously the later row replaced the earlier one, moving the client's date.)
 */
function mergeLeadsByClient(leads: LeadWithDocId[]): LeadWithDocId[] {
  const seen = new Map<string, LeadWithDocId>();
  for (const l of leads) {
    const key = `${l.client_phone || ''}_${norm(l.client_name)}`;
    const prev = seen.get(key);
    if (!prev) {
      seen.set(key, l);
      continue;
    }
    const better =
      (LEAD_STATUS_RANK[l.status] ?? 0) > (LEAD_STATUS_RANK[prev.status] ?? 0) ? l.status : prev.status;
    const dates = [prev.lead_date, l.lead_date].filter(Boolean).sort() as string[];
    seen.set(key, {
      ...prev,
      status: better,
      is_hot: prev.is_hot || l.is_hot,
      is_near: better === 'معاينة' || better === 'تفاوض',
      lead_date: dates[0] || prev.lead_date,
      // Same client in "Main Report" and "Main Leads": a distributed lead stays distributed.
      lead_origin:
        prev.lead_origin === 'DISTRIBUTED' || l.lead_origin === 'DISTRIBUTED'
          ? 'DISTRIBUTED'
          : prev.lead_origin || l.lead_origin,
      origin_channel:
        (prev.lead_origin === 'DISTRIBUTED' ? prev.origin_channel : undefined) ||
        (l.lead_origin === 'DISTRIBUTED' ? l.origin_channel : undefined) ||
        prev.origin_channel ||
        l.origin_channel,
      assigned_by_name: prev.assigned_by_name || l.assigned_by_name,
      feedback_history: [...(prev.feedback_history || []), ...(l.feedback_history || [])],
    });
  }
  return Array.from(seen.values());
}

function sanitizeKey(input: string): string {
  return norm(input).replace(/[^a-z0-9\u0600-\u06FF]/g, '_').slice(0, 30) || 'tab';
}

export function extractWorkbookContent(
  wb: LoadedMasterWorkbook,
  sourceSheet: 'farah' | 'abdo',
  teamUsers: DemoUserProfile[],
  startId: number,
  ownerRep?: { name: string; email: string }
) {
  let leads: LeadWithDocId[] = [];
  let inspections: TeamInspectionRecord[] = [];
  let clientRows: SheetClientRow[] = [];
  let sheetRepRows: SheetRepAggregate[] = [];
  let nextId = startId;

  for (const tab of wb.tabs) {
    const tNorm = norm(tab.title);
    if (tNorm === 'ربط' || tNorm.includes('link')) continue;
    // Never read copies / archives / helper tabs (they would double-count).
    if (/archive|archived|نسخه|دليل|analysis|تغيير|الورقه|خطتي|logs|tasks|messages|^team$/.test(tNorm)) continue;
    // A rep's own report: only the data tabs.
    if (
      ownerRep &&
      !(
        tNorm === 'main report' ||
        tNorm === 'main leads' ||
        tNorm === 'sales lead' ||
        (tNorm.includes('معاين') && !tNorm.includes('ترتيب'))
      ) &&
      !(tNorm === 'dashboard' || tNorm.includes('dashboard') || tNorm.includes('لوح'))
    ) {
      continue;
    }
    if (tNorm === 'dashboard' || tNorm.includes('dashboard') || tNorm.includes('لوح')) {
      const dashRows = parseDashboardTabMetrics(tab, sourceSheet, teamUsers);
      sheetRepRows = [...sheetRepRows, ...dashRows];
      continue;
    }

    const parsed = parseLeadsAndInspectionsFromTab({
      tab,
      sourceSheet,
      teamUsers,
      startId: nextId,
      ownerRep,
    });
    nextId += parsed.leads.length;
    leads = [...leads, ...parsed.leads];
    inspections = [...inspections, ...parsed.inspections];
    clientRows = [...clientRows, ...parsed.clientRows];
  }

  return {
    leads: mergeLeadsByClient(leads),
    inspections: dedupeTeamInspections(inspections),
    clientRows: dedupeClientRows(clientRows),
    sheetRepRows,
    nextId,
  };
}

async function loadWorkbookAuto(
  urlOrId: string,
  accessToken?: string | null
): Promise<LoadedMasterWorkbook> {
  const spreadsheetId = extractSpreadsheetId(urlOrId);
  if (!spreadsheetId) {
    throw new Error('رابط Google Sheet غير صالح.');
  }
  if (accessToken) {
    try {
      return await fetchMasterWorkbookFromGoogleSheets(spreadsheetId, accessToken);
    } catch {
      // Fall back to zero-login shared sheet proxy if token expired or lacks access
    }
  }
  return fetchPublicGoogleWorkbookFromServer(urlOrId);
}

export function extractTeamContentFromWebhookWorkbooks(params: {
  farah?: WebhookWorkbookSnapshot | null;
  abdo?: WebhookWorkbookSnapshot | null;
  salesReps?: WebhookWorkbookSnapshot[];
  teamUsers: DemoUserProfile[];
}): {
  leads: LeadWithDocId[];
  inspections: TeamInspectionRecord[];
  clientRows: SheetClientRow[];
  sheetRepRows: SheetRepAggregate[];
} {
  let allLeads: LeadWithDocId[] = [];
  let allInspections: TeamInspectionRecord[] = [];
  let allClientRows: SheetClientRow[] = [];
  let allSheetReps: SheetRepAggregate[] = [];
  let seq = 2000;

  if (params.farah && params.farah.tabs.length > 0) {
    const resF = extractWorkbookContent(params.farah, 'farah', params.teamUsers, seq);
    seq = resF.nextId;
    allLeads = [...allLeads, ...resF.leads];
    allInspections = [...allInspections, ...resF.inspections];
    allClientRows = [...allClientRows, ...resF.clientRows];
    allSheetReps = [...allSheetReps, ...resF.sheetRepRows];
  }

  if (params.abdo && params.abdo.tabs.length > 0) {
    const resA = extractWorkbookContent(params.abdo, 'abdo', params.teamUsers, seq);
    seq = resA.nextId;
    allLeads = [...allLeads, ...resA.leads];
    allInspections = [...allInspections, ...resA.inspections];
    allClientRows = [...allClientRows, ...resA.clientRows];
    allSheetReps = [...allSheetReps, ...resA.sheetRepRows];
  }

  for (const repSnap of params.salesReps || []) {
    if (!repSnap.tabs || repSnap.tabs.length === 0) continue;
    const teamFallback: 'farah' | 'abdo' =
      resolveSalesTeamByName(repSnap.salesName || '') === 'farah' ? 'farah' : 'abdo';
    // Same as the live read: a rep's own report (Main Report = own leads, Main Leads = distributed).
    const repOwner =
      repSnap.salesEmail && repSnap.salesName
        ? { name: repSnap.salesName, email: repSnap.salesEmail.toLowerCase() }
        : undefined;
    const resR = extractWorkbookContent(repSnap, teamFallback, params.teamUsers, seq, repOwner);
    seq = resR.nextId;
    allLeads = [...allLeads, ...resR.leads];
    allInspections = [...allInspections, ...resR.inspections];
    allClientRows = [...allClientRows, ...resR.clientRows];
    allSheetReps = [...allSheetReps, ...resR.sheetRepRows];
  }

  return {
    leads: allLeads,
    inspections: allInspections,
    clientRows: allClientRows,
    sheetRepRows: allSheetReps,
  };
}

export function parseWebhookEventsToLeadsAndInspections(
  events: WebhookSheetEvent[],
  teamUsers: DemoUserProfile[]
): { leads: LeadWithDocId[]; inspections: TeamInspectionRecord[]; clientRows: SheetClientRow[] } {
  const leads: LeadWithDocId[] = [];
  const inspections: TeamInspectionRecord[] = [];
  const clientRows: SheetClientRow[] = [];
  let seq = 5000;

  for (const ev of events) {
    if (!ev.rows || ev.rows.length === 0) continue;
    const headers = Array.from(new Set(ev.rows.flatMap((r) => Object.keys(r))));
    if (headers.length === 0) continue;
    const gridRows: string[][] = [
      headers,
      ...ev.rows.map((obj) => headers.map((h) => String(obj[h] ?? ''))),
    ];
    const sourceSheet: 'farah' | 'abdo' = ev.source_type === 'farah' ? 'farah' : 'abdo';
    const parsed = parseLeadsAndInspectionsFromTab({
      tab: {
        title: ev.tab_title || (ev.event_type === 'form_submit' ? 'معاينات' : 'Interested'),
        rows: gridRows,
      },
      sourceSheet,
      teamUsers,
      startId: seq,
    });
    seq += parsed.leads.length + 1;
    leads.push(...parsed.leads);
    inspections.push(...parsed.inspections);
    clientRows.push(
      ...parsed.clientRows.map((c) => ({ ...c, id: `${c.id}_ev${ev.seq}` }))
    );
  }

  return { leads, inspections, clientRows };
}

export async function syncDualTeamSheets(params: {
  farahSheetUrl?: string;
  abdoSheetUrl?: string;
  accessToken?: string | null;
  teamUsers: DemoUserProfile[];
}): Promise<DualTeamSyncResult> {
  const farahUrl = repairKnownSheetUrl(params.farahSheetUrl) || DEFAULT_FARAH_SHEET_URL;
  const abdoUrl = repairKnownSheetUrl(params.abdoSheetUrl);
  const farahId = extractSpreadsheetId(farahUrl);
  const abdoId = extractSpreadsheetId(abdoUrl);

  const warnings: string[] = [];
  let allLeads: LeadWithDocId[] = [];
  let allInspections: TeamInspectionRecord[] = [];
  let allClientRows: SheetClientRow[] = [];
  let allSheetReps: SheetRepAggregate[] = [];
  let farahTitle: string | null = null;
  let abdoTitle: string | null = null;

  const [farahRes, abdoRes] = await Promise.all([
    farahId
      ? loadWorkbookAuto(farahUrl, params.accessToken)
          .then((wb) => ({ ok: true as const, wb }))
          .catch((err) => ({ ok: false as const, err }))
      : Promise.resolve({ ok: false as const, err: new Error('رابط شيت فرح غير مضبوط.') }),
    abdoId
      ? loadWorkbookAuto(abdoUrl, params.accessToken)
          .then((wb) => ({ ok: true as const, wb }))
          .catch((err) => ({ ok: false as const, err }))
      : Promise.resolve({
          ok: false as const,
          err: new Error('لم يتم إدخال رابط شيت عبده (abdo-lead-report) بعد.'),
        }),
  ]);

  const fetchedSpreadsheetIds: string[] = [];
  let seq = 100;
  if (farahRes.ok) {
    if (farahId) fetchedSpreadsheetIds.push(farahId);
    farahTitle = farahRes.wb.spreadsheetTitle;
    const resF = extractWorkbookContent(farahRes.wb, 'farah', params.teamUsers, seq);
    seq = resF.nextId;
    allLeads = [...allLeads, ...resF.leads];
    allInspections = [...allInspections, ...resF.inspections];
    allClientRows = [...allClientRows, ...resF.clientRows];
    allSheetReps = [...allSheetReps, ...resF.sheetRepRows];
  } else {
    warnings.push(
      `شيت فرح (Farah_lead_report): ${farahRes.err instanceof Error ? farahRes.err.message : 'تعذر القراءة'}`
    );
  }

  if (abdoRes.ok) {
    if (abdoId) fetchedSpreadsheetIds.push(abdoId);
    abdoTitle = abdoRes.wb.spreadsheetTitle;
    const resA = extractWorkbookContent(abdoRes.wb, 'abdo', params.teamUsers, seq);
    allLeads = [...allLeads, ...resA.leads];
    allInspections = [...allInspections, ...resA.inspections];
    allClientRows = [...allClientRows, ...resA.clientRows];
    allSheetReps = [...allSheetReps, ...resA.sheetRepRows];
  } else {
    warnings.push(
      `شيت عبده (abdo-lead-report): ${abdoRes.err instanceof Error ? abdoRes.err.message : 'تعذر القراءة'}`
    );
  }

  return {
    syncedAt: new Date().toISOString(),
    farahTitle,
    abdoTitle,
    leads: allLeads,
    inspections: allInspections,
    clientRows: allClientRows,
    sheetRepRows: allSheetReps,
    warnings,
    fetchedSpreadsheetIds,
  };
}

export interface MultiSalesSheetsSyncResult {
  syncedAt: string;
  syncedSheetCount: number;
  totalConfiguredSheets: number;
  leads: LeadWithDocId[];
  inspections: TeamInspectionRecord[];
  clientRows: SheetClientRow[];
  sheetRepRows: SheetRepAggregate[];
  warnings: string[];
  fetchedSpreadsheetIds: string[];
  /** Reps whose OWN report sheet was read → their records come from it, not the team sheet. */
  coveredRepEmails: string[];
}

export async function syncAllSalesReportSheets(params: {
  reportConfigs: SalesReportFixedConfig[];
  accessToken?: string | null;
  teamUsers: DemoUserProfile[];
  /** Spreadsheets already loaded elsewhere (e.g. the Farah/Abdo team sheets) — skip to avoid double counting. */
  excludeSpreadsheetIds?: string[];
}): Promise<MultiSalesSheetsSyncResult> {
  const excluded = new Set(params.excludeSpreadsheetIds || []);
  // Deduplicate spreadsheets by ID so we never fetch (or count) the same sheet twice
  const uniqueById = new Map<
    string,
    { spreadsheetId: string; url: string; cfg: SalesReportFixedConfig; cfgs: SalesReportFixedConfig[] }
  >();
  for (const cfg of params.reportConfigs) {
    const url = repairKnownSheetUrl(cfg.report_sheet_url);
    const id = extractSpreadsheetId(url);
    if (!id || excluded.has(id)) continue;
    const existing = uniqueById.get(id);
    if (existing) {
      existing.cfgs.push(cfg);
      continue;
    }
    uniqueById.set(id, { spreadsheetId: id, url, cfg, cfgs: [cfg] });
  }

  const targets = Array.from(uniqueById.values());
  const results = await Promise.allSettled(
    targets.map(async (t) => {
      const wb = await loadWorkbookAuto(t.url, params.accessToken);
      return { target: t, wb };
    })
  );

  let leads: LeadWithDocId[] = [];
  let inspections: TeamInspectionRecord[] = [];
  let clientRows: SheetClientRow[] = [];
  let sheetRepRows: SheetRepAggregate[] = [];
  const warnings: string[] = [];
  let syncedSheetCount = 0;
  const fetchedSpreadsheetIds: string[] = [];
  const coveredRepEmails: string[] = [];
  let seq = 1000;

  for (let i = 0; i < results.length; i++) {
    const res = results[i];
    const t = targets[i];
    if (res.status === 'fulfilled') {
      syncedSheetCount += 1;
      const sourceTeam: 'farah' | 'abdo' =
        t.cfg.team_id === 'farah' ? 'farah' : 'abdo';
      // A sheet used by exactly one rep is that rep's own database.
      const owner =
        t.cfgs.length === 1
          ? { name: t.cfg.sales_name, email: t.cfg.sales_email.toLowerCase() }
          : undefined;
      const parsed = extractWorkbookContent(res.value.wb, sourceTeam, params.teamUsers, seq, owner);
      for (const c of t.cfgs) coveredRepEmails.push(c.sales_email.toLowerCase());
      seq = parsed.nextId;
      fetchedSpreadsheetIds.push(t.spreadsheetId);
      leads = [...leads, ...parsed.leads];
      inspections = [...inspections, ...parsed.inspections];
      clientRows = [...clientRows, ...parsed.clientRows];
      // A rep's personal sheet is authoritative only for that rep (or reps sharing the sheet).
      const ownerEmails = new Set(t.cfgs.map((c) => c.sales_email.toLowerCase()));
      const own = parsed.sheetRepRows.filter((r) => r.sales_email && ownerEmails.has(r.sales_email));
      if (own.length > 0) {
        sheetRepRows = [...sheetRepRows, ...own];
      } else if (parsed.sheetRepRows.length === 1 && t.cfgs.length === 1) {
        sheetRepRows = [
          ...sheetRepRows,
          { ...parsed.sheetRepRows[0], sales_email: t.cfg.sales_email.toLowerCase() },
        ];
      }
    } else {
      const msg =
        res.reason instanceof Error ? res.reason.message : 'تعذر القراءة';
      warnings.push(`${t.cfg.sales_name}: ${msg}`);
    }
  }

  return {
    syncedAt: new Date().toISOString(),
    syncedSheetCount,
    totalConfiguredSheets: targets.length,
    leads: mergeLeadsByClient(leads),
    inspections: dedupeTeamInspections(inspections),
    clientRows: dedupeClientRows(clientRows),
    sheetRepRows,
    warnings,
    fetchedSpreadsheetIds,
    coveredRepEmails,
  };
}

function splitDelimitedLine(line: string, delimiter: '\t' | ','): string[] {
  if (delimiter === '\t') return line.split('\t').map((c) => c.trim());
  const out: string[] = [];
  let current = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === ',' && !inQuotes) {
      out.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  out.push(current.trim());
  return out;
}

export function parseTeamSheetCsvFallback(params: {
  team: 'farah' | 'abdo';
  csvText: string;
  tabHint?: string;
  teamUsers: DemoUserProfile[];
}): { leads: LeadWithDocId[]; inspections: TeamInspectionRecord[]; clientRows: SheetClientRow[] } {
  const lines = params.csvText
    .split(/\r?\n/)
    .map((l) => l.trimEnd())
    .filter((l) => l.trim().length > 0);
  if (lines.length < 2) return { leads: [], inspections: [], clientRows: [] };

  const delimiter: '\t' | ',' = lines[0].includes('\t') ? '\t' : ',';
  const rows = lines.map((line) => splitDelimitedLine(line, delimiter));
  const syntheticTab: LoadedSheetTab = {
    title: params.tabHint || 'Interested',
    rows,
  };
  return parseLeadsAndInspectionsFromTab({
    tab: syntheticTab,
    sourceSheet: params.team,
    teamUsers: params.teamUsers,
    startId: 500,
  });
}

export function computeTeamMetricsForFilter(params: {
  repBaseline: TeamPerformanceRepRow[];
  leads: LeadWithDocId[];
  inspections: TeamInspectionRecord[];
  sheetRepRows?: SheetRepAggregate[];
  /** Lead-tab rows with date + rep → exact client counts for any day / month. */
  clientRows?: SheetClientRow[];
  dateKey: string; // '' for month/year mode, or 'YYYY-MM-DD' for exact daily mode
  month: number; // 0 = all months, 1..12
  year: number;
  teamFilter: 'ALL' | TeamId;
  salesFilter: string; // 'ALL' or sales_name
}): {
  rows: TeamPerformanceRepRow[];
  filteredInspections: TeamInspectionRecord[];
  filteredLeads: LeadWithDocId[];
  isDailyMode: boolean;
} {
  const {
    repBaseline,
    leads,
    inspections,
    sheetRepRows = [],
    clientRows = [],
    dateKey,
    month,
    year,
    teamFilter,
    salesFilter,
  } = params;

  const isDailyMode = Boolean(dateKey.trim());

  const matchesDate = (rawDate: string | undefined): boolean => {
    const clean = (rawDate || '').slice(0, 10);
    if (!clean) return !isDailyMode;
    if (isDailyMode) return clean === dateKey.trim();
    const m = clean.match(/^(\d{4})-(\d{2})-/);
    if (!m) return true;
    const yNum = Number(m[1]);
    const mNum = Number(m[2]);
    if (yNum !== year) return false;
    if (month !== 0 && mNum !== month) return false;
    return true;
  };

  // Resolve which rep a lead / inspection belongs to: by email when known, else exact name.
  const repForSalesFilter = repBaseline.find((r) => norm(r.sales_name) === norm(salesFilter));
  const belongsTo = (
    rep: { email?: string; sales_name: string },
    email: string | undefined,
    name: string | undefined
  ): boolean => {
    const repEmail = (rep.email || '').toLowerCase();
    const e = (email || '').toLowerCase();
    if (repEmail && e) return repEmail === e;
    const n = norm(name);
    return n !== '' && n === norm(rep.sales_name);
  };

  const filteredLeads = leads.filter((l) => {
    if (teamFilter !== 'ALL' && (l.team_id || 'independent') !== teamFilter) return false;
    if (
      salesFilter !== 'ALL' &&
      !(repForSalesFilter
        ? belongsTo(repForSalesFilter, l.assigned_sales_email, l.assigned_sales_name)
        : norm(l.assigned_sales_name) === norm(salesFilter))
    ) {
      return false;
    }
    return matchesDate(l.lead_date || l.created_at);
  });

  const filteredInspections = inspections.filter((insp) => {
    if (teamFilter !== 'ALL' && insp.team_id !== teamFilter) return false;
    if (
      salesFilter !== 'ALL' &&
      !(repForSalesFilter
        ? belongsTo(repForSalesFilter, insp.sales_email, insp.sales_name)
        : norm(insp.sales_name) === norm(salesFilter))
    ) {
      return false;
    }
    return matchesDate(insp.date_key);
  });

  const hasLiveSheetData = sheetRepRows.length > 0;
  // Sheet dashboards show the CURRENT month's numbers, so only use them for that month.
  const cairoNow = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Africa/Cairo',
    year: 'numeric',
    month: '2-digit',
  }).format(new Date());
  const [curY, curM] = cairoNow.split('-').map(Number);
  const isCurrentMonth = year === curY && month === curM;

  const rows: TeamPerformanceRepRow[] = repBaseline
    .filter((rep) => {
      if (teamFilter !== 'ALL' && rep.team_id !== teamFilter) return false;
      if (salesFilter !== 'ALL' && norm(rep.sales_name) !== norm(salesFilter)) return false;
      return true;
    })
    .map((rep) => {
      const repEmail = (rep.email || '').toLowerCase();
      const repLeads = filteredLeads.filter((l) =>
        belongsTo(rep, l.assigned_sales_email, l.assigned_sales_name)
      );
      const repInsps = filteredInspections.filter((i) => belongsTo(rep, i.sales_email, i.sales_name));
      const openCount = repLeads.filter(
        (l) => l.status !== 'تم البيع' && l.status !== 'غير مهتم'
      ).length;
      // Exact "عملاء جدد" for the period: one per lead-tab row, like the sheet's own table.
      const repClientCount =
        clientRows.length > 0
          ? clientRows.filter(
              (c) => belongsTo(rep, c.sales_email, c.sales_name) && matchesDate(c.date_key)
            ).length
          : repLeads.length;
      const recordRow: TeamPerformanceRepRow = {
        ...rep,
        // Ads / data are only tracked in the sheet dashboards, never invented from lead counts.
        ads: 0,
        data: 0,
        clients: repClientCount,
        visits: repInsps.length,
        hot_count: repLeads.filter((l) => l.is_hot).length,
        open_leads_count: openCount,
        data_source: 'records',
      };

      if (isDailyMode) return recordRow;

      // Use sheet numbers only for the month they belong to (a rep can have several months:
      // the Master Data Center "شهر N" tabs + his own Dashboard). No month on the row → current month.
      const periodOk = (sr: SheetRepAggregate) =>
        sr.sheet_month && sr.sheet_year ? sr.sheet_month === month && sr.sheet_year === year : isCurrentMonth;
      const sheetMatch =
        sheetRepRows.find((sr) => repEmail !== '' && sr.sales_email === repEmail && periodOk(sr)) ||
        sheetRepRows.find((sr) => !sr.sales_email && norm(sr.sales_name) === norm(rep.sales_name) && periodOk(sr));
      const sheetPeriodMatches = Boolean(sheetMatch);
      if (sheetMatch && sheetPeriodMatches) {
        return {
          ...rep,
          ads: sheetMatch.ads,
          data: sheetMatch.data,
          clients: sheetMatch.clients,
          visits: sheetMatch.visits,
          hot_count: sheetMatch.hot_count ?? recordRow.hot_count,
          open_leads_count: openCount,
          data_source: 'sheet',
        };
      }

      if (hasLiveSheetData) return recordRow;

      // Demo mode only (no sheet synced yet): scaled seed baseline
      const isDefaultDec = month === 12 && year === 2026;
      const factor = isDefaultDec ? 1 : month === 0 ? 3 : 0.7;
      return {
        ...rep,
        ads: Math.round(rep.ads * factor),
        data: Math.round(rep.data * factor),
        clients: Math.max(Math.round(rep.clients * factor), repLeads.length),
        visits: Math.max(Math.round(rep.visits * factor), repInsps.length),
        hot_count: Math.max(rep.hot_count, repLeads.filter((l) => l.is_hot).length),
        open_leads_count: Math.max(rep.open_leads_count, openCount),
        data_source: 'seed',
      };
    });

  return {
    rows,
    filteredInspections,
    filteredLeads,
    isDailyMode,
  };
}

// ---------------------------------------------------------------------------------------------
// Master Data Center: the monthly per-rep numbers (ads / data / clients / visits) live in its
// "شهر N" tabs — the same table the team sheets' "ربط" tab mirrors. Ads and data exist ONLY there.
// ---------------------------------------------------------------------------------------------
export const MASTER_DATA_CENTER_SHEET_ID = '1YNJNWZ-Z7yVsQFZskrSq82P2ilPODE_5qS1zjpcGQ0g';

/** How reps are written in the Master Data Center → their report sales_name in the CRM. */
const MDC_NAME_ALIASES: Record<string, string> = {
  'shimaa taha': 'Shimaa',
  'mohamed m': 'Mohamed Mahmoud',
  mahmoud: 'Mahmoud Tawfik',
  'm.ahmed': 'M.Ismail',
  'm.ayamn': 'M.Ayman',
};

const mdcNum = (v: unknown): number => {
  const n = Number(parseArabicDigits(String(v ?? '')).replace(/[^\d.]/g, ''));
  return Number.isFinite(n) ? n : 0;
};

export function parseMasterDataCenterMonths(
  wb: { tabs: Array<{ title: string; rows: string[][] }> },
  reportConfigs: SalesReportFixedConfig[]
): SheetRepAggregate[] {
  const cairo = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo', year: 'numeric', month: '2-digit' })
    .format(new Date())
    .split('-')
    .map(Number);
  const [curY, curM] = cairo;
  const out = new Map<string, SheetRepAggregate>();
  for (const tab of wb.tabs) {
    const mm = tab.title.trim().match(/^شهر\s*(\d{1,2})$/);
    if (!mm) continue;
    const month = Number(mm[1]);
    if (month < 1 || month > 12) continue;
    const year = month > curM ? curY - 1 : curY;
    const rows = tab.rows || [];
    const hi = rows.findIndex((r) => r.some((c) => /عدد الاعلانات|عدد الإعلانات/.test(String(c))));
    if (hi === -1) continue;
    const hdr = rows[hi].map((c) => norm(c));
    const col = (re: RegExp) => hdr.findIndex((h) => re.test(h));
    const cAds = col(/الاعلانات/);
    const cData = col(/الداتا/);
    const cClients = col(/عملاء/);
    const cVisits = col(/معاين/);
    if (cAds === -1) continue;
    for (const r of rows.slice(hi + 1)) {
      const raw = String(r[0] ?? '').trim();
      if (!raw || /الاجمالي|الإجمالي/.test(raw)) break;
      const target = MDC_NAME_ALIASES[norm(raw)] || raw;
      const cfg = reportConfigs.find((c) => norm(c.sales_name) === norm(target));
      if (!cfg) continue;
      const email = cfg.sales_email.toLowerCase();
      const key = `${email}|${year}-${month}`;
      const prev = out.get(key);
      // A rep can appear twice (e.g. "shimaa taha" and "Shimaa"): add the rows up.
      out.set(key, {
        sales_name: cfg.sales_name,
        team_id: cfg.team_id,
        sales_email: email,
        ads: (prev?.ads || 0) + mdcNum(r[cAds]),
        data: (prev?.data || 0) + (cData >= 0 ? mdcNum(r[cData]) : 0),
        clients: (prev?.clients || 0) + (cClients >= 0 ? mdcNum(r[cClients]) : 0),
        visits: (prev?.visits || 0) + (cVisits >= 0 ? mdcNum(r[cVisits]) : 0),
        sheet_month: month,
        sheet_year: year,
      });
    }
  }
  return [...out.values()];
}

export async function syncMasterDataCenterMonths(
  reportConfigs: SalesReportFixedConfig[]
): Promise<SheetRepAggregate[]> {
  const wb = await fetchPublicGoogleWorkbookFromServer(MASTER_DATA_CENTER_SHEET_ID);
  return parseMasterDataCenterMonths(wb, reportConfigs);
}
