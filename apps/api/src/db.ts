import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { mergeDeliveryEvents, mergeMatchConfigs } from '@cricket/engine';
import type { DeliveryEvent, MatchConfig } from '@cricket/engine';

export interface UserRecord {
  id: string;
  name: string;
  email: string;
  passwordHash: string | null;
  authProvider: 'local' | 'supabase' | 'firebase';
  preferredFormat: 'T10' | 'T20' | 'ODI' | 'TEST' | 'CUSTOM';
  createdAt: string;
  updatedAt: string;
}

export interface PasswordResetRecord {
  tokenHash: string;
  userId: string;
  expiresAt: string;
  usedAt: string | null;
}

interface LocalStore {
  users: UserRecord[];
  passwordResets: PasswordResetRecord[];
  matches: Array<MatchConfig & { userId: string; deletedAt?: string | null }>;
}

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const LOCAL_STORE_PATH = path.resolve(__dirname, '..', 'data', 'store.json');
const DATABASE_URL = process.env.DATABASE_URL || '';

export class CricketDatabase {
  private pool: pg.Pool | null = null;
  private localStore: LocalStore = { users: [], passwordResets: [], matches: [] };
  public readonly mode: 'postgres' | 'local';

  constructor() {
    this.mode = DATABASE_URL ? 'postgres' : 'local';
  }

  async init(): Promise<void> {
    if (this.mode === 'postgres') {
      this.pool = new pg.Pool({ connectionString: DATABASE_URL });
      const schemaPath = path.resolve(__dirname, '..', 'schema.sql');
      const sql = await fs.readFile(schemaPath, 'utf8');
      await this.pool.query(sql);
      return;
    }

    try {
      const raw = await fs.readFile(LOCAL_STORE_PATH, 'utf8');
      this.localStore = JSON.parse(raw) as LocalStore;
    } catch {
      await fs.mkdir(path.dirname(LOCAL_STORE_PATH), { recursive: true });
      await this.persistLocal();
    }
  }

  private async persistLocal(): Promise<void> {
    await fs.mkdir(path.dirname(LOCAL_STORE_PATH), { recursive: true });
    await fs.writeFile(LOCAL_STORE_PATH, JSON.stringify(this.localStore, null, 2), 'utf8');
  }

  async findUserByEmail(email: string): Promise<UserRecord | null> {
    const normalized = email.trim().toLowerCase();
    if (this.pool) {
      const res = await this.pool.query('SELECT * FROM users WHERE LOWER(email) = $1 LIMIT 1', [
        normalized,
      ]);
      if (res.rowCount === 0) return null;
      return this.mapUserRow(res.rows[0]);
    }
    return this.localStore.users.find((u) => u.email.toLowerCase() === normalized) ?? null;
  }

  async findUserById(id: string): Promise<UserRecord | null> {
    if (this.pool) {
      const res = await this.pool.query('SELECT * FROM users WHERE id = $1 LIMIT 1', [id]);
      if (res.rowCount === 0) return null;
      return this.mapUserRow(res.rows[0]);
    }
    return this.localStore.users.find((u) => u.id === id) ?? null;
  }

