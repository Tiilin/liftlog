import { formatNames, type PartnerInviteDetail } from "@liftlog/shared";
import { useLiveQuery } from "dexie-react-hooks";
import { useEffect, useState } from "react";
import { apiErrorText } from "../data/api";
import { db } from "../data/db";
import { addInvitedWorkout, getPartnerInvite } from "../data/partners";
import { requestSync } from "../data/sync";
import { getPreviousSets } from "../data/workouts";
import { confirmDialog } from "../dialog";
import { TrashIcon } from "../icons";
import { ExerciseThumb } from "../library/ExerciseImage";
import { PageHeader } from "../profile/PageHeader";
import { navigate } from "../router";
import { Button } from "../ui";
import { formatPrevious } from "../workout/format";
import { NumberCell, TYPE_BADGE, TYPE_COLOR, valueFields } from "../workout/SetRow";
import { confirmAdded } from "./Confirmed";
import { formatAmount } from "./format";
import { loadFriends } from "./store";

type Exercise = PartnerInviteDetail["exercises"][number];

/** A workout a friend logged for both: check your weights and reps, then save it as your own (issue #116). */
export function ReviewWorkout({ userId, workoutId, keepBoth }: { userId: string; workoutId: string; keepBoth: boolean }) {
  const [invite, setInvite] = useState<PartnerInviteDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let cancelled = false;
    getPartnerInvite(workoutId)
      .then((i) => !cancelled && (setInvite(i), setError(null)))
      .catch((e: unknown) => !cancelled && setError(apiErrorText(e, "Couldn't load the workout.", "Couldn't reach the server. Try again in a moment.")));
    return () => {
      cancelled = true;
    };
  }, [workoutId, attempt]);

  if (!invite) {
    return (
      <main className="mx-auto flex max-w-md flex-col gap-4 px-4 pb-28 pt-4">
        <PageHeader title="Workout together" />
        <p role={error ? "alert" : "status"} className="text-center text-muted">{error ?? "Loading workout…"}</p>
        {error && <Button variant="secondary" onClick={() => setAttempt((n) => n + 1)}>Try again</Button>}
      </main>
    );
  }

  const { from, mine, exercises } = invite;
  const names = formatNames([from.name, ...(invite.others ?? []).map((p) => p.name)]);
  const replaces = mine !== null && !keepBoth;
  const left = { exercises: exercises.filter((e) => e.sets.length).length, sets: exercises.reduce((n, e) => n + e.sets.length, 0) };
  const change = (i: number, sets: Exercise["sets"]) => setInvite({ ...invite, exercises: exercises.map((e, k) => (k === i ? { ...e, sets } : e)) });

  async function save() {
    if (replaces && !(await confirmDialog({ title: `Use ${from.name}'s version?`, message: `Your own workout (${formatAmount(mine!)}) will be deleted, with its notes.`, confirmLabel: "Replace mine", destructive: true }))) return;
    setBusy(true);
    setError(null);
    try {
      const id = await addInvitedWorkout(db, userId, invite!, { keep: keepBoth ? "both" : "theirs" });
      requestSync();
      void loadFriends(userId);
      confirmAdded(id, names);
      navigate(`/workouts/${id}`, { replace: true });
    } catch (e) {
      setError(apiErrorText(e, "Couldn't save the workout.", "Couldn't reach the server. Try again in a moment."));
      setBusy(false);
    }
  }

  return (
    <main data-no-swipe className="mx-auto flex max-w-md flex-col gap-3 px-4 pb-28 pt-4">
      <PageHeader title={`Workout with ${names}`} />
      <p className="text-sm text-muted">
        {new Date(invite.startedAt).toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long" })}. Check your sets and change what was different.
      </p>
      {exercises.map((e, i) => e.sets.length > 0 && <ExerciseCard key={i} userId={userId} exercise={e} onChange={(sets) => change(i, sets)} />)}
      {error && <p role="alert" className="text-sm text-danger">{error}</p>}
      <Button disabled={busy || left.sets === 0} onClick={() => void save()}>{replaces ? "Save and replace mine" : "Add to my history"}</Button>
    </main>
  );
}

function ExerciseCard({ userId, exercise, onChange }: { userId: string; exercise: Exercise; onChange: (sets: Exercise["sets"]) => void }) {
  const { exerciseId, tracking, sets } = exercise;
  const known = useLiveQuery(() => db.exercises.get(exerciseId), [exerciseId]);
  const previous = useLiveQuery(() => getPreviousSets(db, userId, exerciseId), [userId, exerciseId]);
  const columns = valueFields(sets[0]!, undefined, tracking);
  const grid = { gridTemplateColumns: `1.75rem minmax(0,1fr) repeat(${columns.length}, 3.75rem) 2rem` };
  // Warm-ups line up with warm-ups, working sets with working sets.
  const lastTime = { warmup: previous?.filter((s) => s.setType === "warmup") ?? [], working: previous?.filter((s) => s.setType !== "warmup") ?? [] };
  const seen = { warmup: 0, working: 0 };
  return (
    <section aria-label={exercise.name} className="rounded-2xl bg-surface p-3">
      <h2 className="mb-2 flex items-center gap-3">
        <ExerciseThumb exercise={known} name={exercise.name} className="h-11 w-11" />
        <span className="min-w-0 truncate text-lg font-semibold">{exercise.name}</span>
      </h2>
      <div role="table" aria-label={`${exercise.name} sets`} className="flex flex-col gap-1">
        <div role="row" className="grid gap-2 px-1 text-xs font-semibold uppercase tracking-wide text-muted" style={grid}>
          <span className="text-center">Set</span>
          <span>Your last</span>
          {columns.map((c) => <span key={c.id} className="text-center">{c.id === "kg" || c.id === "km" || c.id === "m" ? c.id : c.id === "time" ? "Time" : "Reps"}</span>)}
          <span />
        </div>
        {sets.map((s, i) => {
          const kind = s.setType === "warmup" ? "warmup" : "working";
          const last = lastTime[kind][seen[kind]++];
          const label = kind === "warmup" ? "W" : String(seen.working);
          return (
            <div key={i} role="row" className="grid items-center gap-2 px-1 py-1" style={grid}>
              <span className={`text-center font-semibold ${TYPE_COLOR[s.setType]}`}>{TYPE_BADGE[s.setType] || label}</span>
              <span className="truncate text-sm text-muted">{formatPrevious(last, tracking)}</span>
              {valueFields(s, undefined, tracking).map((f) => (
                <NumberCell key={f.id} {...f} onCommit={(v) => onChange(sets.map((x, k) => (k === i ? { ...x, ...(f.commit(v) as Partial<typeof x>) } : x)))} />
              ))}
              <button aria-label={`Remove set ${label}`} onClick={() => onChange(sets.filter((_, k) => k !== i))} className="flex h-8 w-8 items-center justify-center text-muted">
                <TrashIcon size={18} />
              </button>
            </div>
          );
        })}
      </div>
    </section>
  );
}
