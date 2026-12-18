import { PageHeader } from "../profile/PageHeader";
import { useLiveQuery } from "dexie-react-hooks";
import { db } from "../data/db";
import { groupByMonth } from "../data/history";
import { recentWorkouts } from "../data/workouts";
import { WorkoutCard } from "./WorkoutCard";

export function HistoryTab({ userId }: { userId: string }) {
  const all = useLiveQuery(() => recentWorkouts(db, userId, Infinity), [userId]);
  if (!all) return null;
  return (
    <main className="mx-auto max-w-md px-4 pb-28 pt-4">
      <PageHeader title="History" />
      {all.length === 0 && <p className="mt-4 text-muted">No workouts yet. Finished workouts show up here.</p>}
      {groupByMonth(all, (s) => s.workout.startedAt).map((g) => (
        <section key={g.month} aria-label={g.month} className="mt-5">
          <h2 className="mb-2 text-sm font-semibold uppercase tracking-wide text-muted">
            {g.month} · {g.items.length} {g.items.length === 1 ? "workout" : "workouts"}
          </h2>
          <ul className="flex flex-col gap-2">
            {g.items.map((s) => <li key={s.workout.id}><WorkoutCard summary={s} /></li>)}
          </ul>
        </section>
      ))}
    </main>
  );
}
