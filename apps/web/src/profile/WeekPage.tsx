import { useLiveQuery } from "dexie-react-hooks";
import { useState, type ReactNode } from "react";
import { achievementLook } from "../data/achievements";
import { BadgeMedal } from "../badge-art";
import { computeAchievements } from "../data/achievements";
import { db } from "../data/db";
import { withPartners } from "../data/partners";
import { workoutFacts, type WorkoutFacts } from "../data/profile-stats";
import { recordText, type ExerciseRecord } from "../data/records";
import { routineNameFor } from "../data/routine-shares";
import { useWeeklyGoal } from "../data/settings";
import { summarizeWeek, weekStartBefore, type WeekSummary } from "../data/week-summary";
import { CheckIcon, ChevronLeft, ChevronRight } from "../icons";
import { titleCase } from "../library/filter";
import { VariantBadge } from "../routines/VariantBadge";
import { navigate } from "../router";
import { formatWorkoutDuration } from "../workout/format";
import { PageHeader } from "./PageHeader";
import { formatWeekly } from "./WeeklyChart";

/** "7–13 Dec", or "28 Dec – 3 Jan" across months. */
function weekLabel({ start, end }: WeekSummary) {
  const last = new Date(end);
  last.setDate(last.getDate() - 1);
  return new Intl.DateTimeFormat(undefined, { day: "numeric", month: "short" }).formatRange(start, last);
}

/** "Your week": a feel-good recap, opened by the Friday summary notification (and from Profile). */
export function WeekPage({ userId }: { userId: string }) {
  const [offset, setOffset] = useState(0);
  const [now] = useState(() => new Date());
  const goal = useWeeklyGoal();
  const facts = useLiveQuery(() => workoutFacts(db, userId), [userId]);
  const week = facts && summarizeWeek(facts, computeAchievements(facts, goal), goal, weekStartBefore(now, offset), now);
  const arrow = "flex h-11 w-11 items-center justify-center rounded-full bg-surface text-accent active:bg-surface-2 disabled:text-muted disabled:opacity-40";

  return (
    <main className="mx-auto flex max-w-md flex-col gap-3 px-4 pb-28 pt-4">
      <PageHeader title="Your week" />
      <nav aria-label="Week" className="mb-1 flex items-center justify-between">
        <button onClick={() => setOffset((o) => o + 1)} aria-label="Previous week" className={arrow}>
          <ChevronLeft />
        </button>
        <p className="text-center leading-tight" aria-live="polite">
          <span className="block font-semibold tabular-nums">{week && weekLabel(week)}</span>
          <span className="text-sm text-muted">{offset === 0 ? "This week" : offset === 1 ? "Last week" : `${offset} weeks ago`}</span>
        </p>
        <button onClick={() => setOffset((o) => Math.max(0, o - 1))} disabled={offset === 0} aria-label="Next week" className={arrow}>
          <ChevronRight />
        </button>
      </nav>

      {week && (
        <>
          <Highlight week={week} now={now} />
          {week.prs.length > 0 && <Records key={week.start.getTime()} prs={week.prs} />}
          {week.badges.length > 0 && (
            <Card title="Badges unlocked">
              <ul className="mt-3 flex flex-col gap-3">
                {week.badges.map((b) => (
                  <li key={b.id} className="flex items-center gap-3">
                    <BadgeMedal art={b.icon} tier={b.tier} mark={achievementLook(b.id).mark} className="h-10 w-10 shrink-0 drop-shadow" />
                    <span>
                      <span className="block font-medium">{b.title}</span>
                      <span className="block text-sm text-muted">{b.description}</span>
                    </span>
                  </li>
                ))}
              </ul>
            </Card>
          )}
          {week.workouts.length > 0 && (
            <Card title="Workouts">
              <ul className="mt-1 divide-y divide-border">
                {[...week.workouts].reverse().map((f) => <WorkoutRow key={f.workout.id} facts={f} />)}
              </ul>
            </Card>
          )}
          {week.bodyParts.length > 0 && <Muscles bodyParts={week.bodyParts} />}
        </>
      )}
    </main>
  );
}

function Card({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section aria-label={title} className="rounded-2xl bg-surface p-4">
      <h2 className="text-lg font-semibold">{title}</h2>
      {children}
    </section>
  );
}

