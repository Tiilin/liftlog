import { expect, it } from "vitest";
import type { Drawn } from "./moves";
import { frame } from "./moves";
import { YOGA_MOVES } from "./yoga";

it("draws a pose with a session's own times, one after another", () => {
  for (const m of YOGA_MOVES) for (const [into, hold] of [[1600, 3400], [4000, 15000], [5000, 40000]] as const) {
    const move = { ...m, phases: [["", into], ["", hold + 1500], ["", 1000], ["", 1000]] } satisfies Drawn;
    for (let ms = 0; ms <= into + hold; ms += 500) expect(JSON.stringify(frame(move, ms).pose), `${m.slug} ${hold} ${ms}`).not.toContain("null");
  }
});
