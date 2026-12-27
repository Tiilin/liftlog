import { describe, expect, it } from "vitest";
import { createPace } from "./pace";

/**
 * A phone that shows a picture at most every `beat` ms and needs `cost(dots)` ms to draw one. Like a screen, it only changes pictures on the beat.
 * Returns how many pictures a second were drawn during the last two seconds.
 */
function run(pace: ReturnType<typeof createPace>, seconds: number, { beat = 1000 / 60, cost = () => 2 }: { beat?: number; cost?: (dots: number) => number } = {}) {
  let now = 0, passed = beat, waited = 0;
  const drawn: number[] = [];
  while (now < seconds * 1000) {
    const turn = pace.next(passed);
    if (turn === "draw") drawn.push(now);
    if (turn === "wait") waited += passed;
    passed = turn === "draw" ? Math.max(1, Math.ceil(cost(pace.dots()) / beat - 0.01)) * beat : beat;
    now += passed;
  }
  return { rate: Math.round(drawn.filter((t) => t > now - 2000).length / 2), waited };
}

describe("how often an animation is drawn", () => {
  it("draws every picture in full sharpness on a phone that keeps up", () => {
    const pace = createPace();
    expect(run(pace, 20)).toEqual({ rate: 60, waited: 0 });
    expect(pace.dots()).toBe(3);
  });

  it("stays at 30 a second in full sharpness when the phone shows no more than that", () => {
    const pace = createPace(), { rate, waited } = run(pace, 60, { beat: 1000 / 30 });
    expect(rate).toBe(30);
    expect(pace.dots()).toBe(3);
    // It stands still once, for a moment, to find out.
    expect(waited).toBeLessThan(200);
  });

  it("goes back to 60 when that limit is lifted, and then notices a slow drawing again", () => {
    const pace = createPace();
    run(pace, 5, { beat: 1000 / 30 });
    expect(run(pace, 5).rate).toBe(60);
    run(pace, 2, { cost: () => 30 });
    expect(pace.dots()).toBe(2);
  });

  it("draws fewer dots when that is enough to keep up", () => {
    const pace = createPace(), { rate } = run(pace, 5, { cost: (dots) => (dots === 3 ? 25 : 12) });
    expect(pace.dots()).toBe(2);
    expect(rate).toBe(60);
  });

  it("draws every other picture when fewer dots are not enough", () => {
    const pace = createPace(), { rate } = run(pace, 7, { cost: () => 30 });
    expect(pace.dots()).toBe(2);
    expect(rate).toBeLessThan(25);
  });

  it("gets its sharpness back after a stall", () => {
    const pace = createPace();
    run(pace, 1.5, { cost: () => 30 });
    expect(pace.dots()).toBe(2);
    expect(run(pace, 30).rate).toBe(60);
    expect(pace.dots()).toBe(3);
  });

  it("tries the better picture less and less often on a phone that can't keep up with it", () => {
    const pace = createPace(), tries = [];
    let sharp = true;
    for (let i = 0; i < 300; i++) {
      run(pace, 1, { cost: (dots) => (dots === 3 ? 25 : 12) });
      if (pace.dots() === 3 && !sharp) tries.push(i);
      sharp = pace.dots() === 3;
    }
    expect(tries.length).toBeGreaterThan(1);
    expect(tries.length).toBeLessThan(7);
  });

  it("does not count a break in another app as slow", () => {
    const pace = createPace();
    for (let i = 0; i < 100; i++) expect(pace.next(5000)).toBe("draw");
    expect(pace.dots()).toBe(3);
  });
});
