import { yogaSeconds, YOGA_STYLES, type Exercise } from "@liftlog/shared";
import { expect, it } from "vitest";
import { YOGA_POSES } from "../../../../packages/db/src/yoga-poses";
import { focusesOf, GUIDE, lineFor, mainPoses, YOGA_MINUTES, yogaPlan } from "./yoga-plan";

const bySlug = new Map(YOGA_POSES.map((p, i) => [p.slug, { id: `00000000-0000-4000-8000-${String(i).padStart(12, "0")}`, slug: p.slug, name: p.name } as Exercise]));
const every = YOGA_STYLES.flatMap((style) => focusesOf(style).flatMap((focus) => YOGA_MINUTES.flatMap((minutes) => (["beginner", "intermediate", "advanced"] as const).flatMap((level) => [0, 1, 2, 3].map((mix) => ({ style, focus, minutes, level, mix }))))));

it("fills exactly the time asked for, and ends lying still for a reasonable while", () => {
  const long: string[] = [];
  for (const x of every) {
    const y = yogaPlan({ ...x, bySlug });
    expect(yogaSeconds(y), JSON.stringify(x)).toBe(x.minutes * 60);
    const last = y.steps.at(-1)!;
    expect(last.slug).toBe("Yoga_Corpse_Pose");
    const most = x.style === "rest" ? 0.45 : 0.25;
    if (last.hold / (x.minutes * 60) > most) long.push(`${Object.values(x).join(" ")}: ${last.hold}`);
  }
  expect(long).toEqual([]);
});
it("does every pose with sides on both, and says something for each", () => {
  for (const x of every) {
    const { steps } = yogaPlan({ ...x, bySlug });
    for (const [i, s] of steps.entries()) {
      expect(lineFor(s, steps[i - 1]), `${s.slug} ${s.breath}`).not.toBe("");
      if (!s.breath && GUIDE[s.slug.slice(5)]?.sides) expect(steps.filter((o) => o.slug === s.slug && !o.breath && !!o.other).length).toBe(steps.filter((o) => o.slug === s.slug && !o.breath && !o.other).length);
    }
  }
});
it("leaves hard poses out for a beginner", () => {
  for (const x of every.filter((e) => e.level === "beginner")) for (const s of yogaPlan({ ...x, bySlug }).steps) expect(GUIDE[s.slug.slice(5)]?.from, s.slug).toBeUndefined();
});
it("gives another session with another mix", () => {
  for (const x of every) {
    const a = mainPoses(yogaPlan({ ...x, bySlug })), b = mainPoses(yogaPlan({ ...x, mix: x.mix + 1, bySlug }));
    if (a.length > 1) expect(b, JSON.stringify(x)).not.toEqual(a);
    // Twenty minutes for the whole body: at least a quarter of the poses are new.
    if (x.minutes === 20 && x.focus === "whole" && x.style !== "rest") expect(b.filter((p) => !a.includes(p)).length / b.length, JSON.stringify(x)).toBeGreaterThanOrEqual(1 / 4);
  }
});
it("only goes on from the legs of a pose that came before", () => {
  for (const x of every) {
    const slugs = yogaPlan({ ...x, bySlug }).steps.map((s) => s.slug), at = slugs.indexOf("Yoga_Reverse_Warrior");
    if (at >= 0) expect(slugs.slice(0, at)).toContain("Yoga_Warrior_II");
  }
});
