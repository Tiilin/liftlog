import {
  SYNC_TABLES,
  type ConnectedApp,
  type Exercise,
  type Friend,
  type FriendsResponse,
  type Invite,
  type LastSetsResponse,
  type MeResponse,
  type NotificationSettings,
  type PartnerSessionResponse,
  type ProfileSettings,
  type RoutineShare,
  type SyncPullResponse,
  type SyncPushResponse,
} from "@liftlog/shared";
import { mondayOf, type buildDemoRows } from "./demo-data";

/**
 * An in-memory stand-in for the Liftlog API with made-up people. Used in the browser by the mock
 * app and in Node by the README screenshots. The app keeps workouts and routines in Dexie itself, so
 * only what lives on the server (friends, shares, settings) has state here.
 */

export const DEMO_USER = { id: "demo", email: "alex@example.com", name: "Alex" };

type Rows = ReturnType<typeof buildDemoRows>;

/** Everything that changes while the app is used. Plain JSON, so the mock can keep it between visits. */
export interface FakeState {
  profile: ProfileSettings;
  isAdmin: boolean;
  avatarHash: string | null;
  friends: Friend[];
  incoming: FriendsResponse["incoming"];
  outgoing: FriendsResponse["outgoing"];
  highFives: FriendsResponse["highFives"];
  shares: RoutineShare[];
  /** Rows to hand out on the next pull: a friend's routine that was just accepted. */
  outbox: Rows | null;
  /** Friends' routines waiting behind an invite, by routine id. */
  friendRoutines: Record<string, Rows>;
  connectedApps: ConnectedApp[];
  invites: Invite[];
  notifications: NotificationSettings;
  pushPublicKey: string | null;
  /** Partner tagged on a workout, by workout id. */
  tagged: Record<string, string>;
}

const AVATAR_HASH = "0a1b2c3d4e5f6a7b";

const localDay = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const ago = (now: Date, minutes: number) => new Date(now.getTime() - minutes * 60_000);

/** Sam and Robin, two friends who train. The mock adds more on top (see `mockState`). */
export function baseState(now: Date): FakeState {
  const weekStart = localDay(mondayOf(now));
  const weekday = ((now.getDay() + 6) % 7) + 1;
  const yesterday = ago(now, 24 * 60);
  return {
    profile: { weeklyGoal: 3, shareProfile: true, shareRecords: true },
    isAdmin: false,
    avatarHash: AVATAR_HASH,
    friends: [
      {
        userId: "f1", name: "Sam", avatarHash: AVATAR_HASH, updatedAt: ago(now, 640).toISOString(), givenHighFives: [],
        summary: {
          weekStart, weeklyGoal: 4, thisWeek: Math.min(3, weekday), streak: 9, workoutsThisMonth: 11, totalWorkouts: 164,
          lastWorkout: { id: "00000000-0000-4000-8000-0000000f0001", day: localDay(now), label: "Push" },
          achievements: { unlocked: 18, total: 40, recent: [] }, records: [],
        },
      },
      {
        userId: "f2", name: "Robin", avatarHash: AVATAR_HASH, updatedAt: ago(now, 22 * 60 + 40).toISOString(), givenHighFives: [],
        summary: {
          weekStart, weeklyGoal: 3, thisWeek: 1, streak: 4, workoutsThisMonth: 6, totalWorkouts: 58,
          lastWorkout: { id: "00000000-0000-4000-8000-0000000f0002", day: localDay(yesterday), label: "Legs" },
          achievements: { unlocked: 9, total: 40, recent: [] }, records: [],
        },
      },
    ],
    incoming: [],
    outgoing: [],
    highFives: [],
    shares: [],
    outbox: null,
    friendRoutines: {},
    connectedApps: [],
    invites: [],
    notifications: { friends: true, nudges: true, summary: true, timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone },
    pushPublicKey: null,
    tagged: {},
  };
}

/** Friend `f` as a training partner the user may log for. */
export const asPartner = (f: Friend): Friend => ({ ...f, partner: "partners", workoutsTogether: 6, mayLogForMe: true, mayLogForThem: true });

/** Partners' last sets, by library slug: [kg, reps] per set. */
const LAST_SETS: Record<string, [number, number][]> = {
  "Barbell_Bench_Press_-_Medium_Grip": [[72.5, 5], [72.5, 5], [72.5, 5], [72.5, 5]],
  Bent_Over_Barbell_Row: [[65, 8], [65, 8], [65, 6]],
  Barbell_Squat: [[95, 5], [95, 5], [95, 5], [95, 5], [95, 4]],
  Barbell_Deadlift: [[120, 5], [120, 5], [120, 4]],
};
const LINKED_VOLUME_KG = 4870;

