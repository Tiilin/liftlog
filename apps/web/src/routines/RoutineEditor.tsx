import { ALTERNATIONS, WEEK_PARITIES, isLinkedToNext, isoWeek, normalizeSupersets, suggestLightTargets, supersetPositions, toggleSupersetLink, type Alternation, type TrackingType, type Variant, type WeekParity } from "@liftlog/shared";
import { useLiveQuery } from "dexie-react-hooks";
import { useState, type ReactNode } from "react";
import { db } from "../data/db";
import { deleteRoutine, draftFromWorkout, getRoutineFull, saveRoutine, toDraft, type RoutineDraft, type TargetDraft } from "../data/routines";
import { requestSync } from "../data/sync";
import { defaultTarget, effectiveTracking, setTracking, trackingOverrides, useTrackingOverrides } from "../data/tracking";
import { ChevronDown, ChevronLeft, LinkIcon, ShareIcon } from "../icons";
import { choices, FIELD, SheetSelect } from "../sheet";
import { navigate } from "../router";
import { Button, Card, NoteField } from "../ui";
import { ExerciseControls, LogAsChip, RestChip } from "../workout/ExerciseControls";
import { ExercisePicker } from "../workout/ExercisePicker";
import { ExerciseThumb } from "../library/ExerciseImage";
import { formatClock, formatKg, parseDecimal, parseDuration, parseInteger } from "../workout/format";
import { confirmDialog } from "../dialog";
import { copyDraft, incomingShare } from "../data/routine-shares";
import { SharedRoutine } from "./SharedRoutine";
import { ShareRoutineSheet } from "./ShareRoutineSheet";


/** `fromWorkoutId`: start a new routine from a logged workout ("Save as routine"). */
const ALTERNATION_LABEL: Record<Alternation, string> = { weekly: "Every other week", per_session: "Every other session", manual: "I'll choose each time" };
const PARITY_LABEL: Record<WeekParity, string> = { even: "Even weeks", odd: "Odd weeks" };
const SCOPES = ["both", "heavy", "light"] as const satisfies readonly ("both" | Variant)[];
const SCOPE_LABEL: Record<(typeof SCOPES)[number], string> = { both: "Heavy and light days", heavy: "Heavy days only", light: "Light days only" };

/** `copyFromId`: start a new routine as a copy of another, e.g. a friend's shared one ("Save as my own copy"). */
export function RoutineEditor({ id, userId, fromWorkoutId = null, copyFromId = null }: { id: string | null; userId: string; fromWorkoutId?: string | null; copyFromId?: string | null }) {
  const loaded = useLiveQuery(async () => (id ? ((await getRoutineFull(db, id)) ?? null) : null), [id]);
  const share = useLiveQuery(async () => (id ? await incomingShare(db, userId, id) : null), [id, userId]);
  const fromWorkout = useLiveQuery(async () => (fromWorkoutId ? await draftFromWorkout(db, fromWorkoutId) : null), [fromWorkoutId]);
  const copyOf = useLiveQuery(async () => (copyFromId ? ((await getRoutineFull(db, copyFromId)) ?? null) : null), [copyFromId]);
  if (id && (loaded === undefined || share === undefined)) return null;
  if (id && loaded === null) {
    return <main className="mx-auto max-w-md px-4 pt-6 text-center text-muted">Routine not found.</main>;
  }
  // A friend's routine is read-only.
  if (loaded && loaded.routine.userId !== userId) {
    return share ? <SharedRoutine full={loaded} share={share} userId={userId} /> : <main className="mx-auto max-w-md px-4 pt-6 text-center text-muted">Routine not found.</main>;
  }
  if (fromWorkoutId && fromWorkout === undefined) return null;
  if (copyFromId && copyOf === undefined) return null;
  const initial: RoutineDraft = loaded
    ? toDraft(loaded)
    : copyOf
      ? copyDraft(copyOf)
      : (fromWorkout ?? { name: "", notes: "", variantsEnabled: false, alternation: "weekly", heavyWeekParity: "even", exercises: [] });
  return <Editor key={id ?? `new-${fromWorkoutId ?? ""}-${copyFromId ?? ""}`} initial={initial} userId={userId} isCopy={!!copyOf} />;
}

