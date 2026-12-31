import { formatKg, type Level, type Meet, type MeetLift, type TrainingProfile } from "@liftlog/shared";
import { useLiveQuery } from "dexie-react-hooks";
import { useState } from "react";
import { expectedKg, heavyOf, repsOf, strengthNow, type LiftPhase, type LiftPlan, type LiftWeek, type Strength } from "../data/block-plan";
import { db } from "../data/db";
import { addDays, mondayOf } from "../data/goal-plan";
import { LIFT_NAME } from "../data/powerlifting";
import { ChevronRight, LayersIcon } from "../icons";
import { navigate } from "../router";
import { Segments } from "../wod/parts";
import { leftText } from "./GoalPage";
import { dayText } from "./GoalWay";

export const LIFT_PHASE: Record<LiftPhase, { label: string; about: string }> = {
  fives: { label: "Fives", about: "One heavy set of 5, then lighter sets. The most work of all the weeks." },
  threes: { label: "Threes", about: "One heavy set of 3, then lighter sets. Fewer reps, more weight." },
  singles: { label: "Singles", about: "One heavy rep with one left to spare, then lighter sets." },
  easy: { label: "Lighter week", about: "Lighter and shorter, so your body can catch up." },
  ease: { label: "Ease off", about: "Last heavy day, about your opener. Half as much of the rest." },
  meet: { label: "Meet week", about: "One or two light days, then your day." },
  after: { label: "Recover", about: "Light, and only what feels good." },
};
export const useStrength = (userId: string) => useLiveQuery(() => strengthNow(db, userId), [userId]);

/** "1 × 3 heavy, then 3 × 3" */
export function weekLine(w: LiftWeek, level: Level): string {
  if (w.phase === "meet" || w.phase === "after") return LIFT_PHASE[w.phase].about;
  const { reps, left, back } = heavyOf(w, level);
  return `One set of ${reps} with ${left} left to spare${back.sets ? `, then ${back.sets} × ${back.reps} lighter` : ""}`;
}

export function LiftStrip({ weeks, today }: { weeks: readonly LiftWeek[]; today: string }) {
  const now = mondayOf(today);
  return <span aria-hidden="true" className="mt-2 flex gap-0.5">{weeks.filter((w) => w.phase !== "after").map((w) => <span key={w.monday} className={`h-1.5 flex-1 rounded-full ${w.monday < now ? "bg-good" : w.monday === now ? "bg-accent" : "bg-surface-2 ring-1 ring-inset ring-border"}`} />)}</span>;
}
const weekNo = (p: LiftPlan) => `Week ${p.weeks.findIndex((w) => w.monday === p.week?.monday) + 1} of ${p.weeks.length}`;

const LINE = "mt-2 block w-full text-left";
/** On the Workout page, above the next session. */
export function BlockLine({ plan, today }: { plan: LiftPlan; today: string }) {
  if (!plan.week) return null;
  return (
    <button onClick={() => navigate("/training/block")} aria-label="Your block" className={LINE}>
      <span className="flex items-baseline justify-between gap-3"><span className="font-semibold">{LIFT_PHASE[plan.week.phase].label}</span><span className="shrink-0 text-sm text-muted">{weekNo(plan)}</span></span>
      <LiftStrip weeks={plan.weeks} today={today} />
      <span className="mt-1.5 block text-sm text-muted">{LIFT_PHASE[plan.week.phase].about}</span>
    </button>
  );
}
export const meetName = (m: Pick<Meet, "name" | "lifts">) => m.name.trim() || (m.lifts === "bench" ? "Bench press meet" : "Powerlifting meet");
export function MeetLine({ plan, meet, today }: { plan: LiftPlan; meet: Meet; today: string }) {
  const week = plan.weeks.some((w) => w.monday === plan.week?.monday) ? plan.week : null;
  return (
    <button onClick={() => navigate(`/goals/meet/${meet.id}`)} aria-label={`Goal: ${meetName(meet)}`} className={LINE}>
      <span className="flex items-baseline justify-between gap-3"><span className="truncate font-semibold">{meetName(meet)}</span><span className="shrink-0 text-sm text-muted">{meet.done ? "Done" : leftText(meet, today)}</span></span>
      {week && <LiftStrip weeks={plan.weeks} today={today} />}
      <span className="mt-1.5 block text-sm text-muted">{week ? <><span className="font-semibold text-fg">{LIFT_PHASE[week.phase].label}.</span> {LIFT_PHASE[week.phase].about}</> : "It is a while off, so you train as usual for now."}</span>
    </button>
  );
}

