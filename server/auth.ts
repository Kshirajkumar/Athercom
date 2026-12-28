import crypto from 'node:crypto';
import { createRemoteJWKSet, jwtVerify } from 'jose';
import type { NextFunction, Request, Response } from 'express';

declare global {
  var _campusSessionSecret: string | undefined;
}

const COOKIE_NAME = 'cc_session';
const SESSION_TTL_SEC = 60 * 60 * 24 * 30; // 30 days

function getSessionSecret(): string {
  const configured = (process.env.SESSION_SECRET || process.env.AUTH_SECRET || '').trim();
  if (configured.length >= 16) return configured;
  if (!global._campusSessionSecret) {
    global._campusSessionSecret = crypto.randomBytes(32).toString('hex');
  }
  return global._campusSessionSecret;
}

export async function hashPassword(password: string): Promise<string> {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = await new Promise<Buffer>((resolve, reject) => {
    crypto.scrypt(password, salt, 64, (err, key) => {
      if (err) reject(err);
      else resolve(key);
    });
  });
  return `${salt}:${derived.toString('hex')}`;
}

export async function verifyPassword(password: string, storedHash: string): Promise<boolean> {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, expectedHex] = parts;
  if (!salt || !expectedHex) return false;
  const expected = Buffer.from(expectedHex, 'hex');
  const derived = await new Promise<Buffer>((resolve, reject) => {
    crypto.scrypt(password, salt, expected.length, (err, key) => {
      if (err) reject(err);
      else resolve(key);
    });
  });
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

export interface SessionPayload {
  uid: string;
  tv: number;
  exp: number;
}

export function signSessionToken(uid: string, tokenVersion: number): string {
  const payload: SessionPayload = {
    uid,
    tv: tokenVersion,
    exp: Math.floor(Date.now() / 1000) + SESSION_TTL_SEC,
  };
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', getSessionSecret())
    .update(encoded)
    .digest('base64url');
  return `${encoded}.${sig}`;
}

export function verifySessionToken(token: string): SessionPayload | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  if (!encoded || !sig) return null;
  const expectedSig = crypto
    .createHmac('sha256', getSessionSecret())
    .update(encoded)
    .digest('base64url');
  const a = Buffer.from(sig, 'utf8');
  const b = Buffer.from(expectedSig, 'utf8');
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return null;
  }
  try {
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as SessionPayload;
    if (!parsed || typeof parsed.uid !== 'string' || typeof parsed.exp !== 'number') {
      return null;
    }
    if (parsed.exp < Math.floor(Date.now() / 1000)) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function parseCookieHeader(header: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!header) return out;
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const k = part.slice(0, idx).trim();
    const v = part.slice(idx + 1).trim();
    if (k) out[k] = decodeURIComponent(v);
  }
  return out;
}

export function extractTokenFromRequest(req: Request): { token: string | null; viaCookie: boolean } {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    const bearer = authHeader.slice('Bearer '.length).trim();
    if (bearer) return { token: bearer, viaCookie: false };
  }
  const cookies = parseCookieHeader(req.headers.cookie);
  if (cookies[COOKIE_NAME]) {
    return { token: cookies[COOKIE_NAME], viaCookie: true };
  }
  return { token: null, viaCookie: false };
}

function isHttpsRequest(req: Request): boolean {
  const proto = req.headers['x-forwarded-proto'];
  if (typeof proto === 'string' && proto.split(',')[0].trim() === 'https') return true;
  return Boolean(req.secure);
}

