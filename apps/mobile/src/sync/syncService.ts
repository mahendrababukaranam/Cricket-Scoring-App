import { mergeMatchConfigs } from '@cricket/engine';
import type { MatchConfig } from '@cricket/engine';
import { listMatchesSQLite, upsertMatchSQLite } from '../db/sqlite';

const DEFAULT_API_URL = 'http://localhost:4000';

export async function syncWithServer(
  token: string,
  apiUrl: string = DEFAULT_API_URL,
): Promise<MatchConfig[]> {
  const localMatches = await listMatchesSQLite();
  const res = await fetch(`${apiUrl}/api/matches/sync`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ matches: localMatches, deletedIds: [] }),
  });

  if (!res.ok) {
    throw new Error(`Sync failed (${res.status})`);
  }

  const data = (await res.json()) as { matches: MatchConfig[] };
  const mergedMap = new Map<string, MatchConfig>();
  for (const lm of localMatches) mergedMap.set(lm.id, lm);
  for (const rm of data.matches) {
    const existing = mergedMap.get(rm.id);
    const merged = existing ? mergeMatchConfigs(existing, rm) : rm;
    mergedMap.set(rm.id, merged);
    await upsertMatchSQLite(merged, true);
  }

  return Array.from(mergedMap.values()).sort((a, b) =>
    b.updatedAt.localeCompare(a.updatedAt),
  );
}

export function subscribeRealtimeSync(
  token: string,
  onMatchUpdated: (match: MatchConfig) => void,
  apiUrl: string = DEFAULT_API_URL,
): () => void {
  const wsUrl = apiUrl.replace(/^http/, 'ws') + `/ws?token=${encodeURIComponent(token)}`;
  const ws = new WebSocket(wsUrl);
  ws.onmessage = (event) => {
    try {
      const payload = JSON.parse(String(event.data)) as { type?: string; data?: MatchConfig };
      if (payload.type === 'match_updated' && payload.data) {
        void upsertMatchSQLite(payload.data, true);
        onMatchUpdated(payload.data);
      }
    } catch {
      // ignore malformed messages
    }
  };
  return () => ws.close();
}
