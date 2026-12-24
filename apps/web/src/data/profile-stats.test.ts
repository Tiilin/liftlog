import "fake-indexeddb/auto";
import { describe, expect, it } from "vitest";
import type { DBCore } from "dexie";
import { computeAchievements } from "./achievements";
import { LiftlogDB } from "./db";
import { makeExercise } from "../test-fixtures";
import { bodyPartStats, weekStart, weekStreak, weeklyBuckets, workoutFacts, workoutsByDay, type WorkoutFacts } from "./profile-stats";
import { addExercises, finishWorkout, listSets, listWorkoutExercises, startWorkout, toggleSetComplete, updateSet } from "./workouts";

const fact = (iso: string, durationMin = 60, volumeKg = 1000, reps = 50, muscleSets: Record<string, number> = { chest: 3 }): WorkoutFacts => ({
  workout: { id: iso, userId: "u", routineId: null, variant: null, startedAt: iso, finishedAt: iso, notes: null, createdAt: iso, updatedAt: iso, deletedAt: null },
  durationMin,
  volumeKg,
  reps,
  muscleSets,
  exerciseSets: [],
  exerciseIds: [],
  bestKgByExercise: {},
  bestRepsByExercise: {},
  records: [],
});

const now = new Date(2026, 11, 18, 12); // Friday 18 Dec 2026

describe("profile stats", () => {
  it("finds Monday as the week start", () => {
    expect(weekStart(now).getDate()).toBe(14);
    expect(weekStart(new Date(2026, 11, 14, 0, 5)).getDate()).toBe(14);
    expect(weekStart(new Date(2026, 11, 13, 23)).getDate()).toBe(7);
  });

  it("buckets the last weeks including empty ones", () => {
    const b = weeklyBuckets([fact(new Date(2026, 11, 15).toISOString()), fact(new Date(2026, 11, 16).toISOString()), fact(new Date(2026, 11, 2).toISOString())], now, 4);
    expect(b.map((x) => x.workouts)).toEqual([0, 1, 0, 2]);
    expect(b[3]).toMatchObject({ durationMin: 120, volumeKg: 2000, reps: 100 });
  });

  it("counts the week streak, tolerating an empty current week", () => {
    const weeks = [7, 14, 21].map((d) => fact(new Date(2026, 11, 18 - d).toISOString()));
    expect(weekStreak(weeks, now)).toBe(3);
    expect(weekStreak([...weeks, fact(new Date(2026, 11, 16).toISOString())], now)).toBe(4);
    expect(weekStreak([fact(new Date(2026, 10, 1).toISOString())], now)).toBe(0);
  });

  it("counts only weeks that met the weekly goal", () => {
    const d = (m: number, day: number) => fact(new Date(2026, m, day, 18).toISOString());
    // Two in the week of 30 Nov, two in the week of 7 Dec, one so far this week.
    const facts = [d(11, 1), d(11, 3), d(11, 8), d(11, 10), d(11, 15)];
    expect(weekStreak(facts, now, 2)).toBe(2); // this week not met yet, but doesn't break it
    expect(weekStreak([...facts, d(11, 17)], now, 2)).toBe(3);
    expect(weekStreak(facts, now, 3)).toBe(0);
  });

  it("groups workouts by day", () => {
    const facts = [fact("2026-12-17T10:00:00Z", 60, 0, 0, { chest: 3, triceps: 2 }), fact("2026-12-01T10:00:00Z", 60, 0, 0, { lats: 9 })];
    expect(workoutsByDay(facts).get("2026-12-17")?.length).toBe(1);
  });
});

describe("bodyPartStats", () => {
  const bench = makeExercise({ name: "Bench", primaryMuscles: ["chest"], secondaryMuscles: ["triceps"] });
  const daysAgo = (d: number, sets: number) => ({ ...fact(new Date(now.getTime() - d * 86400000).toISOString()), exerciseSets: [{ exercise: bench, sets }] });

  it("compares with the period of the same length before", () => {
    const s = bodyPartStats([daysAgo(1, 3), daysAgo(6, 1), daysAgo(8, 2), daysAgo(20, 9)], now.getTime(), 7);
    expect(s.current.chest.total).toBe(4);
    expect(s.current.arms.total).toBe(2);
    expect(s.previous?.chest.total).toBe(2);
  });

  it("has nothing to compare with until the history covers the whole period before", () => {
    expect(bodyPartStats([daysAgo(1, 3), daysAgo(8, 2)], now.getTime(), 7).previous).toBeNull();
    expect(bodyPartStats([], now.getTime(), 7).previous).toBeNull();
  });
});

