import { useLiveQuery } from "dexie-react-hooks";
import { useState } from "react";
import { authClient } from "../auth-client";
import { formatKg, listBodyWeights } from "../data/body-weight";
import { db } from "../data/db";
import { AchievementsStrip } from "../achievements/AchievementsStrip";
import { computeAchievements } from "../data/achievements";
import { weekStreak, weeklyBuckets, workoutFacts } from "../data/profile-stats";
import { useWeeklyGoal } from "../data/settings";
import { recentWorkouts } from "../data/workouts";
import { WorkoutCard } from "../history/WorkoutCard";
import { GoalsSection } from "../goals/GoalsSection";
import { CalendarIcon, ChartIcon, ChevronRight, ClockIcon, GearIcon, ListIcon, PencilIcon, ScaleIcon } from "../icons";
import { navigate } from "../router";
import { ProfileAvatar } from "./ProfileAvatar";
import { WeeklyChart, type WeeklyMetric } from "./WeeklyChart";
import { TrainingLink } from "../training/WeekCards";
import { activitiesOf, isEndurance, mainActivity, useTrainingProfile } from "../data/training-profile";
import { SPORT_TEXT } from "../training/text";
import { promptDialog } from "../dialog";

const METRICS: { id: WeeklyMetric; label: string }[] = [
  { id: "duration", label: "Duration" },
  { id: "volume", label: "Volume" },
  { id: "reps", label: "Reps" },
];

export function displayName(name: string | null | undefined, email: string) {
  return name?.trim() || email.split("@")[0]!;
}

