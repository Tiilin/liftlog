import { useState } from "react";
import { addDays, daysBetween, dayKey, mondayOf, type GoalPhase, type GoalPlan, type GoalWeek } from "../data/goal-plan";
import { km } from "../data/goal-week";
import type { WorkoutFacts } from "../data/profile-stats";
import { sportOf } from "../data/training-profile";

export const PHASE_TEXT: Record<GoalPhase, { label: string; about: string }> = {
  wait: { label: "Not yet", about: "It is a long way off, so you train as usual for now." },
  build: { label: "Build up", about: "The long session grows a little at a time, with an easier week now and then." },
  close: { label: "Closer to the day", about: "Longest sessions, and some at the pace you want on the day." },
  ease: { label: "Ease off", about: "Shorter sessions, so you are rested when it counts." },
  race: { label: "The last week", about: "A little to keep the legs awake, then your day." },
  after: { label: "Recover", about: "Rest, and move when it feels good." },
};
const STEADY = { label: "Keep it up", about: "You already go far enough, so the long session stays about the same, with an easier week now and then." };
export const phaseText = (plan: Pick<GoalPlan, "steady">, phase: GoalPhase) => (plan.steady && phase === "build" ? STEADY : PHASE_TEXT[phase]);
export const dayText = (day: string, year = false) => new Date(`${day}T12:00:00`).toLocaleDateString("en-GB", { day: "numeric", month: "short", ...(year ? { year: "numeric" } : {}) });
export const longDay = (day: string) => new Date(`${day}T12:00:00`).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric" });

const H = 132, TOP = 6, BASE = 112;

/** The longest session of every week on the way, planned and done. Tap a week to read it. */
export function GoalWay({ plan, facts, today }: { plan: GoalPlan; facts: readonly WorkoutFacts[]; today: string }) {
  const { goal } = plan;
  const weeks = plan.weeks.filter((w) => w.phase !== "after");
  const now = weeks.findIndex((w) => w.monday === mondayOf(today));
  const [picked, setPicked] = useState<number | null>(null);
  const at = Math.min(picked ?? Math.max(0, now), weeks.length - 1);
  const w = weeks[at]!;
  const done = weeks.map((x) => Math.max(0, ...facts.filter((f) => sportOf(f) === goal.sport && mondayOf(dayKey(new Date(f.workout.startedAt))) === x.monday && dayKey(new Date(f.workout.startedAt)) >= goal.createdOn).map((f) => f.logged?.set.distanceM ?? 0)));
  const max = Math.max(goal.distanceM, ...done, ...weeks.map((x) => x.longM));
  const slot = 320 / weeks.length;
  const bar = Math.min(18, slot * 0.72);
  const y = (m: number) => BASE - Math.max(3, (m / max) * (BASE - TOP));
  const shape = (i: number, m: number) => {
    const x = i * slot + (slot - bar) / 2, r = Math.min(3, bar / 2, (BASE - y(m)) / 2);
    return `M${x} ${BASE}V${y(m) + r}Q${x} ${y(m)} ${x + r} ${y(m)}H${x + bar - r}Q${x + bar} ${y(m)} ${x + bar} ${y(m) + r}V${BASE}Z`;
  };
  const past = (x: GoalWeek) => daysBetween(x.monday, today) >= 7;
  return (
    <div>
      <div role="status" aria-label="Selected week" className="flex items-baseline justify-between gap-2">
        <p className="text-2xl font-bold tabular-nums">{past(w) && done[at] ? km(done[at]) : km(w.longM)}</p>
        <p className="text-right text-sm text-muted">{at === now ? "This week" : `${dayText(w.monday)} – ${dayText(addDays(w.monday, 6))}`}</p>
      </div>
      <p className="mb-2 text-sm text-muted">{w.phase === "race" ? `The day, ${dayText(goal.date)}` : `${past(w) ? (done[at] ? "Longest you did" : "Was planned") : "Longest session"} · ${w.easy ? "Easier week" : phaseText(plan, w.phase).label}${!past(w) && done[at] ? ` · ${km(done[at])} done` : ""}`}</p>
      <svg viewBox={`0 0 320 ${H}`} role="img" aria-label={`The longest session week by week, up to ${km(plan.peakM)}, then ${km(goal.distanceM)} on ${longDay(goal.date)}`} className="block w-full">
        <line x1={0} x2={320} y1={BASE} y2={BASE} stroke="var(--color-border)" />
        {weeks.map((x, i) => (
          <g key={x.monday} onClick={() => setPicked(i)} className="cursor-pointer">
            <rect x={i * slot} y={0} width={slot} height={H} fill="transparent" />
            {/* What is left to do is outlined by its colour, what is done is green. */}
            <path d={shape(i, x.longM)} fill={x.phase === "race" ? "var(--color-accent)" : `color-mix(in srgb, var(--color-accent) ${past(x) ? 18 : 42}%, var(--color-surface))`} />
            {done[i]! > 0 && <path d={shape(i, done[i]!)} fill="var(--color-good)" />}
            {i === at && <circle cx={i * slot + slot / 2} cy={BASE + 5} r={2} fill="var(--color-fg)" />}
          </g>
        ))}
        <text x={0} y={H - 2} fontSize={11} fill="var(--color-muted)">{dayText(weeks[0]!.monday)}</text>
        <text x={320} y={H - 2} textAnchor="end" fontSize={11} fill="var(--color-muted)">{dayText(goal.date)}</text>
      </svg>
      <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted">
        {done.some((m) => m > 0) && <li className="flex items-center gap-1.5"><span className="h-3 w-3 rounded-full bg-good" />Done</li>}
        <li className="flex items-center gap-1.5"><span className="h-3 w-3 rounded-full bg-accent/45" />Planned</li>
        <li className="flex items-center gap-1.5"><span className="h-3 w-3 rounded-full bg-accent" />The day</li>
      </ul>
    </div>
  );
}

/** What each part of the way is about, and when. */
export function Phases({ plan, today }: { plan: GoalPlan; today: string }) {
  const parts: { phase: GoalPhase; from: string; weeks: number }[] = [];
  for (const w of plan.weeks) {
    const last = parts.at(-1);
    if (last?.phase === w.phase) last.weeks++;
    else parts.push({ phase: w.phase, from: w.monday, weeks: 1 });
  }
  const now = plan.weeks.find((w) => w.monday === mondayOf(today))?.phase;
  return (
    <ol className="flex flex-col divide-y divide-border">
      {parts.map((p) => (
        <li key={p.phase} aria-current={p.phase === now ? "step" : undefined} className="flex gap-3 py-3 first:pt-0 last:pb-0">
          <span aria-hidden="true" className={`mt-1.5 h-3 w-3 shrink-0 rounded-full ${p.phase === now ? "bg-accent" : addDays(p.from, 7 * p.weeks) <= today ? "bg-good" : "bg-surface-2 ring-1 ring-border"}`} />
          <span className="min-w-0 flex-1">
            <span className="flex items-baseline justify-between gap-2">
              <span className="font-semibold">{phaseText(plan, p.phase).label}</span>
              <span className="shrink-0 text-sm text-muted">{p.phase === "race" ? dayText(plan.goal.date) : `from ${dayText(p.from)} · ${p.weeks} ${p.weeks === 1 ? "week" : "weeks"}`}</span>
            </span>
            <span className="block text-sm text-muted">{phaseText(plan, p.phase).about}</span>
          </span>
        </li>
      ))}
    </ol>
  );
}
