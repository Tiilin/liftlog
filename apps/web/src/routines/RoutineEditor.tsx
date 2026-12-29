import { isLinkedToNext, normalizeSupersets, suggestLight, supersetPositions, toggleSupersetLink, type TrackingType, type Variant } from "@liftlog/shared";
import { useLiveQuery } from "dexie-react-hooks";
import { useState } from "react";
import { db } from "../data/db";
import { deleteRoutine, draftFromWorkout, getRoutineFull, saveRoutine, toDraft, type RoutineDraft } from "../data/routines";
import { requestSync } from "../data/sync";
import { defaultTarget, effectiveTracking, setTracking, trackingOverrides, useTrackingOverrides } from "../data/tracking";
import { ChevronRight } from "../icons";
import { navigate } from "../router";
import { Button, NoteField, StatusBarFill } from "../ui";
import { ExercisePicker } from "../workout/ExercisePicker";
import { confirmDialog } from "../dialog";
import { copyDraft, incomingShare } from "../data/routine-shares";
import { useExercisePeek } from "../library/ExercisePeek";
import { EditSession } from "../session/SessionBuilder";
import { EditorExercise } from "./EditorExercise";
import { ReorderSheet } from "./ReorderSheet";
import { ScheduleSheet, scheduleText } from "./ScheduleSheet";
import { SharedRoutine } from "./SharedRoutine";

/** `fromWorkoutId`: start a new routine from a logged workout ("Save as routine"). */
/**
 * `fromWorkoutId`: start a new routine from a logged workout ("Save as routine").
 * `copyFromId`: start a new routine as a copy of another, e.g. a friend's shared one ("Save as my own copy").
 */
export function RoutineEditor({ id, userId, fromWorkoutId = null, copyFromId = null }: { id: string | null; userId: string; fromWorkoutId?: string | null; copyFromId?: string | null }) {
  const loaded = useLiveQuery(async () => (id ? ((await getRoutineFull(db, id)) ?? null) : null), [id]);
  const share = useLiveQuery(async () => (id ? await incomingShare(db, userId, id) : null), [id, userId]);
  const fromWorkout = useLiveQuery(async () => {
    const draft = fromWorkoutId ? await draftFromWorkout(db, fromWorkoutId) : null;
    // One block again, whatever part of the workout it was.
    return draft && { ...draft, exercises: draft.exercises.map((e) => ({ ...e, partId: null })) };
  }, [fromWorkoutId]);
  const copyOf = useLiveQuery(async () => (copyFromId ? ((await getRoutineFull(db, copyFromId)) ?? null) : null), [copyFromId]);
  if (id && (loaded === undefined || share === undefined)) return null;
  if (id && loaded === null) {
    return <main className="mx-auto max-w-md px-4 pt-6 text-center text-muted">Routine not found.</main>;
  }
  // A friend's routine is read-only.
  if (loaded && loaded.routine.userId !== userId) {
    return share ? <SharedRoutine full={loaded} share={share} userId={userId} /> : <main className="mx-auto max-w-md px-4 pt-6 text-center text-muted">Routine not found.</main>;
  }
  if (loaded?.routine.parts) return <EditSession initial={toDraft(loaded)} userId={userId} />;
  if (fromWorkoutId && fromWorkout === undefined) return null;
  if (copyFromId && copyOf === undefined) return null;
  if (copyOf?.routine.parts) return <EditSession initial={copyDraft(copyOf)} userId={userId} />;
  const initial: RoutineDraft = loaded
    ? toDraft(loaded)
    : copyOf
      ? copyDraft(copyOf)
      : (fromWorkout ?? { name: "", notes: "", variantsEnabled: false, alternation: "weekly", heavyWeekParity: "even", exercises: [] });
  return <Editor key={id ?? `new-${fromWorkoutId ?? ""}-${copyFromId ?? ""}`} initial={initial} userId={userId} isCopy={!!copyOf} />;
}

