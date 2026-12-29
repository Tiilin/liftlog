import "fake-indexeddb/auto";
import { trainingProfileRowSchema, type TrainingProfile } from "@liftlog/shared";
import { beforeEach, describe, expect, it } from "vitest";
import { LiftlogDB } from "./db";
import { activitiesOf, chipsFor, clearTrainingProfile, getTrainingProfile, mainActivity, saveTrainingProfile } from "./training-profile";
import { wodLevel } from "./wod-levels";

const ME = "me";
const PROFILE: TrainingProfile = { sports: ["skiing", "crossfit"], focus: null, aim: "faster", yogaAim: null, levels: { skiing: "beginner", crossfit: "advanced" }, season: null, days: 4, routines: {} };
const on = (day: number) => new Date(Date.UTC(2026, 11, day));

let db: LiftlogDB;
beforeEach(() => {
  db = new LiftlogDB(`training-${crypto.randomUUID()}`);
});

describe("the training profile", () => {
  it("is one row that waits to be synced, also after a change", async () => {
    expect(await getTrainingProfile(db, ME)).toBeNull();
    await saveTrainingProfile(db, ME, PROFILE, on(1));
    await saveTrainingProfile(db, ME, { ...PROFILE, days: 5 }, on(2));
    const rows = await db.trainingProfiles.toArray();
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ createdAt: on(1).toISOString(), updatedAt: on(2).toISOString(), _dirty: 1 });
    expect(trainingProfileRowSchema.parse(rows[0]).profile.days).toBe(5);
    expect(await getTrainingProfile(db, "someone else")).toBeNull();
  });

  it("follows the phone that answered last, also when that one removed it", async () => {
    await saveTrainingProfile(db, ME, PROFILE, on(1));
    const [mine] = await db.trainingProfiles.toArray();
    await db.trainingProfiles.add({ ...mine!, id: crypto.randomUUID(), profile: { ...PROFILE, days: 6 }, updatedAt: on(3).toISOString() });
    expect((await getTrainingProfile(db, ME))?.days).toBe(6);
    await clearTrainingProfile(db, ME, on(4));
    expect(await getTrainingProfile(db, ME)).toBeNull();
    // Answering again after removing it.
    await saveTrainingProfile(db, ME, PROFILE, on(5));
    expect(await getTrainingProfile(db, ME)).toEqual(PROFILE);
  });

  it("starts the WODs at the level that was answered", async () => {
    await saveTrainingProfile(db, ME, PROFILE);
    expect(await wodLevel.get(db)).toBe("rx");
  });

  it("puts what you train first", () => {
    expect(chipsFor(PROFILE)).toEqual(["cardio", "crossfit"]);
    expect(mainActivity(PROFILE, 0)?.slug).toBe("Cross_Country_Skiing");
    expect(mainActivity(PROFILE, 7)?.slug).toBe("Roller_Skiing");
    expect(mainActivity({ ...PROFILE, sports: ["yoga"] }, 7)).toBeNull();
    expect(activitiesOf("skiing").map((a) => a.slug)).toEqual(["Cross_Country_Skiing", "Roller_Skiing", "SkiErg"]);
  });
});
