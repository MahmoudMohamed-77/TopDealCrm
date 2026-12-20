/**
 * Writes entries made in the CRM back into the rep's own report Google Sheet
 * (the sheet stays the company database / backup), then the 60s sync reads them back.
 */
import {
  canLoginEmailWriteRepSheet,
  REP_REPORT_SHEETS,
} from '../src/data/repReportSheets.ts';
import {
  appendRowByHeaders,
  listTabTitles,
  normHeader,
  readTabValues,
  SheetsAccessError,
} from './googleServiceAccount.ts';
import { AuthError, verifyFirebaseIdToken } from './firebaseTokenVerify.ts';

export type RepSheetEntryKind = 'inspection' | 'lead';

export interface RepSheetAppendBody {
  rep_key?: string;
  kind?: RepSheetEntryKind;
  data?: Record<string, unknown>;
}

const TAB_MATCHERS: Record<RepSheetEntryKind, (t: string) => boolean> = {
  inspection: (t) => t.includes('معاين') && !t.includes('ترتيب'),
  lead: (t) => t === 'main report',
};

// Fallback when a sheet has no "Main Report" (older team-style sheets)
const LEAD_FALLBACK = (t: string) => t === 'interested' || (t.includes('interest') && !t.includes('not'));

const str = (v: unknown) => String(v ?? '').trim();
const DATE_KEY = 'التاريخ|طابع زمني|timestamp|date';

/** Phones are stored like the reps type them: 10 digits without the leading 0 / +20 (the sheet adds "+20"). */
function sheetPhone(v: unknown): string {
  const raw = str(v);
  let d = raw.replace(/\D/g, '');
  if (d.startsWith('0020')) d = d.slice(4);
  else if (d.length === 12 && d.startsWith('20')) d = d.slice(2);
  if (d.length === 11 && d.startsWith('0')) d = d.slice(1);
  return d.length === 10 ? d : raw;
}

function toSheetDate(dateKey: string): string {
  const m = dateKey.match(/^(\d{4})-(\d{2})-(\d{2})/);
  return m ? `${m[1]}/${m[2]}/${m[3]}` : dateKey;
}

/** The rep's name exactly as it is already written in the sheet (so its formulas count it). */
function mostCommonSalesName(values: string[][]): string {
  const headerIdx = values.findIndex((r) => r.filter((c) => c.trim()).length >= 3);
  if (headerIdx === -1) return '';
  const col = values[headerIdx]
    .map(normHeader)
    .findIndex((h) => h.includes('سيلز') || h === 'sales' || h === 'sales name');
  if (col === -1) return '';
  const counts = new Map<string, number>();
  for (const row of values.slice(headerIdx + 1)) {
    const name = str(row[col]);
    if (name && !name.startsWith('#')) counts.set(name, (counts.get(name) || 0) + 1);
  }
  return [...counts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] || '';
}

export async function appendRepSheetEntry(
  authorization: string,
  body: RepSheetAppendBody
): Promise<{ status: number; json: Record<string, unknown> }> {
  try {
    const user = await verifyFirebaseIdToken(authorization);
    const rep = REP_REPORT_SHEETS.find((r) => r.rep_key === body.rep_key);
    if (!rep) return { status: 404, json: { error: 'السيلز غير معروف.' } };
    if (!canLoginEmailWriteRepSheet(user.email, rep)) {
      return { status: 403, json: { error: 'ليس لديك صلاحية الكتابة في ريبورت هذا السيلز.' } };
    }
    const kind = body.kind === 'lead' ? 'lead' : 'inspection';
    const d = body.data || {};

    const tabs = await listTabTitles(rep.report_sheet_id);
    const tabTitle = pickRepSheetTab(kind, tabs);
    if (!tabTitle) {
      return {
        status: 422,
        json: { error: `لا يوجد تبويب ${kind === 'lead' ? 'Main Report' : 'معاينات'} في ريبورت ${rep.sales_name}.` },
      };
    }
    const values = await readTabValues(rep.report_sheet_id, tabTitle);
    const fields = buildRepSheetFields(kind, d, values, rep.sales_name);
    const res = await appendRowByHeaders({ spreadsheetId: rep.report_sheet_id, tabTitle, fields, dateKey: DATE_KEY });
    return { status: 200, json: { ok: true, tab: tabTitle, ...res } };
  } catch (err) {
    if (err instanceof AuthError) return { status: 401, json: { error: err.message } };
    if (err instanceof SheetsAccessError) return { status: err.status, json: { error: err.message } };
    return { status: 500, json: { error: err instanceof Error ? err.message : 'تعذر الكتابة في الشيت.' } };
  }
}

