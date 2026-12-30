import crypto from 'node:crypto';
import type { IncomingMessage } from 'node:http';

const JWT_SECRET = process.env.JWT_SECRET || 'cricket-score-dev-secret-change-in-prod';
const SUPABASE_JWT_SECRET = process.env.SUPABASE_JWT_SECRET || '';
const TOKEN_TTL_SECONDS = 60 * 60 * 24 * 30; // 30 days

export interface AuthPayload {
  sub: string;
  email: string;
  name: string;
  provider: 'local' | 'supabase' | 'firebase';
  exp: number;
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string | null): boolean {
  if (!storedHash || !storedHash.includes(':')) return false;
  const [salt, key] = storedHash.split(':');
  const derived = crypto.scryptSync(password, salt, 64);
  const expected = Buffer.from(key, 'hex');
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

export function hashToken(raw: string): string {
  return crypto.createHash('sha256').update(raw).digest('hex');
}

function base64UrlEncode(input: string | Buffer): string {
  return Buffer.from(input)
    .toString('base64')
    .replace(/=/g, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_');
}

function base64UrlDecode(input: string): string {
  const padded = input.replace(/-/g, '+').replace(/_/g, '/');
  return Buffer.from(padded, 'base64').toString('utf8');
}

export function signToken(user: { id: string; email: string; name: string }): string {
  const header = base64UrlEncode(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const payload: AuthPayload = {
    sub: user.id,
    email: user.email,
    name: user.name,
    provider: 'local',
    exp: Math.floor(Date.now() / 1000) + TOKEN_TTL_SECONDS,
  };
  const body = base64UrlEncode(JSON.stringify(payload));
  const signature = crypto
    .createHmac('sha256', JWT_SECRET)
    .update(`${header}.${body}`)
    .digest('base64url');
  return `${header}.${body}.${signature}`;
}

function verifyHs256Jwt(token: string, secret: string): Record<string, unknown> | null {
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [header, body, sig] = parts;
  const expected = crypto
    .createHmac('sha256', secret)
    .update(`${header}.${body}`)
    .digest('base64url');
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const parsed = JSON.parse(base64UrlDecode(body)) as Record<string, unknown>;
    if (typeof parsed.exp === 'number' && parsed.exp < Math.floor(Date.now() / 1000)) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function verifyToken(token: string): AuthPayload | null {
  const local = verifyHs256Jwt(token, JWT_SECRET);
  if (local && typeof local.sub === 'string' && typeof local.email === 'string') {
    return {
      sub: local.sub,
      email: local.email,
      name: typeof local.name === 'string' ? local.name : local.email.split('@')[0],
      provider: 'local',
      exp: typeof local.exp === 'number' ? local.exp : 0,
    };
  }
  if (SUPABASE_JWT_SECRET) {
    const supa = verifyHs256Jwt(token, SUPABASE_JWT_SECRET);
    if (supa && typeof supa.sub === 'string') {
      const meta = (supa.user_metadata ?? {}) as Record<string, unknown>;
      const email = typeof supa.email === 'string' ? supa.email : '';
      return {
        sub: supa.sub,
        email,
        name: typeof meta.name === 'string' ? meta.name : email.split('@')[0] || 'User',
        provider: 'supabase',
        exp: typeof supa.exp === 'number' ? supa.exp : 0,
      };
    }
  }
  return null;
}

export function extractBearerToken(req: IncomingMessage): string | null {
  const auth = req.headers.authorization;
  if (auth && auth.startsWith('Bearer ')) {
    return auth.slice(7).trim();
  }
  return null;
}
