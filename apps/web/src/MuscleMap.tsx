import { MUSCLE_GROUPS, type MuscleGroup } from "@liftlog/shared";
import type { TrainedMuscles } from "./data/muscles";
import { titleCase } from "./library/filter";
import { BODY_HALF, FIGURE_HEIGHT, FIGURE_WIDTH, MUSCLE_SHAPES, type BodyView } from "./muscle-art";

/** Front and back figure with the trained muscles coloured, and their names. Nothing when no muscle is known. */
export function MuscleMap({ muscles, heading: Heading = "h2", className = "" }: { muscles: TrainedMuscles; heading?: "h2" | "h3"; className?: string }) {
  if (!muscles.primary.length && !muscles.secondary.length) return null;
  return (
    <section aria-label="Muscles trained" className={`rounded-2xl bg-surface p-4 ${className}`}>
      <Heading className="text-sm font-semibold">Muscles trained</Heading>
      {/* The names below say the same as the picture. */}
      <BodyFigures muscles={muscles} className="mt-3" />
      <dl className="mt-3 flex flex-col gap-1.5 text-sm">
        <Legend label="Main" swatch="bg-accent" muscles={muscles.primary} />
        <Legend label="Also worked" swatch="bg-accent/40" muscles={muscles.secondary} />
      </dl>
    </section>
  );
}

/** `onPick`: a tap on a muscle. The names must be on the page too, the figures are hidden from screen readers. */
export function BodyFigures({ muscles, onPick, small = false, className = "" }: { muscles: TrainedMuscles; onPick?: (m: MuscleGroup) => void; /** For a card: lower, without "Front" and "Back". */ small?: boolean; className?: string }) {
  return (
    <div aria-hidden="true" className={`flex justify-center ${small ? "gap-2" : "gap-6"} ${className}`}>
      <Figure view="front" muscles={muscles} onPick={onPick} small={small} />
      <Figure view="back" muscles={muscles} onPick={onPick} small={small} />
    </div>
  );
}

function Legend({ label, swatch, muscles }: { label: string; swatch: string; muscles: MuscleGroup[] }) {
  if (!muscles.length) return null;
  return (
    <div className="flex gap-2">
      <dt className="flex w-28 shrink-0 items-center gap-2 self-start text-muted">
        <span aria-hidden="true" className={`h-2.5 w-2.5 rounded-full ${swatch}`} />
        {label}
      </dt>
      <dd>{titleCase(muscles.join(", "))}</dd>
    </div>
  );
}

function Figure({ view, muscles, onPick, small }: { view: BodyView; small: boolean; muscles: TrainedMuscles; onPick?: (m: MuscleGroup) => void }) {
  const half = (
    <>
      <path d={BODY_HALF} className="fill-surface-2" />
      {MUSCLE_GROUPS.flatMap((m) => {
        const fill = muscles.primary.includes(m) ? "fill-accent" : muscles.secondary.includes(m) ? "fill-accent/40" : "fill-muted/25";
        return (MUSCLE_SHAPES[m][view] ?? []).map((d) => <path key={d} d={d} className={fill} onClick={onPick && (() => onPick(m))} />);
      })}
    </>
  );
  return (
    <figure className="flex flex-col items-center gap-1">
      <svg viewBox={`0 0 ${FIGURE_WIDTH} ${FIGURE_HEIGHT}`} className={small ? "h-28" : "h-52"}>
        <ellipse cx={FIGURE_WIDTH / 2} cy="13" rx="8.5" ry="11.5" className="fill-surface-2" />
        <g transform={`translate(${FIGURE_WIDTH / 2} 0)`}>{half}</g>
        <g transform={`translate(${FIGURE_WIDTH / 2} 0) scale(-1 1)`}>{half}</g>
      </svg>
      {!small && <figcaption className="text-xs text-muted">{view === "front" ? "Front" : "Back"}</figcaption>}
    </figure>
  );
}
