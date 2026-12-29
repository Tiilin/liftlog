import { formatKg, formatTime, isWorkingSet, type Exercise, type TrackingType, type WorkoutSet } from "@liftlog/shared";
import { useState } from "react";
import { lastKg, stepText, type NextStep, type StepKind } from "../data/progression";
import { GoalBar, goalMonth, GoalSheet } from "../goals/GoalSheet";
import { CheckIcon, ChevronRight, TargetIcon } from "../icons";
import { Sheet } from "../sheet";
import { formatPrevious } from "./format";

const TONE: Record<StepKind, string> = {
  up: "bg-good/20 text-good",
  reps: "bg-accent/20 text-accent",
  same: "bg-border text-muted",
  lighter: "bg-border text-fg",
  light: "bg-border text-fg",
};

const EFFORT: StepKind[] = ["up", "reps", "same"];

/** "+2.5 kg" in the colour of what it means. Nothing when the numbers stay. */
export function StepChip({ step }: { step: NextStep }) {
  if (!step.change) return null;
  return <span className={`shrink-0 whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-semibold tabular-nums ${TONE[step.kind]}`}>{step.change}</span>;
}

/** "97.5 kg × 5, 5, 5, 6": the working sets of last time in one go, or "60 kg × 8, 80 kg × 5" with several weights. */
function setsText(sets: WorkoutSet[], tracking: TrackingType): string {
  if (tracking !== "weight_reps" && tracking !== "reps_only" && tracking !== "duration") return formatPrevious(sets[0], tracking);
  const text = (some: WorkoutSet[]) =>
    stepText({ tracking, weightKg: tracking === "weight_reps" ? (some[0]?.weightKg ?? null) : null, goals: some.map((s) => (tracking === "duration" ? s.durationSeconds : s.reps) ?? 0) });
  if (tracking !== "weight_reps") return text(sets);
  const runs: WorkoutSet[][] = [];
  for (const s of sets) {
    const run = runs.at(-1);
    if (run && run[0]!.weightKg === s.weightKg) run.push(s);
    else runs.push([s]);
  }
  return runs.map(text).join(", ");
}

/** Last time, for exercises without a suggestion. */
export function LastTimeLine({ sets, tracking }: { sets: WorkoutSet[]; tracking: TrackingType }) {
  const working = sets.filter(isWorkingSet);
  return working.length ? <p className="mb-2 px-1 text-sm tabular-nums text-muted">Last time {setsText(working, tracking)}</p> : null;
}

/** Whether a suggestion says anything the rows don't: the same as last time is no news. It is still in the exercise's menu. */
export const hasNews = (step: NextStep) => step.change !== null || step.sessions.length === 0;

/** Today's numbers with last time under them, when there is something new to suggest. Exercises with a goal of their own stand out. */
export function NextStepLine({ name, step, skipped, onOpen }: { name: string; step: NextStep; skipped: boolean; onOpen: () => void }) {
  const { goal } = step;
  const same = skipped || lastText(step) === stepText(step);
  return (
    <button
      type="button"
      aria-label={`${name}: today's goal`}
      aria-haspopup="dialog"
      onClick={onOpen}
      className={`mb-3 flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left ${goal ? "bg-accent/10 ring-1 ring-inset ring-accent/50 active:bg-accent/20" : "bg-surface-2 active:bg-border"}`}
    >
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-2 font-semibold tabular-nums">{skipped ? lastText(step) : stepText(step)}{!skipped && <StepChip step={step} />}</span>
        {step.sessions.length > 0 && <span className="block truncate text-sm tabular-nums text-muted">{same ? "Same as last time" : `Last time ${lastText(step)}`}</span>}
      </span>
      {goal && (
        <span className="flex shrink-0 items-center gap-1 text-sm font-semibold tabular-nums text-accent">
          <TargetIcon size={16} />
          {goal.pace === "keep" ? "Keep" : `${formatKg(goal.kg)} kg`}
        </span>
      )}
      <span className={`shrink-0 ${goal ? "-ml-2 text-accent" : "text-muted"}`}><ChevronRight /></span>
    </button>
  );
}

/** What is suggested today and why, and from there the exercise's goal. */
export function NextStepSheets({ userId, exercise, step, skipped, onSkip, onClose }: { userId: string; exercise: Exercise; step: NextStep; skipped: boolean; onSkip: (skip: boolean) => void; onClose: () => void }) {
  const [goal, setGoal] = useState(false);
  if (goal) return <GoalSheet userId={userId} items={[{ exercise, step }]} onClose={onClose} />;
  return <NextStepSheet name={exercise.name} step={step} skipped={skipped} onSkip={onSkip} onGoal={() => setGoal(true)} onClose={onClose} />;
}