/** `isCopy`: saving goes to the routine list, not back to the friend's routine it was copied from. */
function Editor({ initial, userId, isCopy = false }: { initial: RoutineDraft; userId: string; isCopy?: boolean }) {
  const [draft, setDraft] = useState<RoutineDraft>(initial);
  const [picking, setPicking] = useState(false);
  const [sharing, setSharing] = useState(false);
  /** Preview one day's exercises; reordering and supersets are edited in "all". */
  const [view, setView] = useState<"all" | Variant>("all");
  const shown = draft.variantsEnabled ? view : "all";
  const names = useLiveQuery(() => db.exercises.bulkGet(draft.exercises.map((e) => e.exerciseId)), [draft.exercises]);
  const overrides = useTrackingOverrides(db, userId);
  /** "Log as" changes made here; saved (per exercise, for every routine and workout) with the routine. */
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
      exercises: d.exercises.map((e) => (e.exerciseId === exerciseId ? { ...e, heavy, light: suggestLightTargets(heavy), lightAuto: true } : e)),
    }));
  };
  const back = () => (history.length > 1 ? history.back() : navigate("/profile", { replace: true }));

  const set = (patch: Partial<RoutineDraft>) => setDraft((d) => ({ ...d, ...patch }));
  const setExercise = (i: number, patch: Partial<RoutineDraft["exercises"][number]>) =>
    setDraft((d) => ({
      ...d,
      exercises: d.exercises.map((e, j) => {
        if (j !== i) return e;
        const next = { ...e, ...patch };
        // Light follows heavy until the user edits light by hand.
        if (patch.heavy && next.lightAuto) next.light = suggestLightTargets(next.heavy);
        return next;
      }),
    }));
  const move = (i: number, dir: -1 | 1) =>
    setDraft((d) => {
      const ex = [...d.exercises];
      const j = i + dir;
      if (j < 0 || j >= ex.length) return d;
      [ex[i], ex[j]] = [ex[j]!, ex[i]!];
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
        ? d.exercises.map((e) => (e.lightAuto || (e.light.reps == null && e.light.weightKg == null) ? { ...e, light: suggestLightTargets(e.heavy), lightAuto: true } : e))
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
    if (isCopy) navigate("/profile", { replace: true });
    else back();
  }

  async function removeRoutine() {
    if (!draft.id || !(await confirmDialog({ title: "Delete this routine?", message: "Past workouts are kept.", confirmLabel: "Delete routine", destructive: true }))) return;
    await deleteRoutine(db, draft.id);
    requestSync();
    navigate("/profile", { replace: true });
  }

  const week = isoWeek(new Date());
  const thisWeek = week % 2 === 0 === (draft.heavyWeekParity === "even") ? "heavy" : "light";

  return (
    <main className="mx-auto flex max-w-md flex-col gap-4 px-4 pb-28 pt-4">
      <header className="flex items-center justify-between pr-14">
        <button onClick={back} className="-ml-2 flex items-center text-accent"><ChevronLeft />Cancel</button>
        <button onClick={save} disabled={draft.exercises.length === 0} className="rounded-lg bg-accent px-4 py-2 font-semibold text-white disabled:opacity-40">
          Save
        </button>
      </header>

      <label className="flex flex-col gap-1">
        <span className="text-sm text-muted">Routine name</span>
        <input
          value={draft.name}
          onChange={(e) => set({ name: e.target.value })}
          placeholder="e.g. Legs"
          className="rounded-xl bg-surface-2 px-4 py-3 text-lg font-semibold outline-none focus:ring-2 focus:ring-accent"
        />
      </label>

      <NoteField label="Routine notes" value={draft.notes} onChange={(notes) => set({ notes })} placeholder="Routine notes (warm-up, setup…)" />

      <Card className="flex flex-col gap-3">
        <label className="flex items-center justify-between gap-4">
          <span className="flex flex-col">
            <span className="font-semibold">Heavy and light days</span>
            <span className="text-sm text-muted">Separate targets, alternating to vary the load.</span>
          </span>
          <input
            type="checkbox"
            role="switch"
            checked={draft.variantsEnabled}
            onChange={(e) => enableVariants(e.target.checked)}
            className="h-6 w-11 shrink-0 cursor-pointer appearance-none rounded-full bg-surface-2 transition before:block before:h-5 before:w-5 before:translate-x-0.5 before:rounded-full before:bg-white before:shadow before:transition checked:bg-emerald-500 checked:before:translate-x-[1.375rem]"
          />
        </label>
        {draft.variantsEnabled && (
          <>
            <div className="flex items-center justify-between gap-3">
              <span className="text-sm">Alternate</span>
              <SheetSelect
                label="Alternate"
                sections={[{ items: choices(ALTERNATIONS, draft.alternation, (a) => ALTERNATION_LABEL[a]) }]}
                onSelect={(alternation) => set({ alternation })}
                className={FIELD}
              >
                <span>{ALTERNATION_LABEL[draft.alternation]}</span>
                <ChevronDown />
              </SheetSelect>
            </div>
            {draft.alternation === "weekly" && (
              <div className="flex items-center justify-between gap-3">
                <span className="text-sm">
                  Heavy weeks
                  <span className="block text-xs text-muted">This is week {week} → {thisWeek}</span>
                </span>
                <SheetSelect
                  label="Heavy weeks"
                  sections={[{ items: choices(WEEK_PARITIES, draft.heavyWeekParity, (p) => PARITY_LABEL[p]) }]}
                  onSelect={(heavyWeekParity) => set({ heavyWeekParity })}
                  className={FIELD}
                >
                  <span>{PARITY_LABEL[draft.heavyWeekParity]}</span>
                  <ChevronDown />
                </SheetSelect>
              </div>
            )}
          </>
        )}
      </Card>

      {draft.variantsEnabled && draft.exercises.length > 0 && (
        <div role="radiogroup" aria-label="Show exercises for" className="grid grid-cols-3 gap-1 rounded-xl bg-surface-2 p-1 text-sm">
          {(["all", "heavy", "light"] as const).map((v) => (
            <button
              key={v}
              role="radio"
              aria-checked={shown === v}
              onClick={() => setView(v)}
              className={`rounded-lg py-1.5 font-semibold ${shown === v ? (v === "heavy" ? "bg-orange-500 text-white" : v === "light" ? "bg-sky-500 text-white" : "bg-surface text-fg") : "text-muted"}`}
            >
              {v === "all" ? "All" : v === "heavy" ? "Heavy day" : "Light day"}
            </button>
          ))}
        </div>
      )}

      <ul className="flex flex-col" aria-label="Routine exercises">
        {draft.exercises.map((e, i) => {
          const scope = draft.variantsEnabled ? (e.variant ?? null) : null;
          if (shown !== "all" && scope !== null && scope !== shown) return null;
          const showHeavy = scope !== "light" && shown !== "light";
          const showLight = draft.variantsEnabled && scope !== "heavy" && shown !== "heavy";
          const editLayout = shown === "all";
          const sp = positions[i]!;
          const linked = isLinkedToNext(draft.exercises.map((x) => x.supersetGroup), i);
          const name = names?.[i]?.name ?? "exercise";
          return (
          <li key={e.id ?? `${e.exerciseId}-${i}`} className="flex flex-col">
            <div className={`rounded-2xl bg-surface p-3 ${sp.group ? "border-l-4 border-violet-500" : ""}`}>
            {sp.letter && sp.first && <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-violet-400">Superset {sp.letter}</p>}
            <div className="mb-2 flex items-center justify-between gap-2">
              <span className="flex min-w-0 items-center gap-2.5">
                <ExerciseThumb path={names?.[i]?.imagePaths[0]} name={names?.[i]?.name} className="h-10 w-10" />
                <span className="min-w-0 truncate font-semibold">{names?.[i]?.name ?? "…"}</span>
              </span>
              {editLayout && <span className="flex shrink-0 gap-1">
                <button aria-label="Move up" onClick={() => move(i, -1)} disabled={i === 0} className="rounded-lg bg-surface-2 px-2.5 py-1 disabled:opacity-30">↑</button>
                <button aria-label="Move down" onClick={() => move(i, 1)} disabled={i === draft.exercises.length - 1} className="rounded-lg bg-surface-2 px-2.5 py-1 disabled:opacity-30">↓</button>
                <button aria-label={`Remove ${names?.[i]?.name ?? "exercise"}`} onClick={() => remove(i)} className="rounded-lg bg-surface-2 px-2.5 py-1 text-danger">✕</button>
              </span>}
            </div>
            <ExerciseControls name={name} notes={e.notes} onNotesChange={(notes) => setExercise(i, { notes })} className="mb-2">
              <RestChip name={name} seconds={e.restSeconds ?? null} defaultLabel="Default" onChange={(restSeconds) => setExercise(i, { restSeconds })} />
              <LogAsChip name={name} value={trackingAt(i)} onChange={(t) => changeLogAs(i, t)} />
            </ExerciseControls>
            {draft.variantsEnabled && (
              <div className="mb-1 flex items-center justify-between gap-3 text-sm">
                <span className="text-muted">Use on</span>
                <SheetSelect
                  label={`Use ${name} on`}
                  title={`Use ${name} on`}
                  sections={[{ items: choices(SCOPES, scope ?? "both", (v) => SCOPE_LABEL[v]) }]}
                  onSelect={(v) => setExercise(i, { variant: v === "both" ? null : v })}
                  className={`inline-flex items-center gap-1 rounded-lg bg-surface-2 px-2 py-1 active:bg-border ${scope === "heavy" ? "text-orange-400" : scope === "light" ? "text-sky-400" : ""}`}
                >
                  <span>{SCOPE_LABEL[scope ?? "both"]}</span>
                  <ChevronDown size={14} />
                </SheetSelect>
              </div>
            )}
            {showHeavy && <TargetRow label={draft.variantsEnabled ? "Heavy" : "Target"} tracking={trackingAt(i)} value={e.heavy} onChange={(heavy) => setExercise(i, { heavy })} />}
            {showLight && (
              <>
                <TargetRow label="Light" tracking={trackingAt(i)} value={e.light} onChange={(light) => setExercise(i, { light, lightAuto: false })} />
                {scope === null && (
                  <button onClick={() => setExercise(i, { light: suggestLightTargets(e.heavy), lightAuto: true })} className="mt-1 text-xs font-semibold text-accent">
                    Suggest light from heavy
                  </button>
                )}
              </>
            )}
            </div>
            {editLayout && i < draft.exercises.length - 1 && (
              <button
                onClick={() => toggleLink(i)}
                aria-pressed={linked}
                aria-label={linked ? `Unlink ${name} from superset` : `Superset ${name} with next`}
                className={`mx-auto my-1 rounded-full px-3 py-1 text-xs font-semibold ${linked ? "bg-violet-500/20 text-violet-300" : "text-muted"}`}
              >
                {linked ? <span className="inline-flex items-center gap-1"><LinkIcon /> Superset</span> : "+ Superset with next"}
              </button>
            )}
            {(!editLayout || i === draft.exercises.length - 1) && <div className="h-3" />}
          </li>
          );
        })}
      </ul>

      <Button variant="secondary" onClick={() => setPicking(true)}>+ Add exercises</Button>
      {draft.id && (
        <Button variant="secondary" onClick={() => setSharing(true)} className="flex items-center justify-center gap-2">
          <ShareIcon />
          Share with friends
        </Button>
      )}
      {draft.id && <Button variant="ghost" onClick={removeRoutine} className="text-danger">Delete routine</Button>}
      {sharing && draft.id && <ShareRoutineSheet routineId={draft.id} routineName={initial.name} userId={userId} onClose={() => setSharing(false)} />}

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
                    return { exerciseId, notes: "", supersetGroup: null, heavy, light: suggestLightTargets(heavy), lightAuto: true };
                  }),
                ],
              }));
            })();
          }}
        />
      )}
    </main>
  );
}

