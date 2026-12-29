import { PART_KINDS, type SessionPart } from "@liftlog/shared";
import { useState, type ReactNode } from "react";
import { CLASS_NAME, crossfitClass, dayIndex, EMPTY_SESSION, READY_CIRCUITS, readyCircuit, sessionMinutes } from "../data/class-plan";
import { dailyWod } from "../data/daily-wod";
import { db } from "../data/db";
import { deleteRoutine, getRoutineFull, saveRoutine, toDraft, type RoutineDraft } from "../data/routines";
import { detach, expand, isSession } from "../data/routine-kind";
import { startSession } from "../data/sessions";
import { requestSync } from "../data/sync";
import { useToday } from "../data/today";
import { wodAt, wodLevel } from "../data/wod-levels";
import { confirmDialog } from "../dialog";
import { ChevronRight, FlameIcon, LayersIcon, TrashIcon } from "../icons";
import { PageHeader } from "../profile/PageHeader";
import { navigate } from "../router";
import { ReorderSheet } from "../routines/ReorderSheet";
import { Sheet } from "../sheet";
import { Button, StatusBarFill } from "../ui";
import { DeletedSet } from "../workout/DeletedSet";
import { SwipeToDelete } from "../workout/SwipeToDelete";
import { AddPartSheet, startPart } from "./AddPart";
import { BlockEditor } from "./BlockEditor";
import { PartContents } from "./PartContents";
import { PartEditor, type SessionDraft } from "./PartEditor";
import { KIND_TEXT, PartIcon, PartSummary, useDailyWod, useKit, type Kit } from "./parts";

/** A suggestion to change before it is saved, handed over from its sheet. */
let handed: RoutineDraft | null = null;
export function changeFirst(draft: RoutineDraft) {
  handed = draft;
  navigate("/sessions/new/draft");
}

/** /sessions/new asks what to make, /sessions/new/circuit which circuit, the rest open the editor for what is made. */
export function SessionsPage({ userId, path }: { userId: string; path: string }) {
  const kit = useKit(userId);
  const today = useToday();
  const level = wodLevel.use();
  const [, , , type, ready] = path.split("/");
  if (!type) return <Kinds />;
  if (type === "circuit" && !ready) return <Circuits />;
  if (!kit) return null;
  const kind = PART_KINDS.find((k) => k === type);
  const initial = (): RoutineDraft => type === "draft" && handed ? handed
    : type === "circuit" ? readyCircuit(ready!, kit.bySlug)
    : type === "crossfit" ? crossfitClass({ minutes: 60, wod: wodAt(dailyWod(today), level), index: dayIndex(today), level, place: kit.place, bySlug: kit.bySlug, bests: kit.bests })
    : kind ? { ...EMPTY_SESSION, type: kind, name: "", parts: [{ ...startPart(kind, { parts: [], exercises: [] }, kit, dailyWod(today)), name: "" }] }
    : { ...EMPTY_SESSION, name: "" };
  return <EditorFor key={path} initial={initial()} kit={kit} userId={userId} />;
}

/** A session has parts in order, a routine of its own kind only what that kind holds. */
const EditorFor = (props: { initial: RoutineDraft; kit: Kit; userId: string }) => (isSession(props.initial) ? <SessionBuilder {...props} /> : <BlockEditor {...props} />);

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
      <PageHeader title="New" parent="/routines" />
      <h2 className="px-1 font-bold">Routine</h2>
      <p className="-mt-2 mb-0.5 px-1 text-sm text-muted">One kind of training. Do it on its own, or use it in your sessions.</p>
      <ul aria-label="Routine" className="flex flex-col divide-y divide-border overflow-hidden rounded-2xl bg-surface">
        {(["strength", "circuit", "wod", "warmup", "skill", "cooldown"] as const).map((k) => (
          <li key={k}>
            <button onClick={() => navigate(k === "strength" ? "/routines/new" : `/sessions/new/${k}`)} className="flex w-full items-center gap-3 px-3 py-2.5 text-left active:bg-surface-2">
              <PartIcon kind={k} />
              <span className="min-w-0 flex-1"><span className="block font-semibold">{KIND_TEXT[k].label}</span><span className="block text-sm text-muted">{KIND_TEXT[k].about}</span></span>
              <span className="text-muted"><ChevronRight /></span>
            </button>
          </li>
        ))}
      </ul>
      <h2 className="mt-3 px-1 font-bold">Session</h2>
      <p className="-mt-2 mb-0.5 px-1 text-sm text-muted">Several routines in a row, saved as one workout.</p>
      <Choice icon={<LayersIcon size={22} />} title="Put a session together" about="Such as a warm-up, your upper day and a circuit" onClick={() => navigate("/sessions/new/mix")} />
      <Choice icon={<FlameIcon size={22} />} title={`Start from a ${CLASS_NAME}`} about="Warm-up, skill, strength, WOD and cool-down" onClick={() => navigate("/sessions/new/crossfit")} />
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

