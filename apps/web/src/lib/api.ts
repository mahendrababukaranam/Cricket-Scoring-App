import type { MatchConfig, MatchFormat } from '@cricket/engine';
import type { UserProfile } from './storage';

const API_BASE =
  process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000';

async function request<T>(
  path: string,
  options: RequestInit = {},
  token?: string | null,
): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...((options.headers as Record<string, string>) ?? {}),
  };
  if (token) headers.Authorization = `Bearer ${token}`;

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 5000);
  try {
    const res = await fetch(`${API_BASE}${path}`, {
      ...options,
      headers,
      signal: controller.signal,
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error((data as { error?: string }).error || `Request failed (${res.status})`);
    }
    return data as T;
  } finally {
    clearTimeout(timeout);
  }
}

export const api = {
  baseUrl: API_BASE,

  async register(name: string, email: string, password: string) {
    return request<{ token: string; user: UserProfile }>('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify({ name, email, password }),
    });
  },

  async login(email: string, password: string) {
    return request<{ token: string; user: UserProfile }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    });
  },

  async forgotPassword(email: string) {
    return request<{ ok: boolean; message: string; devResetToken?: string }>(
      '/api/auth/forgot-password',
      { method: 'POST', body: JSON.stringify({ email }) },
    );
  },

  async resetPassword(token: string, newPassword: string) {
    return request<{ ok: boolean; message: string }>('/api/auth/reset-password', {
      method: 'POST',
      body: JSON.stringify({ token, newPassword }),
    });
  },

  async updateProfile(
    token: string,
    patch: { name?: string; preferredFormat?: MatchFormat; newPassword?: string },
  ) {
    return request<{ user: UserProfile }>(
      '/api/profile',
      { method: 'PATCH', body: JSON.stringify(patch) },
      token,
    );
  },

  async syncMatches(token: string, matches: MatchConfig[], deletedIds: string[]) {
    return request<{ matches: MatchConfig[]; syncedAt: string }>(
      '/api/matches/sync',
      { method: 'POST', body: JSON.stringify({ matches, deletedIds }) },
      token,
    );
  },

  async upsertMatch(token: string, match: MatchConfig) {
    return request<{ match: MatchConfig }>(
      `/api/matches/${encodeURIComponent(match.id)}`,
      { method: 'PUT', body: JSON.stringify({ match }) },
      token,
    );
  },

  async deleteMatch(token: string, matchId: string) {
    return request<{ ok: boolean }>(
      `/api/matches/${encodeURIComponent(matchId)}`,
      { method: 'DELETE' },
      token,
    );
  },

  connectWebSocket(token: string, onEvent: (ev: { type: string; matchId?: string; data?: MatchConfig }) => void): WebSocket | null {
    if (typeof window === 'undefined') return null;
    try {
      const wsUrl = API_BASE.replace(/^http/, 'ws') + `/ws?token=${encodeURIComponent(token)}`;
      const ws = new WebSocket(wsUrl);
      ws.onmessage = (msg) => {
        try {
          onEvent(JSON.parse(msg.data));
        } catch {
          // ignore malformed messages
        }
      };
      return ws;
    } catch {
      return null;
    }
  },
};
