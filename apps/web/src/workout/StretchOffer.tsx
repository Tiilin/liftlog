import { useLiveQuery } from "dexie-react-hooks";
import { useState } from "react";
import { db } from "../data/db";
import { stretchEvidence } from "../data/plan-evidence";
import { STRETCH_DONE, STRETCH_READY, stretchLine, stretchMinutes, stretchSpoken, stretchStay, type StretchItem, type StretchPlan } from "../data/stretch-plan";
import { endStretch, offerStretch, startStretch, stretchFor, stretchGuide, stretchRun } from "../data/stretch-run";
import { requestSync } from "../data/sync";
import { GUIDE_LABEL, GUIDES } from "../data/yoga-run";
import { capitalized } from "../device";
import { AnimationThumb } from "../exercise-animation/ExerciseAnimation";
import { animationFor } from "../exercise-animation/moves";
import { CheckIcon } from "../icons";
import { GuidedPlayer } from "../session/YogaPlayer";
import { Sheet } from "../sheet";
import { PlanEvidence } from "../training/PlanEvidence";
import { Button } from "../ui";
import { Segments } from "../wod/parts";
import { primeGuide } from "./voice";

const NONE: string[] = [];
const Thumb = ({ slug, className }: { slug: string; className: string }) => {
  const move = animationFor({ slug });
  return move ? <AnimationThumb move={move} primaryMuscles={NONE} secondaryMuscles={NONE} className={className} /> : null;
};
const listed = (words: string[]) => (words.length < 2 ? words.join("") : `${words.slice(0, -1).join(", ")} and ${words.at(-1)}`);
/** The main muscle of each stretch, without repeating any. */
const about = (items: StretchItem[]) => capitalized(listed([...new Set(items.flatMap((i) => i.muscles.slice(0, 1)))]));

/** About five minutes for what was just trained, last on the finish page. Skipped by doing nothing, and never asked about again. */
export function StretchOffer({ workoutId }: { workoutId: string }) {
  const [open, setOpen] = useState(false);
  // Known before the player opens, or someone who chose silence would hear the voice start.
  const state = useLiveQuery(async () => ({ on: await offerStretch.get(db), by: await stretchGuide.get(db), run: await stretchRun.get(db), done: (await db.workouts.get(workoutId))?.stretch }), [workoutId]);
  const plan = useLiveQuery(() => stretchFor(db, workoutId), [workoutId]);
  if (!state || plan === undefined) return null;
  const { run, by, done } = state;
  const start = (p: StretchPlan) => {
    if (by !== "off") primeGuide(by === "voice", "stretch");
    setOpen(false);
    void startStretch(db, workoutId, p.steps);
  };
  if (done) {
    return (
      <section aria-label="Stretching" className="mt-3 flex items-center gap-3 rounded-2xl bg-surface p-4">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-good text-white"><CheckIcon /></span>
        <span className="min-w-0"><span className="block font-semibold">Stretched for {stretchMinutes(done.seconds)}</span><span className="block text-sm text-muted">Saved with this workout.</span></span>
      </section>
    );
  }
  return (
    <>
      {state.on && plan && (
        <section aria-label="Stretching" className="mt-3 rounded-2xl bg-surface p-4">
          <h3 className="font-semibold">Stretch what you trained?</h3>
          <p className="mt-0.5 text-sm text-muted">{about(plan.items)}, about {stretchMinutes(plan.seconds)}.</p>
          <div aria-hidden="true" className="mt-3 flex gap-2">{plan.items.map((i) => <Thumb key={i.slug} slug={i.slug} className="h-16 min-w-0 flex-1" />)}</div>
          <Button variant="secondary" className="mt-3" onClick={() => setOpen(true)}>See the stretches</Button>
        </section>
      )}
      {open && plan && (
        <Sheet label="Stretching" title={`Stretching, ${stretchMinutes(plan.seconds)}`} onClose={() => setOpen(false)}>
          <ul aria-label="Stretches" className="divide-y divide-border overflow-hidden rounded-2xl bg-surface-2">
            {plan.items.map((i) => (
              <li key={i.slug} className="flex items-center gap-3 px-3 py-2">
                <Thumb slug={i.slug} className="h-14 w-14" />
                <span className="min-w-0 flex-1"><span className="block font-semibold">{i.name}</span><span className="block truncate text-sm text-muted">{capitalized(i.muscles.slice(0, 2).join(", "))}</span></span>
                <span className="shrink-0 text-right text-sm tabular-nums text-muted">{i.seconds} s{i.sides && <span className="block">each side</span>}</span>
              </li>
            ))}
          </ul>
          <div className="mt-3"><PlanEvidence list={stretchEvidence()} title="Does stretching help?" className="bg-surface-2 active:bg-border" /></div>
          <div className="sticky bottom-0 -mx-1 mt-4 bg-surface px-1 pt-3">
            <Segments label="What guides you" options={GUIDES.map((g) => [g, GUIDE_LABEL[g]] as const)} value={by} onPick={(g) => void stretchGuide.set(g, db)} />
            {by !== "off" && <p className="pt-2 text-center text-sm text-muted">Heard also when the phone is on silent.</p>}
            <Button className="mt-3" onClick={() => start(plan)}>Start stretching</Button>
          </div>
        </Sheet>
      )}
      {run?.workoutId === workoutId && (
        <GuidedPlayer
          name="Stretching" steps={run.steps} calm={false} run={run} by={by} onGuide={(g) => void stretchGuide.set(g, db)}
          words={{ lines: "stretch", ready: STRETCH_READY, done: STRETCH_DONE, line: stretchLine, spoken: stretchSpoken, stay: stretchStay, skip: "Skip this stretch", stop: "Stop stretching", saved: "The stretches you finished are saved with your workout.", unsaved: "No stretch is done yet, so nothing is saved." }}
          onChange={(patch) => stretchRun.set({ ...run, ...patch }, db)} onStep={async () => {}}
          onEnd={async (seconds, steps) => { await endStretch(db, run, steps, seconds); requestSync(); }}
        />
      )}
    </>
  );
}
