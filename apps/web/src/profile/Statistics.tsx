import { useLiveQuery } from "dexie-react-hooks";
import { useState } from "react";
import { db } from "../data/db";
import { bodyPartStats, workoutFacts } from "../data/profile-stats";
import { formatWeekly } from "./WeeklyChart";
import { MuscleDistribution } from "./MuscleDistribution";
import { PageHeader } from "./PageHeader";

const PERIODS = [
  { days: 7, label: "7 days" },
  { days: 30, label: "30 days" },
  { days: 90, label: "3 months" },
];

/** Muscle distribution and totals for a period. */
export function Statistics({ userId }: { userId: string }) {
  const facts = useLiveQuery(() => workoutFacts(db, userId), [userId]);
  const [days, setDays] = useState(30);
  const [now] = useState(() => Date.now());
  const since = new Date(now - days * 86400000);
  const inPeriod = (facts ?? []).filter((f) => Date.parse(f.workout.startedAt) >= since.getTime());
  const period = PERIODS.find((p) => p.days === days)!.label;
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

      {facts && <MuscleDistribution stats={bodyPartStats(facts, now, days)} period={period} />}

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
    </main>
  );
}
