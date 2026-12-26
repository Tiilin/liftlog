import "fake-indexeddb/auto";
import { effectiveTracking, SYNC_TABLES, type Exercise } from "@liftlog/shared";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { makeExercise } from "../test-fixtures";
import { LiftlogDB } from "./db";
import { deleteOwnExercise, inLibrary, saveOwnExercise, type OwnExerciseDraft } from "./own-exercises";
import { pendingCount, pull, push } from "./sync";
import { syncExercises } from "./sync-exercises";
import { setTracking, trackingOverrides } from "./tracking";
import { addExercises, startWorkout } from "./workouts";

const U = "u1";
const draft: OwnExerciseDraft = { name: " Belt squat ", trackingType: "weight_reps", primaryMuscles: ["quadriceps"], secondaryMuscles: [], equipment: "machine", notes: "Belt low\n\n Heels down " };
const at = (s: number) => new Date(Date.UTC(2026, 11, 26, 12, 0, s));

let db: LiftlogDB;
beforeEach(async () => {
  db = new LiftlogDB(`test-${crypto.randomUUID()}`);
  await db.open();
});

const pushed = (init?: RequestInit) => JSON.parse(String(init!.body)) as { ownExercises?: Exercise[]; changes: Record<string, unknown[]> };
const server = (tables: readonly string[] = [...SYNC_TABLES, "ownExercises"]) =>
  vi.fn(async (_url: string, _init?: RequestInit) => Response.json({ applied: 0, skipped: 0, tables }));

describe("own exercises", () => {
  it("creates, changes and deletes one, and keeps a deleted row for its name", async () => {
    const id = await saveOwnExercise(db, U, null, draft, at(0));
    const e = (await db.exercises.get(id))!;
    expect(e).toMatchObject({ name: "Belt squat", instructions: ["Belt low", "Heels down"], category: "strength", isCustom: true, ownerId: U });
    expect([inLibrary(e, U), inLibrary(e, "u2")]).toEqual([true, false]);

    expect(await saveOwnExercise(db, U, id, { ...draft, name: "Sled", trackingType: "distance_duration" }, at(1))).toBe(id);
    expect(await db.exercises.get(id)).toMatchObject({ name: "Sled", category: "cardio" });

    await deleteOwnExercise(db, id, at(2));
    const gone = (await db.exercises.get(id))!;
    expect(gone.name).toBe("Sled");
    expect(inLibrary(gone, U)).toBe(false);
  });

  it("how it is logged in the editor replaces an earlier Log as", async () => {
    const id = await saveOwnExercise(db, U, null, draft, at(0));
    await setTracking(db, U, id, "duration", at(1));
    await saveOwnExercise(db, U, id, { ...draft, trackingType: "reps_only" }, at(2));
    expect(effectiveTracking(await db.exercises.get(id), await trackingOverrides(db, U))).toBe("reps_only");
  });

  it("is pushed once, with the workout that uses it", async () => {
    const id = await saveOwnExercise(db, U, null, draft, at(0));
    await addExercises(db, await startWorkout(db, U), [id]);
    const waiting = await pendingCount(db, U);
    const fetchFn = server();
    expect(await push(db, U, fetchFn)).toBe(waiting);
    const body = pushed(fetchFn.mock.calls[0]![1]);
    expect(body.ownExercises).toMatchObject([{ id, name: "Belt squat" }]);
    expect(body.ownExercises![0]).not.toHaveProperty("_dirty");
    expect(body.changes.workoutExercises).toHaveLength(1);
    expect(await pendingCount(db, U)).toBe(0);
  });

  it("is pushed on its own too, and again later when the API doesn't know it yet", async () => {
    await saveOwnExercise(db, U, null, draft, at(0));
    const old = server(SYNC_TABLES);
    await push(db, U, old);
    expect(old).toHaveBeenCalledTimes(1);
    expect(await pendingCount(db, U)).toBe(1);
    await push(db, U, server());
    expect(await pendingCount(db, U)).toBe(0);
  });

  it("an edit made while the push was on its way is sent next time", async () => {
    const id = await saveOwnExercise(db, U, null, draft, at(0));
    await push(db, U, async () => {
      await saveOwnExercise(db, U, id, { ...draft, name: "Renamed" }, at(1));
      return Response.json({ applied: 1, skipped: 0, tables: ["ownExercises"] });
    });
    expect(await pendingCount(db, U)).toBe(1);
  });

  it("arrives from another phone, but never over a newer edit made here", async () => {
    const mine = await saveOwnExercise(db, U, null, draft, at(5));
    const stale = { ...makeExercise({ name: "Stale" }), id: mine, isCustom: true, ownerId: U, updatedAt: at(1).toISOString() };
    const other = { ...makeExercise({ name: "From the other phone" }), isCustom: true, ownerId: U };
    const changes = Object.fromEntries(SYNC_TABLES.map((t) => [t, []]));
    await pull(db, async () => Response.json({ changes, cursor: at(6).toISOString(), more: false, ownExercises: [stale, other] }), U);
    expect((await db.exercises.get(mine))?.name).toBe("Belt squat");
    expect((await db.exercises.get(other.id))?.name).toBe("From the other phone");

    await syncExercises(db, async () => Response.json({ exercises: [stale], version: at(6).toISOString() }));
    expect((await db.exercises.get(mine))?.name).toBe("Belt squat");
    expect(await pendingCount(db, U)).toBe(1);
  });
});
