import { bearerFromHeader } from '../../server/firebaseTokenVerify.js';
import { appendRepSheetEntry, type RepSheetAppendBody } from '../../server/repSheetWriter.js';
import { readJsonBody, sendJson, type VercelReq, type VercelRes } from '../_http.js';

export default async function handler(req: VercelReq, res: VercelRes) {
  if (req.method !== 'POST') {
    sendJson(res, 405, { error: 'Method not allowed' });
    return;
  }
  const body = (await readJsonBody(req)) as RepSheetAppendBody;
  const out = await appendRepSheetEntry(bearerFromHeader(req.headers.authorization), body);
  sendJson(res, out.status, out.json);
}
