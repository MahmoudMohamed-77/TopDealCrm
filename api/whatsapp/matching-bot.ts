import { createInitialUnits } from '../../server/seedData.js';
import { runWhatsAppMatchingBot } from '../../server/whatsappMatchBot.js';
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
    const rawWeights =
      body.weights && typeof body.weights === 'object'
        ? (body.weights as Record<string, unknown>)
        : {};

    const result = await runWhatsAppMatchingBot({
      message: String(body.message || ''),
      budget_egp: body.budget_egp !== undefined ? Number(body.budget_egp) : undefined,
      district: body.district ? String(body.district) : undefined,
      rooms: body.rooms !== undefined ? Number(body.rooms) : undefined,
      finishing: body.finishing ? String(body.finishing) : undefined,
      unit_type: body.unit_type ? String(body.unit_type) : undefined,
      area_sqm: body.area_sqm !== undefined ? Number(body.area_sqm) : undefined,
      bathrooms: body.bathrooms !== undefined ? Number(body.bathrooms) : undefined,
      location_category: body.location_category ? String(body.location_category) : undefined,
      weights: {
        price: Number(rawWeights.price ?? 40),
        location: Number(rawWeights.location ?? 35),
        rooms: Number(rawWeights.rooms ?? 25),
      },
      units: clientUnits,
      use_ai: body.use_ai !== false,
    });
    sendJson(res, 200, result);
  } catch (err) {
    sendJson(res, 500, {
      error:
        err instanceof Error
          ? err.message
          : 'تعذر تشغيل بوت مطابقة الطلبات حالياً.',
    });
  }
}
