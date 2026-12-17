import { GoogleGenAI } from '@google/genai';
import type {
  AiMatchCandidateUnit,
  MatchPriorityWeights,
  WeightedMatchedUnitResult,
  WhatsAppMatchBotRequest,
  WhatsAppMatchBotResponse,
} from '../src/types.ts';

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

function parseDistrictFromText(text: string): string | null {
  const norm = normalizeAr(text);
  for (const entry of DISTRICT_ALIASES) {
    for (const pat of entry.patterns) {
      if (norm.includes(normalizeAr(pat))) {
        return entry.canonical;
      }
    }
  }
  return null;
}

function parseRoomsFromText(text: string): number | null {
  const norm = normalizeAr(text);
  const numMatch = norm.match(/(\d+)\s*(?:غرف|غرفه|نوم|اوض|اوضه|bed|beds|br\b|rooms?)/i);
  if (numMatch) {
    const r = Number(numMatch[1]);
    if (Number.isInteger(r) && r >= 1 && r <= 12) return r;
  }
  if (norm.includes('غرفتين') || norm.includes('اوضتين')) return 2;
  if (norm.includes('تلات غرف') || norm.includes('ثلاث غرف') || norm.includes('3 غرف')) return 3;
  if (norm.includes('اربع غرف') || norm.includes('4 غرف')) return 4;
  if (norm.includes('خمس غرف') || norm.includes('5 غرف')) return 5;
  return null;
}

function parseFinishingFromText(text: string): string | null {
  const norm = normalizeAr(text);
  if (norm.includes('نصف تشطيب') || norm.includes('نص تشطيب')) return 'نصف تشطيب';
  if (norm.includes('متشطب') || norm.includes('تشطيب كامل') || norm.includes('سوبر لوكس')) return 'متشطب';
  return null;
}

