import { isoWeek } from "@liftlog/shared";
import { trunkOf, type TreeYear } from "../data/tree-rings";
import { ChevronRight } from "../icons";
import { navigate } from "../router";
import { TreeSlice } from "./TreeSlice";

/** This year's tree on the Profile, with how this week's ring is coming along. */
export function TreeCard({ userId, tree, goal }: { userId: string; tree: TreeYear; goal: number }) {
  const week = tree.rings.at(-1)!;
  const done = week.workouts;
  const left = Math.max(0, goal - done);
  return (
    <section aria-label="Your tree" className="flex items-center gap-4 rounded-2xl bg-surface p-4">
      <button onClick={() => navigate("/tree")} aria-label="Open your tree" className="relative shrink-0 rounded-full">
        <TreeSlice rings={tree.rings.slice(0, -1)} {...trunkOf(tree)} done={done} goal={goal} seed={`${userId}${tree.year}`} className="h-36 w-36 drop-shadow-md" />
      </button>
      <div className="min-w-0 flex-1">
        <h2 className="text-lg font-bold tabular-nums">Your {tree.year}</h2>
        <p className="text-sm text-muted">Week {isoWeek(week.start)} of {tree.weeks}</p>
        <p className="mt-1 text-sm">
          {done === 0 ? "A new ring starts with your next workout." : left === 0 ? "This week's ring is whole. More workouts make it thicker." : `${done} of ${goal} this week. ${left} more ${left === 1 ? "makes" : "make"} the ring whole.`}
        </p>
        <div className="mt-1 flex flex-wrap gap-x-4 text-sm font-semibold text-accent">
          <button onClick={() => navigate("/tree")} className="flex items-center py-1">Your tree<ChevronRight /></button>
          <button onClick={() => navigate("/week")} className="flex items-center py-1">Your week<ChevronRight /></button>
        </div>
      </div>
    </section>
  );
}
