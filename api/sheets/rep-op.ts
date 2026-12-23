import { bearerFromHeader } from '../../server/firebaseTokenVerify.js';
import { repSheetOp, type RepOpBody } from '../../server/repSheetMirror.js';
import { readJsonBody, sendJson, type VercelReq, type VercelRes } from '../_http.js';

export default async function handler(req: VercelReq, res: VercelRes) {
  if (req.method !== 'POST') {
    sendJson(res, 405, { error: 'Method not allowed' });
    return;
  }
  const body = (await readJsonBody(req)) as RepOpBody;
  const out = await repSheetOp(bearerFromHeader(req.headers.authorization), body);
  sendJson(res, out.status, out.json);
}
