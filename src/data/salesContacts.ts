/**
 * Public contact numbers of the sales reps, shown to guests (VIEWER) on a unit so they can call /
 * WhatsApp the rep responsible for it: the rep named in the sheet's «اسم السيلز» column, else the
 * rep whose code range holds the unit (100052 → 52 → Abdo Taha 51–100), else the company number.
 */
import { TOPDEAL_WHATSAPP_BOT_WA } from '../utils/topdealCodePreview.js';

export interface SalesContact {
  name: string;
  /** international digits, no "+" (e.g. 201025534410) */
  phone: string;
  range_start: number;
  range_end: number;
  /** how the name is written in the mother sheet's «اسم السيلز» column */
  aliases?: string[];
}

export const SALES_CONTACTS: SalesContact[] = [
  { name: 'Abdo Taha', phone: '201025534410', range_start: 51, range_end: 100, aliases: ['عبده طه', 'عبده'] },
  { name: 'M.Ayman', phone: '201070738995', range_start: 101, range_end: 150, aliases: ['محمد أيمن', 'محمد ايمن'] },
  { name: 'Saif', phone: '201093229890', range_start: 201, range_end: 250, aliases: ['سيف', 'سيف أحمد'] },
  { name: 'Farah Hammam', phone: '201212061425', range_start: 301, range_end: 350, aliases: ['فرح', 'فرح همام'] },
  { name: 'Kamel Alaa', phone: '201070738966', range_start: 451, range_end: 500, aliases: ['كامل علاء', 'كامل'] },
  { name: 'Shimaa Taha', phone: '201070739066', range_start: 501, range_end: 550, aliases: ['شيماء طه', 'شيماء', 'Shimaa', 'shimaa taha'] },
  { name: 'Mahmoud Maher', phone: '201070738993', range_start: 551, range_end: 600, aliases: ['محمود ماهر'] },
  { name: 'Ahmed Desoky', phone: '201039607681', range_start: 601, range_end: 650, aliases: ['أحمد الدسوقي', 'احمد دسوقي', 'أحمد دسوقي'] },
  { name: 'Muhra', phone: '201063580410', range_start: 651, range_end: 700, aliases: ['مهره', 'مهرة'] },
  { name: 'Jana Ahmed', phone: '201070738991', range_start: 701, range_end: 750, aliases: ['جني أحمد', 'جنى أحمد', 'جنى'] },
  { name: 'Mahmoud Tawfik', phone: '201033950424', range_start: 801, range_end: 850, aliases: ['محمود توفيق'] },
  { name: 'Mohamed Mahmoud', phone: '201070738994', range_start: 851, range_end: 900, aliases: ['محمد محمود', 'Mohamed M'] },
  { name: 'Adam', phone: '201070738977', range_start: 1051, range_end: 1100, aliases: ['أدم عصام', 'ادم', 'آدم'] },
  // Reps without a code range: matched only by the name written in the sheet.
  { name: 'Nour', phone: '201069672630', range_start: -1, range_end: -1, aliases: ['نور'] },
  { name: 'Youssef', phone: '201110644670', range_start: -1, range_end: -1, aliases: ['يوسف', 'YOUSEF', 'Yousef'] },
  { name: 'Hossam', phone: '201070739088', range_start: -1, range_end: -1, aliases: ['حسام'] },
  { name: 'Sara', phone: '201070738990', range_start: -1, range_end: -1, aliases: ['سارة', 'ساره'] },
  { name: 'م. بدوي', phone: '201011709984', range_start: -1, range_end: -1, aliases: ['بدوي', 'م. بدوي', 'داتا شركه', 'داتا شركة', 'وحدات إدارة', 'وحدات اداره'] },
  { name: 'M.Ismail', phone: '201203215761', range_start: 1151, range_end: 1200, aliases: ['محمد إسماعيل', 'محمد اسماعيل', 'M.Ahmed', 'Mohamed Ahmed'] },
];

export const COMPANY_SALES_CONTACT: SalesContact = {
  name: 'توب ديل',
  phone: TOPDEAL_WHATSAPP_BOT_WA,
  range_start: 0,
  range_end: 0,
};

const normName = (v: string) =>
  String(v || '')
    .trim()
    .toLowerCase()
    .replace(/[أإآ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/^م\.?\s*/, '')
    .replace(/\s+/g, ' ');

/**
 * The rep a unit is registered to in the sheet («اسم السيلز»); if the sheet has no name,
 * the rep whose code range holds the unit. Names of reps without a number → company number.
 */
export function salesContactForUnit(salesName: string | null | undefined, code: string): SalesContact {
  const n = normName(salesName || '');
  if (n) {
    const byName = SALES_CONTACTS.find(
      (c) => normName(c.name) === n || (c.aliases || []).some((a) => normName(a) === n)
    );
    return byName || COMPANY_SALES_CONTACT;
  }
  return salesContactForUnitCode(code);
}

/** The rep responsible for a unit code, or the company number. */
export function salesContactForUnitCode(code: string): SalesContact {
  const m = String(code || '').match(/(\d+)$/);
  if (!m) return COMPANY_SALES_CONTACT;
  const raw = Number(m[1]);
  const seq = raw >= 100000 ? raw % 100000 : raw;
  return SALES_CONTACTS.find((c) => seq >= c.range_start && seq <= c.range_end) || COMPANY_SALES_CONTACT;
}
