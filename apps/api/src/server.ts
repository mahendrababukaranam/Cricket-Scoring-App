import crypto from 'node:crypto';
import http from 'node:http';
import { computeMatchState, mergeDeliveryEvents } from '@cricket/engine';
import type { DeliveryEvent, MatchConfig } from '@cricket/engine';
import {
  extractBearerToken,
  hashPassword,
  hashToken,
  signToken,
  verifyPassword,
  verifyToken,
} from './auth.js';
import { CricketDatabase } from './db.js';
import { RealtimeSyncHub } from './ws.js';

const PORT = Number(process.env.PORT || 4000);
const CORS_ORIGIN = process.env.CORS_ORIGIN || '*';

const db = new CricketDatabase();

function setCors(res: http.ServerResponse): void {
  res.setHeader('Access-Control-Allow-Origin', CORS_ORIGIN);
  res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PUT,PATCH,DELETE,OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type,Authorization');
}

function json(res: http.ServerResponse, status: number, body: unknown): void {
  setCors(res);
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json');
  res.end(JSON.stringify(body));
}

async function readBody<T = Record<string, unknown>>(req: http.IncomingMessage): Promise<T> {
  const chunks: Buffer[] = [];
  for await (const chunk of req) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  }
  const raw = Buffer.concat(chunks).toString('utf8');
  if (!raw) return {} as T;
  return JSON.parse(raw) as T;
}

function sanitizeUser(user: {
  id: string;
  name: string;
  email: string;
  preferredFormat: string;
  createdAt: string;
}) {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    preferredFormat: user.preferredFormat,
    createdAt: user.createdAt,
  };
}

function requireAuth(req: http.IncomingMessage) {
  const token = extractBearerToken(req);
  if (!token) return null;
  return verifyToken(token);
}

let hub: RealtimeSyncHub;