describe("workoutFacts", () => {
  const U = "u";
  const SQUAT = "00000000-0000-5000-8000-000000000001";

  async function logSquats(db: LiftlogDB, count: number) {
    for (let i = 0; i < count; i++) {
      const w = await startWorkout(db, U, () => new Date(2026, 10, 1 + i, 18));
      await addExercises(db, w, [SQUAT]);
      const [we] = await listWorkoutExercises(db, w.id);
      const [s] = await listSets(db, we!.id);
      await updateSet(db, s!.id, { weightKg: 100 + i, reps: 5 });
      await toggleSetComplete(db, (await db.workoutSets.get(s!.id))!, undefined);
      await finishWorkout(db, w.id, () => new Date(2026, 10, 1 + i, 19));
    }
  }

  /** Reads that reach IndexedDB while `fn` runs. */
  async function countReads(db: LiftlogDB, fn: () => Promise<unknown>) {
    let reads = 0;
    const probe = {
      stack: "dbcore" as const,
      name: "count-reads",
      create: (down: DBCore): DBCore => ({
        ...down,
        table: (name) => {
          const t = down.table(name);
          const counted = <A extends unknown[], R>(f: (...a: A) => R) => (...a: A) => (reads++, f(...a));
          return { ...t, get: counted(t.get), getMany: counted(t.getMany), query: counted(t.query), openCursor: counted(t.openCursor) };
        },
      }),
    };
    db.close();
    db.use(probe);
    await db.open();
    reads = 0;
    await fn();
    return reads;
  }

  it("reads newest first, and as many times for 12 workouts as for 2", async () => {
    const reads: number[] = [];
    for (const count of [2, 12]) {
      const db = new LiftlogDB(`test-${crypto.randomUUID()}`);
      await logSquats(db, count);
      reads.push(
        await countReads(db, async () => {
          const facts = await workoutFacts(db, U);
          expect(facts).toHaveLength(count);
          expect(facts[0]).toMatchObject({ volumeKg: (99 + count) * 5, durationMin: 60, bestKgByExercise: { [SQUAT]: 99 + count } });
        }),
      );
    }
    expect(reads[0]).toBeGreaterThan(0);
    expect(reads[1]).toBe(reads[0]);
  });

  it("lists every exercise with a working set, so bodyweight and timed ones count toward variety", async () => {
    const db = new LiftlogDB(`test-${crypto.randomUUID()}`);
    const squat = makeExercise({ name: "Squat" });
    const pushUp = makeExercise({ name: "Push-up", trackingType: "reps_only" });
    const plank = makeExercise({ name: "Plank", trackingType: "duration" });
    const warmedUp = makeExercise({ name: "Row" });
    const skipped = makeExercise({ name: "Curl" });
    const all = [squat, pushUp, plank, warmedUp, skipped];
    await db.exercises.bulkAdd(all);

    const w = await startWorkout(db, U);
    await addExercises(db, w, all.map((e) => e.id));
    const patches: Record<string, Parameters<typeof updateSet>[2]> = {
      [squat.id]: { weightKg: 100, reps: 5 },
      [pushUp.id]: { reps: 12 },
      [plank.id]: { durationSeconds: 60 },
      [warmedUp.id]: { weightKg: 20, reps: 10, setType: "warmup" },
    };
    for (const we of await listWorkoutExercises(db, w.id)) {
      const patch = patches[we.exerciseId];
      if (!patch) continue;
      const [s] = await listSets(db, we.id);
      await updateSet(db, s!.id, patch);
      await toggleSetComplete(db, s!, undefined);
    }
    await finishWorkout(db, w.id);

    const facts = await workoutFacts(db, U);
    expect(facts[0]!.exerciseIds).toEqual([squat.id, pushUp.id, plank.id]);
    expect(computeAchievements(facts, 3).find((a) => a.id === "variety-10")!.value).toBe(3);
  });
});
