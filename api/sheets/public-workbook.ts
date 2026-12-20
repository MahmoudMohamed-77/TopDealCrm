import { bearerFromHeader } from '../../server/firebaseTokenVerify.js';
import { PublicSheetHttpError } from '../../server/publicSheetsProxy.js';
import { readWorkbookForRequest } from '../../server/workbookAccess.js';
import { getQueryParam, sendJson, type VercelReq, type VercelRes } from '../_http.js';

export default async function handler(req: VercelReq, res: VercelRes) {
  if (req.method && req.method !== 'GET' && req.method !== 'HEAD') {
    sendJson(res, 405, { error: 'Method not allowed' });
    return;
  }

  try {
    const urlOrId = getQueryParam(req, 'url') || getQueryParam(req, 'spreadsheetId');
    const workbook = await readWorkbookForRequest(bearerFromHeader(req.headers.authorization), urlOrId);
    res.setHeader('Cache-Control', 'no-store');
    sendJson(res, 200, workbook);
  } catch (err) {
    if (err instanceof PublicSheetHttpError) {
      sendJson(res, err.status, { error: err.message });
      return;
    }
    sendJson(res, 502, {
      error:
        err instanceof Error
          ? err.message
          : 'تعذر قراءة جدول البيانات من Google Sheets.',
    });
  }
}
