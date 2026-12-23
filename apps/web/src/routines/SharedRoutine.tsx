import type { RoutineShare, Variant } from "@liftlog/shared";
import { useLiveQuery } from "dexie-react-hooks";
import { useState } from "react";
import { db } from "../data/db";
import { endShare } from "../data/routine-shares";
import { exercisesForVariant, type RoutineFull } from "../data/routines";
import { effectiveTracking, formatTarget, useTrackingOverrides } from "../data/tracking";
import { confirmDialog } from "../dialog";
import { ChevronLeft } from "../icons";
import { ExerciseThumb } from "../library/ExerciseImage";
import { navigate } from "../router";
import { Button } from "../ui";

/**
 * A friend's routine (issue #81): read-only, follows the owner's edits. The user can save their
 * own copy to change it, or unsubscribe.
 */
export function SharedRoutine({ full, share, userId }: { full: RoutineFull; share: RoutineShare; userId: string }) {
  const { routine } = full;
  const [view, setView] = useState<Variant>("heavy");
  const exercises = routine.variantsEnabled ? exercisesForVariant(full, view) : full.exercises;
  const names = useLiveQuery(() => db.exercises.bulkGet(exercises.map((e) => e.re.exerciseId)), [full, view]);
  const overrides = useTrackingOverrides(db, userId);
  const [error, setError] = useState<string | null>(null);
  const back = () => (history.length > 1 ? history.back() : navigate("/routines", { replace: true }));

  async function unsubscribe() {
    const ok = await confirmDialog({
      title: `Unsubscribe from ${routine.name}?`,
      message: `It leaves your routines. Workouts you've done from it are kept. ${share.ownerName} can share it again later.`,
      confirmLabel: "Unsubscribe",
      destructive: true,
    });
    if (!ok) return;
    try {
      await endShare(db, userId, share.id);
      navigate("/routines", { replace: true });
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }

  return (
    <main className="mx-auto flex max-w-md flex-col gap-4 px-4 pb-28 pt-4">
      <header>
        <button onClick={back} className="-ml-2 flex items-center text-accent"><ChevronLeft />Back</button>
      </header>
      <div>
        <h1 className="text-2xl font-bold">{routine.name}</h1>
        <p className="mt-1 text-sm text-muted">Shared by {share.ownerName}. Only they can change it; their edits show up here.</p>
        {routine.notes && <p className="mt-3 whitespace-pre-wrap text-sm">{routine.notes}</p>}
      </div>

      {routine.variantsEnabled && (
        <div role="radiogroup" aria-label="Day" className="grid grid-cols-2 gap-1 rounded-xl bg-surface-2 p-1">
          {(["heavy", "light"] as const).map((v) => (
            <button key={v} role="radio" aria-checked={view === v} onClick={() => setView(v)} className={`rounded-lg py-2 font-semibold ${view === v ? "bg-surface text-fg" : "text-muted"}`}>
              {v === "heavy" ? "Heavy day" : "Light day"}
            </button>
          ))}
        </div>
      )}

      <ul aria-label="Exercises" className="flex flex-col gap-2">
        {exercises.map((e, i) => {
          const t = e.targets[routine.variantsEnabled ? view : "heavy"];
          const target = t
            ? formatTarget(
                { sets: t.targetSets, reps: t.targetReps, weightKg: t.targetWeightKg, durationSeconds: t.targetDurationSeconds, distanceM: t.targetDistanceM },
                effectiveTracking(names?.[i] ?? undefined, overrides),
              )
            : "";
          return (
            <li key={e.re.id} className="flex items-center gap-3 rounded-2xl bg-surface p-3">
              <ExerciseThumb path={names?.[i]?.imagePaths[0]} name={names?.[i]?.name} className="h-10 w-10" />
              <span className="min-w-0 flex-1">
                <span className="block truncate font-semibold">{names?.[i]?.name ?? "…"}</span>
                {e.re.notes && <span className="block truncate text-sm text-muted">{e.re.notes}</span>}
              </span>
              <span className="shrink-0 text-sm tabular-nums text-muted">{target}</span>
            </li>
          );
        })}
      </ul>

      <Button onClick={() => navigate(`/routines/new?copy=${routine.id}`)}>Save as my own copy</Button>
      <Button variant="ghost" onClick={() => void unsubscribe()} className="text-danger">Unsubscribe</Button>
      {error && <p role="alert" className="text-center text-sm text-danger">{error}</p>}
    </main>
  );
}
