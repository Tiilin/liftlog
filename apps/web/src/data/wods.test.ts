import "fake-indexeddb/auto";
import { dayStreak, formatWodResult, wodFormatLine, wodSchema, type Wod, type WodResult } from "@liftlog/shared";
import { beforeEach, describe, expect, it } from "vitest";
import { dailyWod } from "./daily-wod";
import { LiftlogDB } from "./db";
import { finishHeadline, finishPageFacts } from "./finish-page";
import { workoutFacts } from "./profile-stats";
import { wodAt } from "./wod-levels";
import { bestAttempt, deleteOwnWod, improvement, KNOWN_WODS, movesLine, ownWods, saveOwnWod, saveWodResult, startWod, wodAttempts, wodRun } from "./wods";
import { getActiveWorkout } from "./workouts";

const ME = "me";
const known = (id: string) => KNOWN_WODS.find((w) => w.id === id)!;
const result = (r: Partial<WodResult>): WodResult => ({ seconds: 0, rounds: 0, reps: 0, parts: null, splits: [], ...r });

let db: LiftlogDB;
beforeEach(() => {
  db = new LiftlogDB(`wods-${crypto.randomUUID()}`);
});

async function done(w: Wod, at: string, r: Partial<WodResult>, day: string | null = null) {
  await startWod(db, ME, w, day, Date.parse(at));
  const workout = (await getActiveWorkout(db, ME))!;
  await saveWodResult(db, workout, workout.wod!, result(r), null);
  return (await db.workouts.get(workout.id))!;
}

describe("WODs in words", () => {
  it("reads like on a whiteboard", () => {
    expect(["cindy", "fran", "helen", "chelsea", "grace"].map((id) => wodFormatLine(known(id)))).toEqual(["20 min AMRAP", "21-15-9 for time", "3 rounds for time", "30 min EMOM", "For time"]);
    expect(movesLine(known("cindy"))).toBe("5 pull-ups, 10 push-ups, 15 air squats");
    expect(formatWodResult(known("cindy"), result({ rounds: 1, reps: 8 }))).toBe("1\u00a0round + 8\u00a0reps");
    expect(formatWodResult(known("fran"), result({ seconds: 272 }))).toBe("4:32");
    expect(formatWodResult(known("fran"), result({ seconds: 272, parts: 4 }))).toBe("4 of 6 parts");
    expect(formatWodResult(known("chelsea"), result({ rounds: 28 }))).toBe("28 of 30 min");
  });

  it("every WOD of the app passes the schema it is synced with", () => {
    for (const w of [...KNOWN_WODS, ...Array.from({ length: 400 }, (_, i) => dailyWod(new Date(Date.UTC(2026, 11, 27 + i)).toISOString().slice(0, 10)))]) expect(wodSchema.parse(w)).toEqual(w);
  });

  it("says how much better it went", () => {
    expect(improvement(known("cindy"), result({ rounds: 15, reps: 2 }), result({ rounds: 13, reps: 29 }))).toBe("+1\u00a0round and 3\u00a0reps");
    expect(improvement(known("fran"), result({ seconds: 250 }), result({ seconds: 272 }))).toBe("22 s faster");
    expect(improvement(known("fran"), result({ seconds: 900 }), result({ seconds: 300, parts: 5 }))).toBe("All the way through this time");
    expect(improvement(known("fran"), result({ seconds: 272 }), result({ seconds: 272 }))).toBeNull();
  });
});

describe("doing a WOD", () => {
  it("is one workout with a result, waiting to be synced, and a clock of its own", async () => {
    const w = await done(known("grace"), "2026-12-20T10:00:00.000Z", { seconds: 240 });
    expect(w).toMatchObject({ userId: ME, finishedAt: "2026-12-20T10:04:00.000Z", wod: { id: "grace", day: null, result: { seconds: 240 } }, _dirty: 1 });
    expect(await getActiveWorkout(db, ME)).toBeNull();
    expect((await wodRun.get(db))?.workoutId).toBe(w.id);
  });

  it("doesn't start while another workout is in progress", async () => {
    await startWod(db, ME, known("grace"), null);
    await startWod(db, ME, known("fran"), null);
    expect((await db.workouts.toArray()).map((w) => w.wod?.id)).toEqual(["grace"]);
  });

  it("compares with the same version only", async () => {
    await done(known("grace"), "2026-12-20T10:00:00.000Z", { seconds: 300 });
    await done(wodAt(known("grace"), "beginner"), "2026-12-21T10:00:00.000Z", { seconds: 100 });
    await done(known("grace"), "2026-12-22T10:00:00.000Z", { seconds: 280 });
    const attempts = await wodAttempts(db, ME, "grace");
    expect(attempts.map((a) => a.result.seconds)).toEqual([280, 100, 300]);
    expect(bestAttempt(known("grace"), attempts)?.result.seconds).toBe(280);
    expect(await wodAttempts(db, "someone else")).toEqual([]);
  });

  it("counts as a workout with its name and result, without sets, and the finish page tells how it went", async () => {
    await done(known("grace"), "2026-12-21T10:00:00.000Z", { seconds: 300 }, "2026-12-21");
    const w = await done(known("grace"), "2026-12-22T10:00:00.000Z", { seconds: 280 }, "2026-12-22");
    const [facts] = await workoutFacts(db, ME);
    expect(facts).toMatchObject({ volumeKg: 0, exerciseIds: [], activity: { label: "Grace", distance: "4:40" } });
    const page = (await finishPageFacts(db, w.id, { beat: [], prs: [] }, 5))!;
    expect(page.wod).toMatchObject({ name: "Grace", best: true, compare: "20 s faster than your best", stats: [["Result", "4:40"], ["Best before", "5:00"], ["Streak", "2 WODs"]] });
    expect(finishHeadline(page)).toBe("New best");
  });
});

describe("own WODs", () => {
  const mine: Wod = { ...known("cindy"), id: "00000000-0000-4000-8000-000000000001", name: "Tuesday" };
  const at = (n: number) => new Date(Date.UTC(2026, 11, 27, 10, n));

  it("are synced rows, last changed first", async () => {
    await saveOwnWod(db, ME, mine, at(0));
    await saveOwnWod(db, ME, { ...mine, id: "00000000-0000-4000-8000-000000000002", name: "Friday" }, at(1));
    await db.wods.update(mine.id, { _dirty: 0 } as object);
    await saveOwnWod(db, ME, { ...mine, name: "Wednesday" }, at(2));
    expect((await ownWods(db, ME)).map((w) => w.name)).toEqual(["Wednesday", "Friday"]);
    expect(await db.wods.get(mine.id)).toMatchObject({ createdAt: at(0).toISOString(), updatedAt: at(2).toISOString(), _dirty: 1 });
    expect(await ownWods(db, "friend")).toEqual([]);
  });

  it("one of the app's kept on two phones shows once, and goes away as one", async () => {
    const daily = dailyWod("2026-12-28");
    await saveOwnWod(db, ME, daily, at(0));
    const [row] = await db.wods.toArray();
    await db.wods.add({ ...row!, id: crypto.randomUUID() });
    expect((await ownWods(db, ME)).map((w) => w.id)).toEqual([daily.id]);
    await deleteOwnWod(db, ME, daily.id, at(1));
    expect(await ownWods(db, ME)).toEqual([]);
  });
});

it("the streak goes on after a rest day", () => {
  expect(dayStreak(["2026-12-24", "2026-12-26", "2026-12-27"], "2026-12-27")).toBe(3);
});
