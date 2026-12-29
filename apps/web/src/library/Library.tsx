import type { Exercise } from "@liftlog/shared";
import { useLiveQuery } from "dexie-react-hooks";
import { useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import { onlyActivity } from "../data/activities";
import { db } from "../data/db";
import { inLibrary } from "../data/own-exercises";
import { recentExerciseIds } from "../data/workouts";
import { ChevronDown, ChevronLeft, SearchIcon } from "../icons";
import { SheetSelect } from "../sheet";
import { navigate } from "../router";
import { StatusBarFill } from "../ui";
import { CategoryChips, useSessionCategory } from "./CategoryChips";
import { ExerciseThumb } from "./ExerciseImage";
import { EMPTY_FILTER, facets, filterExercises, PREGNANCY_CHIP, titleCase, type LibraryFilter } from "./filter";
import { OwnExerciseEditor } from "./OwnExerciseEditor";
import { PregnancyNote } from "./PregnancyNote";

const PAGE = 50;

export function Library({ syncing, syncError, userId }: { syncing: boolean; syncError: string | null; userId: string }) {
  // Friends' custom exercises (used in routines they share) are not part of your library, and what
  // is logged under Activity isn't listed here (issue #210).
  const all = useLiveQuery(() => db.exercises.filter((e) => inLibrary(e, userId) && !onlyActivity(e)).toArray(), [userId]);
  const recentIds = useLiveQuery(() => recentExerciseIds(db, userId, 8), [userId]);
  const [filter, setFilter] = useState<LibraryFilter>(EMPTY_FILTER);
  const [storedCategory, setCategory] = useSessionCategory("library");
  const [limit, setLimit] = useState(PAGE);
  /** The name to start a new exercise with; null = not creating. */
  const [creating, setCreating] = useState<string | null>(null);

  const options = useMemo(() => facets(all ?? []), [all]);
  // Ignore a remembered category the library no longer has, so the list can't get stuck empty.
  const category = storedCategory && options.categories.includes(storedCategory) ? storedCategory : null;
  const deferred = useDeferredValue(useMemo(() => ({ ...filter, category }), [filter, category]));
  const results = useMemo(() => filterExercises(all ?? [], deferred), [all, deferred]);

  // From the live filter (not the deferred one) so they hide as soon as you type.
  const unfiltered = !filter.query && !filter.muscle && !filter.equipment && !category;
  const recent = useMemo(() => {
    if (!unfiltered) return [];
    const byId = new Map((all ?? []).map((e) => [e.id, e]));
    return (recentIds ?? []).map((id) => byId.get(id)).filter((e): e is Exercise => !!e);
  }, [all, recentIds, unfiltered]);

  // Grow the rendered list as the user scrolls (cheap stand-in for virtualization).
  const sentinel = useRef<HTMLLIElement>(null);
  useEffect(() => {
    const el = sentinel.current;
    if (!el) return;
    const io = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting)) setLimit((l) => l + PAGE);
    }, { rootMargin: "600px" });
    io.observe(el);
    return () => io.disconnect();
  }, [results, recentIds]);

  const update = (patch: Partial<LibraryFilter>) => {
    setFilter((f) => ({ ...f, ...patch }));
    setLimit(PAGE);
  };

  const empty = all !== undefined && all.length === 0;

  return (
    <main className="mx-auto max-w-md px-4 pb-28 pt-4">
      <header className="mb-3 flex items-center gap-1">
        <button onClick={() => (history.length > 1 ? history.back() : navigate("/"))} data-back className="-ml-2 flex items-center text-accent" aria-label="Back">
          <ChevronLeft />
        </button>
        <h1 className="flex-1 text-2xl font-bold">Exercises</h1>
        <button onClick={() => setCreating("")} aria-label="Create exercise" className="rounded-full bg-surface px-4 py-2 font-semibold text-accent active:bg-surface-2">
          + Create
        </button>
      </header>

      <StatusBarFill />
      <div className="sticky top-[env(safe-area-inset-top)] z-10 -mx-4 bg-bg px-4 pb-3 pt-1">
        <label className="flex items-center gap-2 rounded-xl bg-surface-2 px-3 text-muted focus-within:ring-2 focus-within:ring-accent">
          <SearchIcon />
          <span className="sr-only">Search exercises</span>
          <input
            type="search"
            placeholder="Search exercise"
            value={filter.query}
            onChange={(e) => update({ query: e.target.value })}
            className="w-full bg-transparent py-3 text-base text-fg outline-none placeholder:text-muted"
          />
        </label>
        <div className="mt-2">
          <CategoryChips
            userId={userId}
            value={category}
            options={options.categories}
            onChange={(c) => {
              setCategory(c);
              setLimit(PAGE);
            }}
          />
        </div>
        <div className="mt-2 flex gap-2">
          <FilterSelect
            label="Muscle"
            allLabel="All muscles"
            value={filter.muscle}
            options={options.muscles}
            onChange={(muscle) => update({ muscle })}
          />
          <FilterSelect
            label="Equipment"
            allLabel="All equipment"
            value={filter.equipment}
            options={options.equipment}
            onChange={(equipment) => update({ equipment })}
          />
        </div>
      </div>

      {empty && (
        <p role="status" className="mt-8 text-center text-muted">
          {syncError
            ? `Couldn't load exercises: ${syncError}`
            : syncing
              ? "Loading the exercise library… The server may need a minute to wake up."
              : "No exercises yet."}
        </p>
      )}

      {!empty && all && recentIds && (
        <>
          {category === PREGNANCY_CHIP && <PregnancyNote className="mb-3" />}
          {recent.length > 0 && (
            <section aria-label="Recent Exercises" className="mb-6">
              <h2 className="mb-1 text-sm font-semibold text-muted">Recent Exercises</h2>
              <ul className="flex flex-col">
                {recent.map((e) => (
                  <ExerciseRow key={e.id} exercise={e} />
                ))}
              </ul>
            </section>
          )}
          <div className="mb-2 flex items-baseline justify-between text-sm text-muted">
            {recent.length > 0 && <h2 className="font-semibold">All Exercises</h2>}
            <p aria-live="polite">
              {results.length} {results.length === 1 ? "exercise" : "exercises"}
            </p>
          </div>
          <ul className="flex flex-col">
            {results.slice(0, limit).map((e) => (
              <ExerciseRow key={e.id} exercise={e} />
            ))}
            {results.length > limit && <li ref={sentinel} className="h-1" />}
          </ul>
          {results.length === 0 && (
            <p className="mt-6 text-center text-muted">No exercises match. Try another search or filter.</p>
          )}
          {filter.query.trim() && results.length <= limit && <CreateNamed name={filter.query.trim()} onCreate={setCreating} />}
        </>
      )}
      {creating !== null && (
        <OwnExerciseEditor
          userId={userId}
          initialName={creating}
          onClose={() => setCreating(null)}
          onSaved={(id) => navigate(`/exercises/${id}`)}
          onPick={(id) => navigate(`/exercises/${id}`)}
        />
      )}
    </main>
  );
}