function parseUnitTypeFromText(text: string): string | null {
  const norm = normalizeAr(text);
  if (norm.includes('فيلا') || norm.includes('تاون هاوس') || norm.includes('توين')) return 'فيلا';
  if (norm.includes('دوبلكس')) return 'دوبلكس';
  if (norm.includes('بنتهاوس') || norm.includes('رووف')) return 'بنتهاوس';
  if (norm.includes('تجاري') || norm.includes('اداري') || norm.includes('محل')) return 'تجاري';
  if (norm.includes('شقه') || norm.includes('شقة')) return 'شقة';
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

function scorePrice(unitPrice: number, targetPrice: number | null): { score: number; note: string } {
  if (!targetPrice || targetPrice <= 0) {
    return { score: 80, note: '' };
  }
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

function scoreLocation(
  unitDistrict: string,
  unitCategory: string,
  targetDistrict: string | null
): { score: number; note: string } {
  if (!targetDistrict) {
    return { score: 80, note: '' };
  }
  const unitDistNorm = normalizeAr(unitDistrict);
  const targetNorm = normalizeAr(targetDistrict);
  if (!unitDistNorm) return { score: 40, note: 'الموقع غير محدد' };

  if (unitDistNorm === targetNorm || unitDistNorm.includes(targetNorm) || targetNorm.includes(unitDistNorm)) {
    return { score: 100, note: `نفس الموقع المطلوب (${unitDistrict})` };
  }

  for (const cluster of PROXIMITY_CLUSTERS) {
    const normCluster = cluster.map((c) => normalizeAr(c));
    const hasTarget = normCluster.some((c) => targetNorm.includes(c) || c.includes(targetNorm));
    const hasUnit = normCluster.some((c) => unitDistNorm.includes(c) || c.includes(unitDistNorm));
    if (hasTarget && hasUnit) {
      return { score: 82, note: `موقع قريب ومجاور (${unitDistrict})` };
    }
  }

  if (
    (targetNorm.includes('كمبوند') && normalizeAr(unitCategory).includes('كمبوند')) ||
    (targetNorm.includes('حي') && normalizeAr(unitCategory).includes('احياء')) ||
    (targetNorm.includes('منطق') && normalizeAr(unitCategory).includes('مناطق'))
  ) {
    return { score: 60, note: `نفس الفئة (${unitDistrict})` };
  }

  return { score: 25, note: `منطقة مختلفة (${unitDistrict})` };
}

function scoreRooms(unitRooms: number, targetRooms: number | null): { score: number; note: string } {
  if (!targetRooms || targetRooms <= 0) {
    return { score: 80, note: '' };
  }
  if (!unitRooms || unitRooms <= 0) {
    return { score: 48, note: 'عدد الغرف غير مسجل' };
  }
  if (unitRooms === targetRooms) {
    return { score: 100, note: `نفس عدد الغرف (${unitRooms} غرف)` };
  }
  const diff = Math.abs(unitRooms - targetRooms);
  if (diff === 1) {
    return { score: 68, note: `فرق غرفة واحدة (${unitRooms} غرف)` };
  }
  return { score: 24, note: `عدد غرف مختلف (${unitRooms} غرف)` };
}

function formatPriceM(price: number): string {
  if (!price || price <= 0) return 'السعر عند التواصل';
  const m = price / 1_000_000;
  return `${Number.isInteger(m) ? m : m.toFixed(2).replace(/\.?0+$/, '')} مليون ج.م`;
}

function buildWhatsAppReplyText(params: {
  criteria: WhatsAppMatchBotResponse['parsed_criteria'];
  weights: WhatsAppMatchBotResponse['normalized_weights'];
  matches: Array<{ res: WeightedMatchedUnitResult; unit: AiMatchCandidateUnit }>;
}): string {
  const { criteria, weights, matches } = params;
  const headerParts = [
    '*نتيجة مطابقة الطلب من قاعدة بيانات توب ديل*',
    `الأولويات: السعر ${weights.price_pct}% · الموقع ${weights.location_pct}% · الغرف ${weights.rooms_pct}%`,
    [
      criteria.district ? `الموقع: ${criteria.district}` : '',
      criteria.budget_egp ? `الميزانية: ${formatPriceM(criteria.budget_egp)}` : '',
      criteria.rooms ? `الغرف: ${criteria.rooms}` : '',
    ]
      .filter(Boolean)
      .join(' | '),
  ].filter(Boolean);

  if (matches.length === 0) {
    return `${headerParts.join('\n')}\n\nلم يتم العثور على وحدات متاحة قريبة من هذه المواصفات حالياً.`;
  }

  const lines = matches.map(({ res, unit }, idx) => {
    const line1 = `${idx + 1}) *${unit.code}* — تطابق *${res.total_score}%* (${res.match_tier})`;
    const line2 = `${unit.title} | ${unit.district} | ${unit.finishing}`;
    const line3 = `السعر: ${formatPriceM(unit.price_egp)} · ${unit.area_sqm > 0 ? `${unit.area_sqm}م² · ` : ''}${unit.rooms > 0 ? `${unit.rooms} غرف · ` : ''}${unit.floor || ''}`;
    const line4 = `التقييم: سعر ${res.price_score}% · موقع ${res.location_score}% · غرف ${res.rooms_score}%`;
    return [line1, line2, line3, line4].filter(Boolean).join('\n');
  });

  return `${headerParts.join('\n')}\n\n${lines.join('\n\n')}`;
}

export async function runWhatsAppMatchingBot(
  payload: WhatsAppMatchBotRequest
): Promise<WhatsAppMatchBotResponse> {
  const message = String(payload.message || '').trim();
  const parsedWeights = parseInlineWeightsFromMessage(message, payload.weights);
  const weights = normalizeWeights(parsedWeights);

  const parsedCriteria = {
    budget_egp:
      payload.budget_egp && payload.budget_egp > 0
        ? payload.budget_egp
        : parseBudgetFromText(message),
    district: payload.district?.trim() || parseDistrictFromText(message),
    rooms:
      payload.rooms && payload.rooms > 0 ? payload.rooms : parseRoomsFromText(message),
    finishing: payload.finishing?.trim() || parseFinishingFromText(message),
    unit_type: payload.unit_type?.trim() || parseUnitTypeFromText(message),
  };

  const allUnits = Array.isArray(payload.units) ? payload.units : [];
  const scoredList = allUnits.map((unit) => {
    const p = scorePrice(unit.price_egp, parsedCriteria.budget_egp);
    const l = scoreLocation(unit.district, unit.location_category, parsedCriteria.district);
    const r = scoreRooms(unit.rooms, parsedCriteria.rooms);

    let weighted =
      p.score * (weights.price_pct / 100) +
      l.score * (weights.location_pct / 100) +
      r.score * (weights.rooms_pct / 100);

    // Subtle bonus for explicit finishing / unit type match
    if (
      parsedCriteria.finishing &&
      normalizeAr(unit.finishing).includes(normalizeAr(parsedCriteria.finishing))
    ) {
      weighted += 3;
    }
    if (
      parsedCriteria.unit_type &&
      normalizeAr(`${unit.unit_type} ${unit.title}`).includes(normalizeAr(parsedCriteria.unit_type))
    ) {
      weighted += 4;
    }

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

    const positiveParts = [l.note, p.note, r.note].filter(Boolean);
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
        price_score: p.score,
        location_score: l.score,
        rooms_score: r.score,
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
    weights,
    matches: topCandidates.map((c) => ({ res: c.result, unit: c.unit })),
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
