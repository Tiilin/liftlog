import { useLiveQuery } from "dexie-react-hooks";
import { useState } from "react";
import { db } from "../data/db";
import { muscleDistribution, workoutFacts } from "../data/profile-stats";
import { titleCase } from "../library/filter";
import { formatWeekly } from "./WeeklyChart";
import { PageHeader } from "./PageHeader";

const PERIODS = [
  { days: 7, label: "7 days" },
  { days: 30, label: "30 days" },
  { days: 90, label: "3 months" },
];

/** Totals and working sets per muscle for a period. */
export function Statistics({ userId }: { userId: string }) {
  const facts = useLiveQuery(() => workoutFacts(db, userId), [userId]);
  const [days, setDays] = useState(30);
  const [now] = useState(() => Date.now());
  const since = new Date(now - days * 86400000);
  const inPeriod = (facts ?? []).filter((f) => Date.parse(f.workout.startedAt) >= since.getTime());
  const muscles = muscleDistribution(inPeriod, since);
  const maxSets = Math.max(1, ...muscles.map(([, n]) => n));
  const sum = (k: "durationMin" | "volumeKg" | "reps") => inPeriod.reduce((a, f) => a + f[k], 0);

  return (
    <main className="mx-auto flex max-w-md flex-col gap-5 px-4 pb-28 pt-4">
      <PageHeader title="Statistics" />
      <div role="radiogroup" aria-label="Period" className="flex gap-2">
        {PERIODS.map((p) => (
          <button
            key={p.days}
            role="radio"
            aria-checked={days === p.days}
            onClick={() => setDays(p.days)}
            className={`rounded-full px-4 py-2 font-medium ${days === p.days ? "bg-accent text-white" : "bg-surface"}`}
          >
            {p.label}
          </button>
        ))}
      </div>

      <dl aria-label="Totals" className="grid grid-cols-2 gap-3">
        {[
          ["Workouts", String(inPeriod.length)],
          ["Time", formatWeekly("duration", sum("durationMin"))],
          ["Volume", formatWeekly("volume", sum("volumeKg"))],
          ["Reps", formatWeekly("reps", sum("reps"))],
        ].map(([k, v]) => (
          <div key={k} className="rounded-2xl bg-surface p-4">
            <dt className="text-sm text-muted">{k}</dt>
            <dd className="mt-1 text-xl font-semibold tabular-nums">{v}</dd>
          </div>
        ))}
      </dl>

      <section aria-label="Sets per muscle" className="rounded-2xl bg-surface p-4">
        <h2 className="mb-1 text-lg font-semibold">Sets per muscle</h2>
        <p className="mb-3 text-sm text-muted">Working sets, counted for each exercise's primary muscles.</p>
        {muscles.length === 0 ? (
          <p className="py-4 text-center text-muted">No workouts in this period.</p>
        ) : (
          <ul className="flex flex-col gap-2.5">
            {muscles.map(([m, n]) => (
              <li key={m} className="grid grid-cols-[6.5rem_1fr_2rem] items-center gap-3 text-sm">
                <span className="truncate">{titleCase(m)}</span>
                <span className="h-2.5 rounded-full bg-surface-2">
                  <span className="block h-2.5 rounded-full bg-accent" style={{ width: `${(n / maxSets) * 100}%` }} />
                </span>
                <span className="text-right tabular-nums text-muted">{n}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </main>
  );
}