export interface FakeAnswer {
  status: number;
  /** Undefined = no body (204). */
  json?: unknown;
}

export interface FakeApiOptions {
  library: Exercise[];
  rows: Rows;
  state: FakeState;
  now?: () => Date;
  /** After every request that changed something. */
  onChange?: (state: FakeState) => void;
}

const emptyRows = (): Rows => Object.fromEntries(SYNC_TABLES.map((t) => [t, []]));
const ok = <T>(json: T): FakeAnswer => ({ status: 200, json });
const done: FakeAnswer = { status: 204 };
const refuse = (status: number, error: string): FakeAnswer => ({ status, json: { error } });

/** Answers a request, or null when there is no fake for it. */
export function createFakeApi({ library, rows, state: s, now = () => new Date(), onChange }: FakeApiOptions) {
  const iso = () => now().toISOString();
  const partners = () =>
    s.friends.filter((f) => f.partner === "partners").map((f) => ({ userId: f.userId, name: f.name, canLog: !!f.mayLogForThem }));
  const invitesForMe = () => s.shares.filter((x) => x.friendId === DEMO_USER.id && !x.acceptedAt && !x.endedAt);
  const patchFriend = (id: string, change: Partial<Friend>) => {
    s.friends = s.friends.map((f) => (f.userId === id ? { ...f, ...change } : f));
  };
  const patchShare = (id: string, change: Partial<RoutineShare>) => {
    s.shares = s.shares.map((x) => (x.id === id ? { ...x, ...change, updatedAt: iso() } : x));
    return ok({ shares: s.shares.filter((x) => x.id === id) });
  };

  type Handler = (p: string[], query: URLSearchParams, body: never) => FakeAnswer;
  const routes: [method: string, path: RegExp, handler: Handler][] = [
    // Account
    ["GET", /^\/auth\/get-session$/, () => {
      const at = "2026-09-01T00:00:00Z";
      return ok({
        user: { ...DEMO_USER, emailVerified: true, createdAt: at, updatedAt: at },
        session: { id: "s1", userId: DEMO_USER.id, token: "t", expiresAt: new Date(now().getTime() + 90 * 86400_000).toISOString(), createdAt: at, updatedAt: at },
      });
    }],
    ["GET", /^\/auth\/passkey\/list-user-passkeys$/, () => ok([{ id: "p1" }])],
    ["GET", /^\/me$/, () => ok({ ...DEMO_USER, isAdmin: s.isAdmin, avatarHash: s.avatarHash } satisfies MeResponse)],
    ["PUT", /^\/me\/avatar$/, () => refuse(400, "Pictures can't be changed in the mock.")],
    ["DELETE", /^\/me\/avatar$/, () => ((s.avatarHash = null), done)],
    ["GET", /^\/admin\/invites$/, () => ok({ invites: s.invites })],
    ["POST", /^\/admin\/invites$/, (_p, _q, body: { email: string }) => {
      const invite: Invite = { id: crypto.randomUUID(), email: body.email, createdAt: iso(), joinedAt: null };
      s.invites = [invite, ...s.invites];
      return ok({ invite, emailed: true, appUrl: "https://liftlog.example.com" });
    }],
    ["DELETE", /^\/admin\/invites\/([^/]+)$/, ([id]) => ((s.invites = s.invites.filter((i) => i.id !== id)), done)],
    ["GET", /^\/connected-apps$/, () => ok({ apps: s.connectedApps })],
    ["DELETE", /^\/connected-apps\/([^/]+)$/, ([id]) => ((s.connectedApps = s.connectedApps.filter((a) => a.clientId !== id)), done)],
    ["GET", /^\/notifications\/config$/, () => ok({ publicKey: s.pushPublicKey })],
    ["GET", /^\/notifications\/settings$/, () => ok(s.notifications)],
    ["PUT", /^\/notifications\/settings$/, (_p, _q, body: Partial<NotificationSettings>) => ok((s.notifications = { ...s.notifications, ...body }))],

    // Library and sync
    ["GET", /^\/exercises$/, (_p, q) => ok({ exercises: q.get("since") ? [] : library, version: "2026-12-01T00:00:00.000Z" })],
    ["POST", /^\/sync\/push$/, (_p, _q, body: { changes: Record<string, { id: string; partnerUserId?: string | null }[]> }) => {
      for (const w of body.changes.workouts ?? []) if (w.partnerUserId) s.tagged[w.id] = w.partnerUserId;
      return ok({ applied: 0, skipped: 0, tables: [...SYNC_TABLES] } satisfies SyncPushResponse);
    }],
    ["GET", /^\/sync\/pull$/, (_p, q) => {
      const changes = q.get("since") ? (s.outbox ?? emptyRows()) : rows;
      if (q.get("since")) s.outbox = null;
      const shares = s.shares.filter((x) => x.ownerId === DEMO_USER.id || x.acceptedAt);
      return ok({ changes: changes as SyncPullResponse["changes"], cursor: iso(), more: false, shares } satisfies SyncPullResponse);
    }],

    // Profile and friends
    ["GET", /^\/profile\/settings$/, () => ok(s.profile)],
    ["PUT", /^\/profile\/settings$/, (_p, _q, body: ProfileSettings) => ok((s.profile = body))],
    ["PUT", /^\/profile\/summary$/, () => done],
    ["GET", /^\/friends$/, () => {
      const { friends, incoming, outgoing, highFives } = s;
      return ok({ friends, incoming, outgoing, highFives, routineInvites: invitesForMe() } satisfies FriendsResponse);
    }],
    ["GET", /^\/friends\/badge$/, () => ok({ incoming: s.incoming.length, highFives: s.highFives.length, routineInvites: invitesForMe().length, partners: partners() })],
    ["POST", /^\/friends\/high-fives\/seen$/, () => ((s.highFives = []), done)],
    ["POST", /^\/friends\/requests$/, (_p, _q, { email }: { email: string }) => {
      s.outgoing = [{ id: crypto.randomUUID(), name: email.split("@")[0]!, email, createdAt: iso() }, ...s.outgoing];
      return done;
    }],
    ["POST", /^\/friends\/requests\/([^/]+)\/accept$/, ([id]) => {
      const r = s.incoming.find((x) => x.id === id);
      if (!r) return refuse(404, "Request not found");
      s.incoming = s.incoming.filter((x) => x.id !== id);
      s.friends = [...s.friends, { userId: r.id, name: r.name, summary: null, updatedAt: null, givenHighFives: [], partner: "none" }];
      return done;
    }],
    ["DELETE", /^\/friends\/requests\/([^/]+)$/, ([id]) => {
      s.incoming = s.incoming.filter((x) => x.id !== id);
      s.outgoing = s.outgoing.filter((x) => x.id !== id);
      return done;
    }],
    ["POST", /^\/friends\/([^/]+)\/high-fives$/, ([id], _q, body: Friend["givenHighFives"][number]) => {
      const f = s.friends.find((x) => x.userId === id);
      if (f) patchFriend(f.userId, { givenHighFives: [...f.givenHighFives, body] });
      return done;
    }],
    ["DELETE", /^\/friends\/([^/]+)$/, ([id]) => {
      s.friends = s.friends.filter((f) => f.userId !== id);
      for (const x of s.shares) if (x.friendId === id || x.ownerId === id) patchShare(x.id, { endedAt: iso() });
      return done;
    }],

    // Training partners
    ["POST", /^\/friends\/([^/]+)\/partner$/, ([id]) => {
      const f = s.friends.find((x) => x.userId === id);
      if (f) patchFriend(f.userId, f.partner === "received" ? { partner: "partners", workoutsTogether: 0 } : { partner: "sent" });
      return done;
    }],
    ["DELETE", /^\/friends\/([^/]+)\/partner$/, ([id]) => (patchFriend(id!, { partner: "none", workoutsTogether: undefined, mayLogForMe: undefined, mayLogForThem: undefined }), done)],
    ["POST", /^\/friends\/([^/]+)\/partner\/logging$/, ([id]) => (patchFriend(id!, { mayLogForMe: true }), done)],
    ["DELETE", /^\/friends\/([^/]+)\/partner\/logging$/, ([id]) => (patchFriend(id!, { mayLogForMe: false }), done)],
    ["GET", /^\/partners\/session$/, (_p, q) => {
      const tagged = s.friends.find((f) => f.userId === s.tagged[q.get("workoutId") ?? ""]);
      return ok({ linked: tagged ? { userId: tagged.userId, name: tagged.name, volumeKg: LINKED_VOLUME_KG } : null, suggestion: null } satisfies PartnerSessionResponse);
    }],
    ["GET", /^\/partners\/([^/]+)\/last-sets$/, (_p, q) => {
      const asked = new Set((q.get("exercises") ?? "").split(","));
      const exercises = library
        .filter((e) => asked.has(e.id) && LAST_SETS[e.slug])
        .map((e) => ({
          exerciseId: e.id,
          tracking: "weight_reps" as const,
          sets: LAST_SETS[e.slug]!.map(([weightKg, reps]) => ({ setType: "normal" as const, weightKg, reps, durationSeconds: null, distanceM: null })),
        }));
      return ok({ exercises } satisfies LastSetsResponse);
    }],

    // Shared routines
    ["POST", /^\/routine-shares$/, (_p, _q, body: { routineId: string; friendIds: string[] }) => {
      const at = iso();
      const routineName = String(rows.routines!.find((r) => r.id === body.routineId)?.name ?? "Routine");
      const added = body.friendIds.map((friendId): RoutineShare => ({
        id: crypto.randomUUID(), routineId: body.routineId, routineName, ownerId: DEMO_USER.id, ownerName: DEMO_USER.name,
        friendId, friendName: s.friends.find((f) => f.userId === friendId)?.name ?? "Friend", createdAt: at, acceptedAt: null, endedAt: null, updatedAt: at,
      }));
      s.shares = [...s.shares, ...added];
      return ok({ shares: added });
    }],
    ["POST", /^\/routine-shares\/([^/]+)\/accept$/, ([id]) => {
      const share = s.shares.find((x) => x.id === id);
      if (share) s.outbox = s.friendRoutines[share.routineId] ?? null;
      return patchShare(id!, { acceptedAt: iso() });
    }],
    ["POST", /^\/routine-shares\/([^/]+)\/decline$/, ([id]) => patchShare(id!, { endedAt: iso() })],
    ["DELETE", /^\/routine-shares\/([^/]+)$/, ([id]) => patchShare(id!, { endedAt: iso() })],
  ];

  /** `path` is the URL from `/api` on, with its query. */
  return function answer(method: string, path: string, body?: unknown): FakeAnswer | null {
    const url = new URL(path, "http://fake");
    const rest = url.pathname.replace(/^\/api/, "");
    for (const [m, re, handler] of routes) {
      const match = m === method ? re.exec(rest) : null;
      if (!match) continue;
      const res = handler(match.slice(1).map(decodeURIComponent), url.searchParams, body as never);
      onChange?.(s);
      return res;
    }
    return null;
  };
}

