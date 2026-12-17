import type { Exercise, Workout, WorkoutExercise, WorkoutSet } from "@liftlog/shared";
import Dexie, { type EntityTable } from "dexie";

export interface MetaRow {
  key: string;
  value: string;
}

export class LiftlogDB extends Dexie {
  exercises!: EntityTable<Exercise, "id">;
  meta!: EntityTable<MetaRow, "key">;
  workouts!: EntityTable<Workout, "id">;
  workoutExercises!: EntityTable<WorkoutExercise, "id">;
  workoutSets!: EntityTable<WorkoutSet, "id">;

  constructor(name = "liftlog") {
    super(name);
    this.version(1).stores({
      exercises: "id, name, category, equipment, *primaryMuscles, updatedAt",
      meta: "key",
    });
    this.version(2).stores({
      workouts: "id, userId, startedAt, updatedAt",
      workoutExercises: "id, workoutId, exerciseId, updatedAt",
      workoutSets: "id, workoutExerciseId, updatedAt",
    });
  }
}

export const db = new LiftlogDB();
