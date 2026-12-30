import type { DeliveryEvent, MatchConfig } from './types.js';

export interface SyncQueueItem {
  id: string;
  matchId: string;
  action: 'upsert_match' | 'record_delivery' | 'edit_delivery' | 'delete_match';
  payload: unknown;
  createdAt: string;
  retries: number;
}

/**
 * Merges two sets of DeliveryEvents idempotently by `clientEventId`.
 * When the same delivery arrives multiple times (e.g., offline replay or WebSocket echo),
 * only the highest `revision` (tie-broken by latest `timestamp`) is kept.
 * This guarantees duplicate scoring events are impossible.
 */
export function mergeDeliveryEvents(
  localEvents: DeliveryEvent[],
  remoteEvents: DeliveryEvent[],
): DeliveryEvent[] {
  const map = new Map<string, DeliveryEvent>();

  for (const ev of [...localEvents, ...remoteEvents]) {
    const existing = map.get(ev.clientEventId);
    if (!existing) {
      map.set(ev.clientEventId, ev);
      continue;
    }
    const existingRev = existing.revision ?? 1;
    const incomingRev = ev.revision ?? 1;
    if (incomingRev > existingRev) {
      map.set(ev.clientEventId, ev);
    } else if (incomingRev === existingRev && ev.timestamp > existing.timestamp) {
      map.set(ev.clientEventId, ev);
    }
  }

  return Array.from(map.values()).sort((a, b) => {
    if (a.inningsNumber !== b.inningsNumber) return a.inningsNumber - b.inningsNumber;
    if (a.sequence !== b.sequence) return a.sequence - b.sequence;
    return a.timestamp.localeCompare(b.timestamp);
  });
}

/**
 * Safely merges a local and remote MatchConfig using event-sourced delivery merging.
 */
export function mergeMatchConfigs(local: MatchConfig, remote: MatchConfig): MatchConfig {
  const winner = (remote.version ?? 0) >= (local.version ?? 0) && remote.updatedAt >= local.updatedAt
    ? remote
    : local;

  return {
    ...winner,
    deliveries: mergeDeliveryEvents(local.deliveries, remote.deliveries),
    version: Math.max(local.version ?? 1, remote.version ?? 1),
    updatedAt: local.updatedAt > remote.updatedAt ? local.updatedAt : remote.updatedAt,
  };
}

export function enqueueSyncItem(
  queue: SyncQueueItem[],
  item: Omit<SyncQueueItem, 'createdAt' | 'retries'>,
): SyncQueueItem[] {
  // Prevent duplicate queue entries with identical idempotency id
  if (queue.some((q) => q.id === item.id)) {
    return queue;
  }
  return [
    ...queue,
    {
      ...item,
      createdAt: new Date().toISOString(),
      retries: 0,
    },
  ];
}
