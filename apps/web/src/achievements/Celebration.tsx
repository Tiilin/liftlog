import { useLiveQuery } from "dexie-react-hooks";
import { useEffect, useState } from "react";
import { computeAchievements, type AchievementState } from "../data/achievements";
import { db } from "../data/db";
import { workoutFacts } from "../data/profile-stats";
import { useWeeklyGoal } from "../data/settings";
import { getActiveWorkout } from "../data/workouts";
import { navigate } from "../router";
import { Badge } from "./Badge";

const SEEN = "achievements.seen";

interface Seen {
  /** When this device started watching; anything unlocked before (e.g. history pulled by sync) is never celebrated. */
  since: string;
  ids: string[];
}

/** Tolerant read: anything unexpected counts as "nothing seen yet, starting now". */
function parseSeen(raw: string | undefined): Seen | null {
  if (!raw) return null;
  try {
    const v: unknown = JSON.parse(raw);
    if (Array.isArray(v)) return { since: new Date(0).toISOString(), ids: v.filter((x): x is string => typeof x === "string") };
    if (v && typeof v === "object" && "since" in v && "ids" in v && Array.isArray((v as Seen).ids)) return v as Seen;
  } catch {
    /* fall through */
  }
  return null;
}

/**
 * Shows newly unlocked achievements once (typically right after finishing a workout).
 * Only achievements unlocked after this device started watching are celebrated, so a new
 * device that syncs down old history doesn't throw a party for everything at once.
 * While a workout is in progress it reads nothing heavy, so logging sets stays snappy.
 */
export function Celebration({ userId }: { userId: string }) {
  const goal = useWeeklyGoal();
  const state = useLiveQuery(async () => {
    if (await getActiveWorkout(db, userId)) return null;
    const unlocked = computeAchievements(await workoutFacts(db, userId), goal).filter((a) => a.unlockedAt);
    return { unlocked, seen: parseSeen((await db.meta.get(SEEN))?.value) };
  }, [userId, goal]);

  useEffect(() => {
    if (state && state.seen === null) {
      const seen: Seen = { since: new Date().toISOString(), ids: state.unlocked.map((a) => a.id) };
      void db.meta.put({ key: SEEN, value: JSON.stringify(seen) });
    }
  }, [state]);

  // Hidden the moment you tap, whatever happens with saving below.
  const [dismissed, setDismissed] = useState<string[]>([]);
  const seen = state?.seen;
  const shown: AchievementState[] = seen
    ? state.unlocked.filter((a) => !seen.ids.includes(a.id) && !dismissed.includes(a.id) && a.unlockedAt! > seen.since)
    : [];
  if (!shown.length) return null;

  function dismiss(go?: boolean) {
    const ids = shown.map((a) => a.id);
    setDismissed((d) => [...d, ...ids]);
    if (go) navigate("/achievements");
    void (async () => {
      try {
        const stored = parseSeen((await db.meta.get(SEEN))?.value) ?? { since: new Date().toISOString(), ids: [] };
        stored.ids = [...new Set([...stored.ids, ...ids])];
        await db.meta.put({ key: SEEN, value: JSON.stringify(stored) });
      } catch {
        /* still closed for this session */
      }
    })();
  }

  const [first, ...rest] = shown;
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Achievement unlocked"
      onClick={() => dismiss()}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-6"
    >
      <div onClick={(e) => e.stopPropagation()} className="celebrate-card relative isolate w-full max-w-sm overflow-hidden rounded-3xl bg-surface p-6 text-center">
        {/* Centred by the animation's own transform (no Tailwind translate, which would add a second offset). */}
        <div aria-hidden="true" className="celebrate-rays pointer-events-none absolute left-1/2 top-[5.5rem] -z-10 h-72 w-72" />
        <div aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10">
          {Array.from({ length: 14 }, (_, i) => (
            <span key={i} className="celebrate-spark" style={{ ["--i" as string]: i }} />
          ))}
        </div>
        <div className="celebrate-badge relative mx-auto w-fit">
          <Badge a={first!} size="lg" />
        </div>
        <p className="relative mt-5 text-sm font-semibold uppercase tracking-wider text-accent">Achievement unlocked</p>
        <h2 className="relative mt-1 text-2xl font-bold">{first!.title}</h2>
        <p className="relative mt-1 text-muted">{first!.description}</p>
        {rest.length > 0 && (
          <div className="relative mt-4 flex flex-col items-center gap-2">
            <div className="flex justify-center gap-2">
              {rest.slice(0, 4).map((a) => <Badge key={a.id} a={a} size="sm" />)}
            </div>
            <p className="text-sm text-muted">
              +{rest.length} more: {rest.map((a) => a.title).join(", ")}
            </p>
          </div>
        )}
        <div className="relative mt-6 flex flex-col gap-2">
          <button type="button" onClick={() => dismiss()} className="rounded-xl bg-accent py-3 font-semibold text-white active:bg-accent-strong">
            Nice!
          </button>
          <button type="button" onClick={() => dismiss(true)} className="py-2 text-sm font-semibold text-accent">
            See all achievements
          </button>
        </div>
      </div>
    </div>
  );
}
