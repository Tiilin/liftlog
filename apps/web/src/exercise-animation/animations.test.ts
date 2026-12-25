import { describe, expect, it } from "vitest";
import { CALISTHENICS_EXERCISES } from "../../../../packages/db/src/calisthenics";
import { type Animation, animationFor, ANIMATIONS, bodyAt, duration, hardest, moment } from "./animations";
import { LENGTH as L } from "./figure";
import { centreOfMass, joints, type Point } from "./poses";
import { draw } from "./skin";

const find = (name: string) => ANIMATIONS.find((a) => a.slug === `Calisthenics_${name}`)!;
const frames = (a: Animation, every = 40) => Array.from({ length: Math.ceil(duration(a) / every) }, (_, i) => a.pose(bodyAt(a, i * every)));
const apart = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);

describe("exercise animations", () => {
  it("belong to library exercises", () => {
    const slugs = new Set(CALISTHENICS_EXERCISES.map((e) => e.slug));
    expect(ANIMATIONS.filter((a) => !slugs.has(a.slug))).toEqual([]);
    expect(new Set(ANIMATIONS.map((a) => a.slug)).size).toBe(ANIMATIONS.length);
  });

  it("only stand in for missing pictures", () => {
    const slug = "Calisthenics_Front_Lever";
    expect(animationFor({ slug, imagePaths: [] })).toBe(find("Front_Lever"));
    expect(animationFor({ slug, imagePaths: ["a.jpg"] })).toBeUndefined();
    expect(animationFor({ slug: "Front_Lever", imagePaths: [] })).toBeUndefined();
    expect(animationFor(undefined)).toBeUndefined();
  });

  it.each(ANIMATIONS)("$slug keeps its bones and never jumps, also where the loop starts over", (a) => {
    let before: ReturnType<typeof joints> | undefined;
    const all = frames(a, 16);
    for (const pose of [...all, all[0]!]) {
      const j = joints(pose);
      for (const leg of [j.near, j.far]) {
        expect(apart(j.hip, leg.knee)).toBeCloseTo(L.thigh);
        expect(apart(leg.knee, leg.ankle)).toBeCloseTo(L.shin);
      }
      expect(apart(j.elbow, j.shoulder)).toBeLessThan(L.upper + 0.01);
      if (before) expect(apart(add(before.near.ankle, before.move), add(j.near.ankle, j.move))).toBeLessThan(13);
      before = j;
    }
  });

  it.each(ANIMATIONS.filter((a) => a.prop === "floor" || a.prop === "wall"))("$slug keeps the feet above the floor", (a) => {
    for (const pose of frames(a)) {
      const j = joints(pose);
      for (const leg of [j.near, j.far]) expect(leg.ankle.y + j.move.y).toBeLessThan(0);
    }
  });

  it("hangs with the body's weight under the bar", () => {
    for (const name of ["Front_Lever", "Front_Lever_Tuck", "Back_Lever", "L_Sit", "Toes_to_Bar"]) expect(centreOfMass(hardest(find(name))).x).toBeCloseTo(0, 1);
  });

  it("stands on a planted foot in the pistol squat", () => {
    for (const pose of frames(find("Pistol_Squat"))) {
      const j = joints(pose);
      expect(add(j.near.ankle, j.move)).toEqual({ x: expect.closeTo(0), y: expect.closeTo(-L.sole) });
      expect(j.near.foot).toBeCloseTo(0);
    }
  });

  it("goes from the start to the hardest position and back", () => {
    const a = find("Pistol_Squat");
    expect(moment(a, 0)).toEqual({ phase: "Sit down", k: 0 });
    expect(moment(a, 2100)).toEqual({ phase: "Bottom", k: 1 });
    expect(moment(a, duration(a) - 10)).toEqual({ phase: "Top", k: 0 });
  });

  it("draws the same list of shapes for every pose", () => {
    for (const a of ANIMATIONS) {
      const looks = frames(a, 500).map((p) => draw(p).shapes.map((s) => s.look).join());
      expect(new Set(looks).size).toBe(1);
      for (const s of draw(hardest(a)).shapes) expect(s.d + (s.at ?? "")).not.toMatch(/NaN|Infinity/);
    }
  });
});

function add(a: Point, b: Point): Point {
  return { x: a.x + b.x, y: a.y + b.y };
}
