import type { IncomingMessage, ServerResponse } from 'node:http';
import {
  fetchPublicGoogleWorkbook,
  PublicSheetHttpError,
} from '../../server/publicSheetsProxy.js';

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
    const rawUrl = getQueryParam(req, 'url') || getQueryParam(req, 'id');
    const data = await fetchPublicGoogleWorkbook(rawUrl);
    res.setHeader('Cache-Control', 'no-store');
    sendJson(res, 200, data);
  } catch (err) {
    if (err instanceof PublicSheetHttpError) {
      sendJson(res, err.status, { error: err.message });
      return;
    }
    sendJson(res, 502, {
      error:
        err instanceof Error
          ? err.message
          : 'تعذر قراءة الشيت المشترك من Google Sheets.',
    });
  }
}
