import { useLiveQuery } from "dexie-react-hooks";
import { useMemo, useState, type PointerEvent } from "react";
import { db } from "../data/db";
import { workoutFacts } from "../data/profile-stats";
import { useWeeklyGoal } from "../data/settings";
import { treeRings, type TreeRing } from "../data/tree-rings";
import { PageHeader } from "../profile/PageHeader";
import { formatWeekly } from "../profile/WeeklyChart";
import { ringAt, TreeSlice } from "./TreeSlice";

const days = (start: Date) => {
  const end = new Date(start);
  end.setDate(end.getDate() + 6);
  return new Intl.DateTimeFormat(undefined, { day: "numeric", month: "short", year: "numeric" }).formatRange(start, end);
};

/** What kind of ring a week left. Never says that something was missed. */
function kind(r: TreeRing, current: boolean) {
  if (!r.workouts) return current ? "Your next workout starts this ring." : "A week of rest. Trees need those too.";
  const share = r.heavy / r.workouts;
  if (share >= 0.5) return "A heavy week, so the dark band is wide.";
  if (share > 0) return "Some heavy, some light.";
  return "A light week, so the ring is pale.";
}

/** All weeks as the rings of a tree. Touch a ring, or drag across the wood, to see that week. */
export function TreePage({ userId }: { userId: string }) {
  const [now] = useState(() => new Date());
  const facts = useLiveQuery(() => workoutFacts(db, userId), [userId]);
  const goal = useWeeklyGoal();
  const rings = useMemo(() => facts && treeRings(facts, now), [facts, now]);
  const past = useMemo(() => rings?.slice(0, -1) ?? [], [rings]);
  const [picked, setPicked] = useState<number | null>(null);
  if (!rings) return null;
  const i = Math.min(picked ?? rings.length - 1, rings.length - 1);
  const week = rings[i]!;
  const current = i === rings.length - 1;
  const pick = (e: PointerEvent<HTMLDivElement>) => {
    if (e.type === "pointermove" && !e.buttons) return;
    const box = e.currentTarget.getBoundingClientRect();
    const at = ringAt(past, userId, (e.clientX - box.left) / box.width, (e.clientY - box.top) / box.height);
    if (at !== null) setPicked(at);
  };
  return (
    <main className="mx-auto flex max-w-md flex-col gap-2 px-4 pb-28 pt-4">
      <PageHeader title="Your tree" />
      <p className="text-muted">Every week is a ring. Touch one to see it.</p>
      <div data-no-swipe onPointerDown={pick} onPointerMove={pick} className="mx-auto w-[19rem] max-w-full touch-none select-none">
        <TreeSlice rings={past} done={rings.at(-1)!.workouts} goal={goal} seed={userId} picked={picked === null ? null : i} className="w-full drop-shadow-xl" />
      </div>
      <input type="range" data-no-swipe aria-label="Week" aria-valuetext={days(week.start)} min={0} max={rings.length - 1} value={i} onChange={(e) => setPicked(Number(e.target.value))} className="tree-range w-full" />
      <section aria-label="Week" className="rounded-2xl bg-surface p-4">
        <p className="text-sm text-muted">{current ? "This week, still growing" : `Ring ${i + 1} of ${rings.length}`}</p>
        <h2 className="text-xl font-bold tabular-nums">{days(week.start)}</h2>
        <p className="mt-1">{kind(week, current)}</p>
        {week.workouts > 0 && (
          <dl className="mt-3 grid grid-cols-4 gap-2 border-t border-border pt-3">
            {[
              ["Workouts", String(week.workouts)],
              ["Time", formatWeekly("duration", week.minutes)],
              ["Volume", week.volumeKg ? formatWeekly("volume", week.volumeKg) : "–"],
              ["Records", week.records ? String(week.records) : "–"],
            ].map(([k, v]) => (
              <div key={k}>
                <dt className="text-xs text-muted">{k}</dt>
                <dd className="font-semibold tabular-nums">{v}</dd>
              </div>
            ))}
          </dl>
        )}
      </section>
      <ul aria-label="How to read it" className="mt-3 flex flex-col gap-2 text-sm text-muted">
        {[["tree-key-light", "Pale wood: light days, runs, yoga and everything else"], ["tree-key-dark", "Dark wood: heavy days"], ["tree-key-wide", "The more you train in a week, the wider its ring"], ["tree-key-now", "Green: this week, growing under the bark"]].map(([key, text]) => (
          <li key={key} className="flex items-center gap-3"><span aria-hidden="true" className={`h-4 w-4 shrink-0 rounded-full ${key}`} />{text}</li>
        ))}
      </ul>
    </main>
  );
}
