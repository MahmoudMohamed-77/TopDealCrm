/**
 * WhatsApp "bot 1 — add data": a rep sends the unit template from the CRM (🏡 … 🆔 Code: …) to the
 * bot number; this module reads it, finds the rep who owns the code's range (mother sheet → Index),
 * and writes ONE row into that rep's "Data" sheet → «Landing Page» (the form-responses tab).
 *
 * Why Landing Page: every category tab of the rep sheet, and the mother sheet after it, are QUERY /
 * IMPORTRANGE formulas over it — writing anywhere else breaks them. The columns to fill are read from
 * the category tab's own QUERY formulas ("SELECT DO WHERE DM IS NOT NULL" → value goes to Landing DO),
 * so the row shows up in the right tab exactly as a form answer would.
 *
 * Transport-agnostic: the Baileys connection (server/whatsappBaileys.ts) calls handleDataBotMessage.
 */
import { SALES_CONTACTS, type SalesContact } from '../src/data/salesContacts.js';
import {
  appendRowCells,
  columnLetterToIndex,
  listTabTitles,
  normHeader,
  readTabFormulas,
  readTabValues,
  SheetsAccessError,
} from './googleServiceAccount.js';

const LANDING_TAB = 'Landing Page';
const CACHE_MS = 10 * 60_000;

/* ------------------------------------------------------------------ parsing */

export interface ParsedUnitMessage {
  code: string;
  unitType: string;
  district: string;
  locationCategory: string;
  finishing: string;
  orientation: string;
  area: string;
  rooms: string;
  baths: string;
  floor: string;
  price: string;
  salesName: string;
  ownerName: string;
  ownerPhone: string;
  notes: string;
  photos: string;
  water: string;
  electricity: string;
  gas: string;
  elevator: string;
  garage: string;
  poa: string;
}

const toLatinDigits = (s: string) =>
  s.replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d))).replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)));

/** A message is a unit template when it carries a TopDeal code line. */
export function isUnitTemplateMessage(text: string): boolean {
  return /(?:🆔|\bcode\b|كود)\s*[:：]?\s*[A-Za-z]{0,3}\d{6,7}\b/i.test(toLatinDigits(text || ''));
}

function parsePrice(raw: string): string {
  const s = toLatinDigits(raw).replace(/egp|جنيه|ج\.م|ج م/gi, '').trim();
  const m = s.match(/([\d.,]+)\s*(m|مليون|k|الف|ألف)?/i);
  if (!m) return '';
  const n = Number(m[1].replace(/,/g, ''));
  if (!Number.isFinite(n) || n <= 0) return '';
  const unit = (m[2] || '').toLowerCase();
  const v = unit === 'm' || unit === 'مليون' ? n * 1_000_000 : unit === 'k' || unit === 'الف' || unit === 'ألف' ? n * 1000 : n;
  return String(Math.round(v));
}

const yesNo = (v: string | undefined) => {
  const s = (v || '').trim();
  if (!s) return '';
  if (/^(نعم|اه|آه|ايوه|yes|y|✅|موجود|يوجد)/i.test(s)) return 'نعم';
  if (/^(لا|no|n|❌|مفيش|لايوجد|لا يوجد)/i.test(s)) return 'لا';
  return s;
};

/** Phone as stored in the sheets: Egyptian mobile without the leading 0 / +20 (e.g. 1012345678). */
function sheetPhone(raw: string): string {
  let d = toLatinDigits(raw).replace(/\D/g, '');
  if (d.startsWith('0020')) d = d.slice(4);
  else if (d.startsWith('20') && d.length === 12) d = d.slice(2);
  if (d.startsWith('0') && d.length === 11) d = d.slice(1);
  return d;
}

