import {
  LEGACY_SYNC_TABLES,
  OWN_EXERCISES,
  SYNC_TABLES,
  syncPullResponseSchema,
  syncPushResponseSchema,
  type Exercise,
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
    table.hook("updating", (mods: { [DIRTY]?: number }, _key, _obj, tx: Transaction) => {
      // put() with a row that lacks the flag shows up here as a change to undefined (issue #175).
      if ((tx as unknown as Record<symbol, boolean>)[REMOTE] || mods[DIRTY] !== undefined) return undefined;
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

const strip = <T extends { _dirty?: number }>({ _dirty: _, ...row }: T) => row;

/**
 * The user's own exercises share a table with the library, so no hook marks them: writes in
 * `own-exercises.ts` set the flag themselves.
 */
export type StoredExercise = Exercise & { _dirty?: number };
const dirtyOwnExercises = (db: LiftlogDB, userId: string) =>
  db.exercises.filter((e) => (e as StoredExercise)[DIRTY] === 1 && e.ownerId === userId).toArray() as Promise<StoredExercise[]>;

/** Stores exercises from the server, but keeps a newer edit made here that wasn't pushed yet. Call inside a transaction. */
export async function putRemoteExercises(db: LiftlogDB, remote: readonly Exercise[]) {
  const local = (await db.exercises.bulkGet(remote.map((e) => e.id))) as (StoredExercise | undefined)[];
  await db.exercises.bulkPut(remote.filter((e, i) => !(local[i]?.[DIRTY] === 1 && local[i].updatedAt >= e.updatedAt)));
}

export async function pendingCount(db: LiftlogDB, userId: string): Promise<number> {
  let n = (await dirtyOwnExercises(db, userId)).length;
  for (const t of Object.values(tables(db))) n += await t.filter((r) => r[DIRTY] === 1 && r.userId === userId).count();
  return n;
}

export async function push(db: LiftlogDB, userId: string, fetchFn: FetchLike): Promise<number> {
  const t = tables(db);
  const dirty = {} as Record<SyncTable, Row[]>;
  for (const name of SYNC_TABLES) dirty[name] = await t[name].filter((r) => r[DIRTY] === 1 && r.userId === userId).toArray();

  const own = await dirtyOwnExercises(db, userId);

  let sent = 0;
  // Batches keep parents before children (table order), so foreign keys hold.
  const queue = SYNC_TABLES.flatMap((name) => dirty[name].map((row) => ({ name, row })));
  for (let i = 0; i < queue.length || (i === 0 && own.length > 0); i += PUSH_BATCH) {
    const batch = queue.slice(i, i + PUSH_BATCH);
    const changes = Object.fromEntries(SYNC_TABLES.map((n) => [n, [] as unknown[]])) as unknown as SyncChanges;
    // All in the first batch: the workouts and routines after them may use them.
    const ownExercises = i === 0 ? own : [];
    for (const { name, row } of batch) (changes[name] as unknown[]).push(strip(row));

    const res = await fetchFn("/api/sync/push", {
      method: "POST",
      credentials: "same-origin",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ changes, ...(ownExercises.length ? { ownExercises: ownExercises.map(strip) } : {}), ...(i + PUSH_BATCH < queue.length ? { more: true } : {}) }),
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
      for (const e of known.has(OWN_EXERCISES) ? ownExercises : []) {
        await db.exercises.where("id").equals(e.id).modify((x) => {
          if (x.updatedAt === e.updatedAt) delete (x as StoredExercise)[DIRTY];
        });
      }
    });
    sent += batch.length + ownExercises.length;
  }
  return sent;
}

/** Fields the API got with sessions (issue #217) and with stretching (issue #284). */
const NEW_FIELDS = ["parts", "type", "partId", "session", "stretch"] as const;
/**
 * Right after a release the app can be newer than the API for a few minutes, and what the API doesn't know comes back
 * without it (one that knows sends null). Then this phone's fields are kept, and sent again as a newer version.
 */
function withUnknownToServer(local: Row | undefined, remote: Row): Row | null {
  const mine = local as (Row & Record<string, unknown>) | undefined;
  const kept: string[] = NEW_FIELDS.filter((f) => mine?.[f] != null && !(f in remote));
  // The training plan is one field. The very version this phone sent, without some of its answers, was cut by the API.
  const [plan, sent] = [remote, mine].map((r) => (r as { profile?: object } | undefined)?.profile);
  if (plan && sent && local!.updatedAt === remote.updatedAt && Object.entries(sent).some(([k, v]) => v !== undefined && !(k in plan))) kept.push("profile");
  if (!kept.length) return null;
  return { ...remote, ...Object.fromEntries(kept.map((f) => [f, mine![f]])), updatedAt: new Date(Date.parse(remote.updatedAt) + 1).toISOString(), [DIRTY]: 1 };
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
          await t[name].put((remote.userId === userId ? withUnknownToServer(local, remote) : null) ?? { ...remote, [DIRTY]: 0 });
          received += 1;
        }
      }
      if (body.ownExercises?.length) await putRemoteExercises(db, body.ownExercises);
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