/** On the plan: the block, or the offer of one to those it is for. */
export function BlockCard({ profile, plan, today }: { profile: TrainingProfile; plan: LiftPlan | null; today: string }) {
  if (!plan?.week && (profile.levels.strength ?? "beginner") === "beginner") return null;
  if (plan?.week) return <section aria-label="Your block" className="rounded-2xl bg-surface px-4 pb-4 pt-2"><BlockLine plan={plan} today={today} /></section>;
  return (
    <button onClick={() => navigate("/training/block")} className="flex items-center gap-3 rounded-2xl bg-surface px-4 py-4 text-left active:bg-surface-2">
      <span className="flex shrink-0 text-accent"><LayersIcon /></span>
      <span className="min-w-0 flex-1"><span className="block font-semibold">Train in blocks</span><span className="block text-sm text-muted">From sets of five to heavy singles over some weeks, then again</span></span>
      <span className="shrink-0 text-muted"><ChevronRight /></span>
    </button>
  );
}

const W = 320, H = 168, TOP = 20, BASE = 134;
/** The heavy set of every week for one lift, done and to come. The number in each dot is its reps. Tap one to read it. */
export function LiftWay({ weeks, lifts, today, strength, level, meet }: { weeks: readonly LiftWeek[]; lifts: readonly MeetLift[]; today: string; strength: Strength | undefined; level: Level; meet?: { date: string; third: Partial<Record<MeetLift, number>> } }) {
  const [lift, setLift] = useState<MeetLift>(lifts[0]!);
  const [picked, setPicked] = useState<number | null>(null);
  if (!strength) return <div className="h-72" />;
  const shown = weeks.filter((w) => w.phase !== "after");
  const now = mondayOf(today);
  const points = shown.map((w) => {
    const done = w.monday <= now ? strength[lift].done.get(w.monday) : undefined;
    const past = w.monday < now;
    const plan = w.phase === "meet" ? (meet?.third[lift] ?? null) : past ? null : expectedKg(strength[lift].max, w, level);
    return { w, done, past, kg: done?.kg ?? plan, plan };
  });
  const at = Math.min(picked ?? Math.max(0, shown.findIndex((w) => w.monday === now)), points.length - 1);
  const sel = points[at]!;
  const all = points.flatMap((p) => (p.kg ? [p.kg] : []));
  const lo = Math.min(...all), hi = Math.max(...all);
  const slot = W / points.length;
  const r = Math.min(11, slot * 0.46);
  const x = (i: number) => slot * (i + 0.5);
  const y = (kg: number) => (hi === lo ? (TOP + BASE) / 2 : BASE - r - ((kg - lo) / (hi - lo)) * (BASE - TOP - 2 * r));
  const drawn = points.flatMap((p, i) => (p.kg ? [{ ...p, i, kg: p.kg }] : []));
  return (
    <div>
      {lifts.length > 1 && <Segments label="Lift" options={lifts.map((l) => [l, l === "bench" ? "Bench" : LIFT_NAME[l]] as const)} value={lift} onPick={setLift} />}
      <div role="status" aria-label="Selected week" className="mt-3 flex items-baseline justify-between gap-2">
        <p className="text-2xl font-bold tabular-nums">{sel.done ? `${formatKg(sel.done.kg)} kg × ${sel.done.reps}` : sel.kg ? `About ${formatKg(sel.kg)} kg${sel.w.phase === "meet" ? "" : ` × ${repsOf(sel.w)}`}` : sel.past ? "Nothing logged" : "Follows how it feels"}</p>
        <p className="shrink-0 text-right text-sm text-muted">{sel.w.monday === now ? "This week" : sel.w.phase === "meet" && meet ? dayText(meet.date) : `${dayText(sel.w.monday)} – ${dayText(addDays(sel.w.monday, 6))}`}</p>
      </div>
      <p className="mb-1 text-sm text-muted">{LIFT_PHASE[sel.w.phase].label} · {sel.done ? "heaviest set" : sel.w.phase === "meet" ? "your third attempt" : sel.past ? "a missed week is fine, the next weight follows your last one" : "heavy set, as strong as you are now"}</p>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`${LIFT_NAME[lift]}, the heavy set week by week`} className="block w-full">
        {weeks.length > 0 && shown.map((w, i) => (i === 0 || shown[i - 1]!.phase !== w.phase) && i > 0 && <line key={w.monday} x1={slot * i} x2={slot * i} y1={TOP - 8} y2={BASE + 6} stroke="var(--color-border)" strokeDasharray="2 3" />)}
        <polyline points={drawn.map((p) => `${x(p.i)},${y(p.kg)}`).join(" ")} fill="none" stroke="var(--color-border)" strokeWidth={2} />
        {points.map((p, i) => {
          const cy = p.kg ? y(p.kg) : BASE - r;
          return (
            <g key={p.w.monday} onClick={() => setPicked(i)} className="cursor-pointer">
              <rect x={slot * i} y={0} width={slot} height={H} fill="transparent" />
              {i === at && <circle cx={x(i)} cy={cy} r={r + 3} fill="none" stroke="var(--color-fg)" strokeWidth={1.5} />}
              <circle cx={x(i)} cy={cy} r={p.kg ? r : 3} fill={p.done ? "var(--color-good)" : p.w.phase === "meet" ? "var(--color-accent)" : p.kg ? "color-mix(in srgb, var(--color-accent) 30%, var(--color-surface))" : "var(--color-border)"} />
              {p.kg && r > 7 && <text x={x(i)} y={cy + 3.8} textAnchor="middle" fontSize={11} fontWeight={700} fill={p.done || p.w.phase === "meet" ? "#fff" : "var(--color-fg)"}>{p.w.phase === "meet" ? 1 : (p.done?.reps ?? repsOf(p.w))}</text>}
            </g>
          );
        })}
        <text x={0} y={H - 6} fontSize={11} fill="var(--color-muted)">{dayText(shown[0]!.monday)}</text>
        <text x={W} y={H - 6} textAnchor="end" fontSize={11} fill="var(--color-muted)">{dayText(meet?.date ?? addDays(shown.at(-1)!.monday, 6))}</text>
      </svg>
      <ul className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted">
        {points.some((p) => p.done) && <li className="flex items-center gap-1.5"><span className="h-3 w-3 rounded-full bg-good" />Done</li>}
        <li className="flex items-center gap-1.5"><span className="h-3 w-3 rounded-full bg-accent/40" />To come</li>
        {meet && <li className="flex items-center gap-1.5"><span className="h-3 w-3 rounded-full bg-accent" />The day</li>}
        <li>Reps in the dot</li>
      </ul>
    </div>
  );
}

