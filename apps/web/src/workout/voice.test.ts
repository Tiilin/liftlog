// @vitest-environment node
import { YOGA_STYLES, type Exercise } from "@liftlog/shared";
import { readFileSync, writeFileSync } from "node:fs";
import { expect, it } from "vitest";
import { YOGA_POSES } from "../../../../packages/db/src/yoga-poses";
import { stretchLines } from "../data/stretch-plan";
import { DONE, focusesOf, READY, SAMPLE, spokenFor, stayLine, YOGA_MINUTES, yogaPlan } from "../data/yoga-plan";

const clips = (name: string) => JSON.parse(readFileSync(new URL(`../../voice/${name}.json`, import.meta.url), "utf8")) as Record<string, string>;

/** How to record a line that is missing: apps/web/voice/README.md. */
it("has a recording of every line the guide can say", () => {
  const bySlug = new Map(YOGA_POSES.map((p, i) => [p.slug, { id: `00000000-0000-4000-8000-${String(i).padStart(12, "0")}`, slug: p.slug, name: p.name } as Exercise]));
  const lines = new Set([READY.calm, READY.active, DONE, SAMPLE]);
  for (const style of YOGA_STYLES) for (const focus of focusesOf(style)) for (const minutes of YOGA_MINUTES) for (const level of ["beginner", "intermediate", "advanced"] as const) for (const mix of [0, 1, 2, 3, 4, 5])
    yogaPlan({ style, focus, minutes, level, mix, bySlug }).steps.forEach((s, i, all) => { lines.add(spokenFor(s, all[i - 1])); lines.add(stayLine(s)); });
  if (process.env.LINES) writeFileSync(process.env.LINES, JSON.stringify([...lines], null, 1));
  const recorded = clips("voice");
  expect([...lines].filter((l) => !recorded[l])).toEqual([]);
  expect(Object.keys(clips("bell"))).toEqual(["1", "2"]);
});

it("has a recording of every line for stretching", () => {
  if (process.env.STRETCH_LINES) writeFileSync(process.env.STRETCH_LINES, JSON.stringify(stretchLines(), null, 1));
  const recorded = clips("stretch");
  expect(stretchLines().filter((l) => !recorded[l])).toEqual([]);
});
