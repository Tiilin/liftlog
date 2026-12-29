import type { TreeRing } from "../data/tree-rings";
import { ChevronRight } from "../icons";
import { navigate } from "../router";
import { TreeSlice } from "./TreeSlice";

/** The tree on the Profile, with how this week's ring is coming along. */
export function TreeCard({ userId, rings, goal }: { userId: string; rings: TreeRing[]; goal: number }) {
  const done = rings.at(-1)?.workouts ?? 0;
  const left = Math.max(0, goal - done);
  return (
    <section aria-label="Your tree" className="flex items-center gap-4 rounded-2xl bg-surface p-4">
      <button onClick={() => navigate("/tree")} aria-label="Open your tree" className="relative shrink-0 rounded-full">
        <TreeSlice rings={rings.slice(0, -1)} done={done} goal={goal} seed={userId} className="h-32 w-32 drop-shadow-md" />
      </button>
      <div className="min-w-0 flex-1">
        <h2 className="text-lg font-bold">{rings.length} {rings.length === 1 ? "ring" : "rings"}</h2>
        <p className="text-sm text-muted">
          {done === 0 ? "A new ring starts with your next workout." : left === 0 ? "This week's ring is whole. More workouts make it thicker." : `${done} of ${goal} this week. ${left} more ${left === 1 ? "makes" : "make"} the ring whole.`}
        </p>
        <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm font-semibold text-accent">
          <button onClick={() => navigate("/tree")} className="flex items-center py-1">Your tree<ChevronRight /></button>
          <button onClick={() => navigate("/week")} className="flex items-center py-1">Your week<ChevronRight /></button>
        </div>
      </div>
    </section>
  );
}
