import { GoogleGenAI } from '@google/genai';
import type {
  AiMatchCandidateUnit,
  AiMatchRequestPayload,
  AiMatchRequestResponse,
  AiMatchedUnitResult,
} from '../src/types.ts';

const MATCHER_MODEL = 'gemini-4-hydrogen';

function normalizeArabicText(value: string): string {
  return String(value || '')
    .toLowerCase()
    .replace(/[أإآ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/[\u064B-\u065F]/g, '')
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function extractApproxBudgetEgp(payload: AiMatchRequestPayload): number {
  if (typeof payload.budget_egp === 'number' && payload.budget_egp > 0) {
    return payload.budget_egp;
  }
  const text = payload.request_text || '';
  const millionMatch = text.match(/(\d+(?:[.,]\d+)?)\s*(?:مليون|م|million|m\b)/i);
  if (millionMatch) {
    const num = Number(millionMatch[1].replace(',', '.'));
    if (Number.isFinite(num) && num > 0 && num < 500) {
      return Math.round(num * 1_000_000);
    }
  }
  const rawMatch = text.match(/\b(\d{6,9})\b/);
  if (rawMatch) {
    const num = Number(rawMatch[1]);
    if (Number.isFinite(num) && num >= 300_000) return num;
  }
  return 0;
}

function shortlistCandidates(
  allUnits: AiMatchCandidateUnit[],
  payload: AiMatchRequestPayload,
  maxCandidates = 45
): AiMatchCandidateUnit[] {
  if (allUnits.length <= maxCandidates) {
    return allUnits;
  }

  const queryNorm = normalizeArabicText(
    [
      payload.request_text,
      payload.interest_district,
      payload.finishing,
      payload.unit_type,
    ]
      .filter(Boolean)
      .join(' ')
  );
  const tokens = queryNorm.split(' ').filter((t) => t.length >= 2);
  const targetBudget = extractApproxBudgetEgp(payload);
  const targetDistrictNorm = normalizeArabicText(payload.interest_district || '');
  const targetFinishingNorm = normalizeArabicText(payload.finishing || '');
  const targetTypeNorm = normalizeArabicText(payload.unit_type || '');

  const scored = allUnits.map((unit) => {
    let score = 0;
    const statusNorm = normalizeArabicText(unit.status);
    if (statusNorm === 'متاح') score += 30;
    else if (statusNorm === 'ايقاف بيع') score -= 20;
    else if (statusNorm === 'مباع') score -= 40;

    if (unit.is_featured) score += 4;

    const unitBlob = normalizeArabicText(
      `${unit.code} ${unit.title} ${unit.district} ${unit.location_category} ${unit.unit_type} ${unit.finishing} ${unit.floor} ${unit.public_notes}`
    );

    if (targetDistrictNorm && normalizeArabicText(unit.district).includes(targetDistrictNorm)) {
      score += 28;
    }
    if (targetFinishingNorm && normalizeArabicText(unit.finishing).includes(targetFinishingNorm)) {
      score += 18;
    }
    if (targetTypeNorm && normalizeArabicText(unit.unit_type).includes(targetTypeNorm)) {
      score += 18;
    }

    for (const token of tokens) {
      if (unitBlob.includes(token)) {
        score += 7;
      }
    }

    if (targetBudget > 0 && unit.price_egp > 0) {
      const diffRatio = Math.abs(unit.price_egp - targetBudget) / targetBudget;
      if (diffRatio <= 0.12) score += 24;
      else if (diffRatio <= 0.25) score += 14;
      else if (diffRatio <= 0.4) score += 5;
      else score -= 8;
    }

    if (payload.min_area_sqm && payload.min_area_sqm > 0 && unit.area_sqm > 0) {
      const areaDiff = Math.abs(unit.area_sqm - payload.min_area_sqm) / payload.min_area_sqm;
      if (areaDiff <= 0.15) score += 12;
      else if (areaDiff <= 0.3) score += 5;
    }

    if (payload.rooms && payload.rooms > 0 && unit.rooms > 0) {
      if (unit.rooms === payload.rooms) score += 10;
      else if (Math.abs(unit.rooms - payload.rooms) === 1) score += 4;
    }

    return { unit, score };
  });

  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, maxCandidates).map((item) => item.unit);
}

function getAiErrorStatusAndMessage(err: unknown): { status: number; message: string } {
  const raw = err instanceof Error ? err.message : String(err || 'Unknown Gemini API error');
  const lower = raw.toLowerCase();

  if (lower.includes('api_key_invalid') || lower.includes('permission_denied') || lower.includes('403')) {
    return {
      status: 403,
      message:
        'تعذر التحقق من مفتاح Gemini API. يرجى مراجعة المفتاح في لوحة الإعدادات (Settings > Secrets).',
    };
  }
  if (lower.includes('resource_exhausted') || lower.includes('429') || lower.includes('quota')) {
    return {
      status: 429,
      message: 'تم تجاوز الحد المسموح لطلبات الذكاء الاصطناعي حالياً. حاول مرة أخرى بعد قليل.',
    };
  }
  if (lower.includes('404') || lower.includes('not_found')) {
    return {
      status: 404,
      message: 'نموذج الذكاء الاصطناعي المطلوب غير متاح حالياً.',
    };
  }
  return {
    status: 502,
    message: `تعذر إتمام المطابقة عبر الذكاء الاصطناعي: ${raw}`,
  };
}

// Retry transient upstream errors with a short exponential backoff inside matchRequestWithGemini

export class AiMatcherHttpError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export async function matchRequestWithGemini(
  payload: AiMatchRequestPayload
): Promise<AiMatchRequestResponse> {
  const apiKey = (process.env.GEMINI_API_KEY || '').trim();
  if (!apiKey) {
    throw new AiMatcherHttpError(
      503,
      'مفتاح Gemini API غير مُعد على الخادم. يرجى إضافته في Settings > Secrets لتفعيل مطابقة الطلبات بالذكاء الاصطناعي.'
    );
  }

  const requestText = String(payload.request_text || '').trim();
  if (requestText.length < 3) {
    throw new AiMatcherHttpError(400, 'يرجى كتابة تفاصيل الطلب المطلوب مطابقته.');
  }

  const inputUnits = Array.isArray(payload.units) ? payload.units : [];
  if (inputUnits.length === 0) {
    throw new AiMatcherHttpError(400, 'لا توجد وحدات متاحة في الكتالوج للمطابقة حالياً.');
  }

  const candidates = shortlistCandidates(inputUnits, payload, 45);
  const candidateById = new Map<number, AiMatchCandidateUnit>();
  const candidateByCode = new Map<string, AiMatchCandidateUnit>();
  for (const u of candidates) {
    candidateById.set(u.id, u);
    candidateByCode.set(u.code.trim().toUpperCase(), u);
  }

  const compactUnits = candidates.map((u) => ({
    id: u.id,
    code: u.code,
    title: u.title,
    type: u.unit_type,
    category: u.location_category,
    district: u.district,
    finishing: u.finishing,
    status: u.status,
    area_sqm: u.area_sqm,
    floor: u.floor,
    rooms: u.rooms,
    bathrooms: u.bathrooms,
    price_egp: u.price_egp,
    down_payment_egp: u.down_payment_egp,
    installment_years: u.installment_years,
    featured: u.is_featured,
    notes: String(u.public_notes || '').slice(0, 160),
  }));

  const structuredHints = {
    client_name: payload.client_name || undefined,
    preferred_district: payload.interest_district || undefined,
    budget_egp: payload.budget_egp && payload.budget_egp > 0 ? payload.budget_egp : undefined,
    finishing: payload.finishing || undefined,
    unit_type: payload.unit_type || undefined,
    min_area_sqm: payload.min_area_sqm && payload.min_area_sqm > 0 ? payload.min_area_sqm : undefined,
    rooms: payload.rooms && payload.rooms > 0 ? payload.rooms : undefined,
  };

  const ai = new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });

  const systemInstruction = [
    'أنت مستشار عقاري خبير في شركة توب ديل للاستثمار العقاري بمدينة الشروق.',
    'مهمتك مطابقة "طلب العميل" مع أنسب الوحدات المتوفرة في قائمة الوحدات المرفقة فقط.',
    'القواعد الصارمة:',
    '1. اختر الوحدات من القائمة المرفقة فقط باستخدام نفس unit_id و unit_code بالضبط ولا تخترع أي كود أو رقم وحدة.',
    '2. أعطِ الأولوية القصوى للوحدات التي حالتها "متاح"، وتجنب ترشيح الوحدات المباعة إلا للضرورة القصوى مع تنبيه واضح.',
    '3. قيّم التطابق بناءً على: المنطقة/الكمبوند (وما يجاورها في الشروق مثل البروج، سوديك إيست، المعادي فيو، الحي السابع، الثامن، النادي)، الميزانية (مع مرونة ±20% كبديل مقترح)، التشطيب، نوع الوحدة، المساحة، الغرف، والدور.',
    '4. رتّب أفضل 1 إلى 6 وحدات من الأعلى تطابقاً للأقل، واكتب سبب التطابق (why_match) والفرق أو الملاحظة (tradeoff_note) بالعربية المصرية الواضحة والعملية للسيلز.',
    '5. اجعل match_tier واحدة من القيم الثلاث فقط: "تطابق مثالي" أو "تطابق قوي" أو "بديل مقترح".',
  ].join('\n');

  const userPrompt = JSON.stringify(
    {
      client_request_text: requestText,
      structured_filters: structuredHints,
      available_catalog_candidates: compactUnits,
    },
    null,
    2
  );

  try {
    let interaction;
    for (let attempt = 0; attempt < 2; attempt += 1) {
      try {
        interaction = await ai.interactions.create({
          model: MATCHER_MODEL,
          input: userPrompt,
          system_instruction: systemInstruction,
          generation_config: { thinking_level: 'low' },
          store: false,
          response_format: {
            type: 'text',
            mime_type: 'application/json',
            schema: {
              type: 'object',
              properties: {
                summary_ar: {
                  type: 'string',
                  description: 'ملخص عملي للسيلز حول نتائج المطابقة ونصيحة التفاوض أو العرض.',
                },
                extracted_criteria_ar: {
                  type: 'string',
                  description: 'ملخص مختصر للمعايير المستخلصة من الطلب.',
                },
                matches: {
                  type: 'array',
                  items: {
                    type: 'object',
                    properties: {
                      unit_id: {
                        type: 'integer',
                        description: 'Exact numeric id from available_catalog_candidates.',
                      },
                      unit_code: {
                        type: 'string',
                        description: 'Exact code from available_catalog_candidates.',
                      },
                      match_score: {
                        type: 'integer',
                        description: 'Match percentage between 1 and 100.',
                      },
                      match_tier: {
                        type: 'string',
                        description: 'One of: تطابق مثالي | تطابق قوي | بديل مقترح',
                      },
                      why_match: {
                        type: 'string',
                        description: 'Concise Arabic explanation of why this unit matches the request.',
                      },
                      tradeoff_note: {
                        type: 'string',
                        description: 'Minor tradeoff note in Arabic, or empty string if exact match.',
                      },
                    },
                    required: [
                      'unit_id',
                      'unit_code',
                      'match_score',
                      'match_tier',
                      'why_match',
                      'tradeoff_note',
                    ],
                  },
                },
              },
              required: ['summary_ar', 'extracted_criteria_ar', 'matches'],
            },
          },
        });
        break;
      } catch (err) {
        const msg = err instanceof Error ? err.message.toLowerCase() : '';
        const isTransient =
          msg.includes('503') ||
          msg.includes('500') ||
          msg.includes('timeout') ||
          msg.includes('econnreset') ||
          msg.includes('fetch failed');
        if (!isTransient || attempt === 1) {
          throw err;
        }
        await new Promise((r) => setTimeout(r, 700));
      }
    }

    const rawJson =
      interaction && typeof interaction === 'object' && 'output_text' in interaction
        ? interaction.output_text?.trim()
        : undefined;
    if (!rawJson) {
      throw new AiMatcherHttpError(502, 'لم يُرجع نموذج الذكاء الاصطناعي استجابة صالحة.');
    }

    const parsed = JSON.parse(rawJson) as {
      summary_ar?: string;
      extracted_criteria_ar?: string;
      matches?: Array<{
        unit_id?: number;
        unit_code?: string;
        match_score?: number;
        match_tier?: string;
        why_match?: string;
        tradeoff_note?: string;
      }>;
    };

    const seenIds = new Set<number>();
    const verifiedMatches: AiMatchedUnitResult[] = [];
    for (const m of parsed.matches || []) {
      const unitById = typeof m.unit_id === 'number' ? candidateById.get(m.unit_id) : undefined;
      const unitByCode = m.unit_code
        ? candidateByCode.get(String(m.unit_code).trim().toUpperCase())
        : undefined;
      const matchedUnit = unitById || unitByCode;
      if (!matchedUnit || seenIds.has(matchedUnit.id)) continue;
      seenIds.add(matchedUnit.id);

      const rawTier = String(m.match_tier || '').trim();
      const matchTier: AiMatchedUnitResult['match_tier'] =
        rawTier === 'تطابق مثالي' || rawTier === 'تطابق قوي' || rawTier === 'بديل مقترح'
          ? rawTier
          : Number(m.match_score) >= 85
            ? 'تطابق مثالي'
            : Number(m.match_score) >= 65
              ? 'تطابق قوي'
              : 'بديل مقترح';

      verifiedMatches.push({
        unit_id: matchedUnit.id,
        unit_code: matchedUnit.code,
        match_score: Math.max(1, Math.min(100, Math.round(Number(m.match_score) || 70))),
        match_tier: matchTier,
        why_match: String(m.why_match || '').trim() || 'وحدة مناسبة لمواصفات الطلب في مدينة الشروق.',
        tradeoff_note: String(m.tradeoff_note || '').trim(),
      });
    }

    verifiedMatches.sort((a, b) => b.match_score - a.match_score);

    return {
      summary_ar:
        String(parsed.summary_ar || '').trim() ||
        'تم تحليل الطلب ومقارنته بالوحدات المتاحة في الكتالوج.',
      extracted_criteria_ar:
        String(parsed.extracted_criteria_ar || '').trim() || requestText,
      matches: verifiedMatches.slice(0, 6),
      candidate_count: candidates.length,
      model: MATCHER_MODEL,
    };
  } catch (err) {
    if (err instanceof AiMatcherHttpError) throw err;
    const mapped = getAiErrorStatusAndMessage(err);
    throw new AiMatcherHttpError(mapped.status, mapped.message);
  }
}
