import { isoWeek, type TaggedPartner, type Variant } from "@liftlog/shared";
import { useLiveQuery } from "dexie-react-hooks";
import { useState, type ReactNode } from "react";
import { db } from "../data/db";
import { exercisesForVariant, finishedRoutineWorkouts, plannedSets, startRoutineWorkout, toDraft, type RoutineFull } from "../data/routines";
import { routineSteps, useProgression } from "../data/progression";
import { effectiveTracking, useTrackingOverrides } from "../data/tracking";
import { ShareIcon } from "../icons";
import { ExerciseDetail } from "../library/ExerciseDetail";
import { Button } from "../ui";
import { createPortal } from "react-dom";
import { Sheet } from "../sheet";
import { setWorkoutPartners } from "../data/partners";
import { placeOfRoutine } from "../data/places";
import { requestSync } from "../data/sync";
import { useFriendsToTag } from "../friends/store";
import { PartnerPicker } from "../workout/PartnerPicker";
import { formatWorkoutDuration } from "../workout/format";
import { useKit } from "../session/parts";
import { SessionStart } from "../session/SessionStart";
import { ExerciseLines } from "./ExerciseLines";
import { ShareRoutineSheet } from "./ShareRoutineSheet";

interface Props {
  full: RoutineFull;
  suggested: Variant;
  userId: string;
  onClose: () => void;
  onEdit: () => void;
  /** After the workout has started. Closes the sheet when left out. */
  onStarted?: () => void;
  /** A friend's routine (read-only): "Edit" becomes "Details". */
  sharedBy?: string;
  /** Below the heading, e.g. a way to pick another routine. */
  extra?: ReactNode;
}

/** Bottom sheet to start a routine with the suggested heavy/light variant (one tap to switch). */
export function StartRoutineSheet(props: Props) {
  return props.full.routine.parts ? <StartSavedSession {...props} /> : <StartRoutine {...props} />;
}

/** A routine made of several parts (issue #217). */
function StartSavedSession({ full, userId, onClose, onEdit, onStarted = onClose, extra }: Props) {
  const kit = useKit(userId);
  return kit ? <SessionStart draft={toDraft(full)} kit={kit} userId={userId} onClose={onClose} onStarted={onStarted} onEdit={onEdit} extra={extra} /> : null;
}

