import { bearerFromHeader } from '../../server/firebaseTokenVerify.js';
import { readRepBook } from '../../server/repSheetMirror.js';
import { getQueryParam, sendJson, type VercelReq, type VercelRes } from '../_http.js';

export default async function handler(req: VercelReq, res: VercelRes) {
  if (req.method && req.method !== 'GET') {
    sendJson(res, 405, { error: 'Method not allowed' });
    return;
  }
  const out = await readRepBook(bearerFromHeader(req.headers.authorization), {
    rep_key: getQueryParam(req, 'rep_key'),
    tab: getQueryParam(req, 'tab'),
    fresh: getQueryParam(req, 'fresh') === '1',
  });
  res.setHeader('Cache-Control', 'no-store');
  sendJson(res, out.status, out.json);
}
