import { describe, expect, it } from "vitest";
import { nextRoutine } from "./next-routine";

const now = new Date("2026-12-28T12:00:00Z");
const ago = (days: number) => new Date(now.getTime() - days * 86_400_000).toISOString();
const r = (id: string, done: number | null, created = 100) => ({ id, createdAt: ago(created), last: done === null ? null : { startedAt: ago(done), ms: 1 } });

describe("nextRoutine", () => {
  it("is the one done longest ago", () => {
    expect(nextRoutine([r("a", 1), r("b", 5), r("c", 3)], now)?.id).toBe("b");
  });
  it("leaves out routines that are no longer trained", () => {
    expect(nextRoutine([r("old", 60), r("a", 1), r("b", 3)], now)?.id).toBe("b");
    expect(nextRoutine([r("old", 60), r("never", null)], now)).toBeNull();
  });
  it("starts a new program with its first day", () => {
    expect(nextRoutine([r("a", 1), r("day 1", null, 0), r("day 2", null, 0)], now)?.id).toBe("day 1");
  });
});