/** `isCopy`: saving goes to the routine list, not back to the friend's routine it was copied from. */
function Editor({ initial, userId, isCopy = false }: { initial: RoutineDraft; userId: string; isCopy?: boolean }) {
  const [draft, setDraft] = useState<EditorDraft>(() => ({ ...initial, exercises: initial.exercises.map((e) => ({ ...e, key: e.id ?? crypto.randomUUID() })) }));
  const [picking, setPicking] = useState(false);
  const [scheduling, setScheduling] = useState(false);
  const [reordering, setReordering] = useState(false);
  /** The day being edited, for routines with heavy and light days. */
  const [view, setView] = useState<Variant>("heavy");
  const names = useLiveQuery(() => db.exercises.bulkGet(draft.exercises.map((e) => e.exerciseId)), [draft.exercises]);
  const overrides = useTrackingOverrides(db, userId);
  /** "Log as" changes made here; saved (per exercise, for every routine and workout) with the routine. */
  const { open, peek } = useExercisePeek(userId);
  const [logAs, setLogAs] = useState<Map<string, TrackingType>>(new Map());
  const trackingAt = (i: number) => logAs.get(draft.exercises[i]!.exerciseId) ?? effectiveTracking(names?.[i], overrides);
  const changeLogAs = (i: number, t: TrackingType) => {
    if (t === trackingAt(i)) return;
    const exerciseId = draft.exercises[i]!.exerciseId;
    setLogAs((m) => new Map(m).set(exerciseId, t));
    // Targets for the old type don't fit the new one: start from that type's defaults.
    const heavy = defaultTarget(t);
    setDraft((d) => ({
      ...d,
      exercises: d.exercises.map((e) => (e.exerciseId === exerciseId ? { ...e, heavy, light: suggestLight(heavy), lightAuto: true } : e)),
    }));
  };
  const back = () => (history.length > 1 ? history.back() : navigate("/routines", { replace: true }));

  const set = (patch: Partial<EditorDraft>) => setDraft((d) => ({ ...d, ...patch }));
  const setExercise = (i: number, patch: Partial<RoutineDraft["exercises"][number]>) =>
    setDraft((d) => ({
      ...d,
      exercises: d.exercises.map((e, j) => {
        if (j !== i) return e;
        const next = { ...e, ...patch };
        // Light follows heavy until the user edits light by hand.
        if (patch.heavy && next.lightAuto) next.light = suggestLight(next.heavy);
        return next;
      }),
    }));
  const move = (from: number, to: number) =>
    setDraft((d) => {
      const ex = [...d.exercises];
      ex.splice(to, 0, ...ex.splice(from, 1));
      return { ...d, exercises: withGroups(ex, normalizeSupersets(ex.map((e) => e.supersetGroup))) };
    });
  const remove = (i: number) =>
    setDraft((d) => {
      const ex = d.exercises.filter((_, j) => j !== i);
      return { ...d, exercises: withGroups(ex, normalizeSupersets(ex.map((e) => e.supersetGroup))) };
    });
  const toggleLink = (i: number) =>
    setDraft((d) => ({ ...d, exercises: withGroups(d.exercises, toggleSupersetLink(d.exercises.map((e) => e.supersetGroup), i)) }));
  const positions = supersetPositions(draft.exercises.map((e) => e.supersetGroup));

  const enableVariants = (on: boolean) =>
    setDraft((d) => ({
      ...d,
      variantsEnabled: on,
      // Fill empty light targets from heavy ones when turning variants on.
      exercises: on
        ? d.exercises.map((e) => (e.lightAuto || (e.light.reps == null && e.light.weightKg == null) ? { ...e, light: suggestLight(e.heavy), lightAuto: true } : e))
        : d.exercises,
    }));

  async function save() {
    await saveRoutine(db, userId, { ...draft, name: draft.name.trim() || "My routine" });
    const own = await trackingOverrides(db, userId);
    for (const [exerciseId, t] of logAs) {
      const exercise = await db.exercises.get(exerciseId);
      if (!exercise || t === effectiveTracking(exercise, own)) continue;
      await setTracking(db, userId, exerciseId, t === exercise.trackingType ? null : t);
    }
    requestSync();
    if (isCopy) navigate("/routines", { replace: true });
    else back();
  }

  async function removeRoutine() {
    if (!draft.id || !(await confirmDialog({ title: "Delete this routine?", message: "Past workouts are kept.", confirmLabel: "Delete routine", destructive: true }))) return;
    await deleteRoutine(db, draft.id);
    requestSync();
    navigate("/routines", { replace: true });
  }

  const groups = draft.exercises.map((e) => e.supersetGroup);
  const day: Variant = draft.variantsEnabled ? view : "heavy";

  return (
    <main className="mx-auto flex max-w-md flex-col gap-4 px-4 pb-28">
      <StatusBarFill />
      <header className="sticky top-[env(safe-area-inset-top)] z-20 -mx-4 border-b border-border bg-bg/95 px-4 backdrop-blur">
        <div className="grid grid-cols-[1fr_auto_1fr] items-center py-2.5">
          <button onClick={back} className="justify-self-start py-2 pr-3 text-accent">Cancel</button>
          <h1 className="font-semibold">{draft.id ? "Edit routine" : "New routine"}</h1>
          <button onClick={save} disabled={draft.exercises.length === 0} className="justify-self-end rounded-full bg-accent px-5 py-2 font-semibold text-white disabled:opacity-40">
            Save
          </button>
        </div>
        {draft.variantsEnabled && draft.exercises.length > 0 && (
          <div role="radiogroup" aria-label="Day to edit" className="mb-2.5 grid grid-cols-2 gap-1 rounded-xl bg-surface-2 p-1">
            {(["heavy", "light"] as const).map((v) => (
              <button
                key={v}
                role="radio"
                aria-checked={view === v}
                onClick={() => setView(v)}
                className={`rounded-lg py-1.5 font-semibold ${view === v ? (v === "heavy" ? "variant-heavy" : "variant-light") : "text-muted"}`}
              >
                {v === "heavy" ? "Heavy day" : "Light day"}
              </button>
            ))}
          </div>
        )}
      </header>

      <div className="flex flex-col gap-1">
        <input
          aria-label="Routine name"
          value={draft.name}
          onChange={(e) => set({ name: e.target.value })}
          placeholder="Routine name, e.g. Legs"
          className="w-full border-b border-border bg-transparent px-1 pb-2 text-2xl font-bold outline-none placeholder:text-muted/70 focus:border-accent"
        />
        <NoteField label="Routine notes" value={draft.notes} onChange={(notes) => set({ notes })} placeholder="Routine notes (warm-up, setup…)" className="mt-1" />
      </div>

      <button onClick={() => setScheduling(true)} className="flex items-center gap-3 rounded-2xl bg-surface px-4 py-3 text-left active:bg-surface-2">
        <span className="min-w-0 flex-1">
          <span className="block font-semibold">Heavy and light days</span>
          <span className="block text-sm text-muted">{scheduleText(draft)}</span>
        </span>
        <span className="shrink-0 text-muted"><ChevronRight /></span>
      </button>

      <ul className="flex flex-col gap-3" aria-label="Routine exercises">
        {draft.exercises.map((e, i) => (
          <li key={e.key}>
            <EditorExercise
              onOpen={open}
              entry={e}
              exercise={names?.[i]}
              tracking={trackingAt(i)}
              variants={draft.variantsEnabled}
              day={day}
              superset={positions[i]!}
              linkedToNext={isLinkedToNext(groups, i)}
              hasNext={i < draft.exercises.length - 1}
              onChange={(patch) => setExercise(i, patch)}
              onLogAs={(t) => changeLogAs(i, t)}
              onReorder={() => setReordering(true)}
              onToggleSuperset={() => toggleLink(i)}
              onRemove={() => remove(i)}
            />
          </li>
        ))}
      </ul>

      {scheduling && <ScheduleSheet value={draft} onToggle={enableVariants} onChange={set} onClose={() => setScheduling(false)} />}
      {reordering && (
        <ReorderSheet
          items={draft.exercises.map((e, i) => ({ key: e.key, name: names?.[i]?.name ?? "…", exercise: names?.[i], inSuperset: positions[i]!.group !== null }))}
          onMove={move}
          onClose={() => setReordering(false)}
        />
      )}
      <Button variant="secondary" onClick={() => setPicking(true)}>+ Add exercises</Button>
      {draft.id && <Button variant="ghost" onClick={removeRoutine} className="text-danger">Delete routine</Button>}

      {picking && (
        <ExercisePicker
          userId={userId}
          onCancel={() => setPicking(false)}
          onAdd={(ids) => {
            setPicking(false);
            void (async () => {
              // Start each exercise with targets that fit how it's logged (3 × 8, 3 × 45 s, 20 min…).
              const [list, own] = await Promise.all([db.exercises.bulkGet(ids), trackingOverrides(db, userId)]);
              setDraft((d) => ({
                ...d,
                exercises: [
                  ...d.exercises,
                  ...ids.map((exerciseId, k) => {
                    const heavy = defaultTarget(effectiveTracking(list[k], own));
                    return { key: crypto.randomUUID(), exerciseId, notes: "", supersetGroup: null, heavy, light: suggestLight(heavy), lightAuto: true };
                  }),
                ],
              }));
            })();
          }}
        />
      )}
      {peek}
    </main>
  );
}

/** Entries carry a key of their own, so a row keeps its state while it moves and an exercise can be in the routine twice. */
type EditorDraft = Omit<RoutineDraft, "exercises"> & { exercises: (RoutineDraft["exercises"][number] & { key: string })[] };

function withGroups<T extends { supersetGroup: number | null }>(ex: T[], groups: (number | null)[]): T[] {
  return ex.map((e, i) => (e.supersetGroup === groups[i] ? e : { ...e, supersetGroup: groups[i] ?? null }));
}
