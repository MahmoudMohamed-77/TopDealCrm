import { getSheetsWebhookSnapshot } from '../../server/sheetsWebhook.js';
import { getQueryParam, sendJson, type VercelReq, type VercelRes } from '../_http.js';

export default async function handler(req: VercelReq, res: VercelRes) {
  if (req.method && req.method !== 'GET' && req.method !== 'HEAD') {
    sendJson(res, 405, { error: 'Method not allowed' });
    return;
  }

  const since = getQueryParam(req, 'since');
  res.setHeader('Cache-Control', 'no-store');
  sendJson(res, 200, getSheetsWebhookSnapshot(since));
}
