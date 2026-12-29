import { isoWeek } from "@liftlog/shared";
import { useMemo, useState, type PointerEvent } from "react";
import { trunkOf, type TreeYear } from "../data/tree-rings";
import { ChevronLeft, ChevronRight } from "../icons";
import { PageHeader } from "../profile/PageHeader";
import { countOf, MadeOf, Swatch, woodsIn } from "./MadeOf";
import { closeUp, ringAt, TreeSlice } from "./TreeSlice";

const days = (start: Date) => {
  const end = new Date(start);
  end.setDate(end.getDate() + 6);
  // Each on its own, or the week of a new year gets both years in it.
  const day = new Intl.DateTimeFormat(undefined, { day: "numeric", month: "short" });
  return `${day.format(start)} – ${day.format(end)}`;
};
const pastOf = (t: TreeYear) => (t.current ? t.rings.slice(0, -1) : t.rings);
/** A friend's year as a tree; one's own is `RingJourney`, which needs the days friends don't share. Touch a ring, or drag across the wood, to see that week. Earlier years stand beside it. */
export function TreeView({ userId, trees, goal, friend, first = null }: { userId: string; trees: TreeYear[]; goal: number; /** Their name. */ friend: string; /** Year to open; the newest otherwise. */ first?: number | null }) {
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
      <PageHeader title={`${friend}'s tree`} parent="/friends" />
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
          {week.workouts === 0 ? <p className="mt-0.5 text-sm">{current ? "This ring is about to start." : "A week of rest. Trees need those too."}</p> : (<>
            <ul className="mt-0.5 flex max-h-10 flex-wrap gap-x-3 overflow-hidden text-sm">
              {woodsIn([week]).map(({ wood, n }) => (
                <li key={wood} className="flex items-center gap-1.5"><Swatch wood={wood} />{countOf(wood, n)}</li>
              ))}
            </ul>
            <p className="mt-0.5 truncate text-xs text-muted">{`${week.workouts} ${week.workouts === 1 ? "workout" : "workouts"}`}</p>
          </>)}
        </div>
      </section>
      <div data-no-swipe onPointerDown={pick} onPointerMove={pick} className="mx-auto w-[20.5rem] max-w-full touch-none select-none">
        <TreeSlice detail drawingId="tree-drawing" rings={past} {...trunk} done={tree.current ? tree.rings[last]!.workouts : undefined} goal={goal} seed={seed} picked={picked === null ? null : i} className="w-full drop-shadow-xl" />
      </div>
      <input type="range" data-no-swipe aria-label="Week" aria-valuetext={days(week.start)} min={0} max={last} value={i} onChange={(e) => setPicked(Number(e.target.value))} className="tree-range w-full" />
      {trees.length > 1 && (
        <section aria-label="All trees" className="mt-4">
          <h2 className="mb-2 text-lg font-bold">{friend}'s trees</h2>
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
        <MadeOf rings={tree.rings} className="rounded-2xl bg-surface" />
        <p className="mt-3 text-sm text-muted">Every week is a ring, and the more training the wider it gets. {tree.current ? "The green one is this week. " : ""}Each year starts a new tree from the middle.</p>
      </section>
    </main>
  );
}