const value = (s: WorkoutSet, step: NextStep) => (step.tracking === "duration" ? s.durationSeconds : s.reps) ?? 0;
const lastText = (step: NextStep) => setsText(step.sessions[0]?.sets ?? [], step.tracking);

function GoalRow({ step, onClick }: { step: NextStep; onClick: () => void }) {
  const { goal } = step;
  const title = !goal ? "Set a goal" : goal.pace === "keep" ? "Goal: keep my level" : `Goal: ${formatKg(goal.kg)} kg`;
  const text = !goal ? "Get a plan at a pace that lasts" : goal.pace === "keep" ? `${formatKg(goal.kg)} kg` : `Around ${goalMonth({ ...goal, pace: goal.pace }, lastKg(step))} at this pace`;
  return (
    <button type="button" aria-haspopup="dialog" onClick={onClick} className="mt-4 flex min-h-14 w-full items-center gap-3 rounded-2xl bg-surface-2 px-4 py-3 text-left active:bg-border">
      <span className="min-w-0 flex-1">
        <span className="block font-semibold">{title}</span>
        <span className="block text-sm text-muted">{text}</span>
        {goal && goal.pace !== "keep" && <GoalBar goal={goal} currentKg={lastKg(step)} />}
      </span>
      <span className="shrink-0 text-muted"><ChevronRight /></span>
    </button>
  );
}

function NextStepSheet({ name, step, skipped, onSkip, onGoal, onClose }: { name: string; step: NextStep; skipped: boolean; onSkip: (skip: boolean) => void; onGoal: () => void; onClose: () => void }) {
  const options = [
    { skip: false, title: stepText(step), text: "Suggested today" },
    ...(step.change && step.sessions.length ? [{ skip: true, title: lastText(step), text: "Same as last time" }] : []),
  ];
  return (
    <Sheet label={`${name}: today's goal`} title={name} onClose={onClose}>
      <p className="px-1 text-muted">{step.reason}</p>

      <div role="radiogroup" aria-label="Today's goal" className="mt-4 flex flex-col divide-y divide-border overflow-hidden rounded-2xl bg-surface-2">
        {options.map((o) => (
          <button
            key={o.text}
            type="button"
            role="radio"
            aria-checked={skipped === o.skip}
            onClick={() => {
              onSkip(o.skip);
              onClose();
            }}
            className="flex min-h-14 items-center gap-3 px-4 py-3 text-left active:bg-border"
          >
            <span className="min-w-0 flex-1">
              <span className="flex items-center gap-2 text-lg font-bold tabular-nums">{o.title}{!o.skip && <StepChip step={step} />}</span>
              <span className="block text-sm text-muted">{o.text}</span>
            </span>
            {skipped === o.skip && <span className="shrink-0 text-accent"><CheckIcon /></span>}
          </button>
        ))}
      </div>
      <p className="mt-2 px-1 text-sm text-muted">{EFFORT.includes(step.kind) && step.tracking !== "duration" ? "End each set with 2 to 3 reps left. That is enough to get stronger. " : ""}You can still type any numbers you like.</p>

      {step.goal !== undefined && <GoalRow step={step} onClick={onGoal} />}

      {step.sessions.length > 0 && (
        <section aria-label="Last sessions" className="mt-5">
          <h3 className="mb-1.5 px-1 text-xs font-semibold uppercase tracking-wide text-muted">{step.kind === "light" ? "Last light days" : "Last sessions"}</h3>
          <ul className="flex flex-col divide-y divide-border rounded-2xl bg-surface-2">
            {step.sessions.map((s) => {
              const kg = Math.max(...s.sets.map((x) => x.weightKg ?? 0));
              return (
                <li key={s.startedAt} className="flex items-center gap-3 px-4 py-2.5">
                  <span className="w-14 shrink-0 text-sm text-muted">{new Date(s.startedAt).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}</span>
                  <span className="w-20 shrink-0 font-semibold tabular-nums">{kg ? `${formatKg(kg)} kg` : ""}</span>
                  <span className="flex min-w-0 flex-1 flex-wrap justify-end gap-1">
                    {s.sets.map((x, i) => {
                      const v = value(x, step);
                      const ok = v >= (step.need[i]?.low ?? 0);
                      return <span key={x.id} className={`min-w-7 rounded-md px-1.5 py-0.5 text-center text-sm font-semibold tabular-nums ${ok ? "bg-good/20 text-good" : "bg-border text-muted"}`}>{step.tracking === "duration" ? formatTime(v) : v}</span>;
                    })}
                  </span>
                </li>
              );
            })}
          </ul>
          <p className="mt-2 px-1 text-sm text-muted">{step.tracking === "duration" ? "Time per set." : "Reps per set."} Green reached the plan in your routine.</p>
        </section>
      )}
    </Sheet>
  );
}
