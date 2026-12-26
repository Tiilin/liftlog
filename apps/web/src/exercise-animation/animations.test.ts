import { describe, expect, it } from "vitest";
import { type Animation, ANIMATIONS, bodyAt, duration, moment } from "./animations";
import { centreOfMass, joints, LENGTH as L, type Point, toes } from "./poses";

const find = (name: string) => ANIMATIONS.find((a) => a.slug === `Calisthenics_${name}`)!;
const frames = (a: Animation, every = 40) => Array.from({ length: Math.ceil(duration(a) / every) }, (_, i) => a.pose(bodyAt(a, i * every)));
/** The hardest position, standing still. */
const hardest = (a: Animation) => a.pose({ k: 1, head: 1, legs: 1, farLegs: 1, feet: 1, breath: 0, sway: 0, sway2: 0, swing: 0, into: 0 });
const apart = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);

describe("movements seen from the side", () => {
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

  it.each(ANIMATIONS.filter((a) => ["floor", "wall", "wall-behind", "low-rings", "step"].includes(a.prop) || a.slug.includes("Split_Squat")))("$slug keeps the feet above the floor", (a) => {
    for (const pose of frames(a)) {
      const j = joints(pose);
      for (const leg of [j.near, j.far]) expect(leg.ankle.y + j.move.y).toBeLessThan(0);
    }
  });

  it("hangs with the body's weight under the bar", () => {
    for (const name of ["Front_Lever", "Front_Lever_Tuck", "Back_Lever", "L_Sit", "Toes_to_Bar", "Support_Hold", "Skin_the_Cat"]) expect(centreOfMass(hardest(find(name))).x).toBeCloseTo(0, 1);
  });

  it("stands on a planted foot in the pistol squat", () => {
    for (const pose of frames(find("Pistol_Squat"))) {
      const j = joints(pose);
      expect(add(j.near.ankle, j.move)).toEqual({ x: expect.closeTo(0), y: expect.closeTo(-L.sole) });
      expect(j.near.foot).toBeCloseTo(0);
    }
  });

  it.each(["Planche_Lean", "Pike_Push_Up", "Pseudo_Planche_Push_Up", "Ring_Push_Up"])("%s keeps the hands and toes where they are", (name) => {
    const a = find(name);
    const spots = frames(a).map((pose) => {
      const j = joints(pose);
      const tip = add(add(j.near.ankle, j.move), toes(j.near.foot));
      return { hand: add(j.hand, j.move), tip };
    });
    for (const { hand, tip } of spots) {
      expect(apart(hand, spots[0]!.hand)).toBeLessThan(0.3);
      expect(apart(tip, spots[0]!.tip)).toBeLessThan(0.3);
      expect(tip.y).toBeCloseTo(0);
    }
  });

  it("keeps hold of the back foot in the shrimp squat, down to the knee on the floor", () => {
    const a = find("Shrimp_Squat");
    for (const pose of frames(a)) expect(apart(joints(pose).hand, joints(pose).far.ankle)).toBeLessThan(3.5);
    const j = joints(hardest(a));
    expect(j.far.knee.y + j.move.y).toBeGreaterThan(-9);
  });

  it("steps up on the box and lowers without it in the negative pull-up", () => {
    const a = find("Negative_Pull_Up");
    const feet = (ms: number) => { const j = joints(a.pose(bodyAt(a, ms))); return [j.near, j.far].map((l) => l.ankle.y + j.move.y + L.sole); };
    expect(Math.max(...feet(700))).toBeCloseTo(a.seat!.y);
    for (const y of feet(2800)) expect(y).toBeLessThan(a.seat!.y);
  });

  it("goes from the start to the hardest position and back", () => {
    const a = find("Pistol_Squat");
    expect(moment(a, 0)).toEqual({ phase: "Sit down", k: 0 });
    expect(moment(a, 2100)).toEqual({ phase: "Bottom", k: 1 });
    expect(moment(a, duration(a) - 10)).toEqual({ phase: "Top", k: 0 });
  });
});

function add(a: Point, b: Point): Point {
  return { x: a.x + b.x, y: a.y + b.y };
}
