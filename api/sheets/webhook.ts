import {
  ingestSheetsWebhookPayload,
  verifySheetsWebhookSecret,
} from '../../server/sheetsWebhook.js';
import { readJsonBody, sendJson, type VercelReq, type VercelRes } from '../_http.js';

export default async function handler(req: VercelReq, res: VercelRes) {
  if (req.method !== 'POST') {
    sendJson(res, 405, { error: 'Method not allowed' });
    return;
  }

  const check = verifySheetsWebhookSecret(req.headers);
  if (!check.ok) {
    sendJson(res, check.status || 401, { error: check.error || 'Unauthorized' });
    return;
  }

  try {
    const body = await readJsonBody(req);
    const summary = ingestSheetsWebhookPayload(body);
    sendJson(res, 200, { ok: true, ...summary });
  } catch (err) {
    sendJson(res, 400, {
      error: err instanceof Error ? err.message : 'تعذر معالجة تحديث الشيت الوارد.',
    });
  }
}