/** What each part is about, and when. */
export function LiftPhases({ weeks, today, date }: { weeks: readonly LiftWeek[]; today: string; date?: string }) {
  const parts: { phase: LiftPhase; from: string; weeks: number }[] = [];
  for (const w of weeks) {
    const last = parts.at(-1);
    if (last?.phase === w.phase) last.weeks++;
    else parts.push({ phase: w.phase, from: w.monday, weeks: 1 });
  }
  const now = mondayOf(today);
  return (
    <ol className="flex flex-col divide-y divide-border">
      {parts.map((p) => {
        const end = addDays(p.from, 7 * p.weeks), on = p.from <= now && now < end;
        return (
          <li key={p.from} aria-current={on ? "step" : undefined} className="flex gap-3 py-3 first:pt-0 last:pb-0">
            <span aria-hidden="true" className={`mt-1.5 h-3 w-3 shrink-0 rounded-full ${on ? "bg-accent" : end <= today ? "bg-good" : "bg-surface-2 ring-1 ring-border"}`} />
            <span className="min-w-0 flex-1">
              <span className="flex items-baseline justify-between gap-2">
                <span className="font-semibold">{LIFT_PHASE[p.phase].label}</span>
                <span className="shrink-0 text-sm text-muted">{p.phase === "meet" && date ? dayText(date) : `from ${dayText(p.from)} · ${p.weeks} ${p.weeks === 1 ? "week" : "weeks"}`}</span>
              </span>
              <span className="block text-sm text-muted">{LIFT_PHASE[p.phase].about}</span>
            </span>
          </li>
        );
      })}
    </ol>
  );
}
