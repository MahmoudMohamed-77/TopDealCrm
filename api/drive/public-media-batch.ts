import type { IncomingMessage, ServerResponse } from 'node:http';
import { fetchPublicDriveMediaBatch } from '../../server/drivePublicProxy.js';

type VercelReq = IncomingMessage & {
  query?: Record<string, string | string[] | undefined>;
  body?: unknown;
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

async function readJsonBody(req: VercelReq): Promise<Record<string, unknown>> {
  if (req.body && typeof req.body === 'object' && !Buffer.isBuffer(req.body)) {
    return req.body as Record<string, unknown>;
  }
  if (typeof req.body === 'string') {
    try {
      return JSON.parse(req.body) as Record<string, unknown>;
    } catch {
      return {};
    }
  }
  if (Buffer.isBuffer(req.body)) {
    try {
      return JSON.parse(req.body.toString('utf8')) as Record<string, unknown>;
    } catch {
      return {};
    }
  }
  const chunks: Buffer[] = [];
  for await (const chunk of req) {
    chunks.push(typeof chunk === 'string' ? Buffer.from(chunk) : chunk);
  }
  if (chunks.length === 0) return {};
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8')) as Record<string, unknown>;
  } catch {
    return {};
  }
}

export default async function handler(req: VercelReq, res: VercelRes) {
  if (req.method === 'GET' || req.method === 'HEAD') {
    try {
      const idsParam = getQueryParam(req, 'ids');
      const folderIds = idsParam
        .split(',')
        .map((x) => x.trim())
        .filter(Boolean)
        .slice(0, 24);
      const fastParam = getQueryParam(req, 'fast');
      const fast = fastParam === '1' || fastParam === 'true';

      const results = await fetchPublicDriveMediaBatch(folderIds, fast);
      // Edge-cache batch results on Vercel CDN for 10 min (stale-while-revalidate 30 min)
      res.setHeader('Cache-Control', 'public, s-maxage=600, stale-while-revalidate=1800');
      sendJson(res, 200, { results });
    } catch (err) {
      sendJson(res, 502, {
        error:
          err instanceof Error ? err.message : 'تعذر تحميل دفعة الوسائط من Google Drive.',
      });
    }
    return;
  }

  if (req.method !== 'POST') {
    sendJson(res, 405, { error: 'Method not allowed' });
    return;
  }

  try {
    const body = await readJsonBody(req);
    const rawIds = Array.isArray(body?.folderIds) ? body.folderIds : [];
    const folderIds = rawIds.map((x: unknown) => String(x || '')).slice(0, 24);
    const fast = Boolean(body?.fast);
    const results = await fetchPublicDriveMediaBatch(folderIds, fast);
    sendJson(res, 200, { results });
  } catch (err) {
    sendJson(res, 502, {
      error:
        err instanceof Error ? err.message : 'تعذر تحميل دفعة الوسائط من Google Drive.',
    });
  }
}
