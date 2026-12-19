import { describe, expect, it } from "vitest";
import { centerSquare, encodeAvatar, type Encode } from "./avatar";

const blob = (type: string, size: number) => new Blob([new Uint8Array(size)], { type });

describe("avatar resize", () => {
  it("crops the centre square of landscape and portrait photos", () => {
    expect(centerSquare(4032, 3024)).toEqual({ sx: 504, sy: 0, size: 3024 });
    expect(centerSquare(3024, 4032)).toEqual({ sx: 0, sy: 504, size: 3024 });
    expect(centerSquare(300, 300)).toEqual({ sx: 0, sy: 0, size: 300 });
  });

  it("uses WebP at the highest quality under 50 kB", async () => {
    const calls: [string, number][] = [];
    const encode: Encode = async (type, q) => {
      calls.push([type, q]);
      return blob(type, q > 0.7 ? 80_000 : 30_000);
    };
    const out = await encodeAvatar(encode);
    expect(out.type).toBe("image/webp");
    expect(out.size).toBe(30_000);
    expect(calls).toEqual([["image/webp", 0.85], ["image/webp", 0.75], ["image/webp", 0.6]]);
  });

  it("falls back to JPEG when the browser can't encode WebP", async () => {
    // Older Safari returns a PNG when asked for an unsupported type.
    const encode: Encode = async (type) => (type === "image/webp" ? blob("image/png", 200_000) : blob("image/jpeg", 20_000));
    const out = await encodeAvatar(encode);
    expect(out.type).toBe("image/jpeg");
  });

  it("returns the smallest try when nothing gets under the target", async () => {
    const sizes = [90_000, 80_000, 70_000, 60_000];
    let i = 0;
    const out = await encodeAvatar(async (type) => blob(type, sizes[i++]!));
    expect(out.size).toBe(60_000);
  });

  it("fails when no image can be encoded", async () => {
    await expect(encodeAvatar(async () => null)).rejects.toThrow();
  });
});
