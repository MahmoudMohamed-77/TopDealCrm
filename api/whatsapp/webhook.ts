import { createInitialUnits } from '../../server/seedData.js';
import { runWhatsAppMatchingBot } from '../../server/whatsappMatchBot.js';
import type { AiMatchCandidateUnit } from '../../src/types.js';
import {
  getQueryParam,
  readJsonBody,
  sendJson,
  sendText,
  type VercelReq,
  type VercelRes,
} from '../_http.js';

let cachedFallbackUnits: AiMatchCandidateUnit[] | null = null;
function getFallbackUnits(): AiMatchCandidateUnit[] {
  if (!cachedFallbackUnits) {
    cachedFallbackUnits = createInitialUnits();
  }
  return cachedFallbackUnits;
}

export default async function handler(req: VercelReq, res: VercelRes) {
  if (req.method === 'GET' || req.method === 'HEAD') {
    const mode = getQueryParam(req, 'hub.mode');
    const token = getQueryParam(req, 'hub.verify_token');
    const challenge = getQueryParam(req, 'hub.challenge');
    const expectedToken = (process.env.WHATSAPP_VERIFY_TOKEN || 'topdeal_match_bot').trim();
    if (mode === 'subscribe' && token === expectedToken) {
      sendText(res, 200, challenge || 'OK');
      return;
    }
    sendJson(res, 403, { error: 'Invalid WhatsApp webhook verify token' });
    return;
  }

  if (req.method !== 'POST') {
    sendJson(res, 405, { error: 'Method not allowed' });
    return;
  }

  try {
    const body = await readJsonBody(req);
    const entry = Array.isArray(body.entry)
      ? (body.entry[0] as Record<string, unknown> | undefined)
      : undefined;
    const changes = Array.isArray(entry?.changes)
      ? (entry.changes[0] as Record<string, unknown> | undefined)
      : undefined;
    const value =
      changes?.value && typeof changes.value === 'object'
        ? (changes.value as Record<string, unknown>)
        : undefined;
    const messages = Array.isArray(value?.messages)
      ? (value.messages[0] as Record<string, unknown> | undefined)
      : undefined;
    const textObj =
      messages?.text && typeof messages.text === 'object'
        ? (messages.text as Record<string, unknown>)
        : undefined;

    const metaMessage = String(textObj?.body || '');
    const metaFrom = String(messages?.from || '');
    const incomingText = String(
      metaMessage || body.Body || body.text || body.message || ''
    ).trim();
    const senderPhone = String(metaFrom || body.From || body.from || '').trim();

    if (!incomingText) {
      sendJson(res, 200, { ok: true, ignored: true });
      return;
    }

    const rawWeights =
      body.weights && typeof body.weights === 'object'
        ? (body.weights as Record<string, unknown>)
        : {};
    const bodyUnits = Array.isArray(body.units)
      ? (body.units as AiMatchCandidateUnit[])
      : [];

    const result = await runWhatsAppMatchingBot({
      message: incomingText,
      weights: {
        price: Number(rawWeights.price ?? 40),
        location: Number(rawWeights.location ?? 35),
        rooms: Number(rawWeights.rooms ?? 25),
      },
      units: bodyUnits.length > 0 ? bodyUnits : getFallbackUnits(),
      use_ai: true,
    });

    const waToken = (process.env.WHATSAPP_ACCESS_TOKEN || '').trim();
    const waPhoneId = (process.env.WHATSAPP_PHONE_NUMBER_ID || '').trim();
    let sentViaCloudApi = false;
    if (waToken && waPhoneId && senderPhone) {
      const apiResp = await fetch(
        `https://graph.facebook.com/v21.0/${encodeURIComponent(waPhoneId)}/messages`,
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${waToken}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            messaging_product: 'whatsapp',
            to: senderPhone.replace(/\D/g, ''),
            type: 'text',
            text: { body: result.whatsapp_reply_text },
          }),
          signal: AbortSignal.timeout(15_000),
        }
      );
      sentViaCloudApi = apiResp.ok;
    }

    sendJson(res, 200, {
      ok: true,
      from: senderPhone || null,
      sent_via_cloud_api: sentViaCloudApi,
      reply_text: result.whatsapp_reply_text,
      matches: result.matches,
      parsed_criteria: result.parsed_criteria,
    });
  } catch (err) {
    sendJson(res, 500, {
      error: err instanceof Error ? err.message : 'Webhook matching error',
    });
  }
}