/** The state the mock app starts with: something to try on every page. */
export function mockState(now: Date, library: Exercise[]): FakeState {
  const s = baseState(now);
  const at = ago(now, 26 * 60).toISOString();
  const routine = friendRoutine(library, at);
  return {
    ...s,
    isAdmin: true,
    friends: s.friends.map((f) => (f.userId === "f1" ? asPartner(f) : { ...f, partner: "none" })),
    incoming: [{ id: "00000000-0000-4000-8000-0000000b0001", name: "Kim", email: "kim@example.com", createdAt: at }],
    highFives: [{ id: "00000000-0000-4000-8000-0000000c0001", fromName: "Sam", kind: "streak", createdAt: at }],
    shares: [routine.share],
    friendRoutines: { [routine.share.routineId]: routine.rows },
    connectedApps: [{ clientId: "claude", name: "Claude", scopes: ["liftlog:read", "liftlog:write"], connectedAt: ago(now, 30 * 24 * 60).toISOString() }],
    invites: [{ id: "00000000-0000-4000-8000-0000000d0001", email: "charlie@example.com", createdAt: at, joinedAt: null }],
  };
}

/** Robin's leg day, waiting for Accept on the Friends page. */
function friendRoutine(library: Exercise[], at: string): { share: RoutineShare; rows: Rows } {
  const owner = { userId: "f2", createdAt: at, updatedAt: at, deletedAt: null };
  const routineId = "00000000-0000-4000-8000-0000000e0001";
  const plan: [slug: string, sets: number, reps: number, kg: number][] = [["Barbell_Squat", 4, 6, 70], ["Romanian_Deadlift", 3, 10, 60], ["Standing_Calf_Raises", 3, 15, 40]];
  const rows = emptyRows();
  rows.routines!.push({ id: routineId, name: "Leg day", notes: null, variantsEnabled: false, alternation: "weekly", heavyWeekParity: "odd", ...owner });
  plan.forEach(([slug, targetSets, targetReps, targetWeightKg], position) => {
    const id = `00000000-0000-4000-8000-0000000e001${position}`;
    rows.routineExercises!.push({ id, routineId, exerciseId: library.find((e) => e.slug === slug)!.id, position, restSeconds: 120, notes: null, supersetGroup: null, variant: null, ...owner });
    rows.routineExerciseTargets!.push({
      id: `00000000-0000-4000-8000-0000000e002${position}`, routineExerciseId: id, variant: "heavy", targetSets, targetReps, targetWeightKg, targetDurationSeconds: null, targetDistanceM: null, ...owner,
    });
  });
  return {
    share: {
      id: "00000000-0000-4000-8000-0000000a0002", routineId, routineName: "Leg day", ownerId: "f2", ownerName: "Robin",
      friendId: DEMO_USER.id, friendName: DEMO_USER.name, createdAt: at, acceptedAt: null, endedAt: null, updatedAt: at,
    },
    rows,
  };
}
