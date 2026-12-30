import { partResult, isWorkingSet, formatWodResult, wodFormatLine, type Workout, type WorkoutSession } from "@liftlog/shared";
import type { ComponentProps } from "react";

import { versionLine } from "../data/wod-levels";
import { ChevronRight } from "../icons";
import { LoggedExercises } from "../history/LoggedExercises";
import { navigate } from "../router";
import { MoveText } from "../wod/parts";
import { PartIcon } from "./parts";

/** The parts of a finished session, in order. Skipped ones are left out. */
export function SessionLogged({ workout, session, exercises, ...rest }: { workout: Workout; session: WorkoutSession } & ComponentProps<typeof LoggedExercises>) {
  const wod = workout.wod;
  const known = new Set(session.parts.map((p) => p.id));
  const loose = exercises.filter((e) => !e.we.partId || !known.has(e.we.partId));
  return (
    <div className="mt-6 flex flex-col gap-5">
      {session.parts.filter((p) => p.state === "done").map((p) => {
        const mine = exercises.filter((e) => e.we.partId === p.id);
        const result = partResult(p, workout, mine.reduce((n, e) => n + e.sets.filter(isWorkingSet).length, 0));
        return (
          <section key={p.id} aria-label={p.name}>
            <header className="flex items-center gap-3 px-1">
              <PartIcon kind={p.kind} />
              <h2 className="min-w-0 flex-1 text-lg font-bold">{p.name}</h2>
              <span className="shrink-0 font-semibold tabular-nums text-muted">{result}</span>
            </header>
            {mine.length > 0 && <LoggedExercises exercises={mine} {...rest} bare />}
            {p.kind === "wod" && wod?.result && (
              <button onClick={() => navigate(`/wods/${wod.id}`)} aria-label={`${wod.name}: ${formatWodResult(wod, wod.result)}`} className="mt-2 flex w-full items-center gap-3 rounded-2xl bg-surface p-4 text-left active:bg-surface-2">
                <span className="min-w-0 flex-1">
                  <span className="block text-sm text-muted">{[wodFormatLine(wod), versionLine(wod)].filter(Boolean).join(" · ")}</span>
                  <span className="mt-1 block">{wod.moves.map((m, i) => <span key={i} className="flex py-0.5"><MoveText wod={wod} move={m} /></span>)}</span>
                </span>
                <span className="text-muted"><ChevronRight /></span>
              </button>
            )}
            {!!p.items?.length && <p className="mt-1.5 px-1 text-sm text-muted">{p.items.filter((_, i) => !p.ticked?.length || p.ticked.includes(i)).map((i) => i.name).join(", ")}</p>}
          </section>
        );
      })}
      {loose.length > 0 && <LoggedExercises exercises={loose} {...rest} />}
    </div>
  );
}
