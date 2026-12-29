import type { PartKind, Variant } from "@liftlog/shared";
import { useLiveQuery } from "dexie-react-hooks";
import { db } from "../data/db";
import { blockKind, isSession } from "../data/routine-kind";
import { partLine } from "../data/sessions";
import { useDailyWod } from "../session/parts";
import { listSharedRoutines } from "../data/routine-shares";
import { listRoutines, suggestedVariant, type RoutineFull } from "../data/routines";

export interface ListedRoutine {
  full: RoutineFull;
  kind: PartKind | "session";
  suggested: Variant;
  /** Exercise names, comma separated. */
  preview: string;
  /** Name of the friend whose routine it is. */
  sharedBy?: string;
}

/** Your own routines and the ones friends share with you. */
export function useRoutineList(userId: string): { own: ListedRoutine[]; shared: ListedRoutine[] } | undefined {
  const daily = useDailyWod();
  return useLiveQuery(async () => {
    const own: { full: RoutineFull; sharedBy?: string }[] = (await listRoutines(db, userId)).map((full) => ({ full }));
    const shared = (await listSharedRoutines(db, userId)).map((s) => ({ full: s.full, sharedBy: s.share.ownerName }));
    const ids = [...new Set([...own, ...shared].flatMap((r) => r.full.exercises.map((e) => e.re.exerciseId)))];
    const names = new Map((await db.exercises.bulkGet(ids)).filter((e) => !!e).map((e) => [e.id, e.name]));
    const linked = [...own, ...shared].flatMap((r) => r.full.routine.parts?.flatMap((p) => p.routineId ?? []) ?? []);
    const routineNames = new Map((await db.routines.bulkGet(linked)).flatMap((r) => (r && !r.deletedAt ? [[r.id, r.name] as const] : [])));
    const nameOf = (id: string) => routineNames.get(id) ?? "";
    const preview = ({ routine, exercises }: RoutineFull) => {
      if (isSession(routine)) return (routine.parts ?? []).map((p) => (p.routineId ? nameOf(p.routineId) : p.name)).filter(Boolean).join(" · ");
      return routine.parts?.[0] ? partLine(routine.parts[0], [], daily) : exercises.map((e) => names.get(e.re.exerciseId) ?? "").filter(Boolean).join(", ");
    };
    const describe = async (r: { full: RoutineFull; sharedBy?: string }): Promise<ListedRoutine> => ({
      ...r,
      suggested: await suggestedVariant(db, r.full.routine),
      kind: isSession(r.full.routine) ? "session" : blockKind(r.full.routine),
      preview: preview(r.full),
    });
    return { own: await Promise.all(own.map(describe)), shared: await Promise.all(shared.map(describe)) };
  }, [userId, daily.id]);
}
