import type { Exercise, Yoga } from "@liftlog/shared";
import { useState, type ReactNode } from "react";
import { z } from "zod";
import { EMPTY_SESSION, newPart } from "../data/class-plan";
import { json, localSetting } from "../data/local-setting";
import { yogaEvidence } from "../data/plan-evidence";
import type { RoutineDraft } from "../data/routines";
import { useTrainingProfile } from "../data/training-profile";
import { FOCUS_TEXT, STYLE_TEXT, YOGA_MINUTES, yogaPlan, type YogaInput } from "../data/yoga-plan";
import { PlanEvidence } from "../training/PlanEvidence";
import type { Kit } from "./parts";
import { changeFirst } from "./SessionBuilder";
import { SessionStart } from "./SessionStart";
import { YogaOptions } from "./YogaOptions";

type Choice = Pick<YogaInput, "style" | "focus" | "minutes">;
/** What was picked last time, on this device. */
const lastYoga = localSetting<Choice>("yoga.last", { style: "hatha", focus: "whole", minutes: 20 }, json(z.object({ style: z.enum(["flow", "hatha", "yin", "rest"]), focus: z.enum(["whole", "hips", "back", "strength"]), minutes: z.union([z.literal(10), z.literal(20), z.literal(30), z.literal(45)]) })));

export const yogaName = (y: Pick<Yoga, "style" | "focus">) => (y.style === "rest" ? "Restful yoga" : `${STYLE_TEXT[y.style].label} yoga${y.focus === "whole" ? "" : `, ${FOCUS_TEXT[y.focus].toLowerCase()}`}`);
/** The length that is closest to what a plan has room for. */
export const nearestMinutes = (n: number) => YOGA_MINUTES.reduce((a, b) => (Math.abs(b - n) < Math.abs(a - n) ? b : a));

/** Guided yoga before it starts: pick what kind, and see what it holds. `preset` is what a training plan asks for. */
export function YogaSession({ kit, userId, preset, title, extra, onClose, onStarted }: { kit: Kit; userId: string; preset?: Choice; title?: string; extra?: ReactNode; onClose: () => void; onStarted: () => void }) {
  const profile = useTrainingProfile(userId);
  const last = lastYoga.use();
  const [picked, setPicked] = useState<Yoga | null>(null);
  const [id] = useState(() => crypto.randomUUID());
  if (profile === undefined) return null;
  const bySlug: ReadonlyMap<string, Exercise> = kit.bySlug;
  const yoga = picked ?? yogaPlan({ ...(preset ?? last), level: profile?.levels.yoga ?? "beginner", mix: 0, bySlug });
  const name = title && !picked ? title : yogaName(yoga);
  const draft: RoutineDraft = { ...EMPTY_SESSION, type: "yoga", name, parts: [{ ...newPart("yoga", name, { yoga }), id }] };
  const change = (y: Yoga) => {
    setPicked(y);
    if (!preset) void lastYoga.set({ style: y.style, focus: y.focus, minutes: y.minutes as Choice["minutes"] });
  };
  return (
    <SessionStart
      draft={draft} kit={kit} userId={userId} onClose={onClose} onStarted={onStarted} editLabel="Save" onEdit={() => { onClose(); changeFirst(draft); }}
      extra={<>{extra}<div className="mt-4 flex flex-col gap-3"><YogaOptions yoga={yoga} bySlug={bySlug} onChange={change} /><PlanEvidence list={yogaEvidence()} title="What this session is based on" className="bg-surface-2 active:bg-border" /></div></>}
    />
  );
}