export function parseUnitTemplate(text: string): ParsedUnitMessage | null {
  const t = toLatinDigits(String(text || '')).replace(/\r/g, '');
  const codeM = t.match(/(?:🆔|\bcode\b|كود)\s*[:：]?\s*([A-Za-z]{0,3}\d{6,7})\b/i);
  if (!codeM) return null;
  const lines = t.split('\n').map((l) => l.trim());
  const line = (re: RegExp) => lines.find((l) => re.test(l)) || '';
  // Unfilled template slots ("؟", "—", "[…]") count as empty.
  const after = (re: RegExp) => {
    const v = (t.match(re)?.[1] || '').trim();
    return /^(؟|\?|—|-|\[.*\])?$/.test(v) ? '' : v;
  };

  // 🏡 شقة سكنية للبيع | الحي الأول
  const head = line(/^🏡/).replace(/^🏡\s*/, '');
  const [headType, headDistrict] = head.split('|').map((x) => (x || '').trim());
  // 🔹 كمبوند • متشطب • أمامي • المساحة: 175م²
  const spec = line(/^🔹/).replace(/^🔹\s*/, '').split('•').map((x) => x.trim());
  // 🛏️ 3 غرف • 2 حمام • الدور الثاني
  const roomsLine = line(/^🛏/).replace(/^🛏️?\s*/, '').split('•').map((x) => x.trim());

  const photosM = t.match(/📸[^\n]*\n\s*(https?:\/\/\S+)/) || t.match(/(https?:\/\/drive\.google\.com\/\S+)/);
  const util = (re: RegExp) => yesNo(after(re));

  return {
    code: codeM[1].toUpperCase(),
    unitType: (headType || '').replace(/\s*للبيع\s*$/, '').trim(),
    district: headDistrict || after(/(?:المكان|المنطقة|الحي)[ \t]*[:：][ \t]*([^\n•|]+)/),
    locationCategory: spec[0] || '',
    finishing: spec[1] || '',
    orientation: spec[2] || '',
    area: (after(/المساحة[ \t]*[:：]?[ \t]*([\d.,]+)/) || '').replace(/,/g, ''),
    rooms: (roomsLine[0] || '').match(/\d+/)?.[0] || after(/(\d+)[ \t]*غرف/),
    baths: (roomsLine[1] || '').match(/\d+/)?.[0] || after(/(\d+)[ \t]*حمام/),
    floor: (roomsLine[2] || after(/الدور[ \t]*[:：][ \t]*([^\n•]+)/)).trim(),
    price: parsePrice(after(/(?:price|السعر)[ \t]*[:：]?[ \t]*([^\n|]+)/i)),
    salesName: after(/sales[ \t]*[:：][ \t]*([^\n(]+)/i),
    ownerName: after(/(?<!رقم[ \t]*)(?:اسم[ \t]+)?المالك[ \t]*[:：][ \t]*([^\n]*)/),
    ownerPhone: sheetPhone(after(/(?:رقم[ \t]+المالك|رقم[ \t]+التواصل|موبايل[ \t]+المالك)[ \t]*[:：][ \t]*([^\n]*)/)),
    notes: after(/📝[ \t]*(?:التفاصيل|ملحوظات|ملاحظات)?[ \t]*[:：]?[ \t]*([^\n]*)/),
    photos: photosM ? photosM[1] : '',
    water: util(/مياه[ \t]*[:：][ \t]*([^\s•]*)/),
    electricity: util(/كهرباء[ \t]*[:：][ \t]*([^\s•]*)/),
    gas: util(/غاز[ \t]*[:：][ \t]*([^\s•]*)/),
    elevator: util(/(?:اسانسير|أسانسير|مصعد)[ \t]*[:：][ \t]*([^\s•]*)/),
    garage: util(/جراج[ \t]*[:：][ \t]*([^\s•]*)/),
    poa: util(/توكيل[ \t]*[:：][ \t]*([^\s•]*)/),
  };
}

/* ------------------------------------------------------------------ routing (mother → Index) */

interface RouteRow {
  name: string;
  from: number;
  to: number;
  sheetId: string;
}
interface IndexPlan {
  routes: RouteRow[];
  /** "FA1" (code letters + first digit) → category tab title */
  tabByPrefix: Map<string, string>;
}
let indexCache: { at: number; plan: IndexPlan } | null = null;

const motherId = () => (process.env.MASTER_MOTHER_SHEET_ID || '').trim();
const tabKey = (title: string) => normHeader(String(title || '').replace(/\s+/g, ' ').trim());

function prefixKeyOf(code: string): string | null {
  const m = String(code || '').trim().toUpperCase().match(/^([A-Z]*)(\d{6,7})$/);
  return m ? `${m[1]}${m[2][0]}` : null;
}
export function codeSequence(code: string): number | null {
  const m = String(code || '').match(/(\d{6,7})$/);
  if (!m) return null;
  const raw = Number(m[1]);
  return raw >= 100000 ? raw % 100000 : raw;
}

async function loadIndexPlan(): Promise<IndexPlan> {
  if (indexCache && Date.now() - indexCache.at < CACHE_MS) return indexCache.plan;
  const id = motherId();
  if (!id) throw new SheetsAccessError(503, 'MASTER_MOTHER_SHEET_ID غير مضبوط على السيرفر.');
  const values = await readTabValues(id, 'Index');
  const formulas = await readTabFormulas(id, 'Index', 'M1:M40');

  // Columns I..M: route name | to | from | sales name | connection test (=IMPORTRANGE("<data sheet>", …))
  const routes: RouteRow[] = [];
  values.forEach((r, i) => {
    if (i === 0) return;
    const to = Number(r[9]);
    const from = Number(r[10]);
    const sheetId = String(formulas[i]?.[0] || '').match(/IMPORTRANGE\(\s*"([^"]+)"/i)?.[1] || '';
    const name = String(r[11] || r[8] || '').trim();
    if (Number.isFinite(from) && Number.isFinite(to) && from > 0 && sheetId) routes.push({ name, from, to, sheetId });
  });

  // Columns D..G: a row of category tab titles, then a row of their base codes (FA100000 …).
  const tabByPrefix = new Map<string, string>();
  for (let i = 0; i < values.length - 1; i++) {
    for (let c = 3; c <= 6; c++) {
      const title = String(values[i]?.[c] || '').trim();
      const base = String(values[i + 1]?.[c] || '').trim();
      const key = prefixKeyOf(base);
      if (title && key && !prefixKeyOf(title)) tabByPrefix.set(key, title);
    }
  }
  const plan = { routes, tabByPrefix };
  indexCache = { at: Date.now(), plan };
  return plan;
}

/* ------------------------------------------------------------------ rep sheet plan (tab → Landing columns) */

type FieldKey = keyof ParsedUnitMessage | 'timestamp' | 'status' | 'subtype';
interface TabPlan {
  tabTitle: string;
  /** Landing Page column index for each field */
  columns: Map<FieldKey, number>;
  /** columns the tab's QUERY needs non-empty ("WHERE DM IS NOT NULL") */
  requiredCols: number[];
}
const tabPlanCache = new Map<string, { at: number; plan: TabPlan }>();

const HEADER_FIELDS: Array<[RegExp, FieldKey]> = [
  [/^codes?\b|^code:?$/, 'code'],
  [/تاريخ التسجيل|timestamp/, 'timestamp'],
  [/عداد مياه|خط مياه/, 'water'],
  [/عداد كهرباء|خط كهرباء/, 'electricity'],
  [/عداد غاز|خط غاز/, 'gas'],
  [/اسانسير/, 'elevator'],
  [/جراج/, 'garage'],
  [/الادوار|الدور/, 'floor'],
  [/غرف/, 'rooms'],
  [/حمام/, 'baths'],
  [/المساحه/, 'area'],
  [/السعر/, 'price'],
  [/توكيل/, 'poa'],
  [/اسم المالك/, 'ownerName'],
  [/رقم (ال)?تواصل/, 'ownerPhone'],
  [/ملحوظات|ملاحظات/, 'notes'],
  [/الصور|صور/, 'photos'],
  [/الحاله/, 'status'],
  [/نوع الفيلا|نوع الارض/, 'subtype'],
  [/مكان|العنوان|اسم الكمبوند|اسم الاسكان/, 'district'],
];

export async function loadTabPlan(sheetId: string, categoryTab: string): Promise<TabPlan> {
  const cacheKey = `${sheetId}::${tabKey(categoryTab)}`;
  const hit = tabPlanCache.get(cacheKey);
  if (hit && Date.now() - hit.at < CACHE_MS) return hit.plan;

  const tabs = await listTabTitles(sheetId);
  const tabTitle = tabs.find((t) => tabKey(t) === tabKey(categoryTab));
  if (!tabTitle) throw new SheetsAccessError(422, `مفيش تبويب «${categoryTab.trim()}» في شيت الداتا.`);
  if (!tabs.includes(LANDING_TAB)) throw new SheetsAccessError(422, `مفيش تبويب «${LANDING_TAB}» في شيت الداتا.`);

  // Row 1 = headers (plain text), row 2 = the QUERY formulas over Landing Page.
  const grid = await readTabFormulas(sheetId, tabTitle, 'A1:AZ2');
  const headers = grid[0] || [];
  const formulas = grid[1] || [];
  const columns = new Map<FieldKey, number>();
  const required = new Set<number>();
  headers.forEach((h, ci) => {
    const f = String(formulas[ci] || '');
    if (!/landing page/i.test(f)) return; // ARRAYFORMULA sales name, alert IF(…), manual columns
    const sel = f.match(/SELECT\s+([A-Z]{1,3})\b/i)?.[1];
    const where = f.match(/WHERE\s+([A-Z]{1,3})\s+IS\s+NOT\s+NULL/i)?.[1];
    if (!sel) return;
    if (where) required.add(columnLetterToIndex(where));
    const nh = normHeader(String(h || '').replace(/\s+/g, ' ').trim()).replace(/^:\s*/, '');
    const field = HEADER_FIELDS.find(([re]) => re.test(nh))?.[1];
    if (field && !columns.has(field)) columns.set(field, columnLetterToIndex(sel));
  });
  if (!columns.has('code')) throw new SheetsAccessError(422, `مقدرتش أقرأ معادلات تبويب «${tabTitle.trim()}».`);
  const plan: TabPlan = { tabTitle, columns, requiredCols: [...required] };
  tabPlanCache.set(cacheKey, { at: Date.now(), plan });
  return plan;
}

/* ------------------------------------------------------------------ who may send */

const normName = (v: string) =>
  String(v || '')
    .trim()
    .toLowerCase()
    .replace(/[أإآ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/^م\.?\s*/, '')
    .replace(/\s+/g, ' ');

export function contactForPhone(phone: string): SalesContact | undefined {
  const d = String(phone || '').replace(/\D/g, '');
  if (!d) return undefined;
  return SALES_CONTACTS.find((c) => c.phone === d || d.endsWith(c.phone.slice(2)));
}

const adminPhones = () =>
  (process.env.WHATSAPP_BOT_ADMIN_PHONES || '')
    .split(',')
    .map((x) => x.replace(/\D/g, ''))
    .filter(Boolean);

function contactMatchesRoute(contact: SalesContact, route: RouteRow, seq: number): boolean {
  if (contact.range_start > 0 && seq >= contact.range_start && seq <= contact.range_end) return true;
  const rn = normName(route.name);
  return [contact.name, ...(contact.aliases || [])].some((a) => normName(a) === rn);
}

/* ------------------------------------------------------------------ main entry */

export interface DataBotResult {
  ok: boolean;
  reply: string;
}

/** Egypt local time as a Sheets serial date number (the Timestamp column is a date-time). */
function cairoSerialNow(): number {
  const now = new Date();
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Africa/Cairo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(now);
  const p = (t: string) => Number(parts.find((x) => x.type === t)?.value);
  const localMs = Date.UTC(p('year'), p('month') - 1, p('day'), p('hour'), p('minute'), p('second'));
  return localMs / 86_400_000 + 25_569;
}

export async function handleDataBotMessage(input: {
  text: string;
  senderPhone: string;
  dryRun?: boolean;
}): Promise<DataBotResult | null> {
  if (!isUnitTemplateMessage(input.text)) return null;
  const parsed = parseUnitTemplate(input.text);
  if (!parsed) return null;

  const contact = contactForPhone(input.senderPhone);
  const isAdmin = adminPhones().some((a) => input.senderPhone.replace(/\D/g, '').endsWith(a.slice(-10)));
  if (!contact && !isAdmin) {
    return { ok: false, reply: '⛔ رقمك مش مسجل كسيلز في توب ديل، فمقدرش أسجل الوحدة. كلم الإدارة تضيف رقمك.' };
  }

  const seq = codeSequence(parsed.code);
  const prefix = prefixKeyOf(parsed.code);
  if (seq === null || !prefix) return { ok: false, reply: `⚠️ الكود ${parsed.code} مش مفهوم.` };

  try {
    const index = await loadIndexPlan();
    const route = index.routes.find((r) => seq >= r.from && seq <= r.to);
    if (!route || /spare|available|cold/i.test(route.name)) {
      return { ok: false, reply: `⚠️ التسلسل ${seq} من الكود ${parsed.code} مش في رينج أي سيلز في الـ Index.` };
    }
    if (!isAdmin && contact && !contactMatchesRoute(contact, route, seq)) {
      return {
        ok: false,
        reply: `⛔ الكود ${parsed.code} في رينج ${route.name} (${route.from}–${route.to})، مش في رينجك يا ${contact.name}. اتأكد من الكود.`,
      };
    }
    const categoryTab = index.tabByPrefix.get(prefix);
    if (!categoryTab) return { ok: false, reply: `⚠️ بداية الكود ${parsed.code} مش مربوطة بأي تبويب في الـ Index.` };

    const plan = await loadTabPlan(route.sheetId, categoryTab);
    const values: Partial<Record<FieldKey, string | number>> = {
      code: parsed.code,
      timestamp: cairoSerialNow(),
      district: parsed.district,
      water: parsed.water,
      electricity: parsed.electricity,
      gas: parsed.gas,
      elevator: parsed.elevator,
      garage: parsed.garage,
      floor: parsed.floor,
      rooms: parsed.rooms,
      baths: parsed.baths,
      area: parsed.area,
      price: parsed.price,
      poa: parsed.poa,
      ownerName: parsed.ownerName,
      ownerPhone: parsed.ownerPhone,
      notes: parsed.notes,
      photos: parsed.photos,
      status: 'متاح',
      subtype: parsed.unitType,
    };
    const cells = new Map<number, string | number>();
    for (const [field, col] of plan.columns) {
      const v = values[field];
      if (v !== undefined && v !== '') cells.set(col, v);
    }
    // Each tab column is its own QUERY ("SELECT X WHERE X IS NOT NULL"): an empty cell would shift that
    // column up and misalign the rows, so every column the tab reads gets a value.
    for (const col of plan.requiredCols) if (!cells.has(col)) cells.set(col, 'غير محدد');

    const missing: string[] = [];
    if (!parsed.ownerName) missing.push('اسم المالك');
    if (!parsed.ownerPhone) missing.push('رقم المالك');
    if (!parsed.price) missing.push('السعر');
    if (!parsed.photos) missing.push('لينك الصور');

    const res = await appendRowCells({
      spreadsheetId: route.sheetId,
      tabTitle: LANDING_TAB,
      cells,
      keyValue: parsed.code,
      dryRun: input.dryRun,
    });
    if (res.duplicate) {
      return { ok: false, reply: `⚠️ الكود ${parsed.code} متسجل قبل كده في شيت ${route.name}. لو عايز تعدّل، عدّل في الشيت أو ابعت بكود جديد.` };
    }
    const lines = [
      input.dryRun ? '🧪 (تجربة — ماتكتبش حاجة في الشيت)' : '✅ تم تسجيل الوحدة',
      `🆔 ${parsed.code}`,
      `👤 شيت: ${route.name}`,
      `📂 تبويب: ${plan.tabTitle.trim()}`,
      `📍 ${parsed.district || '—'} • ${parsed.area || '—'}م² • ${parsed.price ? Number(parsed.price).toLocaleString('en-US') + ' ج.م' : '—'}`,
      'هتظهر في الـ Master Mother والتطبيق خلال دقايق.',
    ];
    if (missing.length) lines.push(`ℹ️ ناقص: ${missing.join('، ')} — كمّلهم في الشيت.`);
    return { ok: true, reply: lines.join('\n') };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    const shareHint = /غير مشارك/.test(msg) ? '\nلازم شيت الداتا بتاع السيلز يتشارك مع حساب الخدمة كـ Editor.' : '';
    return { ok: false, reply: `❌ مقدرتش أسجل الوحدة ${parsed.code}: ${msg}${shareHint}` };
  }
}
