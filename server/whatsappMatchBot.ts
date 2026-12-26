import { GoogleGenAI } from '@google/genai';
import type {
  AiMatchCandidateUnit,
  MatchPriorityWeights,
  WeightedMatchedUnitResult,
  WhatsAppMatchBotRequest,
  WhatsAppMatchBotResponse,
} from '../src/types.js';

const MATCHER_MODEL = 'gemini-4-hydrogen';

function normalizeAr(value: string): string {
  return String(value || '')
    .toLowerCase()
    .replace(/[أإآ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/[\u064B-\u065F]/g, '')
    .replace(/[^\p{L}\p{N}\s.]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const DISTRICT_ALIASES: Array<{ canonical: string; patterns: string[] }> = [
  { canonical: 'كمبوند البروج', patterns: ['البروج', 'al burouj', 'burouj', 'alburouj'] },
  { canonical: 'سوديك إيست', patterns: ['سوديك', 'sodic', 'سوديك ايست'] },
  { canonical: 'المعادي فيو', patterns: ['المعادي فيو', 'maadi view', 'معادي فيو'] },
  { canonical: 'كمبوند دفينا', patterns: ['دفينا', 'divina', 'ديفينا'] },
  { canonical: 'الحي الأول', patterns: ['الحي الاول', 'حي اول', 'الحي 1', 'ح1'] },
  { canonical: 'الحي الثاني غرب', patterns: ['الحي الثاني غرب', 'ثاني غرب', 'الثاني غرب'] },
  { canonical: 'الحي الثاني', patterns: ['الحي الثاني', 'حي ثاني', 'الحي 2', 'ح2'] },
  { canonical: 'الحي الثالث', patterns: ['الحي الثالث', 'حي ثالث', 'الحي 3', 'ح3', 'الثالث شرق'] },
  { canonical: 'الحي الرابع', patterns: ['الحي الرابع', 'حي رابع', 'الحي 4', 'ح4'] },
  { canonical: 'الحي السابع', patterns: ['الحي السابع', 'حي سابع', 'الحي 7', 'ح7', 'السابع'] },
  { canonical: 'الحي الثامن', patterns: ['الحي الثامن', 'حي ثامن', 'حي تامن', 'الحي 8', 'ح8', 'الثامن', 'التامن'] },
  { canonical: 'الحي التاسع', patterns: ['الحي التاسع', 'حي تاسع', 'الحي 9', 'ح9', 'التاسع'] },
  { canonical: 'حي النادي', patterns: ['حي النادي', 'النادي', 'هليوبوليس'] },
  { canonical: 'المنطقة الأولى', patterns: ['المنطقه الاولي', 'منطقه 1'] },
  { canonical: 'المنطقة الثانية', patterns: ['المنطقه الثانيه', 'منطقه 2'] },
  { canonical: 'المنطقة الرابعة', patterns: ['المنطقه الرابعه', 'منطقه 4'] },
  { canonical: 'المنطقة الخامسة', patterns: ['المنطقه الخامسه', 'منطقه 5'] },
  { canonical: 'دار مصر', patterns: ['دار مصر', 'dar misr'] },
  { canonical: 'سكن مصر', patterns: ['سكن مصر', 'sakan misr'] },
  { canonical: 'جنة الشروق', patterns: ['جنه', 'janna', 'جنة الشروق'] },
];

// Geographic proximity clusters in El Shorouk City for "near same location"
const PROXIMITY_CLUSTERS: string[][] = [
  ['كمبوند البروج', 'سوديك إيست', 'المعادي فيو', 'كمبوند دفينا', 'بانوراما الشروق', 'الشروق سبرنجز'],
  ['الحي السابع', 'الحي الثامن', 'حي النادي', 'الحي التاسع', 'الحي الرابع'],
  ['الحي الأول', 'الحي الثاني', 'الحي الثاني غرب', 'الحي الثالث'],
  ['المنطقة الأولى', 'المنطقة الثانية', 'المنطقة الثالثة', 'المنطقة الرابعة', 'المنطقة الخامسة'],
  ['دار مصر', 'سكن مصر', 'جنة الشروق', 'إسكان'],
];

function parseBudgetFromText(text: string): number | null {
  const norm = normalizeAr(text);
  // Range like "من 5 الي 7 مليون"
  const rangeMatch = norm.match(/(\d+(?:\.\d+)?)\s*(?:الي|ل|الى|-|to)\s*(\d+(?:\.\d+)?)\s*(?:مليون|م\b|million|m\b)/i);
  if (rangeMatch) {
    const a = Number(rangeMatch[1]);
    const b = Number(rangeMatch[2]);
    if (Number.isFinite(a) && Number.isFinite(b) && a > 0 && b > 0) {
      return Math.round(((a + b) / 2) * 1_000_000);
    }
  }
  const mMatch = norm.match(/(\d+(?:\.\d+)?)\s*(?:مليون|م\b|million|m\b)/i);
  if (mMatch) {
    const num = Number(mMatch[1]);
    if (Number.isFinite(num) && num > 0 && num < 500) {
      return Math.round(num * 1_000_000);
    }
  }
  const rawMatch = norm.match(/\b(\d{6,9})\b/);
  if (rawMatch) {
    const num = Number(rawMatch[1]);
    if (Number.isFinite(num) && num >= 300_000) return num;
  }
  return null;
}

/** Colloquial / numeric district spellings → the sheet spelling ("حي 3", "التالت" → "الحي الثالث"). */
const ORDINALS: Array<[string, string, string]> = [
  ['1', 'الاول', 'الاولي'],
  ['2', 'الثاني', 'الثانيه'],
  ['3', 'الثالث', 'الثالثه'],
  ['4', 'الرابع', 'الرابعه'],
  ['5', 'الخامس', 'الخامسه'],
  ['6', 'السادس', 'السادسه'],
  ['7', 'السابع', 'السابعه'],
  ['8', 'الثامن', 'الثامنه'],
  ['9', 'التاسع', 'التاسعه'],
  ['10', 'العاشر', 'العاشره'],
];
function canonicalPlaceText(text: string): string {
  let n = ` ${normalizeAr(text)} `
    .replace(/التاني/g, 'الثاني')
    .replace(/التالت/g, 'الثالث')
    .replace(/التامن/g, 'الثامن')
    .replace(/الاولى/g, 'الاولي');
  for (const [num, m, f] of ORDINALS) {
    n = n
      .replace(new RegExp(`(?:ال)?حي\\s*${num}(?!\\d)`, 'g'), `الحي ${m}`)
      .replace(new RegExp(`\\sح${num}(?!\\d)`, 'g'), ` الحي ${m}`)
      .replace(new RegExp(`(?:ال)?منطقه\\s*${num}(?!\\d)`, 'g'), `المنطقه ${f}`)
      .replace(new RegExp(`(?:^|\\s)حي\\s+${m}`, 'g'), ` الحي ${m}`)
      .replace(new RegExp(`(?:^|\\s)منطقه\\s+${f}`, 'g'), ` المنطقه ${f}`);
  }
  return n.replace(/\s+/g, ' ').trim();
}

/** District from the request, preferring the real district names in the inventory (longest match wins). */
function parseDistrictFromText(text: string, knownDistricts: string[] = []): string | null {
  const norm = canonicalPlaceText(text);
  let best: string | null = null;
  let bestLen = 0;
  for (const d of knownDistricts) {
    const dn = canonicalPlaceText(d);
    if (dn.length > bestLen && dn.length >= 3 && norm.includes(dn)) {
      best = d;
      bestLen = dn.length;
    }
  }
  // "الحي الاول" without شرق/غرب → the base district (matches both sides).
  const base = norm.match(/(الحي|المنطقه)\s+(\S+)/);
  if (base) {
    const baseText = `${base[1]} ${base[2]}`;
    if (baseText.length > bestLen && knownDistricts.some((d) => canonicalPlaceText(d).startsWith(baseText))) {
      best = baseText;
      bestLen = baseText.length;
    }
  }
  if (best) return best;
  for (const entry of DISTRICT_ALIASES) {
    for (const pat of entry.patterns) {
      if (norm.includes(normalizeAr(pat))) return entry.canonical;
    }
  }
  return null;
}

const AR_NUM_WORDS: Array<[RegExp, number]> = [
  [/(?:واحد|وحده)/, 1],
  [/(?:اتنين|اثنين)/, 2],
  [/(?:تلات|ثلاث|تلاته|ثلاثه)/, 3],
  [/(?:اربع|اربعه)/, 4],
  [/(?:خمس|خمسه)/, 5],
  [/(?:ست|سته)/, 6],
];

function parseCountFromText(text: string, nounRe: string, dualWords: string[], max: number): number | null {
  const norm = normalizeAr(text);
  const m = norm.match(new RegExp(`(\\d+)\\s*(?:${nounRe})`, 'i'));
  if (m) {
    const v = Number(m[1]);
    if (Number.isInteger(v) && v >= 1 && v <= max) return v;
  }
  if (dualWords.some((w) => norm.includes(w))) return 2;
  for (const [re, v] of AR_NUM_WORDS) {
    if (new RegExp(`${re.source}\\s*(?:${nounRe})`).test(norm)) return v;
  }
  return null;
}

function parseRoomsFromText(text: string): number | null {
  return parseCountFromText(text, 'غرف|غرفه|نوم|اوض|اوضه|bed|beds|br\\b|rooms?', ['غرفتين', 'اوضتين'], 12);
}

function parseBathroomsFromText(text: string): number | null {
  return parseCountFromText(text, 'حمام|حمامات|bath|baths|bathrooms?', ['حمامين'], 10);
}

function parseAreaFromText(text: string): number | null {
  const norm = normalizeAr(text).replace(/²/g, '2');
  const m =
    norm.match(/مساحه\s*(?:من\s*)?(\d{2,4})/) ||
    norm.match(/(\d{2,4})\s*(?:متر|م2|م\s*2|m2|sqm|مترمربع)/i);
  if (!m) return null;
  const v = Number(m[1]);
  return Number.isFinite(v) && v >= 30 && v <= 5000 ? v : null;
}

function parseFinishingFromText(text: string): string | null {
  const norm = normalizeAr(text);
  if (/(نصف|نص)\s*تشطيب|semi/.test(norm)) return 'نصف تشطيب';
  if (/متشطب|تشطيب كامل|سوبر لوكس|الترا|fully|finished/.test(norm)) return 'متشطب';
  return null;
}

/** Keys match the inventory's unit_type values (شقة سكنية، فيلا مستقلة، دوبلكس، عمارة كاملة، أرض، تجاري). */
function parseUnitTypeFromText(text: string): string | null {
  const norm = normalizeAr(text);
  if (/فيلا|فيلل|villa|تاون|توين/.test(norm)) return 'فيلا';
  if (/دوبلكس|duplex|بنتهاوس|رووف/.test(norm)) return 'دوبلكس';
  if (/عماره|مبني|بيت كامل/.test(norm)) return 'عمارة';
  if (/(?:^|\s)ارض|قطعه/.test(norm)) return 'أرض';
  if (/تجاري|اداري|محل/.test(norm)) return 'تجاري';
  if (/شقه|apartment|flat/.test(norm)) return 'شقة';
  return null;
}

function parseCategoryFromText(text: string): string | null {
  const norm = normalizeAr(text);
  if (/كمبوند|compound/.test(norm)) return 'كمبوند';
  if (/اسكان/.test(norm)) return 'إسكان';
  if (/(?:^|\s)احياء/.test(norm)) return 'أحياء';
  if (/(?:^|\s)مناطق/.test(norm)) return 'مناطق';
  return null;
}

export function parseInlineWeightsFromMessage(
  message: string,
  fallback: MatchPriorityWeights
): MatchPriorityWeights {
  const clean = String(message || '')
    .toLowerCase()
    .replace(/[أإآ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/[\u064B-\u065F]/g, '');

  const priceMatch = clean.match(/(?:^|\s|#)(?:سعر|السعر|price)\s*[:=]\s*(\d{1,3})/i);
  const locMatch = clean.match(/(?:^|\s|#)(?:موقع|الموقع|منطقه|المنطقه|location)\s*[:=]\s*(\d{1,3})/i);
  const roomsMatch = clean.match(/(?:^|\s|#)(?:غرف|الغرف|rooms)\s*[:=]\s*(\d{1,3})/i);

  return {
    price: priceMatch ? Number(priceMatch[1]) : fallback.price,
    location: locMatch ? Number(locMatch[1]) : fallback.location,
    rooms: roomsMatch ? Number(roomsMatch[1]) : fallback.rooms,
  };
}

function normalizeWeights(weights: MatchPriorityWeights): {
  price_pct: number;
  location_pct: number;
  rooms_pct: number;
} {
  const p = Math.max(0, Number(weights?.price) || 0);
  const l = Math.max(0, Number(weights?.location) || 0);
  const r = Math.max(0, Number(weights?.rooms) || 0);
  const sum = p + l + r;
  if (sum <= 0) {
    return { price_pct: 40, location_pct: 35, rooms_pct: 25 };
  }
  const price_pct = Math.round((p / sum) * 100);
  const location_pct = Math.round((l / sum) * 100);
  const rooms_pct = Math.max(0, 100 - price_pct - location_pct);
  return { price_pct, location_pct, rooms_pct };
}

type Scored = { score: number; note: string };

function scorePrice(unitPrice: number, targetPrice: number): Scored {
  if (!unitPrice || unitPrice <= 0) {
    return { score: 45, note: 'السعر عند التواصل' };
  }
  const diff = unitPrice - targetPrice;
  const ratio = Math.abs(diff) / targetPrice;
  const pct = Math.round(ratio * 100);
  const dirLabel = diff > 0 ? `أعلى بـ ${pct}%` : `أقل بـ ${pct}%`;

  if (ratio <= 0.05) return { score: 100, note: 'نفس السعر المطلوب تقريباً' };
  if (ratio <= 0.12) {
    return { score: diff <= 0 ? 94 : 90, note: `سعر قريب جداً (${dirLabel})` };
  }
  if (ratio <= 0.22) {
    return { score: diff <= 0 ? 82 : 76, note: `سعر قريب (${dirLabel})` };
  }
  if (ratio <= 0.35) {
    return { score: 56, note: `فرق سعر ${dirLabel}` };
  }
  if (ratio <= 0.5) {
    return { score: 34, note: `فرق سعر ملحوظ (${dirLabel})` };
  }
  return { score: 12, note: `بعيد عن الميزانية (${dirLabel})` };
}

function scoreLocation(unitDistrict: string, unitCategory: string, targetDistrict: string): Scored {
  const unitDistNorm = canonicalPlaceText(unitDistrict);
  const targetNorm = canonicalPlaceText(targetDistrict);
  if (!unitDistNorm) return { score: 40, note: 'الموقع غير محدد' };

  if (unitDistNorm === targetNorm || unitDistNorm.startsWith(targetNorm) || targetNorm.startsWith(unitDistNorm)) {
    return { score: 100, note: `نفس الموقع المطلوب (${unitDistrict})` };
  }

  for (const cluster of PROXIMITY_CLUSTERS) {
    const normCluster = cluster.map((c) => canonicalPlaceText(c));
    const hasTarget = normCluster.some((c) => targetNorm.startsWith(c) || c.startsWith(targetNorm));
    const hasUnit = normCluster.some((c) => unitDistNorm.startsWith(c) || c.startsWith(unitDistNorm));
    if (hasTarget && hasUnit) {
      return { score: 75, note: `موقع قريب (${unitDistrict})` };
    }
  }

  const cat = normalizeAr(unitCategory);
  if (
    (targetNorm.includes('كمبوند') && cat.includes('كمبوند')) ||
    (targetNorm.startsWith('الحي') && cat.includes('احياء')) ||
    (targetNorm.startsWith('المنطقه') && cat.includes('مناطق'))
  ) {
    return { score: 50, note: `نفس الفئة (${unitDistrict})` };
  }

  return { score: 15, note: `منطقة مختلفة (${unitDistrict})` };
}

function scoreCount(unitVal: number, target: number, noun: string): Scored {
  if (!unitVal || unitVal <= 0) return { score: 45, note: `عدد ${noun} غير مسجل` };
  if (unitVal === target) return { score: 100, note: `نفس عدد ${noun} (${unitVal})` };
  const diff = Math.abs(unitVal - target);
  if (diff === 1) return { score: 65, note: `فرق ١ في ${noun} (${unitVal})` };
  return { score: 20, note: `عدد ${noun} مختلف (${unitVal})` };
}

function scoreArea(unitArea: number, target: number): Scored {
  if (!unitArea || unitArea <= 0) return { score: 45, note: 'المساحة غير مسجلة' };
  const ratio = Math.abs(unitArea - target) / target;
  if (ratio <= 0.1) return { score: 100, note: `مساحة مطابقة (${unitArea}م²)` };
  if (ratio <= 0.2) return { score: 80, note: `مساحة قريبة (${unitArea}م²)` };
  if (ratio <= 0.35) return { score: 50, note: `فرق مساحة (${unitArea}م²)` };
  return { score: 20, note: `مساحة مختلفة (${unitArea}م²)` };
}

const unitTypeMatches = (unit: AiMatchCandidateUnit, type: string) =>
  normalizeAr(`${unit.unit_type} ${unit.title}`).includes(normalizeAr(type));
const finishingMatches = (unit: AiMatchCandidateUnit, fin: string) => normalizeAr(unit.finishing) === normalizeAr(fin);
const categoryMatches = (unit: AiMatchCandidateUnit, cat: string) =>
  normalizeAr(unit.location_category) === normalizeAr(cat);

/** Weights of the criteria that are not user-tunable (price / location / rooms come from the request weights). */
const FIXED_WEIGHTS = { unit_type: 20, finishing: 12, category: 10, area: 10, bathrooms: 8 };

function formatPriceM(price: number): string {
  if (!price || price <= 0) return 'السعر عند التواصل';
  const m = price / 1_000_000;
  return `${Number.isInteger(m) ? m : m.toFixed(2).replace(/\.?0+$/, '')} مليون ج.م`;
}

function buildWhatsAppReplyText(params: {
  criteria: WhatsAppMatchBotResponse['parsed_criteria'];
  matches: Array<{ res: WeightedMatchedUnitResult; unit: AiMatchCandidateUnit }>;
  filterNote: string;
}): string {
  const { criteria, matches, filterNote } = params;
  const wanted = [
    criteria.unit_type ? `النوع: ${criteria.unit_type}` : '',
    criteria.district ? `الموقع: ${criteria.district}` : criteria.location_category ? `الفئة: ${criteria.location_category}` : '',
    criteria.finishing ? `التشطيب: ${criteria.finishing}` : '',
    criteria.budget_egp ? `الميزانية: ${formatPriceM(criteria.budget_egp)}` : '',
    criteria.area_sqm ? `المساحة: ${criteria.area_sqm}م²` : '',
    criteria.rooms ? `الغرف: ${criteria.rooms}` : '',
    criteria.bathrooms ? `الحمامات: ${criteria.bathrooms}` : '',
  ].filter(Boolean);
  const headerParts = [
    '*نتيجة مطابقة الطلب من قاعدة بيانات توب ديل*',
    wanted.length ? wanted.join(' | ') : 'مفيش مواصفات واضحة في الطلب — اكتب النوع والمنطقة والميزانية والمساحة والغرف.',
    filterNote,
  ].filter(Boolean);

  if (matches.length === 0) {
    return `${headerParts.join('\n')}\n\nلم يتم العثور على وحدات متاحة قريبة من هذه المواصفات حالياً.`;
  }

  const lines = matches.map(({ res, unit }, idx) => {
    const line1 = `${idx + 1}) *${unit.code}* — تطابق *${res.total_score}%* (${res.match_tier})`;
    const line2 = `${unit.unit_type || unit.title} | ${unit.district} | ${unit.finishing}`;
    const line3 = [
      `السعر: ${formatPriceM(unit.price_egp)}`,
      unit.area_sqm > 0 ? `${unit.area_sqm}م²` : '',
      unit.rooms > 0 ? `${unit.rooms} غرف` : '',
      unit.bathrooms > 0 ? `${unit.bathrooms} حمام` : '',
      unit.floor || '',
    ]
      .filter(Boolean)
      .join(' · ');
    return [line1, line2, line3, res.tradeoff_note ? `⚠️ ${res.tradeoff_note}` : ''].filter(Boolean).join('\n');
  });

  return `${headerParts.join('\n')}\n\n${lines.join('\n\n')}`;
}

export async function runWhatsAppMatchingBot(
  payload: WhatsAppMatchBotRequest
): Promise<WhatsAppMatchBotResponse> {
  const message = String(payload.message || '').trim();
  const parsedWeights = parseInlineWeightsFromMessage(message, payload.weights);
  const weights = normalizeWeights(parsedWeights);

  const allUnits = Array.isArray(payload.units) ? payload.units : [];
  const knownDistricts = [...new Set(allUnits.map((u) => String(u.district || '').trim()).filter(Boolean))];
  const posNum = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : null);

  const parsedCriteria: WhatsAppMatchBotResponse['parsed_criteria'] = {
    budget_egp: posNum(payload.budget_egp) ?? parseBudgetFromText(message),
    district: payload.district?.trim() || parseDistrictFromText(message, knownDistricts),
    rooms: posNum(payload.rooms) ?? parseRoomsFromText(message),
    finishing: payload.finishing?.trim() || parseFinishingFromText(message),
    unit_type: payload.unit_type?.trim() || parseUnitTypeFromText(message),
    area_sqm: posNum(payload.area_sqm) ?? parseAreaFromText(message),
    bathrooms: posNum(payload.bathrooms) ?? parseBathroomsFromText(message),
    location_category: payload.location_category?.trim() || parseCategoryFromText(message),
  };
  const c = parsedCriteria;

  // Unit type / finishing / category act as filters: units that don't match are dropped,
  // unless that would leave fewer than 3 units (then they stay, ranked lower, as alternatives).
  let pool = allUnits;
  const relaxed: string[] = [];
  const applyFilter = (label: string, active: unknown, pred: (u: AiMatchCandidateUnit) => boolean) => {
    if (!active) return;
    const kept = pool.filter(pred);
    if (kept.length >= 3) pool = kept;
    else relaxed.push(label);
  };
  applyFilter('النوع', c.unit_type, (u) => unitTypeMatches(u, c.unit_type!));
  applyFilter('التشطيب', c.finishing, (u) => finishingMatches(u, c.finishing!));
  if (!c.district) applyFilter('الفئة', c.location_category, (u) => categoryMatches(u, c.location_category!));
  const filterNote = relaxed.length
    ? `ℹ️ مفيش وحدات كفاية بنفس ${relaxed.join(' و')}، فظهرت بدائل قريبة.`
    : '';

  const scoredList = pool.map((unit) => {
    const parts: Array<{ w: number; s: Scored; key: string }> = [];
    if (c.budget_egp) parts.push({ key: 'price', w: weights.price_pct, s: scorePrice(unit.price_egp, c.budget_egp) });
    if (c.district) parts.push({ key: 'location', w: weights.location_pct, s: scoreLocation(unit.district, unit.location_category, c.district) });
    if (c.rooms) parts.push({ key: 'rooms', w: weights.rooms_pct, s: scoreCount(unit.rooms, c.rooms, 'الغرف') });
    if (c.unit_type)
      parts.push({ key: 'unit_type', w: FIXED_WEIGHTS.unit_type, s: unitTypeMatches(unit, c.unit_type) ? { score: 100, note: '' } : { score: 0, note: `نوع مختلف (${unit.unit_type})` } });
    if (c.finishing)
      parts.push({ key: 'finishing', w: FIXED_WEIGHTS.finishing, s: finishingMatches(unit, c.finishing) ? { score: 100, note: '' } : { score: 30, note: `تشطيب مختلف (${unit.finishing})` } });
    if (c.location_category && !c.district)
      parts.push({ key: 'category', w: FIXED_WEIGHTS.category, s: categoryMatches(unit, c.location_category) ? { score: 100, note: '' } : { score: 30, note: `فئة مختلفة (${unit.location_category})` } });
    if (c.area_sqm) parts.push({ key: 'area', w: FIXED_WEIGHTS.area, s: scoreArea(unit.area_sqm, c.area_sqm) });
    if (c.bathrooms) parts.push({ key: 'bathrooms', w: FIXED_WEIGHTS.bathrooms, s: scoreCount(unit.bathrooms, c.bathrooms, 'الحمامات') });

    const wSum = parts.reduce((t, p) => t + p.w, 0);
    let weighted = wSum > 0 ? parts.reduce((t, p) => t + p.s.score * p.w, 0) / wSum : 50;
    const scoreOf = (key: string) => parts.find((p) => p.key === key)?.s.score;

    // Penalize unavailable units so active inventory leads
    const statusNorm = normalizeAr(unit.status);
    let statusNote = '';
    if (statusNorm === 'مباع') {
      weighted -= 55;
      statusNote = 'الوحدة مسجلة مباعة';
    } else if (statusNorm === 'ايقاف بيع') {
      weighted -= 25;
      statusNote = 'الوحدة في حالة إيقاف بيع';
    }

    const totalScore = Math.max(1, Math.min(100, Math.round(weighted)));
    const matchTier: WeightedMatchedUnitResult['match_tier'] =
      totalScore >= 85 ? 'تطابق مثالي' : totalScore >= 68 ? 'تطابق قوي' : 'بديل قريب';

    const positiveParts = parts.map((p) => p.s.note).filter(Boolean);
    const whyMatch =
      positiveParts.length > 0
        ? positiveParts.join(' · ')
        : `${unit.district} — ${formatPriceM(unit.price_egp)} (${unit.rooms} غرف)`;

    return {
      unit,
      result: {
        unit_id: unit.id,
        unit_code: unit.code,
        total_score: totalScore,
        price_score: scoreOf('price') ?? 0,
        location_score: scoreOf('location') ?? 0,
        rooms_score: scoreOf('rooms') ?? 0,
        unit_type_score: scoreOf('unit_type'),
        finishing_score: scoreOf('finishing'),
        area_score: scoreOf('area'),
        bathrooms_score: scoreOf('bathrooms'),
        match_tier: matchTier,
        why_match: whyMatch,
        tradeoff_note: statusNote,
      } satisfies WeightedMatchedUnitResult,
    };
  });

  scoredList.sort((a, b) => b.result.total_score - a.result.total_score);
  const topCandidates = scoredList.slice(0, 6);

  let summaryAr =
    topCandidates.length > 0
      ? `تم العثور على ${topCandidates.length} وحدات مطابقة من قاعدة البيانات (${allUnits.length} وحدة) بناءً على أوزان الأولوية المحددة.`
      : 'لم يتم العثور على وحدات مطابقة في قاعدة البيانات الحالية.';
  let engineMode: WhatsAppMatchBotResponse['engine_mode'] = 'WEIGHTED_DB_ONLY';
  let aiNotice: string | undefined;

  const apiKey = (process.env.GEMINI_API_KEY || '').trim();
  if (apiKey && payload.use_ai !== false && topCandidates.length > 0) {
    try {
      const ai = new GoogleGenAI({
        apiKey,
        httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
      });
      const interaction = await ai.interactions.create({
        model: MATCHER_MODEL,
        store: false,
        generation_config: { thinking_level: 'low' },
        system_instruction:
          'أنت مساعد بوت واتساب عقاري لشركة توب ديل في الشروق. حسّن صياغة أسباب التطابق والملخص باللهجة المصرية العملية بناءً على أوزان الأولوية المحسوبة دون تغيير الأرقام أو أكواد الوحدات.',
        input: JSON.stringify({
          request_message: message,
          parsed_criteria: parsedCriteria,
          weights,
          top_matches: topCandidates.map((c) => ({
            unit_id: c.unit.id,
            code: c.unit.code,
            district: c.unit.district,
            price_egp: c.unit.price_egp,
            rooms: c.unit.rooms,
            finishing: c.unit.finishing,
            area_sqm: c.unit.area_sqm,
            total_score: c.result.total_score,
            price_score: c.result.price_score,
            location_score: c.result.location_score,
            rooms_score: c.result.rooms_score,
          })),
        }),
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              summary_ar: { type: 'string' },
              reasons: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    unit_id: { type: 'integer' },
                    why_match: { type: 'string' },
                    tradeoff_note: { type: 'string' },
                  },
                  required: ['unit_id', 'why_match', 'tradeoff_note'],
                },
              },
            },
            required: ['summary_ar', 'reasons'],
          },
        },
      });

      const rawJson =
        interaction && typeof interaction === 'object' && 'output_text' in interaction
          ? interaction.output_text?.trim()
          : undefined;
      if (rawJson) {
        const parsedAi = JSON.parse(rawJson) as {
          summary_ar?: string;
          reasons?: Array<{ unit_id: number; why_match: string; tradeoff_note: string }>;
        };
        if (parsedAi.summary_ar) summaryAr = parsedAi.summary_ar.trim();
        const reasonMap = new Map((parsedAi.reasons || []).map((r) => [r.unit_id, r]));
        for (const item of topCandidates) {
          const r = reasonMap.get(item.unit.id);
          if (r?.why_match) item.result.why_match = r.why_match.trim();
          if (r?.tradeoff_note && !item.result.tradeoff_note) {
            item.result.tradeoff_note = r.tradeoff_note.trim();
          }
        }
        engineMode = 'GEMINI_PLUS_WEIGHTED_DB';
      }
    } catch {
      aiNotice =
        'تم تشغيل المطابقة الوزنية المباشرة من قاعدة البيانات (تعذر الاتصال بـ Gemini AI مؤقتاً).';
    }
  } else if (!apiKey) {
    aiNotice =
      'يعمل البوت الآن بمحرك المطابقة الوزني المباشر من قاعدة البيانات (أضف GEMINI_API_KEY في Settings > Secrets لتفعيل صياغة Gemini AI الذكية).';
  }

  const whatsappReplyText = buildWhatsAppReplyText({
    criteria: parsedCriteria,
    matches: topCandidates.map((t) => ({ res: t.result, unit: t.unit })),
    filterNote,
  });

  return {
    summary_ar: summaryAr,
    parsed_criteria: parsedCriteria,
    normalized_weights: weights,
    matches: topCandidates.map((c) => c.result),
    whatsapp_reply_text: whatsappReplyText,
    total_scanned: allUnits.length,
    engine_mode: engineMode,
    ai_notice: aiNotice,
  };
}
