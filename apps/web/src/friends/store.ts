import { friendsBadgeResponseSchema, friendsResponseSchema, partnerSchema, type CheerReplyId, type FriendsResponse, type NewFriend, type Partner, type ReceivedCheer, type ReceivedReply } from "@liftlog/shared";
import { useEffect, useSyncExternalStore } from "react";
import { z } from "zod";
import { api, type Method } from "../data/api";
import { db } from "../data/db";
import { endSharesWithout } from "../data/routine-shares";

/**
 * Friends data, shared by the list, a friend's page and the tab dot. Fetched when a friends
 * page opens and when the app starts or returns to the foreground (at most every 5 min);
 * never polled. The last answer is cached per user so the pages work while the free API wakes up.
 */

interface State {
  data: FriendsResponse | null;
  /** High-fives and cheers received while the app was open, newest first. Marked seen when the notifications open. */
  received: FriendsResponse["highFives"];
  receivedCheers: ReceivedCheer[];
  receivedReplies: ReceivedReply[];
  newFriends: NewFriend[];
  stale: boolean;
  loading: boolean;
  badge: number;
  /** Friends the user can tag on a workout, cached so a workout can be tagged offline. */
  partners: Partner[];
}

let state: State = { data: null, received: [], receivedCheers: [], receivedReplies: [], newFriends: [], stale: false, loading: false, badge: 0, partners: [] };
let currentUser: string | null = null;
const listeners = new Set<() => void>();
const set = (patch: Partial<State>) => {
  state = { ...state, ...patch };
  listeners.forEach((l) => l());
};
const cacheKey = (u: string) => `liftlog.friends.${u}`;
const partnersKey = (u: string) => `liftlog.partners.${u}`;
/** News that hasn't been shown yet: high-fives, cheers, answers and new friends. */
const countNew = (d: FriendsResponse) => d.highFives.length + (d.cheers ?? []).filter((c) => !c.seen).length + (d.cheerReplies?.length ?? 0) + (d.newFriends?.length ?? 0);
const NOTHING_NEW = { highFives: [], cheers: [], cheerReplies: [], newFriends: [] };
/** What was already on the page, with anything new before it. */
const addNew = <T extends { id: string }>(shown: T[], sent: T[] = []) => [...sent.filter((x) => !shown.some((s) => s.id === x.id)), ...shown];
const RETRY_MS = [3_000, 10_000, 30_000];

function readPartners(userId: string): Partner[] {
  try {
    return z.array(partnerSchema).parse(JSON.parse(localStorage.getItem(partnersKey(userId)) ?? "[]"));
  } catch {
    return [];
  }
}

/** The server's list of friends. Keeps the same array while nothing changed, so effects that depend on it don't run again. */
function keepPartners(userId: string, partners: Partner[]): Partner[] {
  void endSharesWithout(db, userId, partners.map((p) => p.userId)).catch(() => undefined);
  const text = JSON.stringify(partners);
  if (text === JSON.stringify(state.partners)) return state.partners;
  try {
    localStorage.setItem(partnersKey(userId), text);
  } catch {
    /* ignore */
  }
  return partners;
}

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
  state = { data, received: [], receivedCheers: [], receivedReplies: [], newFriends: [], stale: !!data, loading: false, badge: 0, partners: readPartners(userId) };
}

export async function loadFriends(userId: string, attempt = 0): Promise<void> {
  init(userId);
  set({ loading: true });
  try {
    const data = await api.get("/api/friends", friendsResponseSchema);
    try {
      // These are shown once; don't keep them in the cache.
      localStorage.setItem(cacheKey(userId), JSON.stringify({ ...data, ...NOTHING_NEW }));
    } catch {
      /* ignore */
    }
    set({
      data,
      received: addNew(state.received, data.highFives),
      receivedCheers: addNew(state.receivedCheers, data.cheers),
      receivedReplies: addNew(state.receivedReplies, data.cheerReplies),
      newFriends: addNew(state.newFriends, data.newFriends),
      stale: false,
      loading: false,
      badge: data.incoming.length + (data.routineInvites?.length ?? 0) + (data.workoutInvites?.length ?? 0) + countNew(data),
      partners: keepPartners(
        userId,
        data.friends.map((f) => ({ userId: f.userId, name: f.name })).sort((a, b) => a.name.localeCompare(b.name)),
      ),
    });
  } catch {
    set({ stale: true, loading: false });
    if (attempt < RETRY_MS.length) setTimeout(() => void loadFriends(userId, attempt + 1), RETRY_MS[attempt]);
  }
}

/** Loads the list unless that has been done since the app started. */
export function refreshIfOld(userId: string) {
  init(userId);
  if ((!state.data || state.stale) && !state.loading) void loadFriends(userId);
}

/** The news has been shown. They stay on the page until the app restarts, but no longer count as new. */
export function markHighFivesSeen() {
  const unseen = state.data ? countNew(state.data) : 0;
  if (!state.data || !unseen) return;
  set({ data: { ...state.data, ...NOTHING_NEW }, badge: Math.max(0, state.badge - unseen) });
  void api.send("POST", "/api/friends/high-fives/seen").catch(() => undefined);
}

/** Answer a friend's cheer. Returns false on failure. */
export async function answerCheer(id: string, reply: CheerReplyId): Promise<boolean> {
  try {
    await api.send("POST", `/api/friends/cheers/${id}/reply`, { reply });
    set({ receivedCheers: state.receivedCheers.filter((c) => c.id !== id) });
    return true;
  } catch {
    return false;
  }
}

export async function refreshBadge(userId: string) {
  init(userId);
  try {
    const b = await api.get("/api/friends/badge", friendsBadgeResponseSchema);
    set({
      badge: b.incoming + b.highFives + (b.cheers ?? 0) + (b.cheerReplies ?? 0) + (b.newFriends ?? 0) + (b.routineInvites ?? 0) + (b.workoutInvites ?? 0),
      // Missing from an API older than this app.
      ...(b.partners ? { partners: keepPartners(userId, b.partners) } : {}),
    });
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

/** Friends the user can tag on a workout, as last heard from the server. */
export const useFriendsToTag = (userId: string): Partner[] => useFriendsState(userId).partners;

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
