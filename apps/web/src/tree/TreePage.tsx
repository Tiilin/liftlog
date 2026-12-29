import { isoWeek, WOODS } from "@liftlog/shared";
import { useLiveQuery } from "dexie-react-hooks";
import { useMemo, useState, type PointerEvent } from "react";
import { db } from "../data/db";
import { workoutFacts } from "../data/profile-stats";
import { useWeeklyGoal } from "../data/settings";
import { useToday } from "../data/today";
import { treeYears, trunkOf, type TreeRing, type TreeYear } from "../data/tree-rings";
import { ChevronLeft, ChevronRight } from "../icons";
import { PageHeader } from "../profile/PageHeader";
import { formatWeekly } from "../profile/WeeklyChart";
import { closeUp, ringAt, TreeSlice } from "./TreeSlice";
import { WOOD_TEXT } from "./woods";

const days = (start: Date) => {
  const end = new Date(start);
  end.setDate(end.getDate() + 6);
  // Each on its own, or the week of a new year gets both years in it.
  const day = new Intl.DateTimeFormat(undefined, { day: "numeric", month: "short" });
  return `${day.format(start)} – ${day.format(end)}`;
};
const pastOf = (t: TreeYear) => (t.current ? t.rings.slice(0, -1) : t.rings);
const woodsIn = (rings: readonly TreeRing[]) => [...WOODS].reverse().map((wood) => ({ wood, n: rings.reduce((n, r) => n + (r.woods[wood] ?? 0), 0) })).filter((w) => w.n > 0).sort((a, b) => b.n - a.n);

/** Your own trees, a year each. */
export function TreePage({ userId }: { userId: string }) {
  const today = useToday();
  const facts = useLiveQuery(() => workoutFacts(db, userId), [userId]);
  const goal = useWeeklyGoal();
  const trees = useMemo(() => facts && treeYears(facts, new Date(`${today}T12:00:00`)), [facts, today]);
  return trees ? <TreeView userId={userId} trees={trees} goal={goal} /> : null;
}

