import { AiMatcherHttpError, matchRequestWithGemini } from '../../server/aiMatcher.js';
import { createInitialUnits } from '../../server/seedData.js';
import type { AiMatchCandidateUnit } from '../../src/types.js';
import { readJsonBody, sendJson, type VercelReq, type VercelRes } from '../_http.js';

let cachedFallbackUnits: AiMatchCandidateUnit[] | null = null;
function getFallbackUnits(): AiMatchCandidateUnit[] {
  if (!cachedFallbackUnits) {
    cachedFallbackUnits = createInitialUnits();
  }
  return cachedFallbackUnits;
}

export default async function handler(req: VercelReq, res: VercelRes) {
  if (req.method !== 'POST') {
    sendJson(res, 405, { error: 'Method not allowed' });
    return;
  }

  try {
    const body = await readJsonBody(req);
    const bodyUnits = Array.isArray(body.units)
      ? (body.units as AiMatchCandidateUnit[])
      : [];
    const clientUnits = bodyUnits.length > 0 ? bodyUnits : getFallbackUnits();

    const result = await matchRequestWithGemini({
      request_text: String(body.request_text || ''),
      client_name: body.client_name ? String(body.client_name) : undefined,
      interest_district: body.interest_district ? String(body.interest_district) : undefined,
      budget_egp: body.budget_egp !== undefined ? Number(body.budget_egp) : undefined,
      finishing: body.finishing ? String(body.finishing) : undefined,
      unit_type: body.unit_type ? String(body.unit_type) : undefined,
      min_area_sqm: body.min_area_sqm !== undefined ? Number(body.min_area_sqm) : undefined,
      rooms: body.rooms !== undefined ? Number(body.rooms) : undefined,
      units: clientUnits,
    });
    sendJson(res, 200, result);
  } catch (err) {
    if (err instanceof AiMatcherHttpError) {
      sendJson(res, err.status, { error: err.message });
      return;
    }
    sendJson(res, 500, {
      error:
        err instanceof Error
          ? err.message
          : 'حدث خطأ غير متوقع أثناء مطابقة الطلب بالذكاء الاصطناعي.',
    });
  }
}
