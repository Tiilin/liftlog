import { ChevronRight } from "../icons";
import { navigate } from "../router";
import { useRoutineList, type ListedRoutine } from "./useRoutineList";

/** Your routines on the Profile: make, open and edit them. Workouts are started from the Workout tab. */
export function RoutinesSection({ userId }: { userId: string }) {
  const routines = useRoutineList(userId);
  return (
    <section aria-label="Routines" className="flex flex-col gap-2">
      <div className="flex items-center justify-between">
        <h2 className="text-xl font-bold">Routines</h2>
        <button onClick={() => navigate("/routines/new")} className="text-sm font-semibold text-accent">+ New routine</button>
      </div>
      {routines?.own.length === 0 && (
        <p className="text-sm text-muted">Save your regular workouts as routines, with optional heavy and light days.</p>
      )}
      {routines && routines.own.length > 0 && <Rows routines={routines.own} />}
      {routines && routines.shared.length > 0 && (
        <>
          <h3 className="mt-2 text-sm font-semibold text-muted">From friends</h3>
          <Rows routines={routines.shared} />
        </>
      )}
    </section>
  );
}

const Rows = ({ routines }: { routines: ListedRoutine[] }) => (
  <div className="flex flex-col divide-y divide-border overflow-hidden rounded-2xl bg-surface">
    {routines.map(({ full: { routine }, preview, sharedBy }) => (
      <button key={routine.id} onClick={() => navigate(`/routines/${routine.id}`)} className="flex items-center gap-3 px-4 py-3 text-left active:bg-surface-2">
        <span className="min-w-0 flex-1">
          <span className="block truncate font-semibold">{routine.name}</span>
          <span className="block truncate text-sm text-muted">{preview || "No exercises"}</span>
          {sharedBy && <span className="block text-xs font-semibold text-accent">Shared by {sharedBy}</span>}
        </span>
        <span className="shrink-0 text-muted"><ChevronRight /></span>
      </button>
    ))}
  </div>
);
