import type { IncomingMessage, ServerResponse } from 'node:http';
import {
  fetchPublicDriveFolderMedia,
  sanitizeDriveFolderId,
} from '../../../server/drivePublicProxy.js';

type VercelReq = IncomingMessage & {
  query?: Record<string, string | string[] | undefined>;
};

type VercelRes = ServerResponse & {
  status?: (code: number) => VercelRes;
  json?: (body: unknown) => void;
};

function sendJson(res: VercelRes, statusCode: number, payload: unknown) {
  if (typeof res.status === 'function' && typeof res.json === 'function') {
    res.status(statusCode);
    res.json(payload);
    return;
  }
  res.statusCode = statusCode;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify(payload));
}

function getFolderIdParam(req: VercelReq): string {
  const qVal = req.query?.folderId;
  if (Array.isArray(qVal)) return String(qVal[0] ?? '').trim();
  if (typeof qVal === 'string') return qVal.trim();
  if (req.url) {
    const pathPart = req.url.split('?')[0] || '';
    const segments = pathPart.split('/').filter(Boolean);
    return decodeURIComponent(segments[segments.length - 1] || '');
  }
  return '';
}

export default async function handler(req: VercelReq, res: VercelRes) {
  if (req.method && req.method !== 'GET' && req.method !== 'HEAD') {
    sendJson(res, 405, { error: 'Method not allowed' });
    return;
  }

  try {
    const folderId = sanitizeDriveFolderId(getFolderIdParam(req));
    if (!folderId) {
      sendJson(res, 400, { error: 'معرّف مجلد Google Drive غير صالح.' });
      return;
    }
    const data = await fetchPublicDriveFolderMedia(folderId);
    res.setHeader('Cache-Control', 's-maxage=300, stale-while-revalidate=600');
    sendJson(res, 200, data);
  } catch (err) {
    sendJson(res, 502, {
      error:
        err instanceof Error
          ? err.message
          : 'تعذر تحميل الصور والفيديوهات من Google Drive.',
    });
  }
}
