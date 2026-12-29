import { useLiveQuery } from "dexie-react-hooks";
import { useState } from "react";
import { ownPost } from "../activity/post";
import { HighFives } from "../activity/HighFives";
import { PostCard } from "../activity/PostCard";
import { db } from "../data/db";
import { groupByMonth } from "../data/history";
import type { WorkoutFacts } from "../data/profile-stats";
import { routineNameFor } from "../data/routine-shares";
import { placeFinder } from "../data/place-rows";
import { useOwnHighFives } from "../friends/OwnHighFives";
import { navigate } from "../router";
import { formatWorkoutDuration } from "../workout/format";

const PAGE = 10;
const kindOf = (f: WorkoutFacts) => (f.workout.wod?.result ? "WOD" : (f.logged?.activity.label ?? "Strength"));

/** Everything the user has done, as cards, newest first. Can be narrowed to one kind. */
export function OwnActivities({ userId, facts }: { userId: string; facts: WorkoutFacts[] }) {
  const [kind, setKind] = useState<string | null>(null);
  const [count, setCount] = useState(PAGE);
  const names = useLiveQuery(async () => {
    const ids = [...new Set(facts.flatMap((f) => f.workout.routineId ?? []))];
    return new Map(await Promise.all(ids.map(async (id) => [id, await routineNameFor(db, id)] as const)));
  }, [facts]);
  const placeOf = useLiveQuery(() => placeFinder(db, userId), [userId, facts]);
  const highFives = useOwnHighFives(userId);
  if (!names || !placeOf) return null;
  if (!facts.length) {
    return (
      <div className="rounded-2xl bg-surface p-6 text-center text-muted">
        <p>No workouts yet.</p>
        <button onClick={() => navigate("/")} className="mt-2 font-semibold text-accent">Start your first workout</button>
      </div>
    );
  }
  const tally = new Map<string, number>();
  for (const f of facts) tally.set(kindOf(f), (tally.get(kindOf(f)) ?? 0) + 1);
  const kinds = [...tally].sort((a, b) => b[1] - a[1]).map(([k]) => k);
  const matching = kind ? facts.filter((f) => kindOf(f) === kind) : facts;
  const months = new Map(groupByMonth(matching, (f) => f.workout.startedAt).map((g) => [g.month, g.items]));

  return (
    <>
      {kinds.length > 1 && (
        <div role="radiogroup" aria-label="Kind" className="-mx-4 flex gap-2 overflow-x-auto px-4 [scrollbar-width:none]">
          {[null, ...kinds].map((k) => (
            <button key={k} role="radio" aria-checked={kind === k} onClick={() => { setKind(k); setCount(PAGE); }} className={`shrink-0 rounded-full px-4 py-2 text-sm font-semibold ${kind === k ? "bg-accent text-white" : "bg-surface text-fg"}`}>
              {k ?? "All"}
            </button>
          ))}
        </div>
      )}
      {groupByMonth(matching.slice(0, count), (f) => f.workout.startedAt).map((g) => {
        const all = months.get(g.month)!;
        return (
          <section key={g.month} aria-label={g.month} className="flex flex-col gap-3">
            <h2 className="flex items-baseline justify-between gap-3">
              <span className="text-lg font-bold">{g.month}</span>
              <span className="text-sm tabular-nums text-muted">{all.length} {all.length === 1 ? "activity" : "activities"} · {formatWorkoutDuration(all.reduce((n, f) => n + f.durationMin, 0) * 60_000)}</span>
            </h2>
            {g.items.map((f) => <PostCard key={f.workout.id} post={ownPost(f, facts, names.get(f.workout.routineId ?? ""), placeOf(f.workout))} footer={highFives[f.workout.id]?.length ? <HighFives from={highFives[f.workout.id]!} icon /> : undefined} />)}
          </section>
        );
      })}
      {count < matching.length && <button onClick={() => setCount(count + PAGE)} className="min-h-12 rounded-xl bg-surface font-semibold text-accent active:bg-surface-2">Show more</button>}
    </>
  );
}
