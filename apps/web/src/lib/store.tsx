'use client';

import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import {
  changeBowler,
  completeMatch,
  computeMatchState,
  editDelivery,
  endInnings,
  mergeMatchConfigs,
  recordDelivery,
  setActiveBatters,
  startInnings,
  swapStrike,
  undoLastDelivery,
} from '@cricket/engine';
import type {
  DeliveryInput,
  InningsSetup,
  MatchConfig,
  MatchFormat,
  MatchState,
} from '@cricket/engine';
import { api } from './api';
import {
  loadAuth,
  loadDeletedMatchIds,
  loadMatches,
  loginLocalUser,
  registerLocalUser,
  resetLocalPassword,
  saveAuth,
  saveDeletedMatchIds,
  saveMatches,
  updateLocalUserProfile,
} from './storage';
import type { UserProfile } from './storage';

interface AppContextValue {
  ready: boolean;
  user: UserProfile | null;
  token: string | null;
  isOfflineMode: boolean;
  syncStatus: 'synced' | 'offline' | 'syncing';
  matches: MatchConfig[];
  matchStates: MatchState[];
  toast: string | null;
  showToast: (msg: string) => void;
  register: (name: string, email: string, password: string) => Promise<void>;
  login: (email: string, password: string) => Promise<void>;
  logout: () => void;
  forgotPassword: (email: string) => Promise<{ message: string; devResetToken?: string }>;
  resetPassword: (emailOrToken: string, newPassword: string, isLocal?: boolean) => Promise<string>;
  updateProfile: (patch: { name?: string; preferredFormat?: MatchFormat; newPassword?: string }) => Promise<void>;
  saveMatch: (match: MatchConfig) => void;
  deleteMatchById: (id: string) => void;
  syncNow: () => Promise<void>;
  getMatch: (id: string) => MatchConfig | undefined;
  getMatchState: (id: string) => MatchState | undefined;
  applyMatchUpdate: (id: string, updater: (m: MatchConfig) => MatchConfig) => MatchConfig | undefined;
  scoreBall: (id: string, inningsNumber: number, input: DeliveryInput) => void;
  undoBall: (id: string, inningsNumber?: number) => void;
  editBall: (id: string, clientEventId: string, patch: Partial<DeliveryInput>) => void;
  doSwapStrike: (id: string, inningsNumber: number) => void;
  doChangeBowler: (id: string, inningsNumber: number, bowlerId: string) => void;
  doSetBatters: (id: string, inningsNumber: number, strikerId?: string, nonStrikerId?: string) => void;
  doEndInnings: (id: string, inningsNumber: number, reason?: 'manual_end' | 'declared') => void;
  doStartInnings: (id: string, setup: InningsSetup) => void;
  doCompleteMatch: (id: string) => void;
}

