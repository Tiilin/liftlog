import type { Exercise, Wod, WodFormat, WodMove } from "@liftlog/shared";
import { useState } from "react";
import { db } from "../data/db";
import { requestSync } from "../data/sync";
import { FORMAT_HELP, saveOwnWod, useOwnWods } from "../data/wods";
import { TrashIcon } from "../icons";
import { PageHeader } from "../profile/PageHeader";
import { navigate } from "../router";
import { Button, SWITCH } from "../ui";
import { ExercisePicker } from "../workout/ExercisePicker";
import { parseDecimal, parseInteger } from "../workout/format";
import { FIELD, Segments, Stepper } from "./parts";

type Draft = { slug: string | null; name: string; unit: WodMove["unit"]; amount: string; kg: string | null };

const toDraft = (m: WodMove): Draft => ({ slug: m.slug, name: m.name, unit: m.unit, amount: m.amount === null ? "" : String(m.amount), kg: m.kg === null ? null : String(m.kg) });
function fromExercise(e: Exercise): Draft {
  const unit = e.trackingType === "distance_duration" || e.trackingType === "weight_distance" ? "m" : e.trackingType === "duration" ? "s" : "reps";
  return { slug: e.slug, name: e.name, unit, amount: unit === "m" ? "400" : unit === "s" ? "30" : "10", kg: e.trackingType.startsWith("weight") ? "" : null };
}

/** Build a WOD of your own, or today's from the gym's whiteboard. */
export function WodEditor({ userId, id }: { userId: string; id: string | null }) {
  const own = useOwnWods(userId);
  const saved = own?.find((w) => w.id === id);
  if (id && !saved) return null;
  return <Form userId={userId} saved={saved ?? null} />;
}

