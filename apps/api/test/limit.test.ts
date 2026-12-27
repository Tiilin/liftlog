import { expect, it } from "vitest";
import { createLimiter } from "../src/limit";

it("allows a few calls per key, and more once the window has passed", () => {
  let now = 0;
  const may = createLimiter(2, 1000, () => now);
  expect([may("a"), may("a"), may("a"), may("b")]).toEqual([true, true, false, true]);
  now = 1001;
  expect(may("a")).toBe(true);
});
