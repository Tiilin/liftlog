import type { Exercise, Routine, RoutineExercise, RoutineExerciseTarget, Workout, WorkoutExercise, WorkoutSet } from "@liftlog/shared";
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
  routines!: EntityTable<Routine, "id">;
  routineExercises!: EntityTable<RoutineExercise, "id">;
  routineExerciseTargets!: EntityTable<RoutineExerciseTarget, "id">;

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
    this.version(3).stores({
      workouts: "id, userId, routineId, startedAt, updatedAt",
      routines: "id, userId, updatedAt",
      routineExercises: "id, routineId, exerciseId, updatedAt",
      routineExerciseTargets: "id, routineExerciseId, updatedAt",
    });
  }
}

export const db = new LiftlogDB();