/** A year as a tree. Touch a ring, or drag across the wood, to see that week. Earlier years stand beside it. */
export function TreeView({ userId, trees, goal, friend, first = null }: { userId: string; trees: TreeYear[]; goal: number; /** Name, when it is a friend's tree. */ friend?: string; /** Year to open; the newest otherwise. */ first?: number | null }) {
  const [year, setYear] = useState(first);
  const [picked, setPicked] = useState<number | null>(null);
  const tree = trees.find((t) => t.year === year) ?? trees.at(-1)!;
  const past = useMemo(() => pastOf(tree), [tree]);
  const trunk = trunkOf(tree);
  const seed = `${userId}${tree.year}`;
  const at = trees.indexOf(tree);
  const last = tree.rings.length - 1;
  const i = Math.min(picked ?? last, last);
  const week = tree.rings[i]!;
  const current = tree.current && i === last;
  const go = (t: TreeYear | undefined) => {
    if (!t) return;
    setYear(t.year);
    setPicked(null);
  };
  const pick = (e: PointerEvent<HTMLDivElement>) => {
    if (e.type === "pointermove" && !e.buttons) return;
    const box = e.currentTarget.getBoundingClientRect();
    const ring = ringAt(past, trunk.weeks, seed, (e.clientX - box.left) / box.width, (e.clientY - box.top) / box.height);
    if (ring !== null) setPicked(Math.min(ring, last));
  };
  return (
    <main className="mx-auto flex max-w-md flex-col gap-2 px-4 pb-28 pt-4">
      <PageHeader title={friend ? `${friend}'s tree` : "Your tree"} parent={friend ? "/friends" : undefined} />
      <div className="flex items-center justify-between">
        {trees.length > 1 ? <button aria-label="Year before" disabled={at === 0} onClick={() => go(trees[at - 1])} className="flex h-11 w-11 items-center justify-center rounded-full bg-surface disabled:opacity-30"><ChevronLeft /></button> : <span className="w-11" />}
        <div className="text-center">
          <h2 className="text-2xl font-bold tabular-nums">{tree.year}</h2>
          <p className="text-sm text-muted">{tree.current ? `Week ${isoWeek(tree.rings[last]!.start)} of ${tree.weeks}` : `${tree.rings.length} rings`}</p>
        </div>
        {trees.length > 1 ? <button aria-label="Year after" disabled={at === trees.length - 1} onClick={() => go(trees[at + 1])} className="flex h-11 w-11 items-center justify-center rounded-full bg-surface disabled:opacity-30"><ChevronRight /></button> : <span className="w-11" />}
      </div>
      {/* Above the tree, where the finger doesn't cover it, and always as tall, so the tree stays put. */}
      <section aria-label="Week" className="flex h-28 items-center gap-4 rounded-2xl bg-surface px-4">
        <svg viewBox={closeUp(past, trunk.weeks, seed, i)} aria-hidden="true" className="tree-glass h-20 w-20 shrink-0 rounded-full"><use href="#tree-drawing" /></svg>
        <div className="min-w-0 flex-1">
          <h3 className="truncate font-bold tabular-nums">Week {isoWeek(week.start)}<span className="ml-2 text-sm font-normal text-muted">{days(week.start)}</span></h3>
          {week.workouts === 0 ? <p className="mt-0.5 text-sm">{current ? (friend ? "This ring is about to start." : "Your next workout starts this ring.") : "A week of rest. Trees need those too."}</p> : (<>
            <ul className="mt-0.5 flex max-h-10 flex-wrap gap-x-3 overflow-hidden text-sm">
              {woodsIn([week]).map(({ wood, n }) => (
                <li key={wood} className="flex items-center gap-1.5"><Swatch wood={wood} />{n} {n === 1 ? WOOD_TEXT[wood].one : WOOD_TEXT[wood].many}</li>
              ))}
            </ul>
            <p className="mt-0.5 truncate text-xs text-muted">{friend ? `${week.workouts} ${week.workouts === 1 ? "workout" : "workouts"}` : [formatWeekly("duration", week.minutes), week.volumeKg ? formatWeekly("volume", week.volumeKg) : null, week.records ? `${week.records} ${week.records === 1 ? "record" : "records"}` : null].filter(Boolean).join(" · ")}</p>
          </>)}
        </div>
      </section>
      <div data-no-swipe onPointerDown={pick} onPointerMove={pick} className="mx-auto w-[20.5rem] max-w-full touch-none select-none">
        <TreeSlice detail drawingId="tree-drawing" rings={past} {...trunk} done={tree.current ? tree.rings[last]!.workouts : undefined} goal={goal} seed={seed} picked={picked === null ? null : i} className="w-full drop-shadow-xl" />
      </div>
      <input type="range" data-no-swipe aria-label="Week" aria-valuetext={days(week.start)} min={0} max={last} value={i} onChange={(e) => setPicked(Number(e.target.value))} className="tree-range w-full" />
      {trees.length > 1 && (
        <section aria-label="All trees" className="mt-4">
          <h2 className="mb-2 text-lg font-bold">{friend ? `${friend}'s trees` : "Your trees"}</h2>
          <ul data-no-swipe className="flex gap-2 overflow-x-auto">
            {[...trees].reverse().map((t) => (
              <li key={t.year} className="shrink-0">
                <button aria-pressed={t === tree} onClick={() => { go(t); window.scrollTo({ top: 0, behavior: "smooth" }); }} className={`flex flex-col items-center rounded-2xl bg-surface p-2 ${t === tree ? "ring-2 ring-accent" : ""}`}>
                  <TreeSlice rings={pastOf(t)} {...trunkOf(t)} done={t.current ? t.rings.at(-1)!.workouts : undefined} goal={goal} seed={`${userId}${t.year}`} className="h-24 w-24" />
                  <span className="text-sm font-semibold tabular-nums">{t.year}</span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section aria-label="What it is made of" className="mt-4">
        <h2 className="mb-2 text-lg font-bold">What {tree.year} is made of</h2>
        <ul className="flex flex-col divide-y divide-border rounded-2xl bg-surface px-4">
          {woodsIn(tree.rings).map(({ wood, n }) => (
            <li key={wood} className="flex items-center gap-3 py-2.5">
              <Swatch wood={wood} big />
              <span className="min-w-0 flex-1"><span className="font-semibold">{WOOD_TEXT[wood].name}</span><span className="block text-sm text-muted">{WOOD_TEXT[wood].look}</span></span>
              <span className="text-right text-sm tabular-nums">{n} {n === 1 ? WOOD_TEXT[wood].one : WOOD_TEXT[wood].many}</span>
            </li>
          ))}
        </ul>
        <p className="mt-3 text-sm text-muted">Every week is a ring, and the more training the wider it gets. {tree.current ? "The green one is this week. " : ""}Each year starts a new tree from the middle.</p>
      </section>
    </main>
  );
}

const Swatch = ({ wood, big = false }: { wood: keyof typeof WOOD_TEXT; big?: boolean }) => (
  <svg viewBox="0 0 10 10" aria-hidden="true" className={`shrink-0 rounded-full ${big ? "h-7 w-7" : "h-3.5 w-3.5"}`}><rect width="10" height="10" className={`wood-${wood}`} /></svg>
);
