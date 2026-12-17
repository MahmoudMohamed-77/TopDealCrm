import {
  DEFAULT_FARAH_SHEET_URL,
  resolveSalesTeamByName,
} from '../data/topdealDefaults';
import type {
  DemoUserProfile,
  LeadFeedbackEntry,
  LeadStatus,
  SalesReportFixedConfig,
  TeamId,
  TeamInspectionRecord,
  TeamPerformanceRepRow,
} from '../types';
import type { LeadWithDocId } from './firestoreData';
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
}

export interface DualTeamSyncResult {
  syncedAt: string;
  farahTitle: string | null;
  abdoTitle: string | null;
  leads: LeadWithDocId[];
  inspections: TeamInspectionRecord[];
  sheetRepRows: SheetRepAggregate[];
  warnings: string[];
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

function mapTabTitleToLeadDefaults(
  title: string,
  rowStatusText: string
): { status: LeadStatus; isHot: boolean; isInspectionTab: boolean } {
  const t = norm(title);
  const s = norm(rowStatusText);

  if (t.includes('معاين') || t.includes('visit') || t.includes('preview')) {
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

function matchUserForSalesName(
  salesName: string,
  teamUsers: DemoUserProfile[]
): DemoUserProfile | undefined {
  const n = norm(salesName);
  if (!n) return undefined;
  return teamUsers.find((u) => {
    const alias = norm(u.sales_alias);
    const disp = norm(u.display_name);
    if (alias && (n === alias || n.includes(alias) || alias.includes(n))) return true;
    if (disp && (n === disp || n.includes(disp) || disp.includes(n))) return true;
    return false;
  });
}

function parseDashboardTabMetrics(
  tab: LoadedSheetTab,
  defaultTeam: 'farah' | 'abdo'
): SheetRepAggregate[] {
  const rows = tab.rows || [];
  const results: SheetRepAggregate[] = [];
  let headerIdx = -1;

  for (let r = 0; r < Math.min(rows.length, 40); r++) {
    const hdr = (rows[r] || []).map(norm);
    if (
      hdr.some((c) => c.includes('سيلز') || c === 'sales') &&
      hdr.some((c) => c.includes('اعلان') || c.includes('ads') || c.includes('عملاء') || c.includes('معاين'))
    ) {
      headerIdx = r;
      break;
    }
  }
  if (headerIdx === -1) return results;

  const hdr = rows[headerIdx].map(norm);
  const salesCol = Math.max(findCol(hdr, [/^السيلز$/, /سيلز/, /sales/]), 0);
  const adsCol = findCol(hdr, [/اعلان/, /ads/]);
  const dataCol = findCol(hdr, [/داتا/, /data/]);
  const clientsCol = findCol(hdr, [/عملاء/, /client/]);
  const visitsCol = findCol(hdr, [/معاين/, /visit/, /preview/]);

  for (let r = headerIdx + 1; r < rows.length; r++) {
    const row = rows[r] || [];
    const name = String(row[salesCol] || '').trim();
    const nName = norm(name);
    if (!name || nName.includes('اجمالي') || nName.includes('total')) continue;

    const ads = adsCol !== -1 ? parseNum(tab.unformattedRows?.[r]?.[adsCol] ?? row[adsCol]) ?? 0 : 0;
    const data = dataCol !== -1 ? parseNum(tab.unformattedRows?.[r]?.[dataCol] ?? row[dataCol]) ?? 0 : 0;
    const clients = clientsCol !== -1 ? parseNum(tab.unformattedRows?.[r]?.[clientsCol] ?? row[clientsCol]) ?? 0 : 0;
    const visits = visitsCol !== -1 ? parseNum(tab.unformattedRows?.[r]?.[visitsCol] ?? row[visitsCol]) ?? 0 : 0;

    if (ads === 0 && data === 0 && clients === 0 && visits === 0) continue;

    const resolvedTeam = resolveSalesTeamByName(name);
    results.push({
      sales_name: name,
      team_id: resolvedTeam === 'independent' ? defaultTeam : resolvedTeam,
      ads,
      data,
      clients,
      visits,
    });
  }

  return results;
}

function parseLeadsAndInspectionsFromTab(params: {
  tab: LoadedSheetTab;
  sourceSheet: 'farah' | 'abdo';
  teamUsers: DemoUserProfile[];
  startId: number;
}): {
  leads: LeadWithDocId[];
  inspections: TeamInspectionRecord[];
} {
  const { tab, sourceSheet, teamUsers, startId } = params;
  const rows = tab.rows || [];
  const leads: LeadWithDocId[] = [];
  const inspections: TeamInspectionRecord[] = [];
  if (rows.length < 2) return { leads, inspections };

  // Find header row matching screenshot columns: السيلز / Date / العميل / رقم التواصل / الموقع / الحالة / نوع الطلب / البادجيت / شرح الطلب / FeedBack...
  let headerIdx = -1;
  for (let r = 0; r < Math.min(rows.length, 15); r++) {
    const hdr = (rows[r] || []).map(norm);
    const hasClient = hdr.some((c) => c.includes('عميل') || c.includes('client') || c.includes('name'));
    const hasPhoneOrSales = hdr.some(
      (c) => c.includes('سيلز') || c.includes('sales') || c.includes('رقم') || c.includes('تواصل') || c.includes('whatsapp')
    );
    if (hasClient && hasPhoneOrSales) {
      headerIdx = r;
      break;
    }
  }
  if (headerIdx === -1) return { leads, inspections };

  const hdr = rows[headerIdx].map(norm);
  const salesCol = findCol(hdr, [/^السيلز$/, /سيلز/, /sales/, /مسؤول/]);
  const dateCol = findCol(hdr, [/^date$/, /تاريخ/, /date/, /طابع/, /timestamp/]);
  const clientCol = findCol(hdr, [/^العميل$/, /عميل/, /client/, /اسم/]);
  const phoneCol = findCol(hdr, [/رقم التواصل/, /تواصل/, /phone/, /موبايل/, /هاتف/]);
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

  let seq = startId;
  for (let r = headerIdx + 1; r < rows.length; r++) {
    const row = rows[r] || [];
    if (row.every((c) => !String(c || '').trim())) continue;

    const clientName = clientCol !== -1 ? String(row[clientCol] || '').trim() : '';
    const rawPhone =
      (phoneCol !== -1 ? String(row[phoneCol] || '').trim() : '') ||
      (waCol !== -1 ? String(row[waCol] || '').trim() : '');
    if (!clientName && !rawPhone) continue;

    const salesNameRaw =
      salesCol !== -1 ? String(row[salesCol] || '').trim() : sourceSheet === 'farah' ? 'Farah Hammam' : 'Abdo Taha';
    const matchedUser = matchUserForSalesName(salesNameRaw, teamUsers);
    const resolvedTeam =
      matchedUser?.team_id ||
      (() => {
        const t = resolveSalesTeamByName(salesNameRaw);
        return t === 'independent' ? sourceSheet : t;
      })();

    const dateKey =
      dateCol !== -1
        ? parseCellToDateKey(row[dateCol], tab.unformattedRows?.[r]?.[dateCol], true)
        : '';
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
      matchedUser?.email ||
      (sourceSheet === 'farah' ? 'farah@topdeal.investments' : 'abdo@topdeal.investments');

    const leadId = seq++;
    leads.push({
      doc_id: `sheet_${sourceSheet}_${sanitizeKey(tab.title)}_${r}`,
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
      assigned_by_name: sourceSheet === 'farah' ? 'Farah Hammam' : 'Abdo Taha',
      lead_date: dateKey || undefined,
      source_sheet: sourceSheet,
    });

    if (isInspectionTab || status === 'معاينة') {
      inspections.push({
        id: `insp_${sourceSheet}_${r}_${leadId}`,
        date_key: dateKey || new Date().toISOString().slice(0, 10),
        sales_name: matchedUser?.sales_alias || salesNameRaw,
        team_id: resolvedTeam,
        client_name: clientName || `عميل ${leadId}`,
        client_phone: cleanPhone,
        district: location || 'مدينة الشروق',
        notes: combinedNotes || 'معاينة من شيت الفريق',
        status: finishingOrStatus || 'معاينة مسجلة',
        source: sourceSheet === 'farah' ? 'farah_sheet' : 'abdo_sheet',
      });
    }
  }

  return { leads, inspections };
}

function sanitizeKey(input: string): string {
  return norm(input).replace(/[^a-z0-9\u0600-\u06FF]/g, '_').slice(0, 30) || 'tab';
}

function extractWorkbookContent(
  wb: LoadedMasterWorkbook,
  sourceSheet: 'farah' | 'abdo',
  teamUsers: DemoUserProfile[],
  startId: number
) {
  let leads: LeadWithDocId[] = [];
  let inspections: TeamInspectionRecord[] = [];
  let sheetRepRows: SheetRepAggregate[] = [];
  let nextId = startId;

  for (const tab of wb.tabs) {
    const tNorm = norm(tab.title);
    if (tNorm === 'ربط' || tNorm.includes('link')) continue;
    if (tNorm === 'dashboard' || tNorm.includes('dashboard') || tNorm.includes('لوح')) {
      const dashRows = parseDashboardTabMetrics(tab, sourceSheet);
      sheetRepRows = [...sheetRepRows, ...dashRows];
      continue;
    }

    const parsed = parseLeadsAndInspectionsFromTab({
      tab,
      sourceSheet,
      teamUsers,
      startId: nextId,
    });
    nextId += parsed.leads.length;
    leads = [...leads, ...parsed.leads];
    inspections = [...inspections, ...parsed.inspections];
  }

  // Deduplicate leads within same sheet by phone + client name keeping richer status
  const seen = new Map<string, LeadWithDocId>();
  for (const l of leads) {
    const key = `${l.client_phone || ''}_${norm(l.client_name)}`;
    const prev = seen.get(key);
    if (!prev || (l.is_hot && !prev.is_hot) || l.status === 'تم البيع' || l.status === 'معاينة') {
      seen.set(key, l);
    }
  }

  return {
    leads: Array.from(seen.values()),
    inspections,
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
    return fetchMasterWorkbookFromGoogleSheets(spreadsheetId, accessToken);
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
  sheetRepRows: SheetRepAggregate[];
} {
  let allLeads: LeadWithDocId[] = [];
  let allInspections: TeamInspectionRecord[] = [];
  let allSheetReps: SheetRepAggregate[] = [];
  let seq = 2000;

  if (params.farah && params.farah.tabs.length > 0) {
    const resF = extractWorkbookContent(params.farah, 'farah', params.teamUsers, seq);
    seq = resF.nextId;
    allLeads = [...allLeads, ...resF.leads];
    allInspections = [...allInspections, ...resF.inspections];
    allSheetReps = [...allSheetReps, ...resF.sheetRepRows];
  }

  if (params.abdo && params.abdo.tabs.length > 0) {
    const resA = extractWorkbookContent(params.abdo, 'abdo', params.teamUsers, seq);
    seq = resA.nextId;
    allLeads = [...allLeads, ...resA.leads];
    allInspections = [...allInspections, ...resA.inspections];
    allSheetReps = [...allSheetReps, ...resA.sheetRepRows];
  }

  for (const repSnap of params.salesReps || []) {
    if (!repSnap.tabs || repSnap.tabs.length === 0) continue;
    const teamFallback: 'farah' | 'abdo' =
      resolveSalesTeamByName(repSnap.salesName || '') === 'farah' ? 'farah' : 'abdo';
    const resR = extractWorkbookContent(repSnap, teamFallback, params.teamUsers, seq);
    seq = resR.nextId;
    allLeads = [...allLeads, ...resR.leads];
    allInspections = [...allInspections, ...resR.inspections];
    allSheetReps = [...allSheetReps, ...resR.sheetRepRows];
  }

  return {
    leads: allLeads,
    inspections: allInspections,
    sheetRepRows: allSheetReps,
  };
}

export function parseWebhookEventsToLeadsAndInspections(
  events: WebhookSheetEvent[],
  teamUsers: DemoUserProfile[]
): { leads: LeadWithDocId[]; inspections: TeamInspectionRecord[] } {
  const leads: LeadWithDocId[] = [];
  const inspections: TeamInspectionRecord[] = [];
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
  }

  return { leads, inspections };
}

export async function syncDualTeamSheets(params: {
  farahSheetUrl?: string;
  abdoSheetUrl?: string;
  accessToken?: string | null;
  teamUsers: DemoUserProfile[];
}): Promise<DualTeamSyncResult> {
  const farahUrl = (params.farahSheetUrl || DEFAULT_FARAH_SHEET_URL).trim();
  const abdoUrl = (params.abdoSheetUrl || '').trim();
  const farahId = extractSpreadsheetId(farahUrl);
  const abdoId = extractSpreadsheetId(abdoUrl);

  const warnings: string[] = [];
  let allLeads: LeadWithDocId[] = [];
  let allInspections: TeamInspectionRecord[] = [];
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

  let seq = 100;
  if (farahRes.ok) {
    farahTitle = farahRes.wb.spreadsheetTitle;
    const resF = extractWorkbookContent(farahRes.wb, 'farah', params.teamUsers, seq);
    seq = resF.nextId;
    allLeads = [...allLeads, ...resF.leads];
    allInspections = [...allInspections, ...resF.inspections];
    allSheetReps = [...allSheetReps, ...resF.sheetRepRows];
  } else {
    warnings.push(
      `شيت فرح (Farah_lead_report): ${farahRes.err instanceof Error ? farahRes.err.message : 'تعذر القراءة'}`
    );
  }

  if (abdoRes.ok) {
    abdoTitle = abdoRes.wb.spreadsheetTitle;
    const resA = extractWorkbookContent(abdoRes.wb, 'abdo', params.teamUsers, seq);
    allLeads = [...allLeads, ...resA.leads];
    allInspections = [...allInspections, ...resA.inspections];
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
    sheetRepRows: allSheetReps,
    warnings,
  };
}

export interface MultiSalesSheetsSyncResult {
  syncedAt: string;
  syncedSheetCount: number;
  totalConfiguredSheets: number;
  leads: LeadWithDocId[];
  inspections: TeamInspectionRecord[];
  sheetRepRows: SheetRepAggregate[];
  warnings: string[];
}

export async function syncAllSalesReportSheets(params: {
  reportConfigs: SalesReportFixedConfig[];
  accessToken?: string | null;
  teamUsers: DemoUserProfile[];
}): Promise<MultiSalesSheetsSyncResult> {
  // Deduplicate spreadsheets by ID so we never fetch the same URL twice
  const uniqueById = new Map<
    string,
    { spreadsheetId: string; url: string; cfg: SalesReportFixedConfig }
  >();
  for (const cfg of params.reportConfigs) {
    const url = (cfg.report_sheet_url || '').trim();
    const id = extractSpreadsheetId(url);
    if (!id || uniqueById.has(id)) continue;
    uniqueById.set(id, { spreadsheetId: id, url, cfg });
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
  let sheetRepRows: SheetRepAggregate[] = [];
  const warnings: string[] = [];
  let syncedSheetCount = 0;
  let seq = 1000;

  for (let i = 0; i < results.length; i++) {
    const res = results[i];
    const t = targets[i];
    if (res.status === 'fulfilled') {
      syncedSheetCount += 1;
      const sourceTeam: 'farah' | 'abdo' =
        t.cfg.team_id === 'farah' ? 'farah' : 'abdo';
      const parsed = extractWorkbookContent(
        res.value.wb,
        sourceTeam,
        params.teamUsers,
        seq
      );
      seq = parsed.nextId;
      leads = [...leads, ...parsed.leads];
      inspections = [...inspections, ...parsed.inspections];
      sheetRepRows = [...sheetRepRows, ...parsed.sheetRepRows];
    } else {
      const msg =
        res.reason instanceof Error ? res.reason.message : 'تعذر القراءة';
      warnings.push(`${t.cfg.sales_name}: ${msg}`);
    }
  }

  // Deduplicate aggregated leads across all sheets by phone + normalized name
  const seen = new Map<string, LeadWithDocId>();
  for (const l of leads) {
    const key = `${l.client_phone || ''}_${norm(l.client_name)}`;
    const prev = seen.get(key);
    if (!prev || (l.is_hot && !prev.is_hot) || l.status === 'تم البيع' || l.status === 'معاينة') {
      seen.set(key, l);
    }
  }

  return {
    syncedAt: new Date().toISOString(),
    syncedSheetCount,
    totalConfiguredSheets: targets.length,
    leads: Array.from(seen.values()),
    inspections,
    sheetRepRows,
    warnings,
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
}): { leads: LeadWithDocId[]; inspections: TeamInspectionRecord[] } {
  const lines = params.csvText
    .split(/\r?\n/)
    .map((l) => l.trimEnd())
    .filter((l) => l.trim().length > 0);
  if (lines.length < 2) return { leads: [], inspections: [] };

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

  const filteredLeads = leads.filter((l) => {
    if (teamFilter !== 'ALL' && (l.team_id || 'independent') !== teamFilter) return false;
    if (
      salesFilter !== 'ALL' &&
      norm(l.assigned_sales_name) !== norm(salesFilter) &&
      !norm(l.assigned_sales_name).includes(norm(salesFilter))
    ) {
      return false;
    }
    return matchesDate(l.lead_date || l.created_at);
  });

  const filteredInspections = inspections.filter((insp) => {
    if (teamFilter !== 'ALL' && insp.team_id !== teamFilter) return false;
    if (
      salesFilter !== 'ALL' &&
      norm(insp.sales_name) !== norm(salesFilter) &&
      !norm(insp.sales_name).includes(norm(salesFilter))
    ) {
      return false;
    }
    return matchesDate(insp.date_key);
  });

  // Build rep rows dynamically: in daily mode compute exact day numbers from leads + inspections!
  const sheetBySales = new Map<string, SheetRepAggregate>();
  for (const sr of sheetRepRows) {
    const key = norm(sr.sales_name);
    const prev = sheetBySales.get(key);
    if (!prev) sheetBySales.set(key, { ...sr });
    else {
      prev.ads += sr.ads;
      prev.data += sr.data;
      prev.clients += sr.clients;
      prev.visits += sr.visits;
    }
  }

  const rows: TeamPerformanceRepRow[] = repBaseline
    .filter((rep) => {
      if (teamFilter !== 'ALL' && rep.team_id !== teamFilter) return false;
      if (salesFilter !== 'ALL' && norm(rep.sales_name) !== norm(salesFilter)) return false;
      return true;
    })
    .map((rep) => {
      const rNorm = norm(rep.sales_name);
      const repLeads = filteredLeads.filter(
        (l) => norm(l.assigned_sales_name).includes(rNorm) || rNorm.includes(norm(l.assigned_sales_name))
      );
      const repInsps = filteredInspections.filter(
        (i) => norm(i.sales_name).includes(rNorm) || rNorm.includes(norm(i.sales_name))
      );

      if (isDailyMode) {
        return {
          ...rep,
          ads: repLeads.length > 0 ? Math.max(repLeads.length * 2, Math.round(rep.ads / 15)) : 0,
          data: repLeads.length > 0 ? Math.max(1, Math.round(repLeads.length / 2)) : 0,
          clients: repLeads.length,
          visits: repInsps.length,
          hot_count: repLeads.filter((l) => l.is_hot).length,
          open_leads_count: repLeads.filter((l) => l.status !== 'تم البيع' && l.status !== 'غير مهتم').length,
        };
      }

      const sheetMatch = sheetBySales.get(rNorm);
      if (sheetMatch) {
        return {
          ...rep,
          ads: sheetMatch.ads || rep.ads,
          data: sheetMatch.data || rep.data,
          clients: Math.max(sheetMatch.clients, repLeads.length),
          visits: Math.max(sheetMatch.visits, repInsps.length),
          hot_count: Math.max(rep.hot_count, repLeads.filter((l) => l.is_hot).length),
          open_leads_count: Math.max(
            rep.open_leads_count,
            repLeads.filter((l) => l.status !== 'تم البيع' && l.status !== 'غير مهتم').length
          ),
        };
      }

      // Scale baseline slightly for other months if no sheet snapshot exists
      const isDefaultDec = month === 12 && year === 2026;
      const factor = isDefaultDec ? 1 : month === 0 ? 3 : 0.7;
      return {
        ...rep,
        ads: Math.round(rep.ads * factor),
        data: Math.round(rep.data * factor),
        clients: Math.max(Math.round(rep.clients * factor), repLeads.length),
        visits: Math.max(Math.round(rep.visits * factor), repInsps.length),
        hot_count: Math.max(rep.hot_count, repLeads.filter((l) => l.is_hot).length),
        open_leads_count: Math.max(
          rep.open_leads_count,
          repLeads.filter((l) => l.status !== 'تم البيع' && l.status !== 'غير مهتم').length
        ),
      };
    });

  return {
    rows,
    filteredInspections,
    filteredLeads,
    isDailyMode,
  };
}
