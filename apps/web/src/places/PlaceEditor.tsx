import { useState } from "react";
import { GEAR, type Gear } from "@liftlog/shared";
import { DUMBBELL_CHOICES, KETTLEBELL_CHOICES, type Place } from "../data/places";
import { BAR_CHOICES, PLATE_CHOICES_KG } from "../data/plates";
import { alertDialog, promptDialog } from "../dialog";
import { SWITCH, StatusBarFill } from "../ui";
import { formatKg, parseDecimal } from "../workout/format";
import { GEAR_TEXT } from "./gear";

const CHIP = "min-h-11 min-w-12 rounded-xl px-3 text-sm font-semibold tabular-nums";
const chip = (on: boolean) => `${CHIP} ${on ? "bg-accent text-white" : "bg-surface-2 text-muted"}`;
/** What was typed, when it is a weight a place can have. */
const toKg = (text: string | null) => {
  const kg = text === null ? null : parseDecimal(text);
  return kg !== null && kg > 0 && kg <= 1000 ? kg : null;
};
const byWeight = (a: number, b: number) => a - b;

/** What there is to train with at one place, and in which weights. Nothing is saved until Save. */
export function PlaceEditor({ place, isNew, onSave, onCancel, onDelete }: { place: Place; isNew: boolean; onSave: (p: Place) => void; onCancel: () => void; onDelete?: () => void }) {
  const [draft, setDraft] = useState(place);
  const set = (patch: Partial<Place>) => setDraft((d) => ({ ...d, ...patch }));
  const has = (g: Gear) => draft.gear.includes(g);
  const toggle = (g: Gear) =>
    set({ gear: GEAR.filter((x) => (x === g ? !has(g) : has(x))) });

  async function save() {
    const missing = (["dumbbells", "kettlebells"] as const).find((g) => has(g) && draft[g]?.length === 0);
    if (missing) return alertDialog({ title: `Which ${missing} do you have?`, message: "Pick at least one weight, or choose All weights." });
    if (has("barbell") && !draft.platesKg.length) return alertDialog({ title: "Which plates do you have?", message: "Pick at least one weight." });
    onSave({ ...draft, name: draft.name.trim() || place.name });
  }

  return (
    <main className="mx-auto flex max-w-md flex-col gap-4 px-4 pb-32">
      <StatusBarFill />
      <header className="sticky top-[env(safe-area-inset-top)] z-20 -mx-4 grid grid-cols-[1fr_auto_1fr] items-center border-b border-border bg-bg/95 px-4 py-2.5 backdrop-blur">
        <button onClick={onCancel} className="justify-self-start py-2 pr-3 text-accent">Cancel</button>
        <h1 className="font-semibold">{isNew ? "New place" : "Edit place"}</h1>
        <button onClick={() => void save()} className="justify-self-end rounded-full bg-accent px-5 py-2 font-semibold text-white">Save</button>
      </header>
      <input
        aria-label="Name of the place"
        value={draft.name}
        onChange={(e) => set({ name: e.target.value })}
        placeholder="Name, e.g. Home"
        maxLength={60}
        className="w-full border-b border-border bg-transparent px-1 pb-2 text-2xl font-bold outline-none placeholder:text-muted/70 focus:border-accent"
      />
      <h2 className="px-1 font-semibold">What do you have here?</h2>
      <ul className="-mt-1 flex flex-col divide-y divide-border rounded-2xl bg-surface px-4">
        {GEAR.map((g) => (
          <li key={g} className="py-1">
            <label className="flex min-h-13 items-center justify-between gap-4">
              <span>
                <span className="block font-semibold">{GEAR_TEXT[g].label}</span>
                {GEAR_TEXT[g].about && <span className="block text-sm text-muted">{GEAR_TEXT[g].about}</span>}
              </span>
              <input type="checkbox" role="switch" checked={has(g)} onChange={() => toggle(g)} className={SWITCH} />
            </label>
            {g === "barbell" && has(g) && <BarFields place={draft} onChange={set} />}
            {g === "dumbbells" && has(g) && <Weights label="Dumbbells" hint="Pick the ones you have a pair of." choices={DUMBBELL_CHOICES} value={draft.dumbbells} onChange={(dumbbells) => set({ dumbbells })} />}
            {g === "kettlebells" && has(g) && <Weights label="Kettlebells" hint="Pick the ones you have." choices={KETTLEBELL_CHOICES} value={draft.kettlebells} onChange={(kettlebells) => set({ kettlebells })} />}
          </li>
        ))}
      </ul>
      {onDelete && <button onClick={onDelete} className="py-3 font-semibold text-danger">Delete place</button>}
    </main>
  );
}

