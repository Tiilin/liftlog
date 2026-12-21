import { friendsBadgeResponseSchema, friendsResponseSchema, type FriendsResponse } from "@liftlog/shared";
import { useEffect, useSyncExternalStore } from "react";
import { api, type Method } from "../data/api";

/**
 * Friends data, shared by the list, a friend's page and the tab dot. Fetched when a friends
 * page opens and when the app starts or returns to the foreground (at most every 5 min);
 * never polled. The last answer is cached per user so the pages work while the free API wakes up.
 */

interface State {
  data: FriendsResponse | null;
  /** High-fives received while the app was open, newest first; already marked seen on the server. */
  received: FriendsResponse["highFives"];
  stale: boolean;
  loading: boolean;
  badge: number;
}

let state: State = { data: null, received: [], stale: false, loading: false, badge: 0 };
let currentUser: string | null = null;
const listeners = new Set<() => void>();
const set = (patch: Partial<State>) => {
  state = { ...state, ...patch };
  listeners.forEach((l) => l());
};
const cacheKey = (u: string) => `liftlog.friends.${u}`;
const RETRY_MS = [3_000, 10_000, 30_000];

function init(userId: string) {
  if (currentUser === userId) return;
  currentUser = userId;
  let data: FriendsResponse | null = null;
  try {
    const raw = localStorage.getItem(cacheKey(userId));
    data = raw ? friendsResponseSchema.parse(JSON.parse(raw)) : null;
  } catch {
    data = null;
  }
  state = { data, received: [], stale: !!data, loading: false, badge: 0 };
}

export async function loadFriends(userId: string, attempt = 0): Promise<void> {
  init(userId);
  set({ loading: true });
  try {
    const data = await api.get("/api/friends", friendsResponseSchema);
    try {
      // Received high-fives are shown once; don't keep them in the cache.
      localStorage.setItem(cacheKey(userId), JSON.stringify({ ...data, highFives: [] }));
    } catch {
      /* ignore */
    }
    const fresh = data.highFives.filter((h) => !state.received.some((r) => r.id === h.id));
    if (fresh.length) void api.send("POST", "/api/friends/high-fives/seen").catch(() => undefined);
    set({ data, received: [...fresh, ...state.received], stale: false, loading: false, badge: data.incoming.length + (data.routineInvites?.length ?? 0) });
  } catch {
    set({ stale: true, loading: false });
    if (attempt < RETRY_MS.length) setTimeout(() => void loadFriends(userId, attempt + 1), RETRY_MS[attempt]);
  }
}

export async function refreshBadge(userId: string) {
  init(userId);
  try {
    const b = await api.get("/api/friends/badge", friendsBadgeResponseSchema);
    set({ badge: b.incoming + b.highFives + (b.routineInvites ?? 0) });
  } catch {
    /* next app start */
  }
}

/** Ask someone to be friends. Throws with the API's message (see `apiErrorText`) when it says no. */
export const sendFriendRequest = (email: string): Promise<void> => api.send("POST", "/api/friends/requests", { email });

/** Call a friends endpoint, then reload the list. Returns false on failure. */
export async function friendsAction(userId: string, path: string, method: Method, body?: unknown): Promise<boolean> {
  try {
    await api.send(method, `/api/friends${path}`, body);
    await loadFriends(userId);
    return true;
  } catch {
    return false;
  }
}

export function useFriendsState(userId: string): State {
  init(userId);
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => state,
  );
}

/** Tab dot: checks on app start and when the app comes back (≥5 min apart). */
export function useFriendsBadge(userId: string): number {
  const s = useFriendsState(userId);
  useEffect(() => {
    let last = 0;
    const check = () => {
      if (document.visibilityState === "hidden" || Date.now() - last < 5 * 60_000) return;
      last = Date.now();
      void refreshBadge(userId);
    };
    check();
    document.addEventListener("visibilitychange", check);
    return () => document.removeEventListener("visibilitychange", check);
  }, [userId]);
  return s.badge;
}
