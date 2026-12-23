import type { Partner, PartnerSet, Workout, WorkoutExercise } from "@liftlog/shared";
import { useLiveQuery } from "dexie-react-hooks";
import { useEffect } from "react";
import { db } from "../data/db";
import { fetchLastSets, lastSetsByExercise, lastSetsLines, partnerForSets } from "../data/partners";

/**
 * The training partner's last sets per exercise id. Fetched when the workout opens and when an
 * exercise is added, then kept on the device; never polled. Offline there is simply nothing.
 */
export function usePartnerLastSets(workout: Workout, partners: Partner[], exercises: WorkoutExercise[] | undefined): { lines: Map<string, string>; sets: Map<string, PartnerSet[]> } | undefined {
  const partner = useLiveQuery(() => partnerForSets(db, workout, partners), [workout.id, workout.partnerUserId, workout.routineId, partners]);
  const partnerId = partner?.userId;
  const ids = (exercises ?? []).map((e) => e.exerciseId).join(",");
  useEffect(() => {
    if (partnerId && ids) void fetchLastSets(db, workout, partnerId, ids.split(",")).catch(() => undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the workout row changes with every edit; only these matter
  }, [workout.id, workout.variant, partnerId, ids]);
  return useLiveQuery(async () => (partner ? { lines: await lastSetsLines(db, workout, partner), sets: await lastSetsByExercise(db, workout, partner) } : undefined), [workout.id, workout.variant, partner]);
}
