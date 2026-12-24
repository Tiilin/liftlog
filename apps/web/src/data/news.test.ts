import { describe, expect, it } from "vitest";
import { NEWS, unseenNews } from "./news";

describe("news", () => {
  it("has unique ids and is sorted newest first", () => {
    expect(new Set(NEWS.map((n) => n.id)).size).toBe(NEWS.length);
    const dates = NEWS.map((n) => n.date);
    expect(dates).toEqual([...dates].sort().reverse());
    for (const d of dates) expect(d).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it("shows only what came since last time, and nothing on the first start", () => {
    expect(unseenNews(null)).toEqual([]);
    expect(unseenNews(NEWS.map((n) => n.id))).toEqual([]);
    expect(unseenNews(NEWS.slice(2).map((n) => n.id))).toEqual(NEWS.slice(0, 2));
  });
});