const server = http.createServer(async (req, res) => {
  setCors(res);
  if (req.method === 'OPTIONS') {
    res.statusCode = 204;
    res.end();
    return;
  }

  const url = new URL(req.url ?? '/', `http://${req.headers.host ?? 'localhost'}`);
  const pathname = url.pathname;

  try {
    // Health
    if (req.method === 'GET' && pathname === '/api/health') {
      return json(res, 200, { ok: true, mode: db.mode, timestamp: new Date().toISOString() });
    }

    // Auth: Register
    if (req.method === 'POST' && pathname === '/api/auth/register') {
      const body = await readBody<{ name?: string; email?: string; password?: string }>(req);
      const name = (body.name ?? '').trim();
      const email = (body.email ?? '').trim().toLowerCase();
      const password = body.password ?? '';

      if (!name || !email || password.length < 6) {
        return json(res, 400, { error: 'Name, valid email, and password (6+ chars) are required.' });
      }
      const existing = await db.findUserByEmail(email);
      if (existing) {
        return json(res, 409, { error: 'An account with this email already exists.' });
      }
      const now = new Date().toISOString();
      const user = await db.createUser({
        id: crypto.randomUUID(),
        name,
        email,
        passwordHash: hashPassword(password),
        authProvider: 'local',
        preferredFormat: 'T20',
        createdAt: now,
        updatedAt: now,
      });
      const token = signToken(user);
      return json(res, 201, { token, user: sanitizeUser(user) });
    }

    // Auth: Login
    if (req.method === 'POST' && pathname === '/api/auth/login') {
      const body = await readBody<{ email?: string; password?: string }>(req);
      const email = (body.email ?? '').trim().toLowerCase();
      const password = body.password ?? '';
      const user = await db.findUserByEmail(email);
      if (!user || !verifyPassword(password, user.passwordHash)) {
        return json(res, 401, { error: 'Invalid email or password.' });
      }
      const token = signToken(user);
      return json(res, 200, { token, user: sanitizeUser(user) });
    }

    // Auth: Logout (stateless JWT client discard)
    if (req.method === 'POST' && pathname === '/api/auth/logout') {
      return json(res, 200, { ok: true });
    }

    // Auth: Forgot password
    if (req.method === 'POST' && pathname === '/api/auth/forgot-password') {
      const body = await readBody<{ email?: string }>(req);
      const email = (body.email ?? '').trim().toLowerCase();
      const user = await db.findUserByEmail(email);
      if (!user) {
        // Return generic success to avoid email enumeration
        return json(res, 200, { ok: true, message: 'If that account exists, a reset code was generated.' });
      }
      const rawToken = crypto.randomBytes(16).toString('hex');
      const expiresAt = new Date(Date.now() + 30 * 60 * 1000).toISOString();
      await db.createPasswordReset({ tokenHash: hashToken(rawToken), userId: user.id, expiresAt, usedAt: null });
      return json(res, 200, {
        ok: true,
        message: 'Password reset code generated (valid for 30 minutes).',
        // In production, deliver via email provider instead of returning in JSON:
        devResetToken: rawToken,
      });
    }

    // Auth: Reset password
    if (req.method === 'POST' && pathname === '/api/auth/reset-password') {
      const body = await readBody<{ token?: string; newPassword?: string }>(req);
      if (!body.token || !body.newPassword || body.newPassword.length < 6) {
        return json(res, 400, { error: 'Valid reset code and password (6+ chars) are required.' });
      }
      const userId = await db.consumePasswordReset(hashToken(body.token.trim()));
      if (!userId) {
        return json(res, 400, { error: 'Reset code is invalid or expired.' });
      }
      await db.updateUser(userId, { passwordHash: hashPassword(body.newPassword) });
      return json(res, 200, { ok: true, message: 'Password updated successfully.' });
    }

    // Protected routes below
    const auth = requireAuth(req);
    if (!auth) {
      return json(res, 401, { error: 'Authentication required.' });
    }

    // Profile GET / PATCH
    if (pathname === '/api/profile' && req.method === 'GET') {
      const user = await db.findUserById(auth.sub);
      if (!user) return json(res, 404, { error: 'User not found.' });
      return json(res, 200, { user: sanitizeUser(user) });
    }

    if (pathname === '/api/profile' && req.method === 'PATCH') {
      const body = await readBody<{
        name?: string;
        preferredFormat?: 'T10' | 'T20' | 'ODI' | 'TEST' | 'CUSTOM';
        newPassword?: string;
      }>(req);
      const patch: {
        name?: string;
        preferredFormat?: 'T10' | 'T20' | 'ODI' | 'TEST' | 'CUSTOM';
        passwordHash?: string;
      } = {};
      if (body.name && body.name.trim()) patch.name = body.name.trim();
      if (body.preferredFormat) patch.preferredFormat = body.preferredFormat;
      if (body.newPassword) {
        if (body.newPassword.length < 6) {
          return json(res, 400, { error: 'New password must be at least 6 characters.' });
        }
        patch.passwordHash = hashPassword(body.newPassword);
      }
      const updated = await db.updateUser(auth.sub, patch);
      if (!updated) return json(res, 404, { error: 'User not found.' });
      return json(res, 200, { user: sanitizeUser(updated) });
    }

    // Matches list
    if (pathname === '/api/matches' && req.method === 'GET') {
      const matches = await db.listMatches(auth.sub);
      return json(res, 200, { matches });
    }

    // Offline bulk sync endpoint
    if (pathname === '/api/matches/sync' && req.method === 'POST') {
      const body = await readBody<{ matches?: MatchConfig[]; deletedIds?: string[] }>(req);
      for (const deletedId of body.deletedIds ?? []) {
        await db.deleteMatch(auth.sub, deletedId);
      }
      for (const incoming of body.matches ?? []) {
        await db.upsertMatch(auth.sub, incoming);
      }
      const canonical = await db.listMatches(auth.sub);
      hub?.broadcastToUser(auth.sub, { type: 'matches_synced' });
      return json(res, 200, { matches: canonical, syncedAt: new Date().toISOString() });
    }

    // Match CRUD: /api/matches/:id
    const matchRoute = pathname.match(/^\/api\/matches\/([^/]+)$/);
    if (matchRoute) {
      const matchId = decodeURIComponent(matchRoute[1]);
      if (req.method === 'GET') {
        const match = await db.getMatch(auth.sub, matchId);
        if (!match) return json(res, 404, { error: 'Match not found.' });
        return json(res, 200, { match, state: computeMatchState(match) });
      }
      if (req.method === 'PUT') {
        const body = await readBody<{ match?: MatchConfig }>(req);
        const incoming = body.match ?? (body as unknown as MatchConfig);
        if (!incoming?.id || incoming.id !== matchId) {
          return json(res, 400, { error: 'Match ID mismatch.' });
        }
        const saved = await db.upsertMatch(auth.sub, incoming);
        hub?.broadcastToUser(auth.sub, { type: 'match_updated', matchId, data: saved });
        return json(res, 200, { match: saved });
      }
      if (req.method === 'DELETE') {
        const deleted = await db.deleteMatch(auth.sub, matchId);
        hub?.broadcastToUser(auth.sub, { type: 'match_deleted', matchId });
        return json(res, 200, { ok: deleted });
      }
    }

    // Append/merge deliveries: POST /api/matches/:id/deliveries
    const deliveriesRoute = pathname.match(/^\/api\/matches\/([^/]+)\/deliveries$/);
    if (deliveriesRoute && req.method === 'POST') {
      const matchId = decodeURIComponent(deliveriesRoute[1]);
      const match = await db.getMatch(auth.sub, matchId);
      if (!match) return json(res, 404, { error: 'Match not found.' });
      const body = await readBody<{ events?: DeliveryEvent[] }>(req);
      const mergedDeliveries = mergeDeliveryEvents(match.deliveries, body.events ?? []);
      const updated = await db.upsertMatch(auth.sub, {
        ...match,
        deliveries: mergedDeliveries,
        updatedAt: new Date().toISOString(),
        version: (match.version ?? 1) + 1,
      });
      const state = computeMatchState(updated);
      hub?.broadcastToUser(auth.sub, { type: 'match_updated', matchId, data: updated });
      return json(res, 200, { match: updated, state });
    }

    return json(res, 404, { error: `Route not found: ${req.method} ${pathname}` });
  } catch (err) {
    console.error('[API Error]', err);
    return json(res, 500, {
      error: err instanceof Error ? err.message : 'Internal server error',
    });
  }
});

async function main() {
  await db.init();
  hub = new RealtimeSyncHub(server);
  server.listen(PORT, () => {
    console.log(`Cricket Score API running on http://localhost:${PORT} (db mode: ${db.mode})`);
    console.log(`WebSocket sync listening on ws://localhost:${PORT}/ws`);
  });
}

main().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
