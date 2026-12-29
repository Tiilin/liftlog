import type { BodyWeight, Exercise, ExerciseGoal, ExercisePref, OwnWod, PlaceRow, Routine, RoutineExercise, RoutineExerciseTarget, RoutineShare, TrainingProfileRow, Workout, WorkoutExercise, WorkoutSet } from "@liftlog/shared";
import Dexie, { type EntityTable, type Transaction } from "dexie";
import { installSyncHooks } from "./sync";

export interface MetaRow {
  key: string;
  value: string;
}

interface OldWorkout { id: string; updatedAt: string; _dirty?: number; partnerUserId?: string | null; partnerName?: string | null; logForPartner?: boolean | null; morePartners?: Workout["morePartners"] }
interface OldSet { workoutExerciseId: string; updatedAt: string; _dirty?: number; partnerWeightKg?: number | null; partnerReps?: number | null; morePartnerSets?: WorkoutSet["morePartnerSets"] }

/**
 * v11: the first tagged friend moves in with the others (issue #144), as migration 0040 does on the server. A
 * millisecond newer, so it reaches the server also where the app before this one pushed the row without the friend.
 */
async function moveFirstPartner(tx: Transaction) {
  const touch = (r: { updatedAt: string; _dirty?: number }) => {
    r.updatedAt = new Date(Date.parse(r.updatedAt) + 1).toISOString();
    r._dirty = 1;
  };
  const friends = new Map<string, string>();
  // Only rows with a friend: any other change here would mark the whole history for a push.
  await tx.table<OldWorkout>("workouts").filter((w) => !!w.partnerUserId).modify((w) => {
    const userId = w.partnerUserId!;
    friends.set(w.id, userId);
    w.morePartners = [{ userId, name: w.partnerName ?? "partner", ...(w.logForPartner ? { log: true } : {}) }, ...(w.morePartners ?? []).filter((p) => p.userId !== userId)];
    delete w.partnerUserId;
    touch(w);
  });
  const exercises = await tx.table<WorkoutExercise>("workoutExercises").where("workoutId").anyOf([...friends.keys()]).toArray();
  const friendOf = new Map(exercises.map((we) => [we.id, friends.get(we.workoutId)!]));
  await tx.table<OldSet>("workoutSets").where("workoutExerciseId").anyOf([...friendOf.keys()]).filter((s) => s.partnerWeightKg != null || s.partnerReps != null).modify((s) => {
    s.morePartnerSets = { ...s.morePartnerSets, [friendOf.get(s.workoutExerciseId)!]: { weightKg: s.partnerWeightKg ?? null, reps: s.partnerReps ?? null } };
    touch(s);
  });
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
  exercisePrefs!: EntityTable<ExercisePref, "id">;
  bodyWeights!: EntityTable<BodyWeight, "id">;
  exerciseGoals!: EntityTable<ExerciseGoal, "id">;
  places!: EntityTable<PlaceRow, "id">;
  wods!: EntityTable<OwnWod, "id">;
  trainingProfiles!: EntityTable<TrainingProfileRow, "id">;
  /** Routine shares the user owns or receives (issue #81). Server-owned, written from sync pulls and API answers, never pushed. */
  routineShares!: EntityTable<RoutineShare, "id">;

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
    // v4: sync dirty-tracking. Everything logged before sync existed must be pushed once.
    this.version(4).upgrade(async (tx) => {
      for (const name of ["routines", "routineExercises", "routineExerciseTargets", "workouts", "workoutExercises", "workoutSets"]) {
        await tx.table(name).toCollection().modify({ _dirty: 1 });
      }
    });
    this.version(5).stores({ exercisePrefs: "id, userId, exerciseId, updatedAt" });
    this.version(6).stores({ bodyWeights: "id, userId, measuredAt, updatedAt" });
    this.version(7).stores({ routineShares: "id, routineId, ownerId, friendId" });
    this.version(8).stores({ exerciseGoals: "id, userId, exerciseId, updatedAt" });
    // v9 also sends edits that lost their flag before they were synced (issue #175): every other row has one.
    this.version(9).stores({ places: "id, userId, updatedAt" }).upgrade(async (tx) => {
      for (const name of ["routines", "routineExercises", "routineExerciseTargets", "exerciseGoals"]) {
        await tx.table(name).filter((r: { _dirty?: number }) => r._dirty === undefined).modify({ _dirty: 1 });
      }
    });
    this.version(10).stores({ wods: "id, userId, updatedAt" });
    this.version(11).upgrade(moveFirstPartner);
    this.version(12).stores({ trainingProfiles: "id, userId, updatedAt" });
    // Mark local writes for sync (see sync.ts).
    installSyncHooks(this);
  }
}

export const db = new LiftlogDB();