/** Profile in the style of Hevy: who you are, how you've trained lately, shortcuts and recent workouts. */
export function Profile({ userId, email, name }: { userId: string; email: string; name: string | null }) {
  const facts = useLiveQuery(() => workoutFacts(db, userId), [userId]);
  const recent = useLiveQuery(() => recentWorkouts(db, userId, 3), [userId]);
  const latestWeight = useLiveQuery(async () => (await listBodyWeights(db, userId))[0] ?? null, [userId]);
  const training = useTrainingProfile();
  const [picked, setMetric] = useState<WeeklyMetric | null>(null);
  // What the main kind of training is measured in comes first.
  const main = training?.sports[0];
  const distance = mainActivity(training);
  const lifter = main === "strength";
  const metrics = distance ? [{ id: "distance" as const, label: "Distance" }, ...METRICS] : lifter ? [METRICS[1]!, METRICS[0]!, METRICS[2]!] : METRICS;
  const metric = picked && metrics.some((m) => m.id === picked) ? picked : metrics[0]!.id;
  const shown = displayName(name, email);

  const now = new Date();
  const buckets = weeklyBuckets(facts ?? [], now, 12, main && isEndurance(main) ? activitiesOf(main).map((a) => a.slug) : undefined);
  const goal = useWeeklyGoal();
  const thisWeek = buckets[buckets.length - 1]?.workouts ?? 0;
  const streak = weekStreak(facts ?? [], now, goal);
  const achievements = facts && computeAchievements(facts, goal);

  async function editName() {
    const next = await promptDialog({ title: "Your name", defaultValue: name ?? "" });
    if (next === null || !next.trim()) return;
    await authClient.updateUser({ name: next.trim() });
  }

  return (
    <main className="mx-auto flex max-w-md flex-col gap-5 px-4 pb-28 pt-4">
      <header className="flex items-center justify-between gap-3">
        <h1 className="truncate text-3xl font-bold">{shown}</h1>
        <div className="flex shrink-0 items-center gap-1 rounded-full bg-surface px-2 py-1">
          <button onClick={editName} aria-label="Edit name" className="rounded-full p-2 text-fg active:bg-surface-2">
            <PencilIcon />
          </button>
          <button onClick={() => navigate("/settings")} aria-label="Settings" className="rounded-full p-2 text-fg active:bg-surface-2">
            <GearIcon />
          </button>
        </div>
      </header>

      <section aria-label="Overview" className="flex items-center gap-5">
        <ProfileAvatar userId={userId} name={shown} />
        <dl className="grid flex-1 grid-cols-3 gap-2">
          {[
            ["Workouts", facts?.length ?? 0],
            ["This week", `${thisWeek}/${goal}`],
            ["Week streak", streak],
          ].map(([label, value]) => (
            <div key={label}>
              <dt className="text-xs text-muted">{label}</dt>
              <dd className="text-xl font-semibold tabular-nums">{value}</dd>
            </div>
          ))}
        </dl>
      </section>

      {facts && <WeeklyGoal done={thisWeek} goal={goal} streak={streak} />}

      <TrainingLink />

      <GoalsSection userId={userId} />

      <section aria-label="Weekly progress" className="rounded-2xl bg-surface p-4">
        {metric === "distance" && <h2 className="mb-1 text-sm font-semibold text-muted">{SPORT_TEXT[main!].label}</h2>}
        {facts && <WeeklyChart key={metric} buckets={buckets} metric={metric} />}
      </section>
      <div role="radiogroup" aria-label="Chart metric" className="-mx-4 -mt-2 flex gap-2 overflow-x-auto px-4 [scrollbar-width:none]">
        {metrics.map((m) => (
          <button
            key={m.id}
            role="radio"
            aria-checked={metric === m.id}
            onClick={() => setMetric(m.id)}
            className={`shrink-0 rounded-full px-4 py-2 font-medium ${metric === m.id ? "bg-accent text-white" : "bg-surface text-fg"}`}
          >
            {m.label}
          </button>
        ))}
      </div>

      <section aria-label="Dashboard">
        <h2 className="mb-3 text-xl font-bold">Dashboard</h2>
        <div className="grid grid-cols-2 gap-3">
          {[
            { label: "Statistics", icon: <ChartIcon />, to: "/statistics" },
            { label: "Exercises", icon: <ListIcon />, to: "/my-exercises" },
            { label: "Calendar", icon: <CalendarIcon />, to: "/calendar" },
            { label: "History", icon: <ClockIcon />, to: "/history" },
          ].map((t) => (
              <button key={t.label} onClick={() => navigate(t.to)} className="flex items-center gap-3 rounded-2xl bg-surface p-4 text-left font-semibold active:bg-surface-2">
                {t.icon}
                {t.label}
              </button>
            ))}
          <button onClick={() => navigate("/body-weight")} className="col-span-2 flex items-center gap-3 rounded-2xl bg-surface p-4 text-left font-semibold active:bg-surface-2">
            <ScaleIcon />
            <span className="flex-1">Body weight</span>
            {latestWeight !== undefined && (
              <span className="font-normal tabular-nums text-muted">{latestWeight ? formatKg(latestWeight.weightKg) : "Log weight"}</span>
            )}
            <ChevronRight />
          </button>
        </div>
      </section>

      {achievements && <AchievementsStrip all={achievements} />}

      <section aria-label="Workouts" className="flex flex-col gap-2">
        <div className="flex items-center justify-between">
          <h2 className="text-xl font-bold">Workouts</h2>
          {recent && recent.length > 0 && (
            <button onClick={() => navigate("/history")} className="text-sm font-semibold text-accent">See all</button>
          )}
        </div>
        {recent?.length === 0 && (
          <div className="rounded-2xl bg-surface p-6 text-center text-muted">
            <p>No workouts yet.</p>
            <button onClick={() => navigate("/")} className="mt-2 font-semibold text-accent">Start your first workout</button>
          </div>
        )}
        {recent?.map((s) => <WorkoutCard key={s.workout.id} summary={s} />)}
      </section>
    </main>
  );
}

/** This week's goal as dots, with a nudge that names what's at stake. */
function WeeklyGoal({ done, goal, streak }: { done: number; goal: number; streak: number }) {
  const left = Math.max(0, goal - done);
  const message =
    left === 0
      ? `Weekly goal reached${streak > 1 ? ` – ${streak} weeks in a row` : ""}!`
      : streak > 0
        ? `${left} more ${left === 1 ? "workout" : "workouts"} this week to make it ${streak + 1} weeks in a row`
        : `${left} more ${left === 1 ? "workout" : "workouts"} this week to start a streak`;
  return (
    <section aria-label="Weekly goal" className="flex items-center gap-4 rounded-2xl bg-surface p-4">
      <div className="flex shrink-0 gap-1.5" aria-hidden="true">
        {Array.from({ length: goal }, (_, i) => (
          <span key={i} className={`h-3.5 w-3.5 rounded-full ${i < done ? "bg-accent" : "bg-surface-2 ring-1 ring-border"}`} />
        ))}
      </div>
      <p className="min-w-0 flex-1 text-sm">{message}</p>
      <button onClick={() => navigate("/week")} className="flex shrink-0 items-center text-sm font-semibold text-accent">
        Your week
        <ChevronRight />
      </button>
    </section>
  );
}