/** Every weight, like at a gym, or just the ones ticked. */
function Weights({ label, hint, choices, value, onChange }: { label: string; hint: string; choices: number[]; value: number[] | null; onChange: (v: number[] | null) => void }) {
  const all = value === null;
  const shown = [...new Set([...choices, ...(value ?? [])])].sort(byWeight);
  async function other() {
    const kg = toKg(await promptDialog({ title: "Another weight", placeholder: "Weight in kg", confirmLabel: "Add" }));
    if (kg) onChange([...new Set([...(value ?? []), kg])].sort(byWeight));
  }
  return (
    <div className="pb-3">
      <div role="radiogroup" aria-label={`${label}: which weights`} className="grid grid-cols-2 gap-1 rounded-xl bg-surface-2 p-1 text-sm">
        {[{ text: "Just some", on: !all, to: [] }, { text: "All weights", on: all, to: null }].map((o) => (
          <button key={o.text} role="radio" aria-checked={o.on} onClick={() => !o.on && onChange(o.to)} className={`rounded-lg py-2 font-semibold ${o.on ? "bg-surface text-fg" : "text-muted"}`}>
            {o.text}
          </button>
        ))}
      </div>
      {!all && (
        <>
          <p className="mb-2 mt-3 text-sm text-muted">{hint} In kg.</p>
          <div role="group" aria-label={`${label} in kg`} className="flex flex-wrap gap-2">
            {shown.map((kg) => {
              const on = value.includes(kg);
              return (
                <button key={kg} aria-pressed={on} aria-label={`${formatKg(kg)} kg`} onClick={() => onChange(on ? value.filter((x) => x !== kg) : [...value, kg].sort(byWeight))} className={chip(on)}>
                  {formatKg(kg)}
                </button>
              );
            })}
            <button onClick={() => void other()} className={`${CHIP} bg-surface-2 text-accent`}>Other</button>
          </div>
        </>
      )}
    </div>
  );
}

function BarFields({ place, onChange }: { place: Place; onChange: (patch: Partial<Place>) => void }) {
  const bars = [...new Set([...BAR_CHOICES.map((b) => b.kg), place.barKg])].sort((a, b) => b - a);
  async function otherBar() {
    const kg = toKg(await promptDialog({ title: "Bar weight", placeholder: "Weight in kg", confirmLabel: "Use" }));
    if (kg) onChange({ barKg: kg });
  }
  return (
    <div className="flex flex-col gap-2 pb-3">
      <p className="text-sm text-muted">Bar, in kg</p>
      <div role="group" aria-label="Bar in kg" className="flex flex-wrap gap-2">
        {bars.map((kg) => <button key={kg} aria-pressed={kg === place.barKg} aria-label={`${formatKg(kg)} kg bar`} onClick={() => onChange({ barKg: kg })} className={chip(kg === place.barKg)}>{formatKg(kg)}</button>)}
        <button onClick={() => void otherBar()} className={`${CHIP} bg-surface-2 text-accent`}>Other</button>
      </div>
      <p className="mt-1 text-sm text-muted">Plates you have a pair of, in kg</p>
      <div role="group" aria-label="Plates in kg" className="flex flex-wrap gap-2">
        {PLATE_CHOICES_KG.map((kg) => {
          const on = place.platesKg.includes(kg);
          return <button key={kg} aria-pressed={on} aria-label={`${formatKg(kg)} kg plate`} onClick={() => onChange({ platesKg: on ? place.platesKg.filter((x) => x !== kg) : [...place.platesKg, kg].sort((a, b) => b - a) })} className={chip(on)}>{formatKg(kg)}</button>;
        })}
      </div>
      <label className="mt-1 flex items-center justify-between gap-4">
        <span>
          <span className="block text-sm font-semibold">Most you can load</span>
          <span className="block text-sm text-muted">In kg with the bar. Leave empty at a gym.</span>
        </span>
        <input
          aria-label="Most you can load in kg"
          inputMode="decimal"
          defaultValue={place.maxBarKg ? formatKg(place.maxBarKg) : ""}
          placeholder="No limit"
          onChange={(e) => onChange({ maxBarKg: toKg(e.target.value) })}
          className="w-24 shrink-0 rounded-lg bg-surface-2 px-2 py-2.5 text-center text-base font-semibold placeholder:text-sm placeholder:font-normal placeholder:text-muted"
        />
      </label>
    </div>
  );
}
