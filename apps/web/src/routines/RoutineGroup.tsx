import { ChevronRight } from "../icons";
import type { ListedRoutine } from "./useRoutineList";
import { VariantBadge } from "./VariantBadge";

/** A titled list of routines to tap, on the Routines page and in the Start workout sheet. */
export function RoutineGroup({ title, routines, onPick, inSheet = false }: { title: string; routines: ListedRoutine[]; onPick: (r: ListedRoutine) => void; inSheet?: boolean }) {
  if (!routines.length) return null;
  return (
    <section aria-label={title}>
      <h2 className="mb-1.5 px-1 text-sm font-semibold text-muted">{title}</h2>
      <div className={`flex flex-col divide-y divide-border overflow-hidden rounded-2xl ${inSheet ? "bg-surface-2" : "bg-surface"}`}>
        {routines.map((r) => {
          const { routine } = r.full;
          return (
            <button
              key={routine.id}
              onClick={() => onPick(r)}
              aria-label={`${routine.name}${routine.variantsEnabled ? `, suggested ${r.suggested}` : ""}${r.sharedBy ? `, shared by ${r.sharedBy}` : ""}`}
              className={`flex items-center gap-3 px-4 py-3 text-left ${inSheet ? "active:bg-border" : "active:bg-surface-2"}`}
            >
              <span className="min-w-0 flex-1">
                <span className="flex items-center gap-2">
                  <span className="truncate font-semibold">{routine.name}</span>
                  {routine.variantsEnabled && <VariantBadge variant={r.suggested} />}
                </span>
                <span className="block truncate text-sm text-muted">{r.preview || "No exercises"}</span>
                {r.sharedBy && <span className="block text-xs font-semibold text-accent">Shared by {r.sharedBy}</span>}
              </span>
              <span className="shrink-0 text-muted"><ChevronRight /></span>
            </button>
          );
        })}
      </div>
    </section>
  );
}
