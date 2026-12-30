import type { MatchConfig, MatchFormat, SyncQueueItem } from '@cricket/engine';

export interface UserProfile {
  id: string;
  name: string;
  email: string;
  preferredFormat: MatchFormat;
  createdAt: string;
}

interface LocalAuthUser extends UserProfile {
  password: string;
}

const KEYS = {
  TOKEN: 'csc_auth_token',
  USER: 'csc_auth_user',
  LOCAL_USERS: 'csc_local_users',
  MATCHES: 'csc_matches_v1',
  SYNC_QUEUE: 'csc_sync_queue_v1',
  DELETED_IDS: 'csc_deleted_ids_v1',
};

function safeRead<T>(key: string, fallback: T): T {
  if (typeof window === 'undefined') return fallback;
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function safeWrite(key: string, value: unknown): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore storage quota errors gracefully
  }
}

export function loadAuth(): { token: string | null; user: UserProfile | null } {
  return {
    token: safeRead<string | null>(KEYS.TOKEN, null),
    user: safeRead<UserProfile | null>(KEYS.USER, null),
  };
}

export function saveAuth(token: string | null, user: UserProfile | null): void {
  safeWrite(KEYS.TOKEN, token);
  safeWrite(KEYS.USER, user);
}

export function registerLocalUser(name: string, email: string, password: string): UserProfile {
  const users = safeRead<LocalAuthUser[]>(KEYS.LOCAL_USERS, []);
  const normalized = email.trim().toLowerCase();
  if (users.some((u) => u.email === normalized)) {
    throw new Error('An account with this email already exists on this device.');
  }
  const user: LocalAuthUser = {
    id: 'local-' + (typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : Date.now()),
    name: name.trim(),
    email: normalized,
    password,
    preferredFormat: 'T20',
    createdAt: new Date().toISOString(),
  };
  safeWrite(KEYS.LOCAL_USERS, [...users, user]);
  const { password: _pw, ...profile } = user;
  return profile;
}

export function loginLocalUser(email: string, password: string): UserProfile {
  const users = safeRead<LocalAuthUser[]>(KEYS.LOCAL_USERS, []);
  const normalized = email.trim().toLowerCase();
  const found = users.find((u) => u.email === normalized && u.password === password);
  if (!found) {
    throw new Error('Invalid email or password.');
  }
  const { password: _pw, ...profile } = found;
  return profile;
}

export function resetLocalPassword(email: string, newPassword: string): void {
  const users = safeRead<LocalAuthUser[]>(KEYS.LOCAL_USERS, []);
  const normalized = email.trim().toLowerCase();
  const idx = users.findIndex((u) => u.email === normalized);
  if (idx === -1) throw new Error('No local account found for that email.');
  users[idx].password = newPassword;
  safeWrite(KEYS.LOCAL_USERS, users);
}

export function updateLocalUserProfile(
  userId: string,
  patch: Partial<Pick<UserProfile, 'name' | 'preferredFormat'>> & { newPassword?: string },
): UserProfile | null {
  const users = safeRead<LocalAuthUser[]>(KEYS.LOCAL_USERS, []);
  const idx = users.findIndex((u) => u.id === userId);
  if (idx !== -1) {
    if (patch.name) users[idx].name = patch.name;
    if (patch.preferredFormat) users[idx].preferredFormat = patch.preferredFormat;
    if (patch.newPassword) users[idx].password = patch.newPassword;
    safeWrite(KEYS.LOCAL_USERS, users);
    const { password: _pw, ...profile } = users[idx];
    return profile;
  }
  return null;
}

function matchesKey(userId?: string) {
  return userId ? `${KEYS.MATCHES}_${userId}` : KEYS.MATCHES;
}

export function loadMatches(userId?: string): MatchConfig[] {
  return safeRead<MatchConfig[]>(matchesKey(userId), []);
}

export function saveMatches(matches: MatchConfig[], userId?: string): void {
  safeWrite(matchesKey(userId), matches);
}

export function loadSyncQueue(): SyncQueueItem[] {
  return safeRead<SyncQueueItem[]>(KEYS.SYNC_QUEUE, []);
}

export function saveSyncQueue(queue: SyncQueueItem[]): void {
  safeWrite(KEYS.SYNC_QUEUE, queue);
}

export function loadDeletedMatchIds(): string[] {
  return safeRead<string[]>(KEYS.DELETED_IDS, []);
}

export function saveDeletedMatchIds(ids: string[]): void {
  safeWrite(KEYS.DELETED_IDS, ids);
}