  async createUser(user: UserRecord): Promise<UserRecord> {
    if (this.pool) {
      await this.pool.query(
        `INSERT INTO users (id, name, email, password_hash, auth_provider, preferred_format, created_at, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
        [
          user.id,
          user.name,
          user.email.toLowerCase(),
          user.passwordHash,
          user.authProvider,
          user.preferredFormat,
          user.createdAt,
          user.updatedAt,
        ],
      );
      return user;
    }
    this.localStore.users.push({ ...user, email: user.email.toLowerCase() });
    await this.persistLocal();
    return user;
  }

  async updateUser(
    id: string,
    patch: Partial<Pick<UserRecord, 'name' | 'preferredFormat' | 'passwordHash'>>,
  ): Promise<UserRecord | null> {
    const now = new Date().toISOString();
    if (this.pool) {
      const existing = await this.findUserById(id);
      if (!existing) return null;
      const updated = {
        ...existing,
        ...patch,
        updatedAt: now,
      };
      await this.pool.query(
        `UPDATE users SET name = $2, preferred_format = $3, password_hash = $4, updated_at = $5 WHERE id = $1`,
        [id, updated.name, updated.preferredFormat, updated.passwordHash, now],
      );
      return updated;
    }
    const idx = this.localStore.users.findIndex((u) => u.id === id);
    if (idx === -1) return null;
    this.localStore.users[idx] = { ...this.localStore.users[idx], ...patch, updatedAt: now };
    await this.persistLocal();
    return this.localStore.users[idx];
  }

  async createPasswordReset(record: PasswordResetRecord): Promise<void> {
    if (this.pool) {
      await this.pool.query(
        `INSERT INTO password_resets (token_hash, user_id, expires_at, used_at) VALUES ($1, $2, $3, NULL)`,
        [record.tokenHash, record.userId, record.expiresAt],
      );
      return;
    }
    this.localStore.passwordResets.push(record);
    await this.persistLocal();
  }

  async consumePasswordReset(tokenHash: string): Promise<string | null> {
    const now = new Date().toISOString();
    if (this.pool) {
      const res = await this.pool.query(
        `UPDATE password_resets SET used_at = $2
         WHERE token_hash = $1 AND used_at IS NULL AND expires_at > $2
         RETURNING user_id`,
        [tokenHash, now],
      );
      return res.rowCount && res.rowCount > 0 ? (res.rows[0].user_id as string) : null;
    }
    const rec = this.localStore.passwordResets.find(
      (r) => r.tokenHash === tokenHash && !r.usedAt && r.expiresAt > now,
    );
    if (!rec) return null;
    rec.usedAt = now;
    await this.persistLocal();
    return rec.userId;
  }

  async listMatches(userId: string): Promise<MatchConfig[]> {
    if (this.pool) {
      const matchRes = await this.pool.query(
        `SELECT * FROM matches WHERE user_id = $1 AND deleted_at IS NULL ORDER BY updated_at DESC`,
        [userId],
      );
      const matches: MatchConfig[] = [];
      for (const row of matchRes.rows) {
        const deliveries = await this.loadDeliveriesPg(row.id as string);
        const cfg = row.config_json as MatchConfig;
        matches.push({ ...cfg, deliveries, version: row.version as number });
      }
      return matches;
    }
    return this.localStore.matches
      .filter((m) => m.userId === userId && !m.deletedAt)
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }

  async getMatch(userId: string, matchId: string): Promise<MatchConfig | null> {
    if (this.pool) {
      const res = await this.pool.query(
        `SELECT * FROM matches WHERE id = $1 AND user_id = $2 AND deleted_at IS NULL LIMIT 1`,
        [matchId, userId],
      );
      if (res.rowCount === 0) return null;
      const deliveries = await this.loadDeliveriesPg(matchId);
      const cfg = res.rows[0].config_json as MatchConfig;
      return { ...cfg, deliveries, version: res.rows[0].version as number };
    }
    return (
      this.localStore.matches.find((m) => m.id === matchId && m.userId === userId && !m.deletedAt) ??
      null
    );
  }

  async upsertMatch(userId: string, incoming: MatchConfig): Promise<MatchConfig> {
    const existing = await this.getMatch(userId, incoming.id);
    const merged = existing
      ? mergeMatchConfigs(existing, { ...incoming, userId })
      : { ...incoming, userId, deliveries: mergeDeliveryEvents([], incoming.deliveries ?? []) };

    if (this.pool) {
      const client = await this.pool.connect();
      try {
        await client.query('BEGIN');
        const configWithoutDeliveries = { ...merged, deliveries: [] };
        await client.query(
          `INSERT INTO matches (id, user_id, name, format, status, config_json, version, created_at, updated_at, deleted_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, NULL)
           ON CONFLICT (id) DO UPDATE SET
             name = EXCLUDED.name,
             format = EXCLUDED.format,
             status = EXCLUDED.status,
             config_json = EXCLUDED.config_json,
             version = GREATEST(matches.version, EXCLUDED.version),
             updated_at = EXCLUDED.updated_at,
             deleted_at = NULL
           WHERE matches.user_id = EXCLUDED.user_id`,
          [
            merged.id,
            userId,
            merged.name,
            merged.format,
            merged.status,
            JSON.stringify(configWithoutDeliveries),
            merged.version ?? 1,
            merged.createdAt,
            merged.updatedAt,
          ],
        );

        for (const ev of merged.deliveries) {
          await client.query(
            `INSERT INTO delivery_events
               (client_event_id, match_id, innings_number, sequence, revision, deleted, payload_json, event_timestamp, updated_at)
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8, NOW())
             ON CONFLICT (client_event_id) DO UPDATE SET
               revision = EXCLUDED.revision,
               deleted = EXCLUDED.deleted,
               payload_json = EXCLUDED.payload_json,
               updated_at = NOW()
             WHERE EXCLUDED.revision > delivery_events.revision`,
            [
              ev.clientEventId,
              merged.id,
              ev.inningsNumber,
              ev.sequence,
              ev.revision ?? 1,
              Boolean(ev.deleted),
              JSON.stringify(ev),
              ev.timestamp,
            ],
          );
        }

        await client.query('COMMIT');
        return merged;
      } catch (err) {
        await client.query('ROLLBACK');
        throw err;
      } finally {
        client.release();
      }
    }

    const idx = this.localStore.matches.findIndex((m) => m.id === merged.id && m.userId === userId);
    if (idx === -1) {
      this.localStore.matches.push({ ...merged, userId, deletedAt: null });
    } else {
      this.localStore.matches[idx] = { ...merged, userId, deletedAt: null };
    }
    await this.persistLocal();
    return merged;
  }

  async deleteMatch(userId: string, matchId: string): Promise<boolean> {
    const now = new Date().toISOString();
    if (this.pool) {
      const res = await this.pool.query(
        `UPDATE matches SET deleted_at = $3, updated_at = $3 WHERE id = $1 AND user_id = $2`,
        [matchId, userId, now],
      );
      return (res.rowCount ?? 0) > 0;
    }
    const match = this.localStore.matches.find((m) => m.id === matchId && m.userId === userId);
    if (!match) return false;
    match.deletedAt = now;
    match.updatedAt = now;
    await this.persistLocal();
    return true;
  }

  private async loadDeliveriesPg(matchId: string): Promise<DeliveryEvent[]> {
    if (!this.pool) return [];
    const res = await this.pool.query(
      `SELECT payload_json FROM delivery_events WHERE match_id = $1 ORDER BY innings_number ASC, sequence ASC`,
      [matchId],
    );
    return res.rows.map((r) => r.payload_json as DeliveryEvent);
  }

  private mapUserRow(row: Record<string, unknown>): UserRecord {
    return {
      id: row.id as string,
      name: row.name as string,
      email: row.email as string,
      passwordHash: (row.password_hash as string | null) ?? null,
      authProvider: (row.auth_provider as UserRecord['authProvider']) ?? 'local',
      preferredFormat: (row.preferred_format as UserRecord['preferredFormat']) ?? 'T20',
      createdAt: new Date(row.created_at as string).toISOString(),
      updatedAt: new Date(row.updated_at as string).toISOString(),
    };
  }
}
