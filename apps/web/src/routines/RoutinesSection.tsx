import type { Variant } from "@liftlog/shared";
import { useLiveQuery } from "dexie-react-hooks";
import { useState } from "react";
import { db } from "../data/db";
import { listSharedRoutines } from "../data/routine-shares";
import { listRoutines, suggestedVariant, type RoutineFull } from "../data/routines";
import { navigate } from "../router";
import { StartRoutineSheet } from "./StartRoutineSheet";
import { VariantBadge } from "./VariantBadge";

export function RoutinesSection({ userId }: { userId: string }) {
  const routines = useLiveQuery(async () => {
    const own = await listRoutines(db, userId);
    // Friends' routines (issue #81) come after your own, with who shared them.
    const shared = await listSharedRoutines(db, userId);
    const all: { full: RoutineFull; sharedBy?: string }[] = [...own.map((full) => ({ full })), ...shared.map((s) => ({ full: s.full, sharedBy: s.share.ownerName }))];
    const names = new Map((await db.exercises.bulkGet([...new Set(all.flatMap((r) => r.full.exercises.map((e) => e.re.exerciseId)))])).filter(Boolean).map((e) => [e!.id, e!.name]));
    return Promise.all(
      all.map(async ({ full, sharedBy }) => ({
        full,
        sharedBy,
        suggested: await suggestedVariant(db, full.routine),
        preview: full.exercises.map((e) => names.get(e.re.exerciseId) ?? "").filter(Boolean).join(", "),
      })),
    );
  }, [userId]);
  const [starting, setStarting] = useState<{ full: RoutineFull; suggested: Variant; sharedBy?: string } | null>(null);

  return (
    <section aria-label="Routines" className="flex flex-col gap-2">
      <div className="mt-2 flex items-center justify-between">
        <h2 className="text-lg font-semibold">Routines</h2>
        <button onClick={() => navigate("/routines/new")} className="text-sm font-semibold text-accent">+ New routine</button>
      </div>
      {routines?.length === 0 && (
        <p className="text-sm text-muted">Save your regular workouts as routines, with optional heavy and light days.</p>
      )}
      {routines?.map(({ full, suggested, preview, sharedBy }) => (
        <button
          key={full.routine.id}
          onClick={() => setStarting({ full, suggested, sharedBy })}
          className="w-full rounded-2xl bg-surface p-4 text-left active:bg-surface-2"
          aria-label={`${full.routine.name}${full.routine.variantsEnabled ? `, suggested ${suggested}` : ""}`}
        >
          <span className="flex items-center justify-between gap-2">
            <span className="truncate font-semibold">{full.routine.name}</span>
            {full.routine.variantsEnabled && <VariantBadge variant={suggested} />}
          </span>
          <span className="mt-1 block truncate text-sm text-muted">{preview || "No exercises"}</span>
          {sharedBy && <span className="mt-1 block text-xs font-semibold text-accent">Shared by {sharedBy}</span>}
        </button>
      ))}
      {starting && (
        <StartRoutineSheet
          full={starting.full}
          suggested={starting.suggested}
          userId={userId}
          sharedBy={starting.sharedBy}
          onClose={() => setStarting(null)}
          onEdit={() => {
            setStarting(null);
            navigate(`/routines/${starting.full.routine.id}`);
          }}
        />
      )}
    </section>
  );
}