export function setSessionCookie(res: Response, req: Request, token: string): void {
  const secure = isHttpsRequest(req);
  const parts = [
    `${COOKIE_NAME}=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    `Max-Age=${SESSION_TTL_SEC}`,
  ];
  if (secure) {
    parts.push('Secure', 'SameSite=None', 'Partitioned');
  } else {
    parts.push('SameSite=Lax');
  }
  res.setHeader('Set-Cookie', parts.join('; '));
}

export function clearSessionCookie(res: Response, req: Request): void {
  const secure = isHttpsRequest(req);
  const parts = [`${COOKIE_NAME}=`, 'Path=/', 'HttpOnly', 'Max-Age=0'];
  if (secure) {
    parts.push('Secure', 'SameSite=None', 'Partitioned');
  } else {
    parts.push('SameSite=Lax');
  }
  res.setHeader('Set-Cookie', parts.join('; '));
}

export function verifySameOriginMutation(req: Request, res: Response, next: NextFunction): void {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) {
    next();
    return;
  }
  const { viaCookie } = extractTokenFromRequest(req);
  if (!viaCookie) {
    next();
    return;
  }
  const requestedWith = req.headers['x-requested-with'];
  if (requestedWith === 'CampusChat') {
    next();
    return;
  }
  const origin = req.headers.origin;
  const host = (req.headers['x-forwarded-host'] as string | undefined) || req.headers.host;
  if (origin && host) {
    try {
      const originHost = new URL(origin).host;
      if (originHost === host.split(',')[0].trim()) {
        next();
        return;
      }
    } catch {
      // Fall through to reject
    }
  }
  res.status(403).json({ error: 'Forbidden: Invalid request origin.' });
}

export function getGoogleClientId(): string {
  return (process.env.GOOGLE_CLIENT_ID || process.env.VITE_GOOGLE_CLIENT_ID || '').trim();
}

export async function verifyGoogleIdToken(
  idToken: string
): Promise<{ email: string; name: string; emailVerified: boolean } | null> {
  const expectedAud = getGoogleClientId();
  if (!expectedAud) return null;
  const url = `https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(idToken)}`;
  const resp = await fetch(url);
  if (!resp.ok) return null;
  const data = (await resp.json()) as {
    aud?: string;
    email?: string;
    email_verified?: string | boolean;
    name?: string;
  };
  if (data.aud !== expectedAud || !data.email) return null;
  const verified = data.email_verified === true || data.email_verified === 'true';
  if (!verified) return null;
  return {
    email: data.email.trim().toLowerCase(),
    name: (data.name || data.email.split('@')[0] || 'Student').trim().slice(0, 60),
    emailVerified: true,
  };
}

export function getNeonAuthUrl(): string {
  return (
    process.env.NEON_AUTH_BASE_URL ||
    process.env.NEON_AUTH_URL ||
    process.env.VITE_NEON_AUTH_URL ||
    ''
  )
    .trim()
    .replace(/\/+$/, '');
}

export function getNeonAuthJwksUrl(): string {
  const explicit = (process.env.NEON_AUTH_JWKS_URL || '').trim();
  if (explicit) return explicit;
  const authUrl = getNeonAuthUrl();
  return authUrl ? `${authUrl}/.well-known/jwks.json` : '';
}

export function getNeonDataApiUrl(): string {
  return (process.env.NEON_DATA_API_URL || process.env.VITE_NEON_DATA_API_URL || '')
    .trim()
    .replace(/\/+$/, '');
}

export function getNeonRealtimeUrl(): string {
  return (process.env.NEON_REALTIME_URL || process.env.VITE_NEON_REALTIME_URL || '')
    .trim()
    .replace(/\/+$/, '');
}

let cachedJwksUrl = '';
let cachedJwksSet: ReturnType<typeof createRemoteJWKSet> | null = null;

function getNeonJwksSet(jwksUrl: string): ReturnType<typeof createRemoteJWKSet> {
  if (!cachedJwksSet || cachedJwksUrl !== jwksUrl) {
    cachedJwksUrl = jwksUrl;
    cachedJwksSet = createRemoteJWKSet(new URL(jwksUrl));
  }
  return cachedJwksSet;
}

export interface VerifiedNeonAuthUser {
  uid: string;
  email: string;
  name: string;
  emailVerified: boolean;
}

export async function verifyNeonAuthJwt(token: string): Promise<VerifiedNeonAuthUser | null> {
  const jwksUrl = getNeonAuthJwksUrl();
  if (!jwksUrl || !token || token.split('.').length !== 3) {
    return null;
  }
  try {
    const jwks = getNeonJwksSet(jwksUrl);
    const { payload } = await jwtVerify(token, jwks);
    const uid = typeof payload.sub === 'string' ? payload.sub.trim() : '';
    if (!uid) return null;

    const rawEmail =
      typeof payload.email === 'string' && payload.email.includes('@')
        ? payload.email.trim().toLowerCase()
        : `${uid}@neon-auth.local`;
    const rawName =
      typeof payload.name === 'string' && payload.name.trim().length > 0
        ? payload.name.trim().slice(0, 60)
        : rawEmail.split('@')[0] || 'Student';
    const emailVerified =
      payload.email_verified === true || payload.email_verified === 'true' ||
      payload.emailVerified === true || payload.emailVerified === 'true';

    return {
      uid,
      email: rawEmail,
      name: rawName,
      emailVerified,
    };
  } catch {
    return null;
  }
}

