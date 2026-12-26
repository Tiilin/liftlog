import { BODY_PART_OF, BODY_PARTS, MUSCLE_GROUPS, TRACKING_TYPES, isMuscleGroup, type Exercise, type MuscleGroup, type TrackingType } from "@liftlog/shared";
import { useLiveQuery } from "dexie-react-hooks";
import { useDeferredValue, useMemo, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { db } from "../data/db";
import { deleteOwnExercise, inLibrary, saveOwnExercise, type OwnExerciseDraft } from "../data/own-exercises";
import { requestSync } from "../data/sync";
import { TRACKING_LABEL } from "../data/tracking";
import { confirmDialog } from "../dialog";
import { ChevronRight } from "../icons";
import { matchExercises } from "../import/hevy";
import { BodyFigures } from "../MuscleMap";
import { choices, Sheet, SheetSelect } from "../sheet";
import { Button } from "../ui";
import { ExerciseThumb } from "./ExerciseImage";
import { titleCase } from "./filter";

const EQUIPMENT = ["barbell", "dumbbell", "machine", "cable", "kettlebells", "bands", "body only", "e-z curl bar", "exercise ball", "medicine ball", "other"];
const TRACKING_EXAMPLE: Record<TrackingType, string> = {
  weight_reps: "60 kg × 8",
  reps_only: "12 reps",
  duration: "45 s",
  distance_duration: "5 km in 25 min",
  weight_distance: "40 kg for 20 m",
};
const ROW = "flex min-h-14 w-full items-center gap-3 px-4 py-3 text-left active:bg-surface-2";

/**
 * Create or change an exercise of your own, over the page it was opened from.
 * `onPick`: the user chose one that is already in the library instead.
 */
export function OwnExerciseEditor({ userId, exercise = null, initialName = "", onClose, onSaved, onPick, onDeleted }: {
  userId: string;
  exercise?: Exercise | null;
  initialName?: string;
  onClose: () => void;
  onSaved: (id: string) => void;
  onPick?: (id: string) => void;
  onDeleted?: () => void;
}) {
  const [draft, setDraft] = useState<OwnExerciseDraft>(() => ({
    name: exercise?.name ?? initialName,
    trackingType: exercise?.trackingType ?? "weight_reps",
    primaryMuscles: exercise?.primaryMuscles.filter(isMuscleGroup) ?? [],
    secondaryMuscles: exercise?.secondaryMuscles.filter(isMuscleGroup) ?? [],
    equipment: exercise?.equipment ?? null,
    notes: exercise?.instructions.join("\n") ?? "",
  }));
  const [picking, setPicking] = useState<"primary" | "secondary" | null>(null);
  const [saving, setSaving] = useState(false);
  const set = (patch: Partial<OwnExerciseDraft>) => setDraft((d) => ({ ...d, ...patch }));

  const library = useLiveQuery(() => db.exercises.filter((e) => inLibrary(e, userId)).toArray(), [userId]);
  const typed = useDeferredValue(draft.name.trim());
  const similar = useMemo(
    () => (exercise || !onPick || typed.length < 3 ? [] : (matchExercises([typed], library ?? []).get(typed)?.suggestions ?? []).slice(0, 3)),
    [exercise, onPick, typed, library],
  );

  async function save() {
    setSaving(true);
    const id = await saveOwnExercise(db, userId, exercise?.id ?? null, draft);
    requestSync();
    onSaved(id);
  }

  async function remove() {
    if (!exercise || !(await confirmDialog({ title: `Delete ${exercise.name}?`, message: "It leaves your exercise list. Past workouts and routines keep it.", confirmLabel: "Delete exercise", destructive: true }))) return;
    await deleteOwnExercise(db, exercise.id);
    requestSync();
    onDeleted?.();
  }

  const names = (m: string[]) => titleCase(m.join(", "));
  const title = exercise ? "Edit exercise" : "New exercise";
  return createPortal(
    <div role="dialog" aria-modal="true" aria-label={title} className="fixed inset-0 z-40 flex flex-col bg-bg" style={{ paddingTop: "env(safe-area-inset-top)" }}>
      <header className="mx-auto grid w-full max-w-md grid-cols-[1fr_auto_1fr] items-center border-b border-border px-4 py-2.5">
        <button onClick={onClose} className="justify-self-start py-2 pr-3 text-accent">Cancel</button>
        <h2 className="font-semibold">{title}</h2>
        <button onClick={() => void save()} disabled={!draft.name.trim() || saving} className="justify-self-end rounded-full bg-accent px-5 py-2 font-semibold text-white disabled:opacity-40">
          Save
        </button>
      </header>
      <div className="flex-1 overflow-y-auto">
        <div className="mx-auto flex max-w-md flex-col gap-4 px-4 pt-4" style={{ paddingBottom: "calc(env(safe-area-inset-bottom) + 2rem)" }}>
          <input
            aria-label="Exercise name"
            value={draft.name}
            maxLength={80}
            autoComplete="off"
            autoFocus={!exercise && !initialName}
            onChange={(e) => set({ name: e.target.value })}
            placeholder="Name, e.g. Belt squat"
            className="w-full border-b border-border bg-transparent px-1 pb-2 text-2xl font-bold outline-none placeholder:text-muted/70 focus:border-accent"
          />

          {similar.length > 0 && (
            <section aria-label="Already in your exercises">
              <h3 className="mb-1.5 px-1 text-sm text-muted">Is it one of these?</h3>
              <ul className="divide-y divide-border overflow-hidden rounded-2xl bg-surface">
                {similar.map((e) => (
                  <li key={e.id}>
                    <button onClick={() => onPick?.(e.id)} className="flex w-full items-center gap-3 px-3 py-2 text-left active:bg-surface-2">
                      <ExerciseThumb exercise={e} name={e.name} className="h-10 w-10" />
                      <span className="min-w-0 flex-1 truncate">{e.name}</span>
                      <span className="shrink-0 text-sm font-semibold text-accent">Use this</span>
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          )}

          <div className="divide-y divide-border overflow-hidden rounded-2xl bg-surface">
            <SheetSelect
              label="Log as"
              title="Log as"
              sections={[{ items: choices(TRACKING_TYPES, draft.trackingType, (t) => `${TRACKING_LABEL[t]}, like ${TRACKING_EXAMPLE[t]}`) }]}
              onSelect={(trackingType) => set({ trackingType })}
              className={ROW}
            >
              <Field label="Log as" value={TRACKING_LABEL[draft.trackingType]} />
            </SheetSelect>
            <SheetSelect
              label="Equipment"
              title="Equipment"
              sections={[{ items: choices([null, ...EQUIPMENT], draft.equipment, (v) => (v ? titleCase(v) : "None")) }]}
              onSelect={(equipment) => set({ equipment })}
              className={ROW}
            >
              <Field label="Equipment" value={draft.equipment ? titleCase(draft.equipment) : "None"} />
            </SheetSelect>
          </div>

          <section aria-label="Muscles">
            <div className="divide-y divide-border overflow-hidden rounded-2xl bg-surface">
              <button onClick={() => setPicking("primary")} aria-haspopup="dialog" className={ROW}>
                <Field label="Main muscles" value={names(draft.primaryMuscles) || "Choose"} />
              </button>
              <button onClick={() => setPicking("secondary")} aria-haspopup="dialog" className={ROW}>
                <Field label="Also worked" value={names(draft.secondaryMuscles) || "Choose"} />
              </button>
            </div>
            <p className="mt-1.5 px-1 text-sm text-muted">Used for your muscle map and statistics. You can add them later.</p>
          </section>

          <label className="flex flex-col gap-1.5 px-1 text-sm text-muted">
            How to do it (optional)
            <textarea
              rows={3}
              value={draft.notes}
              maxLength={2000}
              onChange={(e) => set({ notes: e.target.value })}
              placeholder="Machine settings, grip, cues… One step per line."
              className="-mx-1 resize-none rounded-2xl bg-surface px-4 py-3 text-base text-fg outline-none placeholder:text-muted/70 focus:ring-2 focus:ring-accent"
            />
          </label>

          {exercise ? (
            <Button variant="ghost" onClick={() => void remove()} className="text-danger">Delete exercise</Button>
          ) : (
            <p className="px-1 text-sm text-muted">Private to you. Friends only see it in routines you share with them.</p>
          )}
        </div>
      </div>
      {picking && <MuscleSheet draft={draft} kind={picking} onChange={set} onClose={() => setPicking(null)} />}
    </div>,
    document.body,
  );
}

function Field({ label, value }: { label: string; value: ReactNode }) {
  return (
    <>
      <span className="shrink-0 font-semibold">{label}</span>
      <span className="min-w-0 flex-1 text-right text-muted">{value}</span>
      <span className="shrink-0 text-muted"><ChevronRight /></span>
    </>
  );
}

/** Pick by name or on the figure. A muscle is either main or also worked, never both. */
function MuscleSheet({ draft, kind, onChange, onClose }: { draft: OwnExerciseDraft; kind: "primary" | "secondary"; onChange: (patch: Partial<OwnExerciseDraft>) => void; onClose: () => void }) {
  const { primaryMuscles: primary, secondaryMuscles: secondary } = draft;
  const [chosen, other] = kind === "primary" ? [primary, secondary] : [secondary, primary];
  const toggle = (m: MuscleGroup) => {
    const next = chosen.includes(m) ? chosen.filter((x) => x !== m) : [...chosen, m];
    const rest = other.filter((x) => x !== m);
    onChange(kind === "primary" ? { primaryMuscles: next, secondaryMuscles: rest } : { secondaryMuscles: next, primaryMuscles: rest });
  };
  const title = kind === "primary" ? "Main muscles" : "Also worked";
  return (
    <Sheet label={title} title={title} onClose={onClose}>
      <BodyFigures muscles={{ primary, secondary }} onPick={toggle} />
      <div role="group" aria-label={title} className="mt-4 flex flex-wrap justify-center gap-2">
        {BODY_PARTS.flatMap((p) => MUSCLE_GROUPS.filter((m) => BODY_PART_OF[m] === p)).map((m) => (
          <button
            key={m}
            type="button"
            aria-pressed={chosen.includes(m)}
            onClick={() => toggle(m)}
            className={`min-h-11 rounded-full px-3.5 text-sm font-medium ${
              !chosen.includes(m) ? (other.includes(m) ? "bg-surface-2 text-muted" : "bg-surface-2 text-fg") : kind === "primary" ? "bg-accent text-white" : "bg-accent/40 text-fg"
            }`}
          >
            {titleCase(m)}
          </button>
        ))}
      </div>
      <div className="sticky bottom-0 bg-surface pb-1 pt-4">
        <Button onClick={onClose}>Done</Button>
      </div>
    </Sheet>
  );
}
