import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CALISTHENICS_EXERCISES } from "../../../../packages/db/src/calisthenics";
import { bend, FORE, GRIP, hipOf, len, SHIN, shoulderOf, sub, THIGH, UPPER, type V } from "./body";
import { animationFor, frame, hardest, loop, type Move, MOVES } from "./moves";
import { boundsOf, render } from "./picture";

const find = (name: string) => MOVES.find((m) => m.slug === `Calisthenics_${name}`)!;
/** Moments a step apart over one loop, the last one back at the start. */
const moments = (m: Move, step: number) => Array.from({ length: Math.round(loop(m) / step) + 1 }, (_, i) => (i * step) % loop(m));

describe("exercise animations", () => {
  it.each(["Skin_the_Cat", "Ring_Push_Up"])("%s hangs each ring straight below its strap, at the hand", (name) => {
    const m = find(name), { arms } = frame(m, hardest(m)).pose;
    expect(m.scene!.rods.length).toBeGreaterThan(0);
    for (const { a, b } of m.scene!.rods) {
      expect(a[2]).toBeCloseTo(b[2]);
      expect(Math.abs(a[2] - arms[0].hand[2])).toBeLessThan(1);
    }
  });

  it("cover every calisthenics exercise we added, once", () => {
    expect(MOVES.map((m) => m.slug).sort()).toEqual(CALISTHENICS_EXERCISES.map((e) => e.slug).sort());
  });

  it("only stand in for missing pictures", () => {
    const slug = "Calisthenics_Front_Lever";
    expect(animationFor({ slug, imagePaths: [] })).toBe(find("Front_Lever"));
    expect(animationFor({ slug, imagePaths: ["a.jpg"] })).toBeUndefined();
    expect(animationFor({ slug: "Front_Lever", imagePaths: [] })).toBeUndefined();
    expect(animationFor(undefined)).toBeUndefined();
  });

  it.each(MOVES)("$slug never jumps, also where it changes side or starts over", (m) => {
    let before: V[] | undefined;
    for (const t of moments(m, 20)) {
      const { pose: p } = frame(m, t);
      const now = [p.hips, p.shoulders, ...p.arms.map((a) => a.hand), ...p.legs.map((l) => l.ankle)];
      if (before) now.forEach((q, i) => expect(len(sub(q, before![i]!))).toBeLessThan(13));
      before = now;
    }
  });

  it.each(MOVES)("$slug reaches with its hands and feet", (m) => {
    for (const t of moments(m, 100)) {
      const { pose: p } = frame(m, t);
      for (const i of [0, 1] as const) {
        const arm = p.arms[i];
        // An open hand only points somewhere.
        if (arm.kind !== "open") expect(bend(shoulderOf(p, i), arm.hand, UPPER, arm.kind === "grip" ? FORE + GRIP : FORE, arm.elbow).miss).toBeLessThan(4);
        expect(bend(hipOf(p, i), p.legs[i].ankle, THIGH, SHIN, p.legs[i].knee).miss).toBeLessThan(4);
      }
    }
  });

  it("does every other rep to the other side", () => {
    const m = find("Archer_Pull_Up"), one = loop(m) / 2;
    const [a, b] = [frame(m, hardest(m)), frame(m, hardest(m) + one)];
    expect(a.pose.shoulders[0]).toBeGreaterThan(20);
    expect(b.pose.shoulders[0]).toBeCloseTo(-a.pose.shoulders[0]);
    expect(b.effort).toEqual([a.effort[1], a.effort[0]]);
  });

  it("works hardest in the hardest position", () => {
    for (const m of MOVES) {
      const most = (t: number) => Math.max(...frame(m, t).effort);
      expect(most(hardest(m))).toBeCloseTo(1);
      if (m.rest !== 1) expect(most(0)).toBeLessThan(0.7);
    }
  });

  it("keeps the legs of the straddle planche at full length in the picture", () => {
    const { pose: p } = frame(find("Planche_Straddle"), hardest(find("Planche_Straddle")));
    for (const i of [0, 1] as const) {
      const [, y, z] = sub(p.legs[i].ankle, hipOf(p, i));
      expect(Math.hypot(y, z)).toBeGreaterThan(88);
    }
  });
});

describe("the picture", () => {
  let numbers: number[];
  beforeEach(() => {
    numbers = [];
    const note = (...args: unknown[]) => { for (const a of args.flat()) if (typeof a === "number") numbers.push(a); };
    // jsdom can't draw; this pen only writes down the numbers it is given.
    const pen = () => {
      const canvas = { width: 300, height: 200 };
      return new Proxy({ canvas } as Record<string, unknown>, {
        get: (own, key: string) => own[key] ?? ((...args: unknown[]) => { note(...args); return key === "createRadialGradient" ? { addColorStop: () => undefined } : undefined; }),
      });
    };
    const context = vi.fn(function (this: HTMLCanvasElement) { return pen(); });
    vi.stubGlobal("Path2D", class { moveTo = note; lineTo = note; bezierCurveTo = note; rect = note; closePath() {} addPath() {} });
    vi.stubGlobal("getComputedStyle", () => ({ getPropertyValue: () => "#000" }));
    vi.stubGlobal("document", { documentElement: { classList: { contains: () => false } }, createElement: () => ({ getContext: context }) });
  });
  afterEach(() => vi.unstubAllGlobals());

  it.each(MOVES)("$slug draws with real numbers only", (m) => {
    const e = CALISTHENICS_EXERCISES.find((x) => x.slug === m.slug)!, box = boundsOf(m);
    expect(Math.min(box.w, box.h)).toBeGreaterThan(30);
    for (const t of moments(m, 900)) {
      const ctx = document.createElement("canvas").getContext("2d");
      const phase = render({ width: 300, height: 200, getContext: () => ctx } as unknown as HTMLCanvasElement, m, t, box, e);
      expect(m.phases.map(([name]) => name)).toContain(phase);
    }
    expect(numbers.length).toBeGreaterThan(1000);
    expect(numbers.filter((n) => !Number.isFinite(n))).toEqual([]);
  });
});