export function pickRepSheetTab(kind: RepSheetEntryKind, tabs: string[]): string | undefined {
  return (
    tabs.find((t) => TAB_MATCHERS[kind](normHeader(t))) ||
    (kind === 'lead' ? tabs.find((t) => LEAD_FALLBACK(normHeader(t))) : undefined)
  );
}

/** The row to append (alias-keyed), using the rep's name exactly as the sheet already writes it. */
export function buildRepSheetFields(
  kind: RepSheetEntryKind,
  d: Record<string, unknown>,
  values: string[][],
  fallbackSalesName: string
): Record<string, string> {
    const salesName = mostCommonSalesName(values) || str(d.sales_name) || fallbackSalesName;
    const date = toSheetDate(str(d.date_key));

    const fields: Record<string, string> =
      kind === 'inspection'
        ? {
            // Arabic team-style headers + the rep reports' English ones (incl. "CLINT" typos)
            'اسم السيلز|السيلز|sales name': salesName,
            [DATE_KEY]: date,
            'رقم العميل|رقم التواصل|clint number|client number|phone': sheetPhone(d.client_phone),
            'اسم العميل|العميل|الاسم|clint name|client name': str(d.client_name),
            'كود الشقه|الكود|code|unit': str(d.unit_code),
            'المواصلات|رايح مع مين|رايح ازاي|transportions|transportation|transport': str(d.transport_mode),
            'دفع كام|دفعت كام|المبلغ|payment': str(d.paid_amount_egp),
            'feedback|ملاحظات|note': str(d.notes),
          }
        : {
            'اسم السيلز|السيلز|sales name': salesName,
            [DATE_KEY]: date,
            'الاسم|الاسم :|اسم العميل|العميل': str(d.client_name),
            'رقم التواصل|رقمالتواصل|رقم العميل|الرقم|phone': sheetPhone(d.client_phone),
            'الموقع|الموقع:|المنطقه': str(d.district),
            // Country code column is shown as text "+20" in the reports
            'كود الدوله': "'+20",
            'الحاله|التشطيب': str(d.finishing),
            'نوع الطلب|نوع الوحده': str(d.request_type),
            'البادجيت|الميزانيه|budget': str(d.budget_egp),
            'شرح الطلب|تفاصيل': str(d.notes),
            'دور معين|الدور': str(d.floor),
            'feedback': str(d.feedback),
          };
    // Some inspection tabs have no client-name column: keep the name in the notes instead.
    if (kind === 'inspection' && str(d.client_name)) {
      const hi = values.findIndex((r) => r.filter((c) => c.trim()).length >= 3);
      const hdr = (values[hi] || []).map(normHeader);
      const hasName = hdr.some((h) => /اسم العميل|clint name|client name|^الاسم$|^العميل$/.test(h));
      if (!hasName) {
        const k = 'feedback|ملاحظات|note';
        fields[k] = [`العميل: ${str(d.client_name)}`, fields[k]].filter(Boolean).join(' — ');
        delete fields['اسم العميل|العميل|الاسم|clint name|client name'];
      }
    }
    for (const k of Object.keys(fields)) if (!fields[k]) delete fields[k];
    return fields;
}
