import { ownExerciseRow, type Exercise, type MuscleGroup, type TrackingType } from "@liftlog/shared";
import type { LiftlogDB } from "./db";
import type { StoredExercise } from "./sync";
import { effectiveTracking, setTracking, trackingOverrides } from "./tracking";

/** What the user fills in for an exercise of their own; the rest of the row follows from it. */
export interface OwnExerciseDraft {
  name: string;
  trackingType: TrackingType;
  primaryMuscles: MuscleGroup[];
  secondaryMuscles: MuscleGroup[];
  equipment: string | null;
  /** One step per line. */
  notes: string;
}

/** In the user's library and pickers: library exercises and their own. Friends' own (from shared routines) and deleted ones aren't. */
export const inLibrary = (e: Exercise, userId: string) => !e.deletedAt && (!e.ownerId || e.ownerId === userId);

/** Creates an exercise, or changes the one with `id`. Returns its id. */
export async function saveOwnExercise(db: LiftlogDB, userId: string, id: string | null, draft: OwnExerciseDraft, now = new Date()): Promise<string> {
  const { notes, name, ...fields } = draft;
  const row: StoredExercise = {
    ...ownExerciseRow(
      {
        ...fields,
        id: id ?? crypto.randomUUID(),
        name: name.trim(),
        instructions: notes.split("\n").map((l) => l.trim()).filter(Boolean),
        category: draft.trackingType === "distance_duration" ? "cardio" : "strength",
        updatedAt: now.toISOString(),
        deletedAt: null,
      },
      userId,
    ),
    _dirty: 1,
  };
  await db.exercises.put(row);
  // "Log as" in a workout or routine may have set another way before; what was chosen here wins.
  if (id && effectiveTracking(row, await trackingOverrides(db, userId)) !== row.trackingType) await setTracking(db, userId, id, null, now);
  return row.id;
}

/** Hidden from the library and pickers. The row stays, so past workouts and routines keep its name. */
export async function deleteOwnExercise(db: LiftlogDB, id: string, now = new Date()) {
  const at = now.toISOString();
  await db.exercises.update(id, { deletedAt: at, updatedAt: at, _dirty: 1 } as Partial<StoredExercise>);
}
