import { useLiveQuery } from "dexie-react-hooks";
import { useState } from "react";
import { computeAchievements } from "../data/achievements";
import { db } from "../data/db";
import { workoutFacts } from "../data/profile-stats";
import { recordText } from "../data/records";
import { useWeeklyGoal } from "../data/settings";
import { summarizeWeek, weekStartBefore } from "../data/week-summary";
import { summarizeWorkout } from "../data/workouts";
import { WorkoutCard } from "../history/WorkoutCard";
import { ChevronLeft, ChevronRight } from "../icons";
import { titleCase } from "../library/filter";
import { navigate } from "../router";
import { PageHeader } from "./PageHeader";
import { formatWeekly } from "./WeeklyChart";
import { BadgeMedal } from "../badge-art";

function weekLabel(start: Date, end: Date) {
  const last = new Date(end);
  last.setDate(last.getDate() - 1);
  const fmt = (d: Date) => d.toLocaleDateString(undefined, { day: "numeric", month: "short" });
  return `${fmt(start)} – ${fmt(last)}`;
}

/** "Your week": a feel-good recap, opened by the Friday summary notification (and from Profile). */
export function WeekPage({ userId }: { userId: string }) {
  const [offset, setOffset] = useState(0);
  const [now] = useState(() => new Date());
  const goal = useWeeklyGoal();
  const facts = useLiveQuery(() => workoutFacts(db, userId), [userId]);
  const week = facts && summarizeWeek(facts, computeAchievements(facts, goal), goal, weekStartBefore(now, offset), now);
  const workoutIds = week?.workouts.map((f) => f.workout.id).join(",");
  const cards = useLiveQuery(async () => (week ? Promise.all([...week.workouts].reverse().map((f) => summarizeWorkout(db, f.workout))) : []), [workoutIds]);
  const prNames = useLiveQuery(
    async () => Object.fromEntries(await Promise.all((week?.prs ?? []).map(async (p) => [p.exerciseId, (await db.exercises.get(p.exerciseId))?.name ?? "Exercise"]))),
    [week?.prs.map((p) => p.exerciseId).join(",")],
  );

  return (
    <main className="mx-auto flex max-w-md flex-col gap-5 px-4 pb-28 pt-4">
      <PageHeader title="Your week" />
      <nav aria-label="Week" className="-mt-2 flex items-center justify-between">
        <button onClick={() => setOffset((o) => o + 1)} aria-label="Previous week" className="rounded-full p-2 text-accent active:bg-surface-2">
          <ChevronLeft />
        </button>
        <span className="font-medium tabular-nums">{week ? (week.isCurrent ? `This week · ${weekLabel(week.start, week.end)}` : weekLabel(week.start, week.end)) : ""}</span>
        <button
          onClick={() => setOffset((o) => Math.max(0, o - 1))}
          disabled={offset === 0}
          aria-label="Next week"
          className="rounded-full p-2 text-accent active:bg-surface-2 disabled:opacity-0"
        >
          <ChevronRight />
        </button>
      </nav>

      {week && (
        <>
          <section aria-label="Highlight" className="rounded-2xl bg-gradient-to-br from-accent to-accent-strong p-5 text-white">
            <h2 className="text-2xl font-bold">{week.headline}</h2>
            <p className="mt-1">{week.subline}</p>
            {week.workouts.length === 0 && week.isCurrent && (
              <button onClick={() => navigate("/")} className="mt-4 rounded-xl bg-white/20 px-4 py-2 font-semibold active:bg-white/30">
                Start a workout
              </button>
            )}
          </section>

          {week.workouts.length > 0 && (
            <>
              <dl aria-label="Totals" className="grid grid-cols-3 gap-3">
                {[
                  ["Time", formatWeekly("duration", week.minutes)],
                  ["Volume", formatWeekly("volume", week.volumeKg)],
                  ["Reps", Math.round(week.reps).toLocaleString()],
                ].map(([k, v]) => (
                  <div key={k} className="rounded-2xl bg-surface p-3">
                    <dt className="text-xs text-muted">{k}</dt>
                    <dd className="mt-1 font-semibold tabular-nums">{v}</dd>
                  </div>
                ))}
              </dl>

              {week.prs.length > 0 && (
                <section aria-label="Personal records" className="rounded-2xl bg-surface p-4">
                  <h2 className="mb-2 text-lg font-semibold">New personal records</h2>
                  <ul className="flex flex-col gap-2">
                    {week.prs.map((p) => ({ ...p, text: recordText(p) })).map((p) => (
                      <li key={p.exerciseId} className="flex items-baseline justify-between gap-3">
                        <span className="min-w-0 truncate">{prNames?.[p.exerciseId] ?? ""}</span>
                        <span className="shrink-0 tabular-nums">
                          <span className="font-semibold">{p.text.set}</span>{" "}
                          <span className="text-sm text-emerald-500">{p.text.gain}</span>
                        </span>
                      </li>
                    ))}
                  </ul>
                </section>
              )}

              {week.badges.length > 0 && (
                <section aria-label="Badges unlocked" className="rounded-2xl bg-surface p-4">
                  <h2 className="mb-2 text-lg font-semibold">Badges unlocked</h2>
                  <ul className="flex flex-col gap-2">
                    {week.badges.map((b) => (
                      <li key={b.id} className="flex items-center gap-3">
                        <BadgeMedal art={b.icon} tier={b.tier} className="h-10 w-10 shrink-0 drop-shadow" />
                        <span>
                          <span className="block font-medium">{b.title}</span>
                          <span className="block text-sm text-muted">{b.description}</span>
                        </span>
                      </li>
                    ))}
                  </ul>
                </section>
              )}

              {week.muscles.length > 0 && (
                <section aria-label="Muscles trained" className="rounded-2xl bg-surface p-4">
                  <h2 className="mb-2 text-lg font-semibold">Muscles trained</h2>
                  <ul className="flex flex-wrap gap-2">
                    {week.muscles.map(([m, n]) => (
                      <li key={m} className="rounded-full bg-surface-2 px-3 py-1 text-sm">
                        {titleCase(m)} <span className="text-muted">· {n} {n === 1 ? "set" : "sets"}</span>
                      </li>
                    ))}
                  </ul>
                </section>
              )}

              <section aria-label="Workouts" className="flex flex-col gap-2">
                <h2 className="text-xl font-bold">Workouts</h2>
                {cards?.map((c) => <WorkoutCard key={c.workout.id} summary={c} />)}
              </section>
            </>
          )}
        </>
      )}
    </main>
  );
}
