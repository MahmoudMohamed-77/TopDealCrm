import { bearerFromHeader } from '../../server/firebaseTokenVerify.js';
import { lookupUnitOwnerPhone } from '../../server/unitPhoneLookup.js';
import { readJsonBody, sendJson, type VercelReq, type VercelRes } from '../_http.js';

export default async function handler(req: VercelReq, res: VercelRes) {
  if (req.method !== 'POST') {
    sendJson(res, 405, { error: 'Method not allowed' });
    return;
  }
  const body = (await readJsonBody(req)) as { unit_code?: string; reason?: string };
  const out = await lookupUnitOwnerPhone(bearerFromHeader(req.headers.authorization), body);
  res.setHeader('Cache-Control', 'no-store');
  sendJson(res, out.status, out.json);
}
