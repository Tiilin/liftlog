import { useLiveQuery } from "dexie-react-hooks";
import { useMemo, useState } from "react";
import { db } from "../data/db";
import { filterMyExercises, myExercises, sortMyExercises, type MyExercise, type MyExercisesSort } from "../data/my-exercises";
import { useTrackingOverrides } from "../data/tracking";
import { formatMetric } from "../history/format-set";
import { SearchIcon } from "../icons";
import { ExerciseThumb } from "../library/ExerciseImage";
import { navigate } from "../router";
import { StatusBarFill } from "../ui";
import { PageHeader } from "./PageHeader";

const SORTS: { id: MyExercisesSort; label: string }[] = [
  { id: "recent", label: "Recent" },
  { id: "name", label: "Name" },
  { id: "sessions", label: "Sessions" },
];

/** Search and sort survive opening an exercise and coming back (the page remounts). */
function useSessionState<T extends string>(key: string, initial: T): [T, (v: T) => void] {
  const [value, setValue] = useState<T>(() => (sessionStorage.getItem(key) as T | null) ?? initial);
  return [
    value,
    (v: T) => {
      sessionStorage.setItem(key, v);
      setValue(v);
    },
  ];
}

/** Profile → Exercises: the exercises you have trained, with progress (issue #12). */
export function MyExercises({ userId }: { userId: string }) {
  const overrides = useTrackingOverrides(db, userId);
  const all = useLiveQuery(() => (overrides ? myExercises(db, userId, overrides) : undefined), [userId, overrides]);
  const [query, setQuery] = useSessionState<string>("myExercises.query", "");
  const [sort, setSort] = useSessionState<MyExercisesSort>("myExercises.sort", "recent");
  const list = useMemo(() => (all ? sortMyExercises(filterMyExercises(all, query), sort) : []), [all, query, sort]);

  if (!all) return null;
  return (
    <main className="mx-auto max-w-md px-4 pb-28 pt-4">
      <PageHeader title="My exercises" />
      {all.length === 0 ? (
        <div className="mt-8 text-center">
          <p className="text-muted">No exercises yet. Exercises you log in a workout show up here with your progress.</p>
          <button onClick={() => navigate("/")} className="mt-2 font-semibold text-accent">Start a workout</button>
        </div>
      ) : (
        <>
          <StatusBarFill />
          <div className="sticky top-[env(safe-area-inset-top)] z-10 -mx-4 mt-3 bg-bg px-4 pb-3 pt-1">
            <label className="flex items-center gap-2 rounded-xl bg-surface-2 px-3 text-muted focus-within:ring-2 focus-within:ring-accent">
              <SearchIcon />
              <span className="sr-only">Search my exercises</span>
              <input
                type="search"
                placeholder="Search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                className="w-full bg-transparent py-3 text-base text-fg outline-none placeholder:text-muted"
              />
            </label>
            <div role="radiogroup" aria-label="Sort by" className="mt-2 flex items-center gap-2 text-sm">
              <span className="text-muted">Sort</span>
              {SORTS.map((s) => (
                <button
                  key={s.id}
                  role="radio"
                  aria-checked={sort === s.id}
                  onClick={() => setSort(s.id)}
                  className={`rounded-full px-3 py-1 font-semibold ${sort === s.id ? "bg-accent text-white" : "bg-surface-2 text-fg"}`}
                >
                  {s.label}
                </button>
              ))}
            </div>
          </div>
          <p className="text-sm text-muted">
            {list.length} {list.length === 1 ? "exercise" : "exercises"}
          </p>
          <ul aria-label="My exercises">
            {list.map((e) => <Row key={e.exerciseId} item={e} />)}
          </ul>
          {list.length === 0 && <p className="mt-6 text-center text-muted">No matches.</p>}
        </>
      )}
    </main>
  );
}

function Row({ item }: { item: MyExercise }) {
  const name = item.exercise?.name ?? "Unknown exercise";
  const last = new Date(item.lastPerformed).toLocaleDateString(undefined, { day: "numeric", month: "short", year: sameYear(item.lastPerformed) ? undefined : "numeric" });
  return (
    <li>
      <button
        onClick={() => navigate(`/exercises/${item.exerciseId}`)}
        className="flex w-full items-center gap-3 border-b border-border/60 py-2.5 text-left active:bg-surface"
      >
        <ExerciseThumb path={item.exercise?.imagePaths[0]} name={name} className="h-12 w-12" />
        <span className="min-w-0 flex-1">
          <span className="block truncate font-medium">{name}</span>
          <span className="block truncate text-sm text-muted">
            {item.sessions} {item.sessions === 1 ? "session" : "sessions"} · {last}
          </span>
        </span>
        {item.best && (
          <span className="shrink-0 text-right">
            <span className="block font-semibold tabular-nums">{formatMetric(item.best.value, item.best.metric.unit)}</span>
            <span className="block text-xs text-muted">{item.best.metric.label}</span>
          </span>
        )}
      </button>
    </li>
  );
}

const sameYear = (iso: string) => new Date(iso).getFullYear() === new Date().getFullYear();