/** The week at a glance: how many workouts, on which days, and the totals. */
function Highlight({ week, now }: { week: WeekSummary; now: Date }) {
  const today = week.isCurrent ? (now.getDay() + 6) % 7 : -1;
  return (
    <section aria-label="Highlight" className="rounded-2xl bg-surface p-4">
      <h2 className="text-2xl font-bold">{week.headline}</h2>
      {week.subline && <p className={week.goalMet ? "font-medium text-good" : "text-muted"}>{week.subline}</p>}
      <ol aria-label="Training days" className="mt-4 grid grid-cols-7">
        {week.trainedDays.map((trained, i) => {
          const day = new Date(week.start);
          day.setDate(day.getDate() + i);
          return (
            <li key={i} aria-label={`${day.toLocaleDateString(undefined, { weekday: "long" })}${trained ? ", trained" : ""}`} className="flex flex-col items-center gap-1.5">
              <span aria-hidden="true" className={`text-xs ${i === today ? "font-bold text-fg" : "text-muted"}`}>{day.toLocaleDateString(undefined, { weekday: "narrow" })}</span>
              <span aria-hidden="true" className={`flex h-8 w-8 items-center justify-center rounded-full ${trained ? "bg-accent text-white" : "bg-surface-2"}`}>
                {trained && <CheckIcon />}
              </span>
            </li>
          );
        })}
      </ol>
      {week.workouts.length > 0 && (
        <dl aria-label="Totals" className="mt-4 grid grid-cols-3 gap-2 border-t border-border pt-3">
          {[
            ["Time", formatWeekly("duration", week.minutes)],
            ["Volume", formatWeekly("volume", week.volumeKg)],
            ["Reps", Math.round(week.reps).toLocaleString()],
          ].map(([k, v]) => (
            <div key={k}>
              <dt className="text-xs text-muted">{k}</dt>
              <dd className="font-semibold tabular-nums">{v}</dd>
            </div>
          ))}
        </dl>
      )}
      {week.workouts.length === 0 && week.isCurrent && (
        <button onClick={() => navigate("/")} className="mt-5 min-h-12 w-full rounded-xl bg-accent font-semibold text-white active:bg-accent-strong">
          Start a workout
        </button>
      )}
    </section>
  );
}

/** Shown before "Show all". One more than this is shown anyway, rather than hiding a single row. */
const FEW_RECORDS = 3;

function Records({ prs }: { prs: ExerciseRecord[] }) {
  const [all, setAll] = useState(prs.length <= FEW_RECORDS + 1);
  const names = useLiveQuery(
    async () => Object.fromEntries((await db.exercises.bulkGet(prs.map((p) => p.exerciseId))).map((e, i) => [prs[i]!.exerciseId, e?.name ?? "Exercise"])),
    [prs.map((p) => p.exerciseId).join()],
  );
  return (
    <section aria-label="Personal records" className="rounded-2xl bg-surface p-4">
      <h2 className="text-lg font-semibold">
        {prs.length} new personal {prs.length === 1 ? "record" : "records"}
      </h2>
      <ul className="mt-1 divide-y divide-border">
        {(all ? prs : prs.slice(0, FEW_RECORDS)).map((p) => {
          const { set, gain } = recordText(p);
          return (
            <li key={p.exerciseId} className="py-2.5 last:pb-0">
              <p className="font-medium">{names?.[p.exerciseId] ?? "\u00a0"}</p>
              <p className="flex justify-between gap-3 text-sm tabular-nums">
                <span className="text-muted">{set}</span>
                <span className="font-medium text-good">{gain}</span>
              </p>
            </li>
          );
        })}
      </ul>
      {!all && (
        <button onClick={() => setAll(true)} className="-mb-2 mt-1 min-h-11 w-full text-sm font-semibold text-accent">
          Show all {prs.length}
        </button>
      )}
    </section>
  );
}

function WorkoutRow({ facts: { workout, durationMin, volumeKg, activity } }: { facts: WorkoutFacts }) {
  const routineName = useLiveQuery(() => routineNameFor(db, workout.routineId), [workout.routineId]);
  const name = routineName ?? activity?.label;
  const start = new Date(workout.startedAt);
  const details = [
    // The date is the title when the workout has no name.
    name && start.toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" }),
    activity?.distance,
    formatWorkoutDuration(durationMin * 60_000),
    volumeKg > 0 && `${Math.round(volumeKg).toLocaleString()} kg`,
    withPartners(workout),
  ];
  return (
    <li>
      <button onClick={() => navigate(`/workouts/${workout.id}`)} className="flex min-h-14 w-full items-center gap-2 py-2.5 text-left active:opacity-70">
        <span className="min-w-0 flex-1">
          <span className="flex items-center gap-2">
            <span className="truncate font-medium">{name ?? start.toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "short" })}</span>
            {workout.variant && <VariantBadge variant={workout.variant} className="shrink-0" />}
          </span>
          <span className="block text-sm tabular-nums text-muted">{details.filter(Boolean).join(" · ")}</span>
        </span>
        <span className="shrink-0 text-muted"><ChevronRight /></span>
      </button>
    </li>
  );
}

/** Same groups, counting and colours as the Statistics page. */
function Muscles({ bodyParts }: { bodyParts: WeekSummary["bodyParts"] }) {
  const top = bodyParts[0]!.total;
  return (
    <Card title="Muscles trained">
      <p className="text-sm text-muted">Sets, where a secondary muscle counts half.</p>
      <ul className="mt-3 flex flex-col gap-3 text-sm">
        {bodyParts.map(({ part, primary, secondary, total }) => (
          <li key={part} className="grid grid-cols-[5rem_1fr_2.5rem] items-center gap-2">
            <span>{titleCase(part)}</span>
            <span aria-hidden="true" className="flex h-2.5 overflow-hidden rounded-full bg-surface-2">
              <span className="bg-accent" style={{ width: `${(primary / top) * 100}%` }} />
              <span className="bg-accent/40" style={{ width: `${(secondary / top) * 100}%` }} />
            </span>
            <span className="text-right font-semibold tabular-nums">{total.toLocaleString(undefined, { maximumFractionDigits: 1 })}</span>
          </li>
        ))}
      </ul>
    </Card>
  );
}
