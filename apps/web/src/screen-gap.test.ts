import { describe, expect, it } from "vitest";
import { screenGap } from "./screen-gap";

// iPhone 16: 393 × 852 pt, 59 pt top inset.
const base = { standalone: true, screenWidth: 393, screenHeight: 852, viewportWidth: 393, viewportHeight: 852, safeAreaTop: 59 };

describe("screenGap", () => {
  it("is 0 when the app fills the screen", () => {
    expect(screenGap(base)).toBe(0);
  });

  it("measures the strip when iOS shortens the viewport by the top inset", () => {
    expect(screenGap({ ...base, viewportHeight: 793 })).toBe(59);
  });

  it("leaves other differences alone", () => {
    expect(screenGap({ ...base, viewportHeight: 500 })).toBe(0); // e.g. something else entirely
    expect(screenGap({ ...base, viewportHeight: 793, standalone: false })).toBe(0); // Safari tab: browser UI
    expect(screenGap({ ...base, viewportHeight: 793, safeAreaTop: 0 })).toBe(0); // status bar not overlaid
  });

  it("uses the short side of the screen in landscape", () => {
    expect(screenGap({ ...base, viewportWidth: 852, viewportHeight: 393, safeAreaTop: 0 })).toBe(0);
    expect(screenGap({ ...base, viewportWidth: 852, viewportHeight: 393 - 20, safeAreaTop: 20 })).toBe(20);
  });
});
