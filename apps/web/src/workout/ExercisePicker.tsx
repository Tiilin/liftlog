import type { Exercise } from "@liftlog/shared";
import { useLiveQuery } from "dexie-react-hooks";
import { useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import { onlyActivity } from "../data/activities";
import { db } from "../data/db";
import { inLibrary } from "../data/own-exercises";
import { recentExerciseIds } from "../data/workouts";
import { CheckIcon, InfoIcon, SearchIcon } from "../icons";
import { SheetSelect } from "../sheet";
import { ExerciseDetail } from "../library/ExerciseDetail";
import { CategoryChips, useSessionCategory } from "../library/CategoryChips";
import { ExerciseThumb } from "../library/ExerciseImage";
import { CROSSFIT_CHIP, EMPTY_FILTER, facets, filterExercises, PREGNANCY_CHIP, titleCase, type LibraryFilter } from "../library/filter";
import { CreateNamed } from "../library/Library";
import { OwnExerciseEditor } from "../library/OwnExerciseEditor";
import { PregnancyNote } from "../library/PregnancyNote";

const PAGE = 60;

/**
 * Hevy-style "Add Exercise": search, equipment and muscle filters, round thumbnails
 * with a check badge, a highlighted row per pick, ⓘ for details, and one add button.
 * Picks are added in the order they were tapped.
 */
export function ExercisePicker({
  userId,
  onCancel,
  onAdd,
  single = false,
  title = "Add Exercise",
  initialQuery = "",
}: {
  userId: string;
  onCancel: () => void;
  onAdd: (ids: string[]) => void;
  /** Pick exactly one: a tap chooses and closes. */
  single?: boolean;
  title?: string;
  initialQuery?: string;
}) {
  // Friends' custom exercises (used in routines they share) can't be added to your own workouts.
  const all = useLiveQuery(() => db.exercises.filter((e) => inLibrary(e, userId)).toArray(), [userId]);
  const recentIds = useLiveQuery(() => recentExerciseIds(db, userId, 8), [userId]);
  const [filter, setFilter] = useState<LibraryFilter>({ ...EMPTY_FILTER, query: initialQuery });
  const [storedCategory, setCategory] = useSessionCategory("picker");
  const [selected, setSelected] = useState<string[]>([]);
  const [info, setInfo] = useState<string | null>(null);
  const [limit, setLimit] = useState(PAGE);
  /** The name to start a new exercise with; null = not creating. */
  const [creating, setCreating] = useState<string | null>(null);
  /** Created or chosen in the editor just now: listed on top, already picked. */
  const [fresh, setFresh] = useState<string[]>([]);

  const options = useMemo(() => facets(all ?? []), [all]);
  // Ignore a remembered category the library no longer has, so the list can't get stuck empty.
  const category = storedCategory && options.categories.includes(storedCategory) ? storedCategory : null;
  const deferred = useDeferredValue(useMemo(() => ({ ...filter, category }), [filter, category]));
  const results = useMemo(() => {
    // Activities have a place of their own under Start workout. A run can still be part of a workout,
    // so it is listed when searched for and under Functional (issue #210).
    const listActivities = deferred.query.trim() !== "" || deferred.category === CROSSFIT_CHIP;
    return filterExercises(listActivities ? (all ?? []) : (all ?? []).filter((e) => !onlyActivity(e)), deferred);
  }, [all, deferred]);
  const byId = useMemo(() => new Map((all ?? []).map((e) => [e.id, e])), [all]);
  // From the live filter (not the deferred one) so "Recent" hides as soon as you type.
  const unfiltered = !filter.query && !filter.muscle && !filter.equipment && !category;
  const listed = (ids: string[]) => (unfiltered ? ids.map((id) => byId.get(id)).filter((e): e is Exercise => !!e) : []);
  const recent = listed((recentIds ?? []).filter((id) => !fresh.includes(id)));
  const justNow = listed(fresh);

  const list = useRef<HTMLUListElement>(null);
  const sentinel = useRef<HTMLLIElement>(null);
  useEffect(() => {
    const el = sentinel.current;
    if (!el) return;
    const io = new IntersectionObserver((es) => es.some((e) => e.isIntersecting) && setLimit((l) => l + PAGE), {
      root: list.current,
      rootMargin: "600px",
    });
    io.observe(el);
    return () => io.disconnect();
  }, [results]);

  const update = (patch: Partial<LibraryFilter>) => {
    setFilter((f) => ({ ...f, ...patch }));
    setLimit(PAGE);
    list.current?.scrollTo({ top: 0 });
  };
  const toggle = (id: string) => (single ? onAdd([id]) : setSelected((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id])));
  const addFromEditor = (id: string) => {
    setCreating(null);
    if (single) return onAdd([id]);
    setSelected((s) => [...s.filter((x) => x !== id), id]);
    setFresh((f) => [id, ...f.filter((x) => x !== id)]);
    setCategory(null);
    update(EMPTY_FILTER);
  };
  const row = (e: Exercise) => <PickerRow key={e.id} exercise={e} picked={selected.includes(e.id)} onToggle={toggle} onInfo={setInfo} />;

  return (
    <div role="dialog" aria-modal="true" aria-label={single ? title : "Add exercises"} className="fixed inset-0 z-30 flex flex-col bg-bg" style={{ paddingTop: "env(safe-area-inset-top)" }}>
      <header className="grid grid-cols-[1fr_auto_1fr] items-center px-4 py-3">
        <button onClick={onCancel} className="justify-self-start rounded-full bg-surface px-4 py-2 text-accent active:bg-surface-2">
          Cancel
        </button>
        <h2 className="text-lg font-semibold">{title}</h2>
        <button onClick={() => setCreating(filter.query.trim())} aria-label="Create exercise" className="justify-self-end rounded-full bg-surface px-4 py-2 text-accent active:bg-surface-2">
          Create
        </button>
      </header>

      <div className="flex flex-col gap-2 px-4 pb-3">
        <label className="flex items-center gap-2 rounded-xl bg-surface px-3 text-muted focus-within:ring-2 focus-within:ring-accent">
          <SearchIcon />
          <input
            type="search"
            aria-label="Search exercises"
            placeholder="Search exercise"
            value={filter.query}
            onChange={(e) => update({ query: e.target.value })}
            className="w-full bg-transparent py-3 text-base text-fg outline-none placeholder:text-muted"
          />
        </label>
        <CategoryChips
            userId={userId}
          value={category}
          options={options.categories}
          onChange={(c) => {
            setCategory(c);
            setLimit(PAGE);
            list.current?.scrollTo({ top: 0 });
          }}
        />
        <div className="grid grid-cols-2 gap-2">
          <FilterButton label="Equipment" allLabel="All Equipment" value={filter.equipment} options={options.equipment} onChange={(equipment) => update({ equipment })} />
          <FilterButton label="Muscle" allLabel="All Muscles" value={filter.muscle} options={options.muscles} onChange={(muscle) => update({ muscle })} />
        </div>
      </div>

      <ul ref={list} aria-label="Exercises" className="flex-1 overflow-y-auto pb-32">
        {category === PREGNANCY_CHIP && (
          <li className="px-4 pb-1 pt-2">
            <PregnancyNote />
          </li>
        )}
        {justNow.length > 0 && (
          <>
            <li className="px-4 pb-1 pt-2 text-sm font-semibold text-muted">Picked just now</li>
            {justNow.map(row)}
          </>
        )}
        {recent.length > 0 && (
          <>
            <li className="px-4 pb-1 pt-2 text-sm font-semibold text-muted">Recent Exercises</li>
            {recent.map(row)}
            <li className="px-4 pb-1 pt-5 text-sm font-semibold text-muted">All Exercises</li>
          </>
        )}
        {results.slice(0, limit).map(row)}
        {results.length > limit && <li ref={sentinel} className="h-1" />}
        {all && results.length === 0 && <li className="px-4 py-10 text-center text-muted">No exercises match. Try another search or filter.</li>}
        {all && filter.query.trim() && results.length <= limit && <li><CreateNamed name={filter.query.trim()} onCreate={setCreating} /></li>}
      </ul>

      {selected.length > 0 && (
        <div className="pointer-events-none fixed inset-x-0 bottom-0 px-4 pt-6" style={{ paddingBottom: "calc(env(safe-area-inset-bottom) + 1rem)" }}>
          <button onClick={() => onAdd(selected)} className="pointer-events-auto w-full rounded-xl bg-accent py-3.5 text-lg font-semibold text-white shadow-lg shadow-black/40 active:brightness-90">
            Add {selected.length} {selected.length === 1 ? "exercise" : "exercises"}
          </button>
        </div>
      )}

      {creating !== null && <OwnExerciseEditor userId={userId} initialName={creating} onClose={() => setCreating(null)} onSaved={addFromEditor} onPick={addFromEditor} />}

      {info && (
        <div className="fixed inset-0 z-40 overflow-y-auto bg-bg" style={{ paddingTop: "env(safe-area-inset-top)" }}>
          <ExerciseDetail id={info} userId={userId} onBack={() => setInfo(null)} />
        </div>
      )}
    </div>
  );
}