function withGroups<T extends { supersetGroup: number | null }>(ex: T[], groups: (number | null)[]): T[] {
  return ex.map((e, i) => (e.supersetGroup === groups[i] ? e : { ...e, supersetGroup: groups[i] ?? null }));
}

function TargetRow({ label, tracking, value, onChange }: { label: string; tracking: TrackingType; value: TargetDraft; onChange: (v: TargetDraft) => void }) {
  const cell = "w-full rounded-lg bg-surface-2 px-1 py-2 text-center font-semibold outline-none focus:ring-2 focus:ring-accent placeholder:font-normal placeholder:text-muted/70";
  const sets = (
    <input aria-label={`${label} sets`} inputMode="numeric" value={value.sets ?? ""} onChange={(e) => onChange({ ...value, sets: parseInteger(e.target.value) })} className={cell} />
  );
  const reps = (
    <input aria-label={`${label} reps`} inputMode="numeric" value={value.reps ?? ""} onChange={(e) => onChange({ ...value, reps: parseInteger(e.target.value) })} className={cell} />
  );
  // Commit-on-blur fields keep the user's own typing (e.g. "1:30") until they leave the box.
  const blurField = (aria: string, placeholder: string, shown: string, parse: (s: string) => Partial<TargetDraft>, mode: "decimal" | "numeric" = "decimal") => (
    <input
      aria-label={aria}
      inputMode={mode}
      placeholder={placeholder}
      defaultValue={shown}
      key={`${aria}-${shown}`}
      onBlur={(e) => onChange({ ...value, ...parse(e.target.value) })}
      className={cell}
    />
  );
  const time = blurField(`${label} time`, "m:ss", formatClock(value.durationSeconds ?? null), (s) => ({ durationSeconds: parseDuration(s) }));
  const x = <span className="text-muted">×</span>;

  let fields: ReactNode;
  let cols: string;
  switch (tracking) {
    case "reps_only":
      fields = <>{sets}{x}{reps}</>;
      cols = "grid-cols-[3.5rem_1fr_auto_1fr]";
      break;
    case "duration":
      fields = <>{sets}{x}{time}</>;
      cols = "grid-cols-[3.5rem_1fr_auto_1.5fr]";
      break;
    case "distance_duration":
      fields = (
        <>
          {sets}
          {x}
          {time}
          <span className="text-muted">·</span>
          {blurField(`${label} distance in km`, "km", value.distanceM == null ? "" : formatKg(value.distanceM / 1000), (s) => {
            const km = parseDecimal(s);
            return { distanceM: km == null ? null : Math.round(km * 1000) };
          })}
        </>
      );
      cols = "grid-cols-[3.5rem_1fr_auto_1.25fr_auto_1.25fr]";
      break;
    case "weight_distance":
      fields = (
        <>
          {sets}
          {x}
          {blurField(`${label} distance in metres`, "m", formatKg(value.distanceM ?? null), (s) => ({ distanceM: parseDecimal(s) }))}
          <span className="text-muted">@</span>
          {blurField(`${label} weight in kg`, "kg", formatKg(value.weightKg), (s) => ({ weightKg: parseDecimal(s) }))}
        </>
      );
      cols = "grid-cols-[3.5rem_1fr_auto_1.25fr_auto_1.25fr]";
      break;
    default:
      fields = (
        <>
          {sets}
          {x}
          {reps}
          <span className="text-muted">@</span>
          {blurField(`${label} weight in kg`, "kg", formatKg(value.weightKg), (s) => ({ weightKg: parseDecimal(s) }))}
        </>
      );
      cols = "grid-cols-[3.5rem_1fr_auto_1fr_auto_1.25fr]";
  }
  return (
    <div className={`grid ${cols} items-center gap-1.5 py-1 text-sm`}>
      <span className="text-muted">{label}</span>
      {fields}
    </div>
  );
}