/** Below the search results, for when what you searched for isn't there. */
export function CreateNamed({ name, onCreate }: { name: string; onCreate: (name: string) => void }) {
  return (
    <div className="px-4 py-5 text-center">
      <button onClick={() => onCreate(name)} className="max-w-full rounded-full bg-surface-2 px-5 py-3 font-semibold text-accent active:bg-border">
        + Create “{name}”
      </button>
    </div>
  );
}

function ExerciseRow({ exercise: e }: { exercise: Exercise }) {
  return (
    <li>
      <button
        onClick={() => navigate(`/exercises/${e.id}`)}
        className="flex w-full items-center gap-3 border-b border-border/60 py-2.5 text-left active:bg-surface"
      >
        <ExerciseThumb exercise={e} name={e.name} className="h-12 w-12" />
        <span className="min-w-0">
          <span className="block truncate font-medium">{e.name}</span>
          <span className="block truncate text-sm text-muted">
            {titleCase(e.primaryMuscles.join(", ") || e.category)}
            {e.isCustom && " · Yours"}
          </span>
        </span>
      </button>
    </li>
  );
}

function FilterSelect(props: {
  label: string;
  allLabel: string;
  value: string | null;
  options: string[];
  onChange: (v: string | null) => void;
}) {
  const active = props.value !== null;
  return (
    <SheetSelect
      label={props.label}
      title={props.label}
      sections={[{ items: [{ value: null as string | null, label: props.allLabel, checked: !active }, ...props.options.map((o) => ({ value: o as string | null, label: titleCase(o), checked: o === props.value }))] }]}
      onSelect={props.onChange}
      className={`flex flex-1 items-center justify-center gap-1 rounded-full px-3 py-2 text-sm font-medium ${active ? "bg-accent text-white" : "bg-surface-2 text-fg"}`}
    >
      <span className="truncate">{active ? titleCase(props.value!) : props.allLabel}</span>
      <ChevronDown size={14} />
    </SheetSelect>
  );
}