function PickerRow({ exercise: e, picked, onToggle, onInfo }: { exercise: Exercise; picked: boolean; onToggle: (id: string) => void; onInfo: (id: string) => void }) {
  return (
    <li className={`relative flex items-center border-b border-border/60 ${picked ? "bg-accent/15" : ""}`}>
      {picked && <span aria-hidden="true" className="absolute inset-y-0 left-0 w-1 bg-accent" />}
      <button aria-pressed={picked} onClick={() => onToggle(e.id)} className="flex min-w-0 flex-1 items-center gap-4 py-3 pl-4 text-left active:bg-surface/60">
        <span className="relative shrink-0">
          <ExerciseThumb exercise={e} name={e.name} className="h-14 w-14 rounded-full!" />
          {picked && (
            <span className="absolute -right-1 -top-1 flex h-6 w-6 items-center justify-center rounded-full bg-accent text-white ring-2 ring-bg">
              <CheckIcon />
            </span>
          )}
        </span>
        <span className="min-w-0">
          <span className="block truncate text-[17px] font-medium">{e.name}</span>
          <span className="block truncate text-muted">{titleCase(e.primaryMuscles[0] ?? e.category)}{e.isCustom && " · Yours"}</span>
        </span>
      </button>
      <button
        onClick={() => onInfo(e.id)}
        aria-label="Details"
        title={`${e.name} details`}
        className="mx-3 flex h-11 w-11 shrink-0 items-center justify-center"
      >
        <span className="flex h-7 w-7 items-center justify-center rounded-full bg-surface-2 text-muted">
          <InfoIcon />
        </span>
      </button>
    </li>
  );
}

function FilterButton(props: { label: string; allLabel: string; value: string | null; options: string[]; onChange: (v: string | null) => void }) {
  const active = props.value !== null;
  return (
    <SheetSelect
      label={props.label}
      title={props.label}
      sections={[{ items: [{ value: null as string | null, label: props.allLabel, checked: !active }, ...props.options.map((o) => ({ value: o as string | null, label: titleCase(o), checked: o === props.value }))] }]}
      onSelect={props.onChange}
      className={`min-w-0 rounded-xl px-3 py-3 text-center font-semibold ${active ? "bg-accent text-white" : "bg-surface text-fg"}`}
    >
      <span className="block truncate">{active ? titleCase(props.value!) : props.allLabel}</span>
    </SheetSelect>
  );
}
