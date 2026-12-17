import { useLiveQuery } from "dexie-react-hooks";
import { useDeferredValue, useMemo, useState } from "react";
import { db } from "../data/db";
import { SearchIcon } from "../icons";
import { ExerciseThumb } from "../library/ExerciseImage";
import { EMPTY_FILTER, filterExercises, titleCase } from "../library/filter";

export function ExercisePicker({ onCancel, onAdd }: { onCancel: () => void; onAdd: (ids: string[]) => void }) {
  const all = useLiveQuery(() => db.exercises.toArray(), []);
  const [query, setQuery] = useState("");
  const deferred = useDeferredValue(query);
  const [selected, setSelected] = useState<string[]>([]);
  const results = useMemo(() => filterExercises(all ?? [], { ...EMPTY_FILTER, query: deferred }).slice(0, 80), [all, deferred]);

  const toggle = (id: string) => setSelected((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));

  return (
    <div role="dialog" aria-modal="true" aria-label="Add exercises" className="fixed inset-0 z-30 flex flex-col bg-bg" style={{ paddingTop: "env(safe-area-inset-top)" }}>
      <header className="flex items-center justify-between px-4 py-3">
        <button onClick={onCancel} className="text-accent">Cancel</button>
        <h2 className="font-semibold">Add exercises</h2>
        <span className="w-12" />
      </header>
      <div className="px-4 pb-2">
        <label className="flex items-center gap-2 rounded-xl bg-surface-2 px-3 text-muted">
          <SearchIcon />
          <input
            autoFocus
            type="search"
            aria-label="Search exercises"
            placeholder="Search exercise"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            className="w-full bg-transparent py-3 text-base text-white outline-none placeholder:text-muted"
          />
        </label>
      </div>
      <ul className="flex-1 overflow-y-auto px-4 pb-28">
        {results.map((e) => {
          const order = selected.indexOf(e.id);
          return (
            <li key={e.id}>
              <button
                aria-pressed={order >= 0}
                onClick={() => toggle(e.id)}
                className={`flex w-full items-center gap-3 border-b border-border/60 py-2.5 text-left ${order >= 0 ? "bg-accent/10" : ""}`}
              >
                <ExerciseThumb path={e.imagePaths[0]} name={e.name} className="h-11 w-11" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium">{e.name}</span>
                  <span className="block truncate text-sm text-muted">{titleCase(e.primaryMuscles.join(", ") || e.category)}</span>
                </span>
                {order >= 0 && (
                  <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-accent text-xs font-bold">{order + 1}</span>
                )}
              </button>
            </li>
          );
        })}
      </ul>
      {selected.length > 0 && (
        <div className="fixed inset-x-0 bottom-0 px-4 pt-3" style={{ paddingBottom: "calc(env(safe-area-inset-bottom) + 1rem)" }}>
          <button onClick={() => onAdd(selected)} className="w-full rounded-xl bg-accent py-3.5 font-semibold">
            Add {selected.length} {selected.length === 1 ? "exercise" : "exercises"}
          </button>
        </div>
      )}
    </div>
  );
}