/** A saved session, or a routine that isn't strength, opened from the routines. */
export function EditSession({ initial, userId }: { initial: RoutineDraft; userId: string }) {
  const kit = useKit(userId);
  return kit ? <EditorFor initial={initial} kit={kit} userId={userId} /> : null;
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
  /** With what the routines hold now. */
  const whole = expand(draft, kit.routines);
  const nameOf = (p: SessionPart) => (p.routineId && kit.routines.get(p.routineId)?.draft.name) || p.name;
  const gone = (p: SessionPart) => !!p.routineId && !kit.routines.has(p.routineId);

  /** Out of the routine: the same content, but only in this session. */
  function copy(part: SessionPart) {
    const own = detach(part, kit.routines);
    setDraft((d) => ({ ...d, parts: d.parts.map((p) => (p.id === part.id ? own.part : p)), exercises: [...d.exercises, ...own.exercises.map((e) => ({ ...e, key: crypto.randomUUID() }))] }));
  }
  /** The other way: a routine of its own, that this session then follows. */
  async function keep(part: SessionPart) {
    const name = part.name.trim() || KIND_TEXT[part.kind].label;
    const strength = part.kind === "strength";
    const routineId = await saveRoutine(db, userId, {
      ...EMPTY_SESSION, name, type: strength ? null : part.kind, parts: strength ? null : [{ ...part, id: crypto.randomUUID(), name }],
      exercises: draft.exercises.filter((e) => e.partId === part.id).map(({ key: _, id: _id, ...e }) => ({ ...e, partId: null })),
    });
    requestSync();
    setDraft((d) => ({ ...d, parts: d.parts.map((p) => (p.id === part.id ? { id: p.id, kind: p.kind, name, minutes: null, routineId } : p)), exercises: d.exercises.filter((e) => e.partId !== part.id) }));
    setEditing(null);
  }

  const patch = (id: string, change: Partial<SessionPart>) => setDraft((d) => ({ ...d, parts: d.parts.map((p) => (p.id === id ? { ...p, ...change } : p)) }));
  function add(part: SessionPart) {
    const { kind } = part;
    // A warm-up goes first and a cool-down last; the rest go before the cool-down.
    setDraft((d) => {
      const end = d.parts.at(-1)?.kind === "cooldown" ? d.parts.length - 1 : d.parts.length;
      const at = kind === "warmup" ? 0 : kind === "cooldown" ? d.parts.length : end;
      return { ...d, parts: [...d.parts.slice(0, at), part, ...d.parts.slice(at)] };
    });
    setAdding(false);
    if (!part.routineId && (kind === "strength" || kind === "circuit" || kind === "skill")) setEditing(part.id);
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
    .map((r) => <li key={`removed-${r.part.id}`}><DeletedSet label={nameOf(r.part)} onUndo={() => undo(r)} onGone={() => setRemoved((all) => all.filter((x) => x.part.id !== r.part.id))} /></li>);

  async function save(): Promise<string> {
    // In the order of the parts, as they are done.
    const exercises = draft.parts.flatMap((p) => draft.exercises.filter((e) => e.partId === p.id)).map(({ key: _, ...e }) => e);
    const parts = draft.parts.map((p) => ({ ...p, name: p.name.trim() || KIND_TEXT[p.kind].label }));
    const id = await saveRoutine(db, userId, { ...draft, parts, exercises, name: draft.name.trim() || "My session" });
    requestSync();
    return id;
  }
  async function saveAndStart() {
    const full = await getRoutineFull(db, await save());
    if (full) await startSession(db, userId, expand(toDraft(full), kit.routines));
    navigate("/", { replace: true });
  }
  async function removeAll() {
    if (!draft.id || !(await confirmDialog({ title: "Delete this session?", message: "Your routines and past workouts are kept.", confirmLabel: "Delete session", destructive: true }))) return;
    await deleteRoutine(db, draft.id);
    requestSync();
    navigate("/routines", { replace: true });
  }

  const empty = whole.parts.some((p) => (p.kind === "circuit" || p.kind === "strength") && isEmpty(p, whole));
  const ok = whole.parts.length > 0 && !empty;
  return (
    <main className="mx-auto flex max-w-md flex-col gap-4 px-4 pb-28">
      <StatusBarFill />
      <header className="sticky top-[env(safe-area-inset-top)] z-20 -mx-4 grid grid-cols-[1fr_auto_1fr] items-center border-b border-border bg-bg/95 px-4 py-2.5 backdrop-blur">
        <button onClick={back} className="justify-self-start py-2 pr-3 text-accent">Cancel</button>
        <h1 className="font-semibold">{draft.id ? "Edit session" : "New session"}</h1>
        <button onClick={() => void save().then(() => (draft.id ? back() : navigate("/routines", { replace: true })))} disabled={!ok} className="justify-self-end rounded-full bg-accent px-5 py-2 font-semibold text-white disabled:opacity-40">Save</button>
      </header>
      <div>
        <input aria-label="Session name" value={draft.name} maxLength={80} onChange={(e) => setDraft((d) => ({ ...d, name: e.target.value }))} placeholder="Session name" className="w-full border-b border-border bg-transparent px-1 pb-2 text-2xl font-bold outline-none placeholder:text-muted/70 focus:border-accent" />
        <div className="mt-2 flex min-h-10 items-center justify-between px-1 text-sm">
          <span aria-live="polite" className="text-muted">{sessionMinutes(whole, daily) > 0 && `About ${sessionMinutes(whole, daily)} min in all`}</span>
          {draft.parts.length > 1 && <button onClick={() => setReordering(true)} className="min-h-10 font-semibold text-accent">Reorder</button>}
        </div>
      </div>
      <ol aria-label="Parts" className="-mt-2 flex flex-col gap-2.5">
        {draft.parts.flatMap((p) => [
          ...undos(p.id),
          <li key={p.id}>
            <SwipeToDelete label={`Delete ${nameOf(p)}`} onDelete={() => remove(p.id)}>
              <div className="flex items-center rounded-2xl bg-surface">
                <button onClick={() => setEditing(p.id)} aria-label={`Edit ${nameOf(p)}`} className="flex min-w-0 flex-1 items-center gap-3 rounded-2xl px-3 py-3.5 text-left active:bg-surface-2">
                  <PartIcon kind={p.kind} />
                  {gone(p) ? <span className="min-w-0 flex-1"><span className="block font-semibold">{p.name}</span><span className="block text-sm text-muted">You have deleted this routine, so it is left out</span></span> : <PartSummary part={whole.parts.find((x) => x.id === p.id) ?? p} draft={whole} kit={kit} daily={daily} />}
                  <span className="shrink-0 text-muted"><ChevronRight /></span>
                </button>
                {/* A mouse can't swipe, and neither can a screen reader. */}
                <button onClick={() => remove(p.id)} aria-label={`Remove ${nameOf(p)}`} className="sr-only pointer-fine:not-sr-only pointer-fine:mr-1.5! pointer-fine:h-11! pointer-fine:w-11! flex shrink-0 items-center justify-center rounded-xl text-muted active:bg-surface-2"><TrashIcon /></button>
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
      {draft.id && <Button variant="ghost" onClick={() => void removeAll()} className="text-danger">Delete session</Button>}

      {adding && <AddPartSheet around={whole} kit={kit} onAdd={add} onClose={() => setAdding(false)} />}
      {reordering && (
        <ReorderSheet
          title="Reorder parts"
          items={draft.parts.map((p) => ({ key: p.id, name: nameOf(p), exercise: undefined, icon: <PartIcon kind={p.kind} />, inSuperset: false }))}
          onMove={(from, to) => setDraft((d) => { const parts = [...d.parts]; parts.splice(to, 0, ...parts.splice(from, 1)); return { ...d, parts }; })}
          onClose={() => setReordering(false)}
        />
      )}
      {open && !open.routineId && (
        <PartEditor
          part={open} draft={draft} kit={kit} userId={userId}
          onPart={(c) => patch(open.id, c)} onExercises={(exercises) => setDraft((d) => ({ ...d, exercises }))} onClose={() => setEditing(null)}
          onKeep={isEmpty(open, draft) ? undefined : () => void keep(open)}
        />
      )}
      {open?.routineId && !gone(open) && <LinkedPart part={whole.parts.find((p) => p.id === open.id)!} exercises={whole.exercises} kit={kit} onCopy={() => copy(open)} onClose={() => setEditing(null)} />}
    </main>
  );
}

const isEmpty = (p: SessionPart, d: Pick<RoutineDraft, "exercises">) => (p.kind === "circuit" ? !p.circuit?.moves.length : p.kind === "strength" ? !d.exercises.some((e) => e.partId === p.id) : p.kind !== "wod" && !p.items?.length);

/** A part that is one of the routines: what it holds, and the way to make it this session's own. */
function LinkedPart({ part, exercises, kit, onCopy, onClose }: { part: SessionPart; exercises: RoutineDraft["exercises"]; kit: Kit; onCopy: () => void; onClose: () => void }) {
  return (
    <Sheet label={part.name} title={part.name} onClose={onClose}>
      <p className="mb-3 px-1 text-sm text-muted">This is one of your routines. Change it under Routines, and it changes in every session it is in.</p>
      <PartContents part={part} exercises={exercises} kit={kit} />
      <Button variant="secondary" className="mt-4" onClick={onCopy}>Change it only in this session</Button>
    </Sheet>
  );
}
