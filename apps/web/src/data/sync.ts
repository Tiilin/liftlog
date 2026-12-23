import {
  LEGACY_SYNC_TABLES,
  SYNC_TABLES,
  syncPullResponseSchema,
  syncPushResponseSchema,
  type SyncChanges,
  type SyncTable,
} from "@liftlog/shared";
import type { Table, Transaction } from "dexie";
import type { LiftlogDB } from "./db";
import { applyShares } from "./routine-shares";

/**
 * Offline-first sync (SPEC: sync design).
 *
 * Local writes get `_dirty = 1` through Dexie hooks, so every code path that
 * writes to a synced table is covered automatically. Rows applied from the
 * server are written in a transaction tagged as remote and stay clean.
 *
 * push: send dirty rows (own user only), then clear the flag on rows that did
 *       not change again while the request was in flight.
 * pull: incremental by server cursor; a local row that is dirty and newer than
 *       the incoming one wins (it will be pushed next time).
 * No polling: runs on app start, when coming online, and after finishing a
 * workout or saving a routine.
 */

export type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;
type Row = { id: string; userId: string; updatedAt: string; _dirty?: number };

const DIRTY = "_dirty";
const REMOTE = Symbol("remote");
const CURSOR_KEY = "sync.cursor";
const LAST_SYNC_KEY = "sync.lastSyncedAt";
const LAST_ERROR_KEY = "sync.lastError";
const PUSH_BATCH = 500;

const tables = (db: LiftlogDB) => Object.fromEntries(SYNC_TABLES.map((t) => [t, db.table(t)])) as Record<SyncTable, Table<Row, string>>;

export function installSyncHooks(db: LiftlogDB) {
  for (const name of SYNC_TABLES) {
    const table = db.table(name);
    table.hook("creating", (_key, obj: Row, tx: Transaction) => {
      if (!(tx as unknown as Record<symbol, boolean>)[REMOTE]) obj[DIRTY] = 1;
    });
    table.hook("updating", (mods: object, _key, _obj, tx: Transaction) => {
      if ((tx as unknown as Record<symbol, boolean>)[REMOTE] || DIRTY in mods) return undefined;
      return { [DIRTY]: 1 };
    });
  }
}

async function remoteTx<T>(db: LiftlogDB, fn: () => Promise<T>): Promise<T> {
  return db.transaction("rw", [...SYNC_TABLES.map((t) => db.table(t)), db.meta, db.routineShares, db.exercises], async (tx) => {
    (tx as unknown as Record<symbol, boolean>)[REMOTE] = true;
    return fn();
  });
}

const strip = ({ _dirty: _, ...row }: Row) => row;

export async function pendingCount(db: LiftlogDB, userId: string): Promise<number> {
  let n = 0;
  for (const t of Object.values(tables(db))) n += await t.filter((r) => r[DIRTY] === 1 && r.userId === userId).count();
  return n;
}

export async function push(db: LiftlogDB, userId: string, fetchFn: FetchLike): Promise<number> {
  const t = tables(db);
  const dirty = {} as Record<SyncTable, Row[]>;
  for (const name of SYNC_TABLES) dirty[name] = await t[name].filter((r) => r[DIRTY] === 1 && r.userId === userId).toArray();

  let sent = 0;
  // Batches keep parents before children (table order), so foreign keys hold.
  const queue = SYNC_TABLES.flatMap((name) => dirty[name].map((row) => ({ name, row })));
  for (let i = 0; i < queue.length; i += PUSH_BATCH) {
    const batch = queue.slice(i, i + PUSH_BATCH);
    const changes = Object.fromEntries(SYNC_TABLES.map((n) => [n, [] as unknown[]])) as unknown as SyncChanges;
    for (const { name, row } of batch) (changes[name] as unknown[]).push(strip(row));

    const res = await fetchFn("/api/sync/push", {
      method: "POST",
      credentials: "same-origin",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ changes, ...(i + PUSH_BATCH < queue.length ? { more: true } : {}) }),
    });
    if (!res.ok) throw new Error(`Push failed: ${res.status}`);
    const ack = syncPushResponseSchema.parse(await res.json());
    // An API older than this app drops tables it doesn't know; keep those rows dirty.
    const known = new Set<string>(ack.tables ?? LEGACY_SYNC_TABLES);

    await remoteTx(db, async () => {
      for (const { name, row } of batch) {
        if (!known.has(name)) continue;
        const current = await t[name].get(row.id);
        // Only clear if not edited again while the request was in flight.
        if (current && current.updatedAt === row.updatedAt) await t[name].update(row.id, { [DIRTY]: 0 });
      }
    });
    sent += batch.length;
  }
  return sent;
}

