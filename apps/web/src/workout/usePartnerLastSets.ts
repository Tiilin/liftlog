import type { PartnerSet, TaggedFriend, Workout, WorkoutExercise } from "@liftlog/shared";
import { useLiveQuery } from "dexie-react-hooks";
import { useEffect } from "react";
import { db } from "../data/db";
import { fetchLastSets, lastSetsByExercise, lastSetsLines } from "../data/partners";

/**
 * Each tagged friend's sets from the last workout together, by friend and exercise id. Fetched when the workout opens and
 * when an exercise or a friend is added, then kept on the device; never polled. Offline there is simply nothing.
 */
export function usePartnerLastSets(workout: Workout, friends: TaggedFriend[], exercises: WorkoutExercise[] | undefined): Map<string, { lines: Map<string, string>; sets: Map<string, PartnerSet[]> }> | undefined {
  const ids = (exercises ?? []).map((e) => e.exerciseId).join(",");
  const friendIds = friends.map((f) => f.userId).join(",");
  useEffect(() => {
    if (friendIds && ids) for (const id of friendIds.split(",")) void fetchLastSets(db, workout, id, ids.split(",")).catch(() => undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the workout row changes with every edit; only these matter
  }, [workout.id, workout.variant, friendIds, ids]);
  return useLiveQuery(
    async () => new Map(await Promise.all(friends.map(async (f) => [f.userId, { lines: await lastSetsLines(db, workout, f), sets: await lastSetsByExercise(db, workout, f) }] as const))),
    [workout.id, workout.variant, friendIds],
  );
}