function Form({ userId, saved }: { userId: string; saved: Wod | null }) {
  const [name, setName] = useState(saved?.name ?? "");
  const [format, setFormat] = useState<WodFormat>(saved?.format ?? "amrap");
  const [minutes, setMinutes] = useState(saved?.minutes ?? 12);
  const [rounds, setRounds] = useState(saved?.rounds ?? 3);
  const [changing, setChanging] = useState(!!saved?.scheme);
  const [scheme, setScheme] = useState(saved?.scheme?.join("-") ?? "21-15-9");
  const [alternate, setAlternate] = useState(saved?.alternate ?? false);
  const [moves, setMoves] = useState<Draft[]>(saved?.moves.map(toDraft) ?? []);
  const [picking, setPicking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const byScheme = format === "time" && changing;

  const change = (i: number, patch: Partial<Draft>) => { setMoves((all) => all.map((m, k) => (k === i ? { ...m, ...patch } : m))); setError(null); };

  async function add(ids: string[]) {
    const rows = await db.exercises.bulkGet(ids);
    setMoves((all) => [...all, ...rows.flatMap((e) => (e ? [fromExercise(e)] : []))]);
    setPicking(false);
    setError(null);
  }

  async function save() {
    const reps = scheme.split(/[^0-9]+/).filter(Boolean).map(Number).filter((n) => n > 0);
    if (!moves.length) return setError("Add at least one exercise.");
    if (byScheme && !reps.length) return setError("Enter the reps per round, like 21-15-9.");
    // Runs and holds keep an amount of their own when the reps change every round.
    const own = (m: Draft) => !byScheme || m.unit !== "reps";
    if (moves.some((m) => own(m) && !parseInteger(m.amount))) return setError("Enter how much of each exercise.");
    const wod: Wod = {
      id: saved?.id ?? crypto.randomUUID(),
      name: name.trim() || `WOD ${new Date().toLocaleDateString(undefined, { day: "numeric", month: "short" })}`,
      format,
      minutes: format === "time" ? null : minutes,
      rounds: format !== "time" ? 1 : byScheme ? reps.length : rounds,
      scheme: byScheme ? reps : null,
      alternate: format === "emom" && alternate && moves.length > 1,
      moves: moves.map((m) => ({ slug: m.slug, name: m.name, unit: m.unit, amount: own(m) ? parseInteger(m.amount) : null, kg: m.kg === null ? null : parseDecimal(m.kg) })),
    };
    await saveOwnWod(db, userId, wod);
    requestSync();
    navigate(`/wods/${wod.id}`, { replace: true });
  }

  return (
    <main data-no-swipe className="mx-auto flex max-w-md flex-col gap-4 px-4 pb-28 pt-4">
      <PageHeader title={saved ? "Edit WOD" : "New WOD"} parent="/wods" />
      <input aria-label="Name" value={name} maxLength={60} onChange={(e) => setName(e.target.value)} placeholder="Name (optional)" className={`${FIELD} !bg-surface`} />
      <div className="flex flex-col gap-2">
        <Segments label="Format" options={[["amrap", "AMRAP"], ["emom", "EMOM"], ["time", "For time"]]} value={format} onPick={setFormat} />
        <p className="px-1 text-sm text-muted">{FORMAT_HELP[format]}.</p>
      </div>
      <div className="flex flex-col divide-y divide-border rounded-2xl bg-surface px-4">
        {format !== "time" && <Line label="Minutes"><Stepper label="Minutes" value={minutes} min={1} max={90} onChange={setMinutes} /></Line>}
        {format === "emom" && <Line label="Exercises take turns, one each minute"><Toggle label="Take turns" on={alternate} onChange={setAlternate} /></Line>}
        {format === "time" && !changing && <Line label="Rounds"><Stepper label="Rounds" value={rounds} min={1} max={50} onChange={setRounds} /></Line>}
        {format === "time" && <Line label="Reps change every round"><Toggle label="Reps change every round" on={changing} onChange={setChanging} /></Line>}
        {byScheme && <Line label="Reps per round"><input aria-label="Reps per round" value={scheme} onChange={(e) => { setScheme(e.target.value); setError(null); }} className={`${FIELD} max-w-36 text-right font-semibold`} /></Line>}
      </div>

      <section aria-label="Exercises" className="flex flex-col gap-2">
        <h2 className="text-lg font-semibold">{format === "emom" ? (alternate ? "One each minute" : "Every minute") : format === "time" && rounds === 1 && !changing ? "Exercises" : "One round"}</h2>
        {moves.map((m, i) => (
          <div key={i} className="rounded-2xl bg-surface p-3 pl-4">
            <div className="flex items-center justify-between gap-2">
              <span className="min-w-0 font-semibold">{m.name}</span>
              <button type="button" aria-label={`Remove ${m.name}`} onClick={() => setMoves((all) => all.filter((_, k) => k !== i))} className="flex h-10 w-10 shrink-0 items-center justify-center text-muted"><TrashIcon /></button>
            </div>
            <div className="flex gap-2">
              {byScheme && m.unit === "reps" ? <span className="flex-1 self-center text-sm text-muted">{scheme} reps</span> : <Amount label={`${m.name} ${m.unit === "reps" ? "reps" : m.unit}`} unit={m.unit} value={m.amount} onChange={(amount) => change(i, { amount })} />}
              {m.kg !== null && <Amount label={`${m.name} kg`} unit="kg" value={m.kg} onChange={(kg) => change(i, { kg })} />}
            </div>
          </div>
        ))}
        <Button variant="secondary" onClick={() => setPicking(true)}>Add exercises</Button>
      </section>
      {error && <p role="alert" className="text-sm text-danger">{error}</p>}
      <Button onClick={() => void save()}>Save WOD</Button>
      {picking && <ExercisePicker userId={userId} onCancel={() => setPicking(false)} onAdd={(ids) => void add(ids)} />}
    </main>
  );
}

const Line = ({ label, children }: { label: string; children: React.ReactNode }) => <div className="flex min-h-15 items-center justify-between gap-3 py-2"><span>{label}</span>{children}</div>;

const Toggle = ({ label, on, onChange }: { label: string; on: boolean; onChange: (on: boolean) => void }) => (
  <input type="checkbox" role="switch" aria-label={label} checked={on} onChange={(e) => onChange(e.target.checked)} className={SWITCH} />
);

function Amount({ label, unit, value, onChange }: { label: string; unit: string; value: string; onChange: (v: string) => void }) {
  return (
    <span className="relative flex-1">
      <input aria-label={label} inputMode={unit === "kg" ? "decimal" : "numeric"} value={value} placeholder="–" onChange={(e) => onChange(e.target.value)} onFocus={(e) => e.target.select()} className={`${FIELD} pr-14 font-semibold tabular-nums`} />
      <span aria-hidden="true" className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-sm text-muted">{unit}</span>
    </span>
  );
}
