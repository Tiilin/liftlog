import { describe, expect, it } from "vitest";
import { circuitPhases, circuitSeconds, type Circuit } from "../src/session";

const move = (n: number) => ({ exerciseId: `00000000-0000-4000-8000-00000000000${n}`, name: `Move ${n}`, amount: null, unit: "reps" as const, kg: null });
const circuit = (over: Partial<Circuit> = {}): Circuit => ({ rounds: 2, clock: { work: 40, rest: 20 }, between: 60, moves: [move(1), move(2)], ...over });

describe("a circuit's clock", () => {
  it("rests between exercises and longer between rounds, but not after the last one", () => {
    expect(circuitPhases(circuit()).map((p) => `${p.kind} ${p.round}/${p.move} ${p.seconds}`)).toEqual([
      "work 0/0 40", "rest 0/0 20", "work 0/1 40", "round 0/1 60", "work 1/0 40", "rest 1/0 20", "work 1/1 40",
    ]);
    expect(circuitSeconds(circuit())).toBe(260);
  });
  it("keeps the short rest between rounds when there is no longer one, and leaves out rests of nothing", () => {
    expect(circuitPhases(circuit({ between: 0 })).map((p) => p.kind)).toEqual(["work", "rest", "work", "rest", "work", "rest", "work"]);
    expect(circuitPhases(circuit({ between: 0, clock: { work: 30, rest: 0 } })).every((p) => p.kind === "work")).toBe(true);
  });
  it("has no phases by reps", () => expect(circuitPhases(circuit({ clock: null }))).toEqual([]));
});
