import { describe, expect, it } from "vitest";
import { minPageHeight } from "./ios-viewport";

// iPhone 16: 393 × 852 pt.
const base = { standalone: true, screenWidth: 393, screenHeight: 852, viewportWidth: 393, viewportHeight: 852 };

describe("minPageHeight", () => {
  it("keeps every page a pixel taller than the screen in the installed iPhone app", () => {
    expect(minPageHeight(base)).toBe(853);
    expect(minPageHeight({ ...base, viewportHeight: 793 })).toBe(853); // even while iOS has shrunk the viewport
  });

  it("uses the short side of the screen in landscape", () => {
    expect(minPageHeight({ ...base, viewportWidth: 852, viewportHeight: 393 })).toBe(394);
  });

  it("does nothing outside the Home Screen app", () => {
    expect(minPageHeight({ ...base, standalone: false })).toBeNull();
  });
});
