import "fake-indexeddb/auto";
import { beforeEach, describe, expect, it } from "vitest";
import { z } from "zod";
import { LiftlogDB } from "./db";
import { bool, boolWord, json, localSetting, number } from "./local-setting";

let db: LiftlogDB;
beforeEach(async () => {
  db = new LiftlogDB(`test-${crypto.randomUUID()}`);
  await db.open();
});
const stored = async (key: string) => (await db.meta.get(key))?.value;

describe("codecs read what is already on devices", () => {
  it.each([
    ["bool on", bool, "1", true],
    ["bool off", bool, "0", false],
    ["boolWord on", boolWord, "true", true],
    ["boolWord off", boolWord, "false", false],
    ["number", number(), "120", 120],
    ["zero", number(), "0", 0],
    ["decimal", number(), "7.5", 7.5],
  ] as const)("%s", (_name, codec, raw, value) => {
    expect(codec.decode(raw)).toBe(value);
    expect((codec.encode as (v: unknown) => string)(value)).toBe(raw);
  });

  it("rejects text that isn't a valid value", () => {
    expect(bool.decode("yes")).toBeUndefined();
    expect(number().decode("")).toBeUndefined();
    expect(number().decode("NaN")).toBeUndefined();
    expect(number(1).decode("0")).toBeUndefined();
    const point = json(z.object({ x: z.number() }));
    expect(point.decode('{"x":1}')).toEqual({ x: 1 });
    expect(point.decode('{"x":"1"}')).toBeUndefined();
    expect(point.decode("{not json")).toBeUndefined();
  });
});

describe("localSetting", () => {
  it("gives the default until set, and again after clear", async () => {
    const rewards = localSetting("settings.rewards", true, bool);
    expect(await rewards.get(db)).toBe(true);
    await rewards.set(false, db);
    expect(await stored("settings.rewards")).toBe("0");
    expect(await rewards.get(db)).toBe(false);
    await rewards.clear(db);
    expect(await stored("settings.rewards")).toBeUndefined();
    expect(await rewards.get(db)).toBe(true);
  });

  it("falls back to the default when the stored value is broken", async () => {
    await db.meta.put({ key: "settings.weeklyGoal", value: "oops" });
    expect(await localSetting("settings.weeklyGoal", 3, number(1)).get(db)).toBe(3);
  });

  it("null as default means not set, and 0 is a value", async () => {
    const rest = localSetting("rest.exercise.squat", null, number());
    expect(await rest.get(db)).toBeNull();
    await rest.set(0, db);
    expect(await rest.get(db)).toBe(0);
  });
});