const AppContext = createContext<AppContextValue | null>(null);

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [ready, setReady] = useState(false);
  const [user, setUser] = useState<UserProfile | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [matches, setMatches] = useState<MatchConfig[]>([]);
  const [syncStatus, setSyncStatus] = useState<'synced' | 'offline' | 'syncing'>('offline');
  const [toast, setToast] = useState<string | null>(null);
  const wsRef = useRef<WebSocket | null>(null);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const isLocalOnlyToken = useMemo(() => Boolean(token?.startsWith('local-token-')), [token]);
  const isOfflineMode = syncStatus === 'offline';

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setToast(null), 2800);
  }, []);

  // Hydrate auth & cached matches from local storage
  useEffect(() => {
    const auth = loadAuth();
    setUser(auth.user);
    setToken(auth.token);
    setMatches(loadMatches(auth.user?.id));
    setReady(true);
  }, []);

  // Persist matches whenever they change
  const persistMatches = useCallback(
    (next: MatchConfig[], userId?: string) => {
      setMatches(next);
      saveMatches(next, userId ?? user?.id);
    },
    [user?.id],
  );

  // Sync local & remote matches idempotently
  const syncNow = useCallback(async () => {
    if (!token || !user || token.startsWith('local-token-')) {
      setSyncStatus('offline');
      return;
    }
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      setSyncStatus('offline');
      return;
    }
    setSyncStatus('syncing');
    try {
      const localMatches = loadMatches(user.id);
      const deletedIds = loadDeletedMatchIds();
      const res = await api.syncMatches(token, localMatches, deletedIds);
      const deletedSet = new Set(deletedIds);

      // Merge remote canonical state back into local list
      const mergedMap = new Map<string, MatchConfig>();
      for (const m of localMatches) {
        if (!deletedSet.has(m.id)) mergedMap.set(m.id, m);
      }
      for (const rm of res.matches) {
        if (deletedSet.has(rm.id)) continue;
        const existing = mergedMap.get(rm.id);
        mergedMap.set(rm.id, existing ? mergeMatchConfigs(existing, rm) : rm);
      }
      const finalMatches = Array.from(mergedMap.values()).sort((a, b) =>
        b.updatedAt.localeCompare(a.updatedAt),
      );
      persistMatches(finalMatches, user.id);
      saveDeletedMatchIds([]);
      setSyncStatus('synced');
    } catch {
      setSyncStatus('offline');
    }
  }, [token, user, persistMatches]);

  // Connect WebSocket for live multi-device sync when online with real backend token
  useEffect(() => {
    if (!ready || !token || !user || token.startsWith('local-token-')) {
      setSyncStatus('offline');
      return;
    }

    void syncNow();

    const ws = api.connectWebSocket(token, (ev) => {
      if (ev.type === 'match_updated' && ev.data) {
        const incoming = ev.data;
        setMatches((prev) => {
          const idx = prev.findIndex((m) => m.id === incoming.id);
          const next =
            idx === -1
              ? [incoming, ...prev]
              : prev.map((m) => (m.id === incoming.id ? mergeMatchConfigs(m, incoming) : m));
          saveMatches(next, user.id);
          return next;
        });
      } else if (ev.type === 'match_deleted' && ev.matchId) {
        setMatches((prev) => {
          const next = prev.filter((m) => m.id !== ev.matchId);
          saveMatches(next, user.id);
          return next;
        });
      }
    });
    wsRef.current = ws;

    const handleOnline = () => void syncNow();
    const handleOffline = () => setSyncStatus('offline');
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    return () => {
      ws?.close();
      wsRef.current = null;
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, [ready, token, user, syncNow]);

  const pushMatchBackground = useCallback(
    async (match: MatchConfig) => {
      if (!token || token.startsWith('local-token-')) return;
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        setSyncStatus('offline');
        return;
      }
      try {
        await api.upsertMatch(token, match);
        setSyncStatus('synced');
      } catch {
        setSyncStatus('offline');
      }
    },
    [token],
  );

  const register = useCallback(async (name: string, email: string, password: string) => {
    try {
      const res = await api.register(name, email, password);
      saveAuth(res.token, res.user);
      setToken(res.token);
      setUser(res.user);
      setMatches(loadMatches(res.user.id));
      setSyncStatus('synced');
      showToast(`Welcome, ${res.user.name}!`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      // If backend server is unreachable, seamlessly create a local offline account
      if (msg.includes('Failed to fetch') || msg.includes('aborted') || msg.includes('Network')) {
        const localUser = registerLocalUser(name, email, password);
        const localToken = `local-token-${localUser.id}`;
        saveAuth(localToken, localUser);
        setToken(localToken);
        setUser(localUser);
        setMatches(loadMatches(localUser.id));
        setSyncStatus('offline');
        showToast('Backend unreachable — account created in offline mode.');
        return;
      }
      throw err;
    }
  }, [showToast]);

  const login = useCallback(async (email: string, password: string) => {
    try {
      const res = await api.login(email, password);
      saveAuth(res.token, res.user);
      setToken(res.token);
      setUser(res.user);
      setMatches(loadMatches(res.user.id));
      setSyncStatus('synced');
      showToast(`Signed in as ${res.user.name}`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (msg.includes('Failed to fetch') || msg.includes('aborted') || msg.includes('Network')) {
        const localUser = loginLocalUser(email, password);
        const localToken = `local-token-${localUser.id}`;
        saveAuth(localToken, localUser);
        setToken(localToken);
        setUser(localUser);
        setMatches(loadMatches(localUser.id));
        setSyncStatus('offline');
        showToast('Signed in offline using local account.');
        return;
      }
      throw err;
    }
  }, [showToast]);

  const logout = useCallback(() => {
    wsRef.current?.close();
    saveAuth(null, null);
    setToken(null);
    setUser(null);
    setMatches(loadMatches());
    setSyncStatus('offline');
    showToast('Signed out.');
  }, [showToast]);

  const forgotPassword = useCallback(async (email: string) => {
    try {
      return await api.forgotPassword(email);
    } catch {
      return {
        message: 'Server offline — you can reset your local device password directly below.',
      };
    }
  }, []);

  const resetPassword = useCallback(async (emailOrToken: string, newPassword: string, isLocal = false) => {
    if (isLocal) {
      resetLocalPassword(emailOrToken, newPassword);
      return 'Local password updated successfully.';
    }
    const res = await api.resetPassword(emailOrToken, newPassword);
    return res.message;
  }, []);

  const updateProfile = useCallback(
    async (patch: { name?: string; preferredFormat?: MatchFormat; newPassword?: string }) => {
      if (!user) return;
      if (token && !isLocalOnlyToken) {
        try {
          const res = await api.updateProfile(token, patch);
          saveAuth(token, res.user);
          setUser(res.user);
          showToast('Profile updated.');
          return;
        } catch {
          // Fall back to local profile update if offline
        }
      }
      const updated = updateLocalUserProfile(user.id, patch) ?? {
        ...user,
        ...(patch.name ? { name: patch.name } : {}),
        ...(patch.preferredFormat ? { preferredFormat: patch.preferredFormat } : {}),
      };
      saveAuth(token, updated);
      setUser(updated);
      showToast('Profile saved locally.');
    },
    [user, token, isLocalOnlyToken, showToast],
  );

  const saveMatch = useCallback(
    (match: MatchConfig) => {
      const enriched: MatchConfig = {
        ...match,
        userId: user?.id,
        updatedAt: new Date().toISOString(),
        version: (match.version ?? 0) + 1,
      };
      setMatches((prev) => {
        const idx = prev.findIndex((m) => m.id === enriched.id);
        const next = idx === -1 ? [enriched, ...prev] : prev.map((m) => (m.id === enriched.id ? enriched : m));
        saveMatches(next, user?.id);
        return next;
      });
      void pushMatchBackground(enriched);
    },
    [user?.id, pushMatchBackground],
  );

  const deleteMatchById = useCallback(
    (id: string) => {
      setMatches((prev) => {
        const next = prev.filter((m) => m.id !== id);
        saveMatches(next, user?.id);
        return next;
      });
      if (token && !isLocalOnlyToken) {
        api.deleteMatch(token, id).catch(() => {
          const del = loadDeletedMatchIds();
          if (!del.includes(id)) saveDeletedMatchIds([...del, id]);
          setSyncStatus('offline');
        });
      }
      showToast('Match deleted.');
    },
    [user?.id, token, isLocalOnlyToken, showToast],
  );

  const applyMatchUpdate = useCallback(
    (id: string, updater: (m: MatchConfig) => MatchConfig): MatchConfig | undefined => {
      let updatedRef: MatchConfig | undefined;
      setMatches((prev) => {
        const target = prev.find((m) => m.id === id);
        if (!target) return prev;
        updatedRef = updater(target);
        const next = prev.map((m) => (m.id === id ? updatedRef! : m));
        saveMatches(next, user?.id);
        return next;
      });
      if (updatedRef) {
        void pushMatchBackground(updatedRef);
      }
      return updatedRef;
    },
    [user?.id, pushMatchBackground],
  );

  const scoreBall = useCallback(
    (id: string, inningsNumber: number, input: DeliveryInput) => {
      applyMatchUpdate(id, (m) => recordDelivery(m, inningsNumber, input));
    },
    [applyMatchUpdate],
  );

  const undoBall = useCallback(
    (id: string, inningsNumber?: number) => {
      applyMatchUpdate(id, (m) => undoLastDelivery(m, inningsNumber));
      showToast('Previous delivery undone.');
    },
    [applyMatchUpdate, showToast],
  );

  const editBall = useCallback(
    (id: string, clientEventId: string, patch: Partial<DeliveryInput>) => {
      applyMatchUpdate(id, (m) => editDelivery(m, clientEventId, patch));
      showToast('Delivery updated & scorecard recalculated.');
    },
    [applyMatchUpdate, showToast],
  );

  const doSwapStrike = useCallback(
    (id: string, inningsNumber: number) => {
      applyMatchUpdate(id, (m) => swapStrike(m, inningsNumber));
    },
    [applyMatchUpdate],
  );

  const doChangeBowler = useCallback(
    (id: string, inningsNumber: number, bowlerId: string) => {
      applyMatchUpdate(id, (m) => changeBowler(m, inningsNumber, bowlerId));
    },
    [applyMatchUpdate],
  );

  const doSetBatters = useCallback(
    (id: string, inningsNumber: number, strikerId?: string, nonStrikerId?: string) => {
      applyMatchUpdate(id, (m) => setActiveBatters(m, inningsNumber, strikerId, nonStrikerId));
    },
    [applyMatchUpdate],
  );

  const doEndInnings = useCallback(
    (id: string, inningsNumber: number, reason: 'manual_end' | 'declared' = 'manual_end') => {
      applyMatchUpdate(id, (m) => endInnings(m, inningsNumber, reason));
      showToast('Innings ended.');
    },
    [applyMatchUpdate, showToast],
  );

  const doStartInnings = useCallback(
    (id: string, setup: InningsSetup) => {
      applyMatchUpdate(id, (m) => startInnings(m, setup));
      showToast(`Innings ${setup.inningsNumber} started!`);
    },
    [applyMatchUpdate, showToast],
  );

  const doCompleteMatch = useCallback(
    (id: string) => {
      applyMatchUpdate(id, (m) => completeMatch(m));
      showToast('Match marked complete.');
    },
    [applyMatchUpdate, showToast],
  );

  const matchStates = useMemo(() => matches.map((m) => computeMatchState(m)), [matches]);

  const getMatch = useCallback((id: string) => matches.find((m) => m.id === id), [matches]);
  const getMatchState = useCallback(
    (id: string) => matchStates.find((ms) => ms.match.id === id),
    [matchStates],
  );

  return (
    <AppContext.Provider
      value={{
        ready,
        user,
        token,
        isOfflineMode,
        syncStatus,
        matches,
        matchStates,
        toast,
        showToast,
        register,
        login,
        logout,
        forgotPassword,
        resetPassword,
        updateProfile,
        saveMatch,
        deleteMatchById,
        syncNow,
        getMatch,
        getMatchState,
        applyMatchUpdate,
        scoreBall,
        undoBall,
        editBall,
        doSwapStrike,
        doChangeBowler,
        doSetBatters,
        doEndInnings,
        doStartInnings,
        doCompleteMatch,
      }}
    >
      {children}
    </AppContext.Provider>
  );
}

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppProvider');
  return ctx;
}
