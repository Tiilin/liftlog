import { formatClock, type Exercise, type Level, type Yoga } from "@liftlog/shared";
import { useState } from "react";
import { AnimationThumb } from "../exercise-animation/ExerciseAnimation";
import { animationFor } from "../exercise-animation/moves";
import { FOCUS_TEXT, focusesOf, mainPoses, outlineOf, SAMPLE, STYLE_TEXT, YOGA_MINUTES, yogaPlan, type YogaMinutes } from "../data/yoga-plan";
import { GUIDE_LABEL, GUIDES, guideBy, type GuideBy } from "../data/yoga-run";
import { ChevronDown, SwapIcon } from "../icons";
import { choices, SheetSelect } from "../sheet";
import { Segments } from "../wod/parts";
import { hush, playBowl, primeGuide, speak } from "../workout/voice";

const LEVELS: Record<Level, string> = { beginner: "Beginner", intermediate: "Used to it", advanced: "Experienced" };
const ROW = "flex min-h-13 w-full items-center justify-between gap-3 px-4 text-left active:bg-border";

/** Style, length, focus and level. Each change puts together a new session. */
export function YogaOptions({ yoga, bySlug, onChange, tone = "bg-surface-2" }: { yoga: Yoga; bySlug: ReadonlyMap<string, Exercise>; onChange: (y: Yoga) => void; tone?: string }) {
  const by = guideBy.use();
  const set = (patch: Partial<Pick<Yoga, "style" | "focus" | "level" | "mix">> & { minutes?: YogaMinutes }) => {
    const style = patch.style ?? yoga.style, focus = patch.focus ?? yoga.focus;
    onChange(yogaPlan({ style, focus, minutes: (patch.minutes ?? yoga.minutes) as YogaMinutes, level: patch.level ?? yoga.level, mix: patch.mix ?? 0, bySlug }));
  };
  /** Lets it be heard at once. */
  const pickGuide = (g: GuideBy) => {
    void guideBy.set(g);
    hush();
    if (g === "off") return;
    primeGuide(g === "voice");
    if (g === "voice") void speak(SAMPLE);
    else playBowl();
  };
  const focuses = focusesOf(yoga.style);
  const value = (text: string) => <span className="flex items-center gap-1 font-semibold">{text}<ChevronDown /></span>;
  return (
    <div className="flex flex-col gap-3">
      <div>
        <Segments label="Style" options={(["flow", "hatha", "yin", "rest"] as const).map((s) => [s, STYLE_TEXT[s].label] as const)} value={yoga.style} onPick={(style) => set({ style })} />
        <p className="mt-2 min-h-10 px-1 text-sm text-muted">{STYLE_TEXT[yoga.style].about}</p>
      </div>
      <Segments label="Length" options={YOGA_MINUTES.map((m) => [String(m), `${m} min`] as const)} value={String(yoga.minutes)} onPick={(m) => set({ minutes: Number(m) as YogaMinutes })} />
      <div className={`flex flex-col divide-y divide-border overflow-hidden rounded-2xl ${tone}`}>
        {focuses.length > 1 && (
          <SheetSelect label="Focus" title="Focus" sections={[{ items: choices(focuses, yoga.focus, (f) => FOCUS_TEXT[f]) }]} onSelect={(focus) => set({ focus })} className={ROW}>
            <span className="text-sm text-muted">Focus</span>{value(FOCUS_TEXT[yoga.focus])}
          </SheetSelect>
        )}
        <SheetSelect label="Level" title="How used to yoga are you?" sections={[{ items: choices(["beginner", "intermediate", "advanced"] as const, yoga.level, (l) => LEVELS[l]) }]} onSelect={(level) => set({ level })} className={ROW}>
          <span className="text-sm text-muted">Level</span>{value(LEVELS[yoga.level])}
        </SheetSelect>
        <SheetSelect label="Guide" title="What guides you" sections={[{ items: choices(GUIDES, by, (g) => GUIDE_LABEL[g]) }]} onSelect={pickGuide} className={ROW}>
          <span className="text-sm text-muted">Guide</span>{value(GUIDE_LABEL[by])}
        </SheetSelect>
      </div>
      <div>
        <button onClick={() => set({ mix: (yoga.mix + 1) % 6 })} className="inline-flex min-h-11 items-center gap-2 px-1 text-sm font-semibold text-accent"><SwapIcon />Another mix of poses</button>
        <p aria-live="polite" className="px-1 text-sm text-muted">{mainPoses(yoga).join(", ")}</p>
      </div>
    </div>
  );
}

/** What is in it, block by block. */
export function YogaOutline({ yoga, onOpen, tone = "bg-surface-2" }: { yoga: Yoga; onOpen?: (exerciseId: string) => void; tone?: string }) {
  const [all, setAll] = useState(false);
  const blocks = outlineOf(yoga);
  const shown = all ? blocks : blocks.slice(0, 3);
  return (
    <div className="flex flex-col gap-4">
      {shown.map((b, i) => (
        <section key={i} aria-label={b.block}>
          <h3 className="mb-1.5 flex justify-between px-1 text-sm font-semibold text-muted"><span>{b.block}</span><span className="tabular-nums">{b.seconds < 60 ? `${b.seconds} s` : `${Math.round(b.seconds / 60)} min`}</span></h3>
          <ul className={`divide-y divide-border overflow-hidden rounded-2xl ${tone}`}>
            {b.block === "Sun salutations" ? <Row slug="Yoga_Downward_Facing_Dog" name="Sun salutation" detail={`${rounds(yoga)} on each side, a move with every breath`} /> : b.poses.map((p) => <Row key={p.slug} slug={p.slug} name={p.name} detail={p.sides ? `${length(p.seconds)} on each side` : p.times > 2 ? `${p.times} times, with the breath` : length(p.seconds)} onOpen={onOpen && (() => onOpen(p.exerciseId))} />)}
          </ul>
        </section>
      ))}
      {!all && blocks.length > shown.length && <button onClick={() => setAll(true)} className="min-h-11 text-sm font-semibold text-accent">Show the rest</button>}
    </div>
  );
}
const length = (s: number) => (s < 60 ? `${s} s` : `${formatClock(s)} min`);
const rounds = (y: Yoga) => { const n = y.steps.filter((s) => s.block === "Sun salutations" && s.play === "stand").length / 2; return n === 1 ? "Once" : `${n} times`; };

function Row({ slug, name, detail, onOpen }: { slug: string; name: string; detail: string; onOpen?: (() => void) | undefined }) {
  const move = animationFor({ slug });
  const inside = (
    <>
      {move && <AnimationThumb move={move} primaryMuscles={[]} secondaryMuscles={[]} className="h-12 w-12" />}
      <span className="min-w-0 flex-1"><span className="block truncate font-medium">{name}</span><span className="block text-sm tabular-nums text-muted">{detail}</span></span>
    </>
  );
  return <li>{onOpen ? <button onClick={onOpen} className="flex w-full items-center gap-3 px-3 py-2 text-left active:bg-border">{inside}</button> : <span className="flex items-center gap-3 px-3 py-2">{inside}</span>}</li>;
}
