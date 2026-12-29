import { PART_KINDS, type PartKind, type SessionPart } from "@liftlog/shared";
import { useState, type ReactNode } from "react";
import { areasOf, cooldownItems, crossfitClass, dayIndex, EMPTY_SESSION, newPart, READY_CIRCUITS, readyCircuit, sessionMinutes, warmupItems } from "../data/class-plan";
import { dailyWod } from "../data/daily-wod";
import { db } from "../data/db";
import { deleteRoutine, getRoutineFull, saveRoutine, toDraft, type RoutineDraft } from "../data/routines";
import { startSession } from "../data/sessions";
import { requestSync } from "../data/sync";
import { useToday } from "../data/today";
import { wodAt, wodLevel } from "../data/wod-levels";
import { confirmDialog } from "../dialog";
import { ChevronRight, DumbbellIcon, FlameIcon, LayersIcon, RepeatIcon, TrashIcon } from "../icons";
import { PageHeader } from "../profile/PageHeader";
import { navigate } from "../router";
import { ReorderSheet } from "../routines/ReorderSheet";
import { Sheet } from "../sheet";
import { Button, StatusBarFill } from "../ui";
import { DeletedSet } from "../workout/DeletedSet";
import { SwipeToDelete } from "../workout/SwipeToDelete";
import { PartEditor, type SessionDraft } from "./PartEditor";
import { KIND_TEXT, PartIcon, PartSummary, useDailyWod, useKit, type Kit } from "./parts";

/** A suggestion to change before it is saved, handed over from its sheet. */
let handed: RoutineDraft | null = null;
export function changeFirst(draft: RoutineDraft) {
  handed = draft;
  navigate("/sessions/new/draft");
}

/** /sessions/new asks what kind it is, /sessions/new/circuit which circuit, the rest open the builder. */
export function SessionsPage({ userId, path }: { userId: string; path: string }) {
  const kit = useKit(userId);
  const today = useToday();
  const level = wodLevel.use();
  const [, , , type, ready] = path.split("/");
  if (!type) return <Kinds />;
  if (type === "circuit" && !ready) return <Circuits />;
  if (!kit) return null;
  const initial = type === "draft" && handed ? handed
    : type === "mix" ? { ...EMPTY_SESSION, name: "" }
    : type === "circuit" ? readyCircuit(ready!, kit.bySlug)
    : crossfitClass({ minutes: 60, wod: wodAt(dailyWod(today), level), index: dayIndex(today), level, place: kit.place, bySlug: kit.bySlug, bests: kit.bests });
  return <SessionBuilder key={path} initial={initial} kit={kit} userId={userId} />;
}

