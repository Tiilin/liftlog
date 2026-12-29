import { ChevronRight, LayersIcon } from "../icons";
import { PartIcon } from "../session/parts";
import type { ListedRoutine } from "./useRoutineList";
import { VariantBadge } from "./VariantBadge";

/** Sessions first, then routines, with icons once there is something else than strength among them. */
export function OwnRoutines({ own, onPick, inSheet }: { own: ListedRoutine[]; onPick: (r: ListedRoutine) => void; inSheet?: boolean }) {
  const sessions = own.filter((r) => r.kind === "session");
  const routines = own.filter((r) => r.kind !== "session");
  const icons = own.some((r) => r.kind !== "strength");
  return (
    <>
      <RoutineGroup title="Your sessions" routines={sessions} icons={icons} onPick={onPick} inSheet={inSheet} />
      <RoutineGroup title="Your routines" routines={routines} icons={icons} onPick={onPick} inSheet={inSheet} />
    </>
  );
}

/** A titled list of routines to tap, on the Routines page and in the Start workout sheet. */
export function RoutineGroup({ title, routines, onPick, icons = false, inSheet = false }: { title: string; routines: ListedRoutine[]; onPick: (r: ListedRoutine) => void; /** Show what kind each one is. Only when there is more than one kind. */ icons?: boolean; inSheet?: boolean }) {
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
              {icons && (r.kind === "session" ? <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-accent/15 text-accent"><LayersIcon size={22} /></span> : <PartIcon kind={r.kind} />)}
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
