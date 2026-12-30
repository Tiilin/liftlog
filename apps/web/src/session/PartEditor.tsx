import { circuitLine, isLinkedToNext, normalizeSupersets, suggestLight, supersetPositions, toggleSupersetLink, wodFormatLine, type Circuit, type CircuitMove, type Exercise, type PartItem, type SessionPart } from "@liftlog/shared";
import { useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { areasOf, cooldownItems, SKILLS, warmupItems } from "../data/class-plan";
import { db } from "../data/db";
import type { RoutineDraft } from "../data/routines";

import { defaultTarget, effectiveTracking, useTrackingOverrides } from "../data/tracking";
import { wodLevel } from "../data/wod-levels";
import { ChevronDown, ChevronRight, TrashIcon } from "../icons";
import { useExercisePeek } from "../library/ExercisePeek";
import { EditorExercise } from "../routines/EditorExercise";
import { ReorderSheet } from "../routines/ReorderSheet";
import { MenuSheet } from "../sheet";
import { Button, StatusBarFill } from "../ui";
import { FIELD, MoveText, Segments, Stepper } from "../wod/parts";
import { ExercisePicker } from "../workout/ExercisePicker";
import { parseDecimal, parseInteger } from "../workout/format";
import { YogaOptions, YogaOutline } from "./YogaOptions";
import { KIND_TEXT, LIST_TEXT, useDailyWod, WodPicker, type Kit } from "./parts";

export type Entry = RoutineDraft["exercises"][number] & { key: string };
export type SessionDraft = Omit<RoutineDraft, "exercises" | "parts"> & { parts: SessionPart[]; exercises: Entry[] };

interface Props {
  part: SessionPart;
  draft: SessionDraft;
  kit: Kit;
  userId: string;
  onPart: (patch: Partial<SessionPart>) => void;
  onExercises: (next: Entry[]) => void;
}
type EditorProps = Props & { onOpen: (id: string) => void };

/** One part on a page of its own, on top of the session. Changes are kept in the draft until that is saved. */
export function PartEditor(props: Props & { onClose: () => void; /** Make it a routine of its own, to use in other sessions too. */ onKeep?: () => void }) {
  const { part, onPart, onClose, onKeep } = props;
  return createPortal(
    <div role="dialog" aria-modal="true" aria-label={part.name} className="fixed inset-0 z-30 overflow-y-auto bg-bg">
      <StatusBarFill />
      <div className="mx-auto flex min-h-full max-w-md flex-col gap-4 px-4 pb-[calc(env(safe-area-inset-bottom)+2rem)]">
        <header className="sticky top-[env(safe-area-inset-top)] z-20 -mx-4 flex items-center justify-between border-b border-border bg-bg/95 px-4 py-2.5 backdrop-blur">
          <span className="font-semibold">{KIND_TEXT[part.kind].label}</span>
          <button onClick={onClose} className="rounded-full bg-accent px-5 py-2 font-semibold text-white">Done</button>
        </header>
        {part.kind !== "wod" && <input aria-label="Name of the part" value={part.name} maxLength={60} onChange={(e) => onPart({ name: e.target.value })} className="w-full border-b border-border bg-transparent px-1 pb-2 text-2xl font-bold outline-none focus:border-accent" />}
        <PartFields {...props} />
        {onKeep && <Button variant="secondary" onClick={onKeep}>Save as a routine</Button>}
      </div>
    </div>,
    document.body,
  );
}

/** What there is to change in a part of its kind. */
export function PartFields(props: Props) {
  const { part, userId } = props;
  const { open, peek } = useExercisePeek(userId);
  return (
    <>
      {part.kind === "strength" ? <Strength {...props} onOpen={open} /> : part.kind === "circuit" ? <CircuitEditor {...props} onOpen={open} /> : part.yoga ? <YogaEditor {...props} onOpen={open} /> : part.kind === "wod" ? <WodEditor {...props} onOpen={open} /> : <ListEditor {...props} onOpen={open} />}
      {peek}
    </>
  );
}

/** Blue when it can be opened. A line in the user's own words has nothing to open. */
function ExerciseName({ id, name, onOpen }: { id: string | undefined; name: string; onOpen: (id: string) => void }) {
  if (!id) return <span className="min-w-0 flex-1 font-medium">{name}</span>;
  return <button type="button" aria-label={`Open ${name}`} onClick={() => onOpen(id)} className="min-h-10 min-w-0 flex-1 text-left font-semibold text-accent active:opacity-70">{name}</button>;
}

const Line = ({ label, children }: { label: string; children: ReactNode }) => <div className="flex min-h-15 items-center justify-between gap-3 py-2"><span>{label}</span>{children}</div>;

function Strength({ part, draft, kit, userId, onExercises, onOpen }: EditorProps) {
  const overrides = useTrackingOverrides(db, userId);
  const [picking, setPicking] = useState(false);
  const [reordering, setReordering] = useState(false);
  const mine = draft.exercises.filter((e) => e.partId === part.id);
  const others = draft.exercises.filter((e) => e.partId !== part.id);
  const put = (next: Entry[]) => {
    const groups = normalizeSupersets(next.map((e) => e.supersetGroup));
    onExercises([...others, ...next.map((e, i) => ({ ...e, supersetGroup: groups[i] ?? null }))]);
  };
  const groups = mine.map((e) => e.supersetGroup);
  const positions = supersetPositions(groups);
  const of = (e: Entry) => kit.byId.get(e.exerciseId);
  return (
    <>
      <ul aria-label="Exercises" className="flex flex-col gap-3">
        {mine.map((e, i) => (
          <li key={e.key}>
            <EditorExercise
              onOpen={onOpen}
              entry={e}
              exercise={of(e)}
              tracking={effectiveTracking(of(e), overrides)}
              variants={false}
              day="heavy"
              superset={positions[i]!}
              linkedToNext={isLinkedToNext(groups, i)}
              hasNext={i < mine.length - 1}
              onChange={(patch) => put(mine.map((x) => (x === e ? { ...x, ...patch } : x)))}
              onLogAs={() => undefined}
              onReorder={() => setReordering(true)}
              onToggleSuperset={() => { const next = toggleSupersetLink(groups, i); put(mine.map((x, k) => ({ ...x, supersetGroup: next[k] ?? null }))); }}
              onRemove={() => put(mine.filter((x) => x !== e))}
            />
          </li>
        ))}
      </ul>
      <Button variant="secondary" onClick={() => setPicking(true)}>+ Add exercises</Button>
      {reordering && <ReorderSheet items={mine.map((e, i) => ({ key: e.key, name: of(e)?.name ?? "…", exercise: of(e), inSuperset: positions[i]!.group !== null }))} onMove={(from, to) => { const next = [...mine]; next.splice(to, 0, ...next.splice(from, 1)); put(next); }} onClose={() => setReordering(false)} />}
      {picking && (
        <ExercisePicker
          userId={userId}
          onCancel={() => setPicking(false)}
          onAdd={(ids) => {
            setPicking(false);
            put([...mine, ...ids.map((exerciseId): Entry => { const heavy = defaultTarget(effectiveTracking(kit.byId.get(exerciseId), overrides)); return { key: crypto.randomUUID(), exerciseId, notes: "", supersetGroup: null, heavy, light: suggestLight(heavy), partId: part.id }; })]);
          }}
        />
      )}
    </>
  );
}

const YogaEditor = ({ part, kit, onPart, onOpen }: EditorProps) => (
  <>
    <YogaOptions yoga={part.yoga!} bySlug={kit.bySlug} tone="bg-surface" onChange={(yoga) => onPart({ yoga })} />
    <YogaOutline yoga={part.yoga!} tone="bg-surface" onOpen={onOpen} />
  </>
);

const inSeconds = (e: Exercise) => e.trackingType === "duration";

function CircuitEditor({ part, kit, userId, onPart, onOpen }: EditorProps) {
  const c = part.circuit!;
  const [picking, setPicking] = useState(false);
  const [reordering, setReordering] = useState(false);
  const set = (patch: Partial<Circuit>) => onPart({ circuit: { ...c, ...patch } });
  const change = (i: number, patch: Partial<CircuitMove>) => set({ moves: c.moves.map((m, k) => (k === i ? { ...m, ...patch } : m)) });
  return (
    <>
      <div className="flex flex-col gap-2">
        <Segments label="How to do it" options={[["clock", "By the clock"], ["reps", "By reps"]] as const} value={c.clock ? "clock" : "reps"} onPick={(v) => set({ clock: v === "clock" ? (c.clock ?? { work: 40, rest: 20 }) : null })} />
        <p className="px-1 text-sm text-muted">{c.clock ? "The app says when to work, rest and change exercise." : "Tap after each exercise and go at your own speed."}</p>
      </div>
      <div className="flex flex-col divide-y divide-border rounded-2xl bg-surface px-4">
        <Line label="Rounds"><Stepper label="Rounds" value={c.rounds} min={1} max={30} onChange={(rounds) => set({ rounds })} /></Line>
        {c.clock && <Line label="Work"><Stepper label="Work" value={c.clock.work} min={10} max={600} step={5} onChange={(work) => set({ clock: { ...c.clock!, work } })}>{c.clock.work} s</Stepper></Line>}
        {c.clock && <Line label="Rest"><Stepper label="Rest" value={c.clock.rest} max={300} step={5} onChange={(rest) => set({ clock: { ...c.clock!, rest } })}>{c.clock.rest} s</Stepper></Line>}
        <Line label="Rest after a round"><Stepper label="Rest after a round" value={c.between} max={600} step={15} onChange={(between) => set({ between })}>{c.between} s</Stepper></Line>
      </div>
      <section aria-label="Exercises" className="flex flex-col gap-2">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-semibold">One round</h2>
          {c.moves.length > 1 && <button onClick={() => setReordering(true)} className="min-h-10 px-1 text-sm font-semibold text-accent">Reorder</button>}
        </div>
        {c.moves.map((m, i) => {
          const weighted = (kit.byId.get(m.exerciseId)?.trackingType ?? "").startsWith("weight");
          return (
            <div key={`${m.exerciseId}-${i}`} className="rounded-2xl bg-surface p-3 pl-4">
              <div className="flex items-center justify-between gap-2">
                <ExerciseName id={m.exerciseId} name={m.name} onOpen={onOpen} />
                <button type="button" aria-label={`Remove ${m.name}`} onClick={() => set({ moves: c.moves.filter((_, k) => k !== i) })} className="flex h-10 w-10 shrink-0 items-center justify-center text-muted"><TrashIcon /></button>
              </div>
              {(!c.clock || weighted) && (
                <div className="flex gap-2">
                  {!c.clock && <Num label={`${m.name} ${m.unit}`} unit={m.unit} value={m.amount} onChange={(v) => change(i, { amount: v ? Math.round(v) : null })} />}
                  {weighted && <Num label={`${m.name} kg`} unit="kg" value={m.kg} onChange={(kg) => change(i, { kg })} />}
                </div>
              )}
            </div>
          );
        })}
        <Button variant="secondary" onClick={() => setPicking(true)}>+ Add exercises</Button>
      </section>
      {c.moves.length > 0 && <p className="text-center text-sm text-muted">{circuitLine(c)}</p>}
      {reordering && <ReorderSheet items={c.moves.map((m, i) => ({ key: `${m.exerciseId}-${i}`, name: m.name, exercise: kit.byId.get(m.exerciseId), inSuperset: false }))} onMove={(from, to) => { const next = [...c.moves]; next.splice(to, 0, ...next.splice(from, 1)); set({ moves: next }); }} onClose={() => setReordering(false)} />}
      {picking && (
        <ExercisePicker
          userId={userId}
          onCancel={() => setPicking(false)}
          onAdd={(ids) => {
            setPicking(false);
            set({ moves: [...c.moves, ...ids.flatMap((id): CircuitMove[] => { const e = kit.byId.get(id); return e ? [{ exerciseId: id, name: e.name, amount: inSeconds(e) ? 30 : 10, unit: inSeconds(e) ? "s" : "reps", kg: null }] : []; })] });
          }}
        />
      )}
    </>
  );
}

function Num({ label, unit, value, onChange }: { label: string; unit: string; value: number | null; onChange: (v: number | null) => void }) {
  const [text, setText] = useState(value === null ? "" : String(value));
  return (
    <span className="relative flex-1">
      <input aria-label={label} inputMode={unit === "kg" ? "decimal" : "numeric"} value={text} placeholder="–" onFocus={(e) => e.target.select()} onChange={(e) => { setText(e.target.value); onChange(unit === "kg" ? parseDecimal(e.target.value) : parseInteger(e.target.value)); }} className={`${FIELD} pr-14 font-semibold tabular-nums`} />
      <span aria-hidden="true" className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-sm text-muted">{unit}</span>
    </span>
  );
}

function WodEditor({ part, kit, userId, onPart, onOpen }: EditorProps) {
  const daily = useDailyWod();
  const [choosing, setChoosing] = useState(false);
  const w = part.wod ?? daily;
  return (
    <>
      <div className="rounded-2xl bg-surface p-4">
        <p className="text-2xl font-bold">{part.wod ? w.name : "WOD of the day"}</p>
        <p className="text-muted">{part.wod ? wodFormatLine(w) : `A new one every day. Today it is ${w.name}, ${wodFormatLine(w)}.`}</p>
        <ul className="mt-3 border-t border-border pt-2">{w.moves.map((m, i) => {
          const id = kit.bySlug.get(m.slug ?? "")?.id;
          return <li key={i} className="flex">{id ? <button type="button" aria-label={`Open ${m.name}`} onClick={() => onOpen(id)} className="flex min-h-11 min-w-0 flex-1 items-center gap-2 text-left active:opacity-70"><MoveText wod={w} move={m} /><span className="shrink-0 text-muted"><ChevronRight /></span></button> : <span className="flex min-h-11 flex-1 items-center"><MoveText wod={w} move={m} /></span>}</li>;
        })}</ul>
        <Button variant="secondary" className="mt-3" onClick={() => setChoosing(true)}>Choose another WOD</Button>
      </div>
      <p className="px-1 text-sm text-muted">You pick the level when you get to it.</p>
      {choosing && <WodPicker userId={userId} value={part.wod ?? null} onPick={(wod) => onPart({ wod, name: wod?.name ?? "WOD of the day" })} onClose={() => setChoosing(false)} />}
    </>
  );
}

const UNIT_LABEL: Record<PartItem["unit"], string> = { reps: "reps", s: "seconds", min: "minutes" };
const START_AMOUNT: Record<PartItem["unit"], number> = { reps: 10, s: 30, min: 2 };

function ListEditor({ part, draft, kit, userId, onPart, onOpen }: EditorProps) {
  const daily = useDailyWod();
  const [text, setText] = useState("");
  const items = part.items ?? [];
  const set = (next: PartItem[]) => onPart({ items: next });
  const change = (i: number, patch: Partial<PartItem>) => set(items.map((x, k) => (k === i ? { ...x, ...patch } : x)));
  const suggest = () => {
    const wods = draft.parts.filter((p) => p.kind === "wod").flatMap((p) => (p.wod ?? daily).moves.map((m) => kit.bySlug.get(m.slug ?? "")));
    const circuits = draft.parts.flatMap((p) => p.circuit?.moves.map((m) => kit.byId.get(m.exerciseId)) ?? []);
    const areas = areasOf([...wods, ...circuits, ...draft.exercises.map((e) => kit.byId.get(e.exerciseId))]);
    set(part.kind === "cooldown" ? cooldownItems(areas) : warmupItems(areas));
  };
  const [picking, setPicking] = useState(false);
  const [choosing, setChoosing] = useState(false);
  const [counting, setCounting] = useState<number | null>(null);
  const counted = counting === null ? undefined : items[counting];
  const level = wodLevel.use();
  const add = () => {
    if (!text.trim()) return;
    set([...items, ownLine(text)]);
    setText("");
  };
  return (
    <>
      <p className="-mt-1 px-1 text-muted">{LIST_TEXT[part.kind]}</p>
      {part.kind === "skill" ? <Button variant="secondary" onClick={() => setChoosing(true)}>Choose {items.length ? "another" : "a"} skill</Button> : <Button variant="secondary" onClick={suggest}>Suggest from the other parts</Button>}
      <div className="rounded-2xl bg-surface px-4"><Line label="Time to set aside"><Stepper label="Minutes" value={part.minutes ?? 5} min={1} max={60} onChange={(minutes) => onPart({ minutes })}>{part.minutes ?? 5} min</Stepper></Line></div>
      <section aria-label="Exercises" className="flex flex-col gap-2">
        <h2 className="px-1 text-lg font-semibold">Exercises</h2>
        <ul className="flex flex-col divide-y divide-border overflow-hidden rounded-2xl bg-surface empty:hidden">
          {items.map((it, i) => (
            <li key={`${i}-${it.name}`} className="py-2 pl-4 pr-1">
              <div className="flex items-center gap-2">
                <ExerciseName id={kit.bySlug.get(it.slug ?? "")?.id} name={it.name} onOpen={onOpen} />
                <button type="button" aria-label={`Remove ${it.name}`} onClick={() => set(items.filter((_, k) => k !== i))} className="flex h-10 w-10 shrink-0 items-center justify-center text-muted"><TrashIcon /></button>
              </div>
              <div className="flex items-center gap-3 pb-1">
                {it.amount !== null && <Stepper label={it.name} value={it.amount} min={it.unit === "s" ? 5 : 1} step={it.unit === "s" ? 5 : 1} onChange={(amount) => change(i, { amount })} />}
                <button type="button" aria-label={`Count ${it.name} in`} onClick={() => setCounting(i)} className="flex min-h-10 items-center gap-1 rounded-full bg-surface-2 px-3.5 text-sm font-semibold text-accent">{it.amount === null ? "Set an amount" : UNIT_LABEL[it.unit]}<ChevronDown /></button>
              </div>
            </li>
          ))}
        </ul>
        <Button variant="secondary" onClick={() => setPicking(true)}>+ Add exercises</Button>
        <form onSubmit={(e) => { e.preventDefault(); add(); }} className="flex gap-2">
          <input aria-label="Write your own" value={text} maxLength={120} onChange={(e) => setText(e.target.value)} placeholder="Or write your own, e.g. 5 inchworms" className={`${FIELD} !bg-surface`} />
          {text.trim() && <button type="submit" className="shrink-0 rounded-xl bg-surface-2 px-4 font-semibold text-accent">Add</button>}
        </form>
      </section>
      {picking && (
        <ExercisePicker
          userId={userId}
          onCancel={() => setPicking(false)}
          onAdd={(ids) => {
            setPicking(false);
            set([...items, ...ids.flatMap((id): PartItem[] => { const e = kit.byId.get(id); return e ? [{ slug: e.slug, name: e.name, amount: inSeconds(e) ? 30 : 10, unit: inSeconds(e) ? "s" : "reps" }] : []; })]);
          }}
        />
      )}
      {counted && counting !== null && (
        <MenuSheet<PartItem["unit"] | null>
          label="Count in"
          title={counted.name}
          sections={[{ items: [...(["reps", "s", "min"] as const).map((u) => ({ value: u, label: UNIT_LABEL[u], checked: counted.amount !== null && counted.unit === u })), { value: null, label: "No amount", checked: counted.amount === null }] }]}
          onSelect={(u) => change(counting, u === null ? { amount: null } : u === counted.unit && counted.amount !== null ? {} : { unit: u, amount: START_AMOUNT[u] })}
          onClose={() => setCounting(null)}
        />
      )}
      {choosing && (
        <MenuSheet
          label="Choose a skill"
          title="Choose a skill"
          sections={[{ items: SKILLS.map((k) => ({ value: k, label: k.name, checked: k.name === part.name })) }]}
          onSelect={(k) => onPart({ name: k.name, items: [...k.items[level === "beginner" ? "beginner" : "more"]] })}
          onClose={() => setChoosing(false)}
        />
      )}
    </>
  );
}

/** "5 inchworms", "30 s plank" and "2 min row" get an amount to change; anything else starts at ten reps. */
function ownLine(text: string): PartItem {
  const [, amount, unit, name] = /^(\d{1,3})\s*(?:(s|sec|min|reps?|x)\s+)?(\D.*)$/i.exec(text.trim()) ?? [];
  if (!Number(amount) || !name) return { slug: null, name: text.trim(), amount: START_AMOUNT.reps, unit: "reps" };
  const u = unit?.toLowerCase() ?? "";
  return { slug: null, name: name.charAt(0).toUpperCase() + name.slice(1), amount: Number(amount), unit: u === "min" ? "min" : u.startsWith("s") ? "s" : "reps" };
}
