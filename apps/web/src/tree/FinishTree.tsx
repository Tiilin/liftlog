import { isoWeek } from "@liftlog/shared";
import { useLiveQuery } from "dexie-react-hooks";
import { db } from "../data/db";
import { workoutFacts } from "../data/profile-stats";
import { useWeeklyGoal } from "../data/settings";
import { treeYears, trunkOf } from "../data/tree-rings";
import { TreeSlice } from "./TreeSlice";

/** On the finish page: this week's ring grows by the workout that was just done. */
export function FinishTree({ userId }: { userId: string }) {
  const facts = useLiveQuery(() => workoutFacts(db, userId), [userId]);
  const goal = useWeeklyGoal();
  if (!facts) return null;
  const tree = treeYears(facts, new Date()).at(-1)!;
  const rings = tree.rings;
  const done = rings.at(-1)!.workouts;
  if (!done) return null;
  return (
    <section aria-label="Your tree" className="mt-3 flex flex-col items-center rounded-2xl bg-surface p-4 text-center">
      <TreeSlice rings={rings.slice(0, -1)} {...trunkOf(tree)} done={done} from={done - 1} goal={goal} seed={`${userId}${tree.year}`} className="w-60 drop-shadow-lg" />
      <h3 className="mt-2 text-lg font-bold">{done === goal ? "This week's ring is whole" : done > goal ? "Your ring grew thicker" : "Your ring grew"}</h3>
      <p aria-label="Weekly goal" className="text-sm text-muted">{done} of {goal} this week · week {isoWeek(rings.at(-1)!.start)} of {tree.weeks}</p>
    </section>
  );
}