/**
 * `userId` is needed to drop a friend's routine when the user's subscription to it ends; without
 * it (older callers) shares are still stored but nothing is removed.
 */
export async function pull(db: LiftlogDB, fetchFn: FetchLike, userId?: string): Promise<number> {
  const t = tables(db);
  let received = 0;
  for (let page = 0; page < 50; page++) {
    const cursor = (await db.meta.get(CURSOR_KEY))?.value;
    const res = await fetchFn(`/api/sync/pull${cursor ? `?since=${encodeURIComponent(cursor)}` : ""}`, { credentials: "same-origin" });
    if (!res.ok) throw new Error(`Pull failed: ${res.status}`);
    const body = syncPullResponseSchema.parse(await res.json());

    await remoteTx(db, async () => {
      for (const name of SYNC_TABLES) {
        for (const remote of body.changes[name] as Row[]) {
          const local = await t[name].get(remote.id);
          if (local && local[DIRTY] === 1 && local.updatedAt >= remote.updatedAt) continue; // local edit wins
          await t[name].put({ ...remote, [DIRTY]: 0 });
          received += 1;
        }
      }
      // Friends' routines (issue #81): exercises they use, and shares that started or ended.
      if (body.sharedExercises?.length) await db.exercises.bulkPut(body.sharedExercises);
      if (body.shares?.length) await applyShares(db, body.shares, userId);
      await db.meta.put({ key: CURSOR_KEY, value: body.cursor });
    });
    if (!body.more) break;
  }
  return received;
}

export interface SyncStatus {
  lastSyncedAt: string | null;
  lastError: string | null;
}

export async function getSyncStatus(db: LiftlogDB): Promise<SyncStatus> {
  return {
    lastSyncedAt: (await db.meta.get(LAST_SYNC_KEY))?.value ?? null,
    lastError: (await db.meta.get(LAST_ERROR_KEY))?.value ?? null,
  };
}

let running: Promise<void> | null = null;
/** A sync asked for while one was running; it runs once that one ends. */
let queued: Promise<void> | null = null;

async function runSync(db: LiftlogDB, userId: string, fetchFn: FetchLike): Promise<void> {
  try {
    await push(db, userId, fetchFn);
    await pull(db, fetchFn, userId);
    await db.meta.put({ key: LAST_SYNC_KEY, value: new Date().toISOString() });
    await db.meta.delete(LAST_ERROR_KEY);
  } catch (e) {
    await db.meta.put({ key: LAST_ERROR_KEY, value: e instanceof Error ? e.message : String(e) });
  }
}

/**
 * Push then pull. Errors are recorded, not thrown. A call while a sync is running doesn't join it
 * (that run may already have pulled, missing what changed since, e.g. a routine share just
 * accepted): it runs once more after it. Several such calls share that one extra run.
 */
export function syncNow(db: LiftlogDB, userId: string, fetchFn: FetchLike = (i, init) => fetch(i, init)): Promise<void> {
  if (!running) {
    running = runSync(db, userId, fetchFn).finally(() => {
      running = null;
    });
    return running;
  }
  queued ??= running.then(() => {
    queued = null;
    return syncNow(db, userId, fetchFn);
  });
  return queued;
}

/** Fire-and-forget trigger used by the UI after important changes. */
let requester: (() => void) | null = null;
export function setSyncRequester(fn: (() => void) | null) {
  requester = fn;
}
export function requestSync() {
  requester?.();
}
