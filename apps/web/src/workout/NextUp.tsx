import { useLiveQuery } from "dexie-react-hooks";
import { db } from "../data/db";
import { nextRoutine, routineHistory } from "../data/next-routine";
import { exercisesForVariant, startRoutineWorkout } from "../data/routines";
import { useToday } from "../data/today";
import { ChevronRight } from "../icons";
import type { ListedRoutine } from "../routines/useRoutineList";
import { VariantBadge } from "../routines/VariantBadge";
import { Button } from "../ui";
import { formatWorkoutDuration } from "./format";

export interface UpNext extends ListedRoutine {
  names: string[];
  lastMs: number | null;
}

/** The routine to do next. Undefined while loading, null when there is none to suggest. */
export function useNextUp(lists: { own: ListedRoutine[]; shared: ListedRoutine[] } | undefined): UpNext | null | undefined {
  const today = useToday();
  return useLiveQuery(async () => {
    if (!lists) return undefined;
    const own = await Promise.all(lists.own.map(async (r) => ({ ...(await routineHistory(db, r.full.routine)), r })));
    // A friend's routine only once you train it yourself.
    const shared = (await Promise.all(lists.shared.map(async (r) => ({ ...(await routineHistory(db, r.full.routine)), r })))).filter((r) => r.last);
    const next = nextRoutine([...own, ...shared], new Date());
    if (!next) return null;
    const { full, suggested } = next.r;
    const exercises = exercisesForVariant(full, full.routine.variantsEnabled ? suggested : "heavy");
    if (!exercises.length) return null;
    const names = (await db.exercises.bulkGet(exercises.map((e) => e.re.exerciseId))).flatMap((e) => (e ? [e.name] : []));
    return { ...next.r, names, lastMs: next.last?.ms ?? null };
  }, [lists, today]);
}

/** First on the Workout page: one tap starts it, a tap on the card itself shows what is in it. */
export function NextUp({ next, userId, onOpen, onOther }: { next: UpNext; userId: string; onOpen: () => void; onOther: () => void }) {
  const { routine } = next.full;
  const facts = [`${next.names.length} ${next.names.length === 1 ? "exercise" : "exercises"}`, ...(next.lastMs ? [`about ${formatWorkoutDuration(next.lastMs)}`] : [])].join(" · ");
  return (
    <section aria-label="Next up" className="flex flex-col gap-2 rounded-2xl bg-surface p-4">
      <button onClick={onOpen} aria-label={`Next up: ${routine.name}, see what is in it`} aria-haspopup="dialog" className="-m-2 flex items-center gap-2 rounded-2xl p-2 text-left active:bg-surface-2">
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-semibold text-accent">Next up</span>
          <span className="mt-0.5 flex items-center gap-2">
            <span className="truncate text-2xl font-bold">{routine.name}</span>
            {routine.variantsEnabled && <VariantBadge variant={next.suggested} />}
          </span>
          <span className="mt-1 block text-sm text-muted">{facts}</span>
          <span className="mt-0.5 line-clamp-2 text-sm text-muted">{next.names.join(", ")}</span>
        </span>
        <span className="shrink-0 text-muted"><ChevronRight /></span>
      </button>
      <Button className="mt-2" onClick={() => void startRoutineWorkout(db, userId, routine.id, next.suggested)}>Start {routine.name}</Button>
      <Button variant="ghost" className="-mb-2" onClick={onOther}>Start something else</Button>
    </section>
  );
}
