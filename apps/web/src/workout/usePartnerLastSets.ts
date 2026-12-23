import type { Partner, PartnerSet, Workout, WorkoutExercise } from "@liftlog/shared";
import { useLiveQuery } from "dexie-react-hooks";
import { useEffect, useMemo } from "react";
import { db } from "../data/db";
import { fetchLastSets, lastSetsByExercise, lastSetsLines } from "../data/partners";

/**
 * The tagged friend's sets from the last workout together, per exercise id. Fetched when the workout opens and when an
 * exercise is added, then kept on the device; never polled. Offline there is simply nothing.
 */
export function usePartnerLastSets(workout: Workout, tagged: Partner | null, exercises: WorkoutExercise[] | undefined): { lines: Map<string, string>; sets: Map<string, PartnerSet[]> } | undefined {
  const { userId: partnerId, name } = tagged ?? {};
  const partner = useMemo(() => (partnerId ? { userId: partnerId, name: name! } : null), [partnerId, name]);
  const ids = (exercises ?? []).map((e) => e.exerciseId).join(",");
  useEffect(() => {
    if (partnerId && ids) void fetchLastSets(db, workout, partnerId, ids.split(",")).catch(() => undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the workout row changes with every edit; only these matter
  }, [workout.id, workout.variant, partnerId, ids]);
  return useLiveQuery(async () => (partner ? { lines: await lastSetsLines(db, workout, partner), sets: await lastSetsByExercise(db, workout, partner) } : undefined), [workout.id, workout.variant, partner]);
}
