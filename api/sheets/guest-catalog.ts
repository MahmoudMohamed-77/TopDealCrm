import { PublicSheetHttpError } from '../../server/publicSheetsProxy.js';
import { readGuestCatalogWorkbook } from '../../server/workbookAccess.js';
import { sendJson, type VercelReq, type VercelRes } from '../_http.js';

/** Guest (VIEWER) catalog: mother sheet inventory with allow-listed columns only (no owner data). */
export default async function handler(req: VercelReq, res: VercelRes) {
  if (req.method && req.method !== 'GET' && req.method !== 'HEAD') {
    sendJson(res, 405, { error: 'Method not allowed' });
    return;
  }
  try {
    const workbook = await readGuestCatalogWorkbook();
    res.setHeader('Cache-Control', 'no-store');
    sendJson(res, 200, workbook);
  } catch (err) {
    const status = err instanceof PublicSheetHttpError ? err.status : 502;
    sendJson(res, status, { error: err instanceof Error ? err.message : 'تعذر تحميل الوحدات.' });
  }
}
