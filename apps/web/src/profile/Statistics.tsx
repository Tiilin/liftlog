import { useLiveQuery } from "dexie-react-hooks";
import { useState } from "react";
import { db } from "../data/db";
import { bodyPartStats, workoutFacts, type WorkoutFacts } from "../data/profile-stats";
import { activitiesOf, isEndurance, useTrainingProfile, type EnduranceSport } from "../data/training-profile";
import { formatDistance, formatRate } from "../data/activities";
import { SPORT_TEXT } from "../training/text";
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

  const sports = useTrainingProfile(userId)?.sports ?? [];
  const cardio = sports.filter(isEndurance).map((s) => <Distance key={s} sport={s} facts={inPeriod} />);
  const muscles = facts && <MuscleDistribution stats={bodyPartStats(facts, now, days)} period={period} />;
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

      {sports[0] && isEndurance(sports[0]) ? <>{cardio}{muscles}</> : <>{muscles}{cardio}</>}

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

/** How far and how fast, for a sport in the training profile. */
function Distance({ sport, facts }: { sport: EnduranceSport; facts: WorkoutFacts[] }) {
  const activities = activitiesOf(sport);
  const own = facts.filter((f) => activities.some((a) => a.slug === f.logged?.activity.slug));
  // Pace only from the ones with a distance.
  const measured = own.filter((f) => f.logged!.set.distanceM);
  const metres = measured.reduce((n, f) => n + f.logged!.set.distanceM!, 0);
  const rate = formatRate(activities[0]!, metres, measured.reduce((n, f) => n + f.durationMin * 60, 0));
  return (
    <section aria-label={SPORT_TEXT[sport].label} className="rounded-2xl bg-surface p-4">
      <h2 className="flex items-center gap-2 font-semibold"><span className="text-accent">{SPORT_TEXT[sport].icon}</span>{SPORT_TEXT[sport].label}</h2>
      {own.length === 0 ? (
        <p className="mt-2 text-muted">Nothing in this period yet.</p>
      ) : (
        <dl className="mt-3 grid grid-cols-3 gap-2">
          {[["Distance", formatDistance(activities[0]!, metres)], ["Sessions", String(own.length)], [activities[0]!.rate === "speed" ? "Speed" : "Pace", rate ?? "–"]].map(([k, v]) => (
            <div key={k}>
              <dt className="text-sm text-muted">{k}</dt>
              <dd className="whitespace-nowrap font-semibold tabular-nums">{v}</dd>
            </div>
          ))}
        </dl>
      )}
    </section>
  );
}
