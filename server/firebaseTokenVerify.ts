/**
 * Verify a Firebase Auth ID token (RS256) without extra dependencies, using Google's
 * public signing certificates. Returns the signed-in user's verified email.
 */
import crypto from 'node:crypto';
import firebaseConfig from '../firebase-applet-config.json' with { type: 'json' };

const CERTS_URL =
  'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com';

let certCache: { certs: Record<string, string>; expiresAt: number } | null = null;

async function getCerts(): Promise<Record<string, string>> {
  if (certCache && certCache.expiresAt > Date.now()) return certCache.certs;
  const res = await fetch(CERTS_URL, { signal: AbortSignal.timeout(10_000) });
  if (!res.ok) throw new Error('تعذر تحميل مفاتيح التحقق من Google.');
  const certs = (await res.json()) as Record<string, string>;
  const maxAge = Number((res.headers.get('cache-control') || '').match(/max-age=(\d+)/)?.[1] || 3600);
  certCache = { certs, expiresAt: Date.now() + maxAge * 1000 };
  return certs;
}

const fromB64url = (s: string) => Buffer.from(s.replace(/-/g, '+').replace(/_/g, '/'), 'base64');

export class AuthError extends Error {
  status = 401;
}

export async function verifyFirebaseIdToken(token: string): Promise<{ uid: string; email: string }> {
  const projectId = (firebaseConfig as { projectId: string }).projectId;
  const parts = String(token || '').split('.');
  if (parts.length !== 3) throw new AuthError('سجّل الدخول أولاً.');
  const [h, p, sig] = parts;
  const parseJson = <T,>(part: string): T => {
    try {
      return JSON.parse(fromB64url(part).toString('utf8')) as T;
    } catch {
      throw new AuthError('توكن غير صالح — سجّل الدخول مرة أخرى.');
    }
  };
  const header = parseJson<{ alg?: string; kid?: string }>(h);
  const payload = parseJson<{
    aud?: string;
    iss?: string;
    exp?: number;
    iat?: number;
    sub?: string;
    email?: string;
    email_verified?: boolean;
  }>(p);
  if (header.alg !== 'RS256' || !header.kid) throw new AuthError('توكن غير صالح.');
  const certs = await getCerts();
  const cert = certs[header.kid];
  if (!cert) throw new AuthError('توكن غير صالح (مفتاح غير معروف).');
  const ok = crypto.createVerify('RSA-SHA256').update(`${h}.${p}`).verify(cert, fromB64url(sig));
  if (!ok) throw new AuthError('توكن غير صالح (توقيع).');
  const now = Math.floor(Date.now() / 1000);
  if (payload.aud !== projectId || payload.iss !== `https://securetoken.google.com/${projectId}`) {
    throw new AuthError('توكن لمشروع مختلف.');
  }
  if (!payload.exp || payload.exp < now - 30) throw new AuthError('انتهت الجلسة — سجّل الدخول مرة أخرى.');
  if (!payload.sub) throw new AuthError('توكن بدون مستخدم.');
  if (!payload.email || payload.email_verified === false) throw new AuthError('البريد غير مؤكد.');
  return { uid: payload.sub, email: payload.email.toLowerCase() };
}

export function bearerFromHeader(value: string | string[] | undefined): string {
  const v = Array.isArray(value) ? value[0] : value || '';
  return v.startsWith('Bearer ') ? v.slice(7).trim() : '';
}
