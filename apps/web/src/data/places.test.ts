import "fake-indexeddb/auto";
import { beforeEach, describe, expect, it } from "vitest";
import { LiftlogDB } from "./db";
import { barPlace, deletePlace, listPlaces, NO_EQUIPMENT, placeOfRoutine, savePlace, type Place } from "./places";
import { dayDraft } from "./programs";
import { copyDraft } from "./routine-shares";
import { getRoutineFull, saveRoutine, toDraft } from "./routines";

const ME = "me";
const FRIEND = "friend";
const home: Place = { ...NO_EQUIPMENT, id: "00000000-0000-4000-8000-000000000001", name: "Home", gear: ["dumbbells"], dumbbells: [8, 12] };
const gym: Place = { ...home, id: "00000000-0000-4000-8000-000000000002", name: "Gym", kind: "gym", gear: ["barbell"], platesKg: [20] };
const at = (n: number) => new Date(Date.UTC(2026, 11, 27, 10, n));

let db: LiftlogDB;
beforeEach(() => {
  db = new LiftlogDB(`places-${crypto.randomUUID()}`);
});

describe("places", () => {
  it("are kept in the order they were added, and wait to be synced after each change", async () => {
    await savePlace(db, ME, home, at(0));
    await savePlace(db, ME, gym, at(1));
    await db.places.update(home.id, { _dirty: 0 } as object);
    const [stored] = await listPlaces(db, ME);
    // As the editor does: the stored row, flag included, with a change.
    await savePlace(db, ME, { ...stored!, name: "Garage" }, at(2));
    expect((await listPlaces(db, ME)).map((p) => p.name)).toEqual(["Garage", "Gym"]);
    expect(await db.places.get(home.id)).toMatchObject({ createdAt: at(0).toISOString(), updatedAt: at(2).toISOString(), _dirty: 1 });
    await deletePlace(db, home.id, at(3));
    expect((await listPlaces(db, ME)).map((p) => p.name)).toEqual(["Gym"]);
    expect(await listPlaces(db, FRIEND)).toEqual([]);
  });

  it("stay with a routine through an edit, until the place is deleted", async () => {
    await savePlace(db, ME, home);
    const id = await saveRoutine(db, ME, dayDraft("Full body A", home, []));
    await saveRoutine(db, ME, { ...toDraft((await getRoutineFull(db, id))!), name: "Mondays" });
    expect((await placeOfRoutine(db, ME, id))?.name).toBe("Home");
    await deletePlace(db, home.id);
    expect(await placeOfRoutine(db, ME, id)).toBeNull();
    expect((await getRoutineFull(db, await saveRoutine(db, ME, dayDraft("Anywhere", NO_EQUIPMENT, []))))!.routine.placeId).toBeNull();
  });

  it("don't follow along when a routine is shared or copied", async () => {
    await savePlace(db, FRIEND, home);
    const id = await saveRoutine(db, FRIEND, dayDraft("Push", home, []));
    expect(await placeOfRoutine(db, ME, id)).toBeNull();
    const copy = await saveRoutine(db, ME, copyDraft((await getRoutineFull(db, id))!));
    expect((await getRoutineFull(db, copy))!.routine.placeId).toBeNull();
  });

  it("give the plate calculator the first bar there is", async () => {
    await savePlace(db, ME, home, at(0));
    expect(await barPlace(db, ME)).toBeNull();
    await savePlace(db, ME, gym, at(1));
    expect((await barPlace(db, ME))?.name).toBe("Gym");
  });
});
