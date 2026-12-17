import { describe, expect, it } from "vitest";
import { initials } from "./ExerciseImage";

describe("initials", () => {
  it("uses the first letters of the first two words, ignoring equipment in brackets", () => {
    expect(initials("Bulgarian Split Squat (Dumbbell)")).toBe("BS");
    expect(initials("Warm Up")).toBe("WU");
    expect(initials("Sit-Up")).toBe("SU");
  });
  it("uses two letters of a single word", () => {
    expect(initials("Grodhopp")).toBe("GR");
    expect(initials("Stretching")).toBe("ST");
  });
  it("is empty for unknown names", () => {
    expect(initials(undefined)).toBe("");
  });
});