const Choice = ({ icon, title, about, onClick }: { icon?: ReactNode; title: string; about: string; onClick: () => void }) => (
  <button onClick={onClick} className="flex min-h-18 items-center gap-3.5 rounded-2xl bg-surface px-4 py-3.5 text-left active:bg-surface-2">
    {icon && <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-accent/15 text-accent">{icon}</span>}
    <span className="min-w-0 flex-1"><span className="block font-semibold">{title}</span><span className="block text-sm text-muted">{about}</span></span>
    <span className="text-muted"><ChevronRight /></span>
  </button>
);

function Kinds() {
  return (
    <main className="mx-auto flex max-w-md flex-col gap-2.5 px-4 pb-28 pt-4">
      <PageHeader title="New routine" parent="/routines" />
      <p className="mb-1 px-1 text-muted">A routine is a workout you save and do again. What kind is it?</p>
      <Choice icon={<DumbbellIcon />} title="Strength" about="Exercises with sets, one at a time" onClick={() => navigate("/routines/new")} />
      <Choice icon={<FlameIcon size={22} />} title="CrossFit" about="Warm-up, skill, strength, WOD and cool-down" onClick={() => navigate("/sessions/new/crossfit")} />
      <Choice icon={<RepeatIcon size={22} />} title="Circuit" about="Rotate between exercises, by the clock or by reps" onClick={() => navigate("/sessions/new/circuit")} />
      <Choice icon={<LayersIcon size={22} />} title="Your own mix" about="Put parts together, such as strength and then a circuit" onClick={() => navigate("/sessions/new/mix")} />
    </main>
  );
}

function Circuits() {
  return (
    <main className="mx-auto flex max-w-md flex-col gap-2.5 px-4 pb-28 pt-4">
      <PageHeader title="New circuit" parent="/sessions/new" />
      {READY_CIRCUITS.map((c) => <Choice key={c.id} title={c.name} about={`${c.about} · ${c.rounds} rounds of ${c.moves.length}`} onClick={() => navigate(`/sessions/new/circuit/${c.id}`)} />)}
      <Choice title="Empty circuit" about="Pick your own exercises" onClick={() => navigate("/sessions/new/circuit/empty")} />
    </main>
  );
}

/** A saved session, opened from the routines. */
export function EditSession({ initial, userId }: { initial: RoutineDraft; userId: string }) {
  const kit = useKit(userId);
  return kit ? <SessionBuilder initial={initial} kit={kit} userId={userId} /> : null;
}

interface Removed { part: SessionPart; before: string | null; exercises: SessionDraft["exercises"] }

function SessionBuilder({ initial, kit, userId }: { initial: RoutineDraft; kit: Kit; userId: string }) {
  const daily = useDailyWod();
  const [draft, setDraft] = useState<SessionDraft>(() => ({ ...initial, parts: initial.parts ?? [], exercises: initial.exercises.map((e) => ({ ...e, key: e.id ?? crypto.randomUUID() })) }));
  const [editing, setEditing] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [reordering, setReordering] = useState(false);
  const [removed, setRemoved] = useState<Removed[]>([]);
  const back = () => (history.length > 1 ? history.back() : navigate("/routines", { replace: true }));
  const open = draft.parts.find((p) => p.id === editing);

  const patch = (id: string, change: Partial<SessionPart>) => setDraft((d) => ({ ...d, parts: d.parts.map((p) => (p.id === id ? { ...p, ...change } : p)) }));
  function add(kind: PartKind) {
    const wod = draft.parts.flatMap((p) => (p.kind === "wod" ? (p.wod ?? daily).moves.map((m) => kit.bySlug.get(m.slug ?? "")) : (p.circuit?.moves.map((m) => kit.byId.get(m.exerciseId)) ?? [])));
    const areas = areasOf([...wod, ...draft.exercises.map((e) => kit.byId.get(e.exerciseId))]);
    const part = newPart(kind, kind === "wod" ? "WOD of the day" : KIND_TEXT[kind].label, kind === "circuit" ? { circuit: { rounds: 3, clock: { work: 40, rest: 20 }, between: 60, moves: [] } } : kind === "warmup" ? { minutes: 8, items: warmupItems(areas) } : kind === "cooldown" ? { minutes: 5, items: cooldownItems(areas) } : kind === "skill" ? { minutes: 8, items: [] } : {});
    // A warm-up goes first and a cool-down last; the rest go before the cool-down.
    setDraft((d) => {
      const end = d.parts.at(-1)?.kind === "cooldown" ? d.parts.length - 1 : d.parts.length;
      const at = kind === "warmup" ? 0 : kind === "cooldown" ? d.parts.length : end;
      return { ...d, parts: [...d.parts.slice(0, at), part, ...d.parts.slice(at)] };
    });
    setAdding(false);
    if (kind === "strength" || kind === "circuit" || kind === "skill") setEditing(part.id);
  }
  const remove = (id: string) => {
    const at = draft.parts.findIndex((p) => p.id === id);
    const part = draft.parts[at];
    if (!part) return;
    const before = draft.parts[at + 1]?.id ?? null;
    // Kept in the order the parts were in, also when neighbours are removed.
    setRemoved((all) => [...all.filter((r) => r.before === id).map((r) => ({ ...r, before })), { part, before, exercises: draft.exercises.filter((e) => e.partId === id) }, ...all.filter((r) => r.before !== id)]);
    setDraft((d) => ({ ...d, parts: d.parts.filter((p) => p.id !== id), exercises: d.exercises.filter((e) => e.partId !== id) }));
  };

  const undo = (r: Removed) => {
    setRemoved((all) => all.filter((x) => x !== r).map((x) => (x.before === r.before && all.indexOf(x) < all.indexOf(r) ? { ...x, before: r.part.id } : x)));
    setDraft((d) => {
      const at = d.parts.findIndex((p) => p.id === r.before);
      const parts = [...d.parts];
      parts.splice(at < 0 ? parts.length : at, 0, r.part);
      return { ...d, parts, exercises: [...d.exercises, ...r.exercises] };
    });
  };
  /** Lines with Undo where parts were: before the part that came after them, or last. */
  const undos = (before: string | null) => removed.filter((r) => (draft.parts.some((p) => p.id === r.before) ? r.before : null) === before)
    .map((r) => <li key={`removed-${r.part.id}`}><DeletedSet label={r.part.name} onUndo={() => undo(r)} onGone={() => setRemoved((all) => all.filter((x) => x.part.id !== r.part.id))} /></li>);

  async function save(): Promise<string> {
    // In the order of the parts, as they are done.
    const exercises = draft.parts.flatMap((p) => draft.exercises.filter((e) => e.partId === p.id)).map(({ key: _, ...e }) => e);
    const parts = draft.parts.map((p) => ({ ...p, name: p.name.trim() || KIND_TEXT[p.kind].label }));
    const id = await saveRoutine(db, userId, { ...draft, parts, exercises, name: draft.name.trim() || "My routine" });
    requestSync();
    return id;
  }
  async function saveAndStart() {
    const full = await getRoutineFull(db, await save());
    if (full) await startSession(db, userId, toDraft(full));
    navigate("/", { replace: true });
  }
  async function removeAll() {
    if (!draft.id || !(await confirmDialog({ title: "Delete this routine?", message: "Past workouts are kept.", confirmLabel: "Delete routine", destructive: true }))) return;
    await deleteRoutine(db, draft.id);
    requestSync();
    navigate("/routines", { replace: true });
  }

  const empty = draft.parts.some((p) => (p.kind === "circuit" && !p.circuit?.moves.length) || (p.kind === "strength" && !draft.exercises.some((e) => e.partId === p.id)));
  const ok = draft.parts.length > 0 && !empty;
  return (
    <main className="mx-auto flex max-w-md flex-col gap-4 px-4 pb-28">
      <StatusBarFill />
      <header className="sticky top-[env(safe-area-inset-top)] z-20 -mx-4 grid grid-cols-[1fr_auto_1fr] items-center border-b border-border bg-bg/95 px-4 py-2.5 backdrop-blur">
        <button onClick={back} className="justify-self-start py-2 pr-3 text-accent">Cancel</button>
        <h1 className="font-semibold">{draft.id ? "Edit routine" : "New routine"}</h1>
        <button onClick={() => void save().then(() => (draft.id ? back() : navigate("/routines", { replace: true })))} disabled={!ok} className="justify-self-end rounded-full bg-accent px-5 py-2 font-semibold text-white disabled:opacity-40">Save</button>
      </header>
      <div>
        <input aria-label="Routine name" value={draft.name} maxLength={80} onChange={(e) => setDraft((d) => ({ ...d, name: e.target.value }))} placeholder="Routine name" className="w-full border-b border-border bg-transparent px-1 pb-2 text-2xl font-bold outline-none placeholder:text-muted/70 focus:border-accent" />
        <div className="mt-2 flex min-h-10 items-center justify-between px-1 text-sm">
          <span aria-live="polite" className="text-muted">{sessionMinutes(draft, daily) > 0 && `About ${sessionMinutes(draft, daily)} min in all`}</span>
          {draft.parts.length > 1 && <button onClick={() => setReordering(true)} className="min-h-10 font-semibold text-accent">Reorder</button>}
        </div>
      </div>
      <ol aria-label="Parts" className="-mt-2 flex flex-col gap-2.5">
        {draft.parts.flatMap((p) => [
          ...undos(p.id),
          <li key={p.id}>
            <SwipeToDelete label={`Delete ${p.name}`} onDelete={() => remove(p.id)}>
              <div className="flex items-center rounded-2xl bg-surface">
                <button onClick={() => setEditing(p.id)} aria-label={`Edit ${p.name}`} className="flex min-w-0 flex-1 items-center gap-3 rounded-2xl px-3 py-3.5 text-left active:bg-surface-2">
                  <PartIcon kind={p.kind} />
                  <PartSummary part={p} draft={draft} kit={kit} daily={daily} />
                  <span className="shrink-0 text-muted"><ChevronRight /></span>
                </button>
                {/* A mouse can't swipe, and neither can a screen reader. */}
                <button onClick={() => remove(p.id)} aria-label={`Remove ${p.name}`} className="sr-only pointer-fine:not-sr-only pointer-fine:mr-1.5! pointer-fine:h-11! pointer-fine:w-11! flex shrink-0 items-center justify-center rounded-xl text-muted active:bg-surface-2"><TrashIcon /></button>
              </div>
            </SwipeToDelete>
          </li>,
        ])}
        {undos(null)}
      </ol>
      {draft.parts.length > 0 && <p className="-mt-1 px-1 text-center text-sm text-muted pointer-fine:hidden">Swipe a part to the left to remove it.</p>}
      <button onClick={() => setAdding(true)} className="rounded-2xl border border-dashed border-border px-4 py-4 font-semibold text-accent active:bg-surface">+ Add {draft.parts.length ? "another" : "a"} part</button>
      <Button disabled={!ok} onClick={() => void saveAndStart()}>Save and start</Button>
      {empty && <p className="-mt-2 text-center text-sm text-muted">Add exercises to every strength and circuit part first.</p>}
      {draft.id && <Button variant="ghost" onClick={() => void removeAll()} className="text-danger">Delete routine</Button>}

      {adding && (
        <Sheet label="Add a part" title="Add a part" onClose={() => setAdding(false)}>
          <ul className="flex flex-col divide-y divide-border overflow-hidden rounded-2xl bg-surface-2">
            {/* A session has one WOD, so its result has one place to be. */}
            {PART_KINDS.filter((k) => k !== "wod" || !draft.parts.some((p) => p.kind === "wod")).map((k) => (
              <li key={k}>
                <button onClick={() => add(k)} className="flex w-full items-center gap-3 px-3 py-3 text-left active:bg-border">
                  <PartIcon kind={k} />
                  <span><span className="block font-semibold">{KIND_TEXT[k].label}</span><span className="block text-sm text-muted">{KIND_TEXT[k].about}</span></span>
                </button>
              </li>
            ))}
          </ul>
        </Sheet>
      )}
      {reordering && (
        <ReorderSheet
          title="Reorder parts"
          items={draft.parts.map((p) => ({ key: p.id, name: p.name, exercise: undefined, icon: <PartIcon kind={p.kind} />, inSuperset: false }))}
          onMove={(from, to) => setDraft((d) => { const parts = [...d.parts]; parts.splice(to, 0, ...parts.splice(from, 1)); return { ...d, parts }; })}
          onClose={() => setReordering(false)}
        />
      )}
      {open && <PartEditor part={open} draft={draft} kit={kit} userId={userId} onPart={(c) => patch(open.id, c)} onExercises={(exercises) => setDraft((d) => ({ ...d, exercises }))} onClose={() => setEditing(null)} />}
    </main>
  );
}
