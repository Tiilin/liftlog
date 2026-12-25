import type { Exercise } from "@liftlog/shared";
import { Fragment, type ReactNode } from "react";
import { ExerciseThumb } from "./ExerciseImage";

/** An exercise with what was planned or done in words below its name: 3 sets, 8 reps, 60 kg. */
export function ExerciseSummary({ exercise, parts, note, children }: { exercise: Exercise | undefined; parts: { value: string; unit: string }[]; note?: ReactNode; children?: ReactNode }) {
  return (
    <>
      <ExerciseThumb exercise={exercise} name={exercise?.name} className="h-12 w-12" />
      <span className="min-w-0 flex-1">
        <span className="block font-semibold leading-snug">{exercise?.name ?? "…"}</span>
        {parts.length > 0 && (
          <span className="mt-0.5 flex flex-wrap gap-x-3 text-sm tabular-nums text-muted">
            {parts.map((p) => (
              <Fragment key={p.unit}>
                <span>
                  <span className="font-semibold text-fg">{p.value}</span> {p.unit}
                </span>{" "}
              </Fragment>
            ))}
          </span>
        )}
        {note}
      </span>
      {children && <span className="flex shrink-0 items-center gap-1.5 text-muted/60">{children}</span>}
    </>
  );
}
