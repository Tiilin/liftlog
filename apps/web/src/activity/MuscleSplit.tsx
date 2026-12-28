import { useState } from "react";
import type { TrainedMuscles } from "../data/muscles";
import { titleCase } from "../library/filter";
import { BodyFigures } from "../MuscleMap";
import type { muscleSplit } from "./post";

const FEW = 3;

/** Which muscles a workout trained: the figures, and each body part's share of the sets. */
export function MuscleSplit({ muscles, split, className = "" }: { muscles: TrainedMuscles; split: ReturnType<typeof muscleSplit>; className?: string }) {
  const [all, setAll] = useState(split.length <= FEW + 1);
  if (!split.length) return null;
  const top = split[0]!.share;
  return (
    <section aria-label="Muscles trained" className={`rounded-2xl bg-surface p-4 ${className}`}>
      <h2 className="font-semibold">Muscles trained</h2>
      <BodyFigures muscles={muscles} className="mt-3" />
      <ul className="mt-4 flex flex-col gap-3 text-sm">
        {(all ? split : split.slice(0, FEW)).map(({ part, share }) => (
          <li key={part} className="grid grid-cols-[5rem_1fr_2.5rem] items-center gap-2">
            <span>{titleCase(part)}</span>
            <span aria-hidden="true" className="h-2.5 overflow-hidden rounded-full bg-surface-2"><span className="block h-full rounded-full bg-accent" style={{ width: `${(share / top) * 100}%` }} /></span>
            <span className="text-right font-semibold tabular-nums">{Math.round(share * 100)} %</span>
          </li>
        ))}
      </ul>
      {!all && <button onClick={() => setAll(true)} className="-mb-2 mt-1 min-h-11 text-sm font-semibold text-accent">Show {split.length - FEW} more</button>}
    </section>
  );
}
