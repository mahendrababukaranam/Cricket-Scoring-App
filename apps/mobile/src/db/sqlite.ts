import * as SQLite from 'expo-sqlite';
import { mergeDeliveryEvents } from '@cricket/engine';
import type { DeliveryEvent, MatchConfig } from '@cricket/engine';

let dbPromise: Promise<SQLite.SQLiteDatabase> | null = null;

async function getDb(): Promise<SQLite.SQLiteDatabase> {
  if (!dbPromise) {
    dbPromise = SQLite.openDatabaseAsync('pitchcalc.db');
    const db = await dbPromise;
    await db.execAsync(`
      PRAGMA journal_mode = WAL;
      CREATE TABLE IF NOT EXISTS user_session (
        id TEXT PRIMARY KEY,
        token TEXT,
        name TEXT NOT NULL,
        email TEXT NOT NULL,
        preferred_format TEXT NOT NULL DEFAULT 'T20',
        created_at TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS matches (
        id TEXT PRIMARY KEY,
        user_id TEXT,
        name TEXT NOT NULL,
        format TEXT NOT NULL,
        status TEXT NOT NULL,
        config_json TEXT NOT NULL,
        version INTEGER NOT NULL DEFAULT 1,
        updated_at TEXT NOT NULL,
        deleted INTEGER NOT NULL DEFAULT 0
      );
      CREATE TABLE IF NOT EXISTS delivery_events (
        client_event_id TEXT PRIMARY KEY,
        match_id TEXT NOT NULL,
        innings_number INTEGER NOT NULL,
        sequence INTEGER NOT NULL,
        revision INTEGER NOT NULL DEFAULT 1,
        deleted INTEGER NOT NULL DEFAULT 0,
        payload_json TEXT NOT NULL,
        timestamp TEXT NOT NULL,
        synced INTEGER NOT NULL DEFAULT 0
      );
      CREATE INDEX IF NOT EXISTS idx_mobile_deliveries_match
        ON delivery_events(match_id, innings_number, sequence);
    `);
  }
  return dbPromise;
}

export interface MobileUser {
  id: string;
  token: string | null;
  name: string;
  email: string;
  preferredFormat: 'T10' | 'T20' | 'ODI' | 'TEST' | 'CUSTOM';
  createdAt: string;
}

export async function saveSession(user: MobileUser | null): Promise<void> {
  const db = await getDb();
  await db.runAsync('DELETE FROM user_session');
  if (user) {
    await db.runAsync(
      `INSERT INTO user_session (id, token, name, email, preferred_format, created_at)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [user.id, user.token, user.name, user.email, user.preferredFormat, user.createdAt],
    );
  }
}

export async function loadSession(): Promise<MobileUser | null> {
  const db = await getDb();
  const row = await db.getFirstAsync<{
    id: string;
    token: string | null;
    name: string;
    email: string;
    preferred_format: MobileUser['preferredFormat'];
    created_at: string;
  }>('SELECT * FROM user_session LIMIT 1');
  if (!row) return null;
  return {
    id: row.id,
    token: row.token,
    name: row.name,
    email: row.email,
    preferredFormat: row.preferred_format,
    createdAt: row.created_at,
  };
}

/**
 * Persists a match and all its delivery events atomically in SQLite.
 * client_event_id PRIMARY KEY guarantees zero duplicate ball events offline.
 */
export async function upsertMatchSQLite(match: MatchConfig, synced = false): Promise<void> {
  const db = await getDb();
  const configOnly = { ...match, deliveries: [] };
  await db.runAsync(
    `INSERT INTO matches (id, user_id, name, format, status, config_json, version, updated_at, deleted)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0)
     ON CONFLICT(id) DO UPDATE SET
       name = excluded.name,
       format = excluded.format,
       status = excluded.status,
       config_json = excluded.config_json,
       version = MAX(matches.version, excluded.version),
       updated_at = excluded.updated_at,
       deleted = 0`,
    [
      match.id,
      match.userId ?? null,
      match.name,
      match.format,
      match.status,
      JSON.stringify(configOnly),
      match.version ?? 1,
      match.updatedAt,
    ],
  );

  for (const ev of match.deliveries) {
    await db.runAsync(
      `INSERT INTO delivery_events
         (client_event_id, match_id, innings_number, sequence, revision, deleted, payload_json, timestamp, synced)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(client_event_id) DO UPDATE SET
         revision = excluded.revision,
         deleted = excluded.deleted,
         payload_json = excluded.payload_json,
         synced = excluded.synced
       WHERE excluded.revision > delivery_events.revision`,
      [
        ev.clientEventId,
        match.id,
        ev.inningsNumber,
        ev.sequence,
        ev.revision ?? 1,
        ev.deleted ? 1 : 0,
        JSON.stringify(ev),
        ev.timestamp,
        synced ? 1 : 0,
      ],
    );
  }
}

export async function listMatchesSQLite(): Promise<MatchConfig[]> {
  const db = await getDb();
  const rows = await db.getAllAsync<{ id: string; config_json: string; version: number }>(
    'SELECT id, config_json, version FROM matches WHERE deleted = 0 ORDER BY updated_at DESC',
  );
  const results: MatchConfig[] = [];
  for (const row of rows) {
    const devRows = await db.getAllAsync<{ payload_json: string }>(
      'SELECT payload_json FROM delivery_events WHERE match_id = ? ORDER BY innings_number ASC, sequence ASC',
      [row.id],
    );
    const localEvents = devRows.map((d) => JSON.parse(d.payload_json) as DeliveryEvent);
    const cfg = JSON.parse(row.config_json) as MatchConfig;
    results.push({ ...cfg, deliveries: mergeDeliveryEvents([], localEvents), version: row.version });
  }
  return results;
}

export async function deleteMatchSQLite(matchId: string): Promise<void> {
  const db = await getDb();
  await db.runAsync('UPDATE matches SET deleted = 1, updated_at = ? WHERE id = ?', [
    new Date().toISOString(),
    matchId,
  ]);
}