function StartRoutine({
  full,
  suggested,
  userId,
  onClose,
  onEdit,
  onStarted = onClose,
  sharedBy,
  extra,
}: Props) {
  const { routine } = full;
  const [variant, setVariant] = useState<Variant>(suggested);
  // Preview what this session will contain: "both" exercises plus the chosen variant's own.
  const exercises = exercisesForVariant(full, variant);
  /** Never preselected: tagging someone is always a choice. */
  const [tagged, setTagged] = useState<TaggedPartner[]>([]);
  const partners = useFriendsToTag(userId);
  /** Exercise shown on top of the sheet; Back returns to the routine. */
  const [info, setInfo] = useState<string | null>(null);
  const [sharing, setSharing] = useState(false);
  const done = useLiveQuery(() => finishedRoutineWorkouts(db, routine.id), [routine.id]);
  const last = done?.[0]?.variant;
  const day: Variant = routine.variantsEnabled ? variant : "heavy";
  const setCount = exercises.reduce((n, e) => n + (e.targets[day] ? plannedSets(e.targets[day]).length : 0), 0);
  /** The last time this day was done, for how long it takes. */
  const lastDone = done?.find((w) => !w.session && (!routine.variantsEnabled || w.variant === variant));
  const place = useLiveQuery(() => placeOfRoutine(db, userId, routine.id), [userId, routine.id]);
  const facts = [
    ...(place ? [place.name] : []),
    `${exercises.length} ${exercises.length === 1 ? "exercise" : "exercises"}`,
    `${setCount} ${setCount === 1 ? "set" : "sets"}`,
    ...(lastDone?.finishedAt ? [`${formatWorkoutDuration(Date.parse(lastDone.finishedAt) - Date.parse(lastDone.startedAt))} last time`] : []),
  ].join(" · ");
  const names = useLiveQuery(() => db.exercises.bulkGet(exercises.map((e) => e.re.exerciseId)), [routine.id, variant, full]);
  const progressionOn = useProgression();
  const steps = useLiveQuery(() => (progressionOn ? routineSteps(db, userId, full, day) : undefined), [progressionOn, userId, full, day]);
  const overrides = useTrackingOverrides(db, userId);

  const reason =
    routine.alternation === "weekly"
      ? `Week ${isoWeek(new Date())} · heavy in ${routine.heavyWeekParity} weeks`
      : routine.alternation === "per_session"
        ? last
          ? `Last time: ${last === "heavy" ? "Heavy" : "Light"}`
          : "First session"
        : "You choose each time";

  return (
    <Sheet label={`Start ${routine.name}`} onClose={onClose}>
      <div className="px-1">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 className="text-2xl font-bold">{routine.name}</h2>
            {sharedBy && <p className="text-sm font-medium text-accent">Shared by {sharedBy}</p>}
          </div>
          <div className="flex shrink-0 items-center gap-2">
            {!sharedBy && (
              <button onClick={() => setSharing(true)} aria-label="Share with friends" className="flex size-9 items-center justify-center rounded-full bg-surface-2 text-accent active:bg-border">
                <ShareIcon />
              </button>
            )}
            <button onClick={onEdit} className="rounded-full bg-surface-2 px-4 py-2 text-sm font-semibold text-accent active:bg-border">{sharedBy ? "Details" : "Edit"}</button>
          </div>
        </div>
        <p className="mt-0.5 text-sm text-muted">{facts}</p>

        {extra}
        {routine.variantsEnabled && (
          <>
            <div role="radiogroup" aria-label="Variant" className="mt-4 grid grid-cols-2 gap-1 rounded-xl bg-surface-2 p-1">
              {(["heavy", "light"] as const).map((v) => (
                <button
                  key={v}
                  role="radio"
                  aria-checked={variant === v}
                  onClick={() => setVariant(v)}
                  className={`rounded-lg py-2 font-semibold ${variant === v ? (v === "heavy" ? "bg-orange-500 text-white" : "bg-sky-500 text-white") : "text-muted"}`}
                >
                  {v === "heavy" ? "Heavy" : "Light"}
                  {v === suggested && <span className="ml-1 text-xs font-normal opacity-80">· suggested</span>}
                </button>
              ))}
            </div>
            <p className="mt-2 text-xs text-muted">{reason}</p>
          </>
        )}

        {routine.notes && <p className="mt-4 whitespace-pre-line px-1 text-sm text-note">{routine.notes}</p>}
        <div className="mt-4">
          {!!steps?.size && <p className="mb-2 px-1 text-sm text-muted">{day === "light" ? "Weights follow your last heavy day." : "Weights follow how last time went."}</p>}
          <ExerciseLines
            raised
            steps={steps}
            entries={exercises}
            variant={day}
            exerciseAt={(i) => names?.[i] ?? undefined}
            trackingOf={(e) => effectiveTracking(e, overrides)}
            onOpen={setInfo}
          />
        </div>

        {/* Always in reach, however long the routine is. */}
        <div className="sticky bottom-0 -mx-1 mt-4 bg-surface px-1 pt-3">
          {partners.length > 0 && (
            <PartnerPicker partners={partners} value={tagged} onChange={setTagged} className="mb-3" />
          )}
  
          <Button
            onClick={async () => {
              const workout = await startRoutineWorkout(db, userId, routine.id, variant);
              if (tagged.length) {
                await setWorkoutPartners(db, workout.id, tagged);
                requestSync();
              }
              onStarted();
            }}
          >
            Start {routine.variantsEnabled ? (variant === "heavy" ? "heavy" : "light") : ""} workout
          </Button>
        </div>
      </div>
      {sharing && <ShareRoutineSheet routineId={routine.id} routineName={routine.name} userId={userId} onClose={() => setSharing(false)} />}
      {info &&
        createPortal(
          <div className="fixed inset-0 z-50 overflow-y-auto bg-bg" style={{ paddingTop: "env(safe-area-inset-top)" }} onClick={(e) => e.stopPropagation()}>
            <ExerciseDetail id={info} userId={userId} onBack={() => setInfo(null)} />
          </div>,
          document.body,
        )}
    </Sheet>
  );
}
