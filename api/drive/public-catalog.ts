import type { IncomingMessage, ServerResponse } from 'node:http';
import {
  crawlPublicDriveCatalog,
  DEFAULT_PUBLIC_DRIVE_FOLDER_ID,
  sanitizeDriveFolderId,
} from '../../server/drivePublicProxy.js';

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

function getQueryParam(req: VercelReq, key: string): string {
  const fromQuery = req.query?.[key];
  if (Array.isArray(fromQuery)) return String(fromQuery[0] ?? '').trim();
  if (typeof fromQuery === 'string') return fromQuery.trim();
  if (req.url) {
    try {
      const parsed = new URL(req.url, 'http://localhost');
      return String(parsed.searchParams.get(key) ?? '').trim();
    } catch {
      return '';
    }
  }
  return '';
}

export default async function handler(req: VercelReq, res: VercelRes) {
  if (req.method && req.method !== 'GET' && req.method !== 'HEAD') {
    sendJson(res, 405, { error: 'Method not allowed' });
    return;
  }

  try {
    const requested = getQueryParam(req, 'folderId') || getQueryParam(req, 'url');
    const folderId = sanitizeDriveFolderId(requested) || DEFAULT_PUBLIC_DRIVE_FOLDER_ID;
    const refreshParam = getQueryParam(req, 'refresh');
    const forceRefresh = refreshParam === '1' || refreshParam === 'true';

    const data = await crawlPublicDriveCatalog(folderId, forceRefresh);
    if (!forceRefresh) {
      res.setHeader('Cache-Control', 's-maxage=300, stale-while-revalidate=600');
    } else {
      res.setHeader('Cache-Control', 'no-store');
    }
    sendJson(res, 200, data);
  } catch (err) {
    sendJson(res, 502, {
      error:
        err instanceof Error
          ? err.message
          : 'تعذر قراءة مجلد Google Drive. تأكد من أن المجلد مشترك للقراءة أو سجل الدخول بحساب Google.',
    });
  }
}
