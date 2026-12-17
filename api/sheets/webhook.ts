import type { IncomingMessage, ServerResponse } from 'node:http';
import {
  ingestSheetsWebhookPayload,
  verifySheetsWebhookSecret,
} from '../../server/sheetsWebhook.js';

type VercelReq = IncomingMessage & {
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

async function readJsonBody(req: VercelReq): Promise<unknown> {
  if (req.body !== undefined) {
    if (typeof req.body === 'string') {
      return JSON.parse(req.body);
    }
    return req.body;
  }
  const chunks: Buffer[] = [];
  for await (const chunk of req) {
    chunks.push(typeof chunk === 'string' ? Buffer.from(chunk) : chunk);
  }
  const raw = Buffer.concat(chunks).toString('utf8').trim();
  if (!raw) return {};
  return JSON.parse(raw);
}

export default async function handler(req: VercelReq, res: VercelRes) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-Webhook-Secret');

  if (req.method === 'OPTIONS') {
    res.statusCode = 204;
    res.end();
    return;
  }

  if (req.method !== 'POST') {
    sendJson(res, 405, { error: 'Method not allowed' });
    return;
  }

  const authCheck = verifySheetsWebhookSecret(req.headers);
  if (!authCheck.ok) {
    sendJson(res, authCheck.status || 401, { error: authCheck.error });
    return;
  }

  try {
    const body = await readJsonBody(req);
    const result = ingestSheetsWebhookPayload(body);
    sendJson(res, 200, { ok: true, ...result });
  } catch (err) {
    sendJson(res, 400, {
      error:
        err instanceof Error
          ? err.message
          : 'تعذر استقبال تحديثات Google Sheets Webhook.',
    });
  }
}
