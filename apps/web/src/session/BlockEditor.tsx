import type { SessionPart } from "@liftlog/shared";
import { useState } from "react";
import { newPart } from "../data/class-plan";
import { db } from "../data/db";
import { blockKind, expand } from "../data/routine-kind";
import { deleteRoutine, saveRoutine, type RoutineDraft } from "../data/routines";
import { startSession } from "../data/sessions";
import { requestSync } from "../data/sync";
import { confirmDialog } from "../dialog";
import { navigate } from "../router";
import { Button, StatusBarFill } from "../ui";
import { PartFields } from "./PartEditor";
import { KIND_TEXT, type Kit } from "./parts";

/** A routine that isn't strength: a circuit, a warm-up, a skill, a WOD or a cool-down. */
export function BlockEditor({ initial, kit, userId }: { initial: RoutineDraft; kit: Kit; userId: string }) {
  const kind = blockKind(initial);
  const [name, setName] = useState(initial.name);
  const [part, setPart] = useState<SessionPart>(() => initial.parts?.[0] ?? newPart(kind, ""));
  const back = () => (history.length > 1 ? history.back() : navigate("/routines", { replace: true }));
  const ok = kind === "wod" || !!(part.circuit?.moves.length || part.items?.length || part.yoga);
  const draft = (): RoutineDraft => ({ ...initial, name: name.trim() || KIND_TEXT[kind].label, parts: [{ ...part, name: name.trim() || KIND_TEXT[kind].label }], exercises: [] });
  const save = async () => {
    const id = await saveRoutine(db, userId, draft());
    requestSync();
    return id;
  };
  async function start() {
    const id = await save();
    await startSession(db, userId, expand({ ...draft(), id }, kit.routines));
    navigate("/", { replace: true });
  }
  async function remove() {
    const used = [...kit.routines.values()].filter((r) => r.draft.parts?.some((p) => p.routineId === initial.id)).map((r) => r.draft.name);
    if (!initial.id || !(await confirmDialog({ title: "Delete this routine?", message: used.length ? `It is also taken out of ${used.join(" and ")}. Past workouts are kept.` : "Past workouts are kept.", confirmLabel: "Delete routine", destructive: true }))) return;
    await deleteRoutine(db, initial.id);
    requestSync();
    navigate("/routines", { replace: true });
  }
  return (
    <main className="mx-auto flex max-w-md flex-col gap-4 px-4 pb-28">
      <StatusBarFill />
      <header className="sticky top-[env(safe-area-inset-top)] z-20 -mx-4 grid grid-cols-[1fr_auto_1fr] items-center border-b border-border bg-bg/95 px-4 py-2.5 backdrop-blur">
        <button onClick={back} className="justify-self-start py-2 pr-3 text-accent">Cancel</button>
        <h1 className="font-semibold">{KIND_TEXT[kind].label}</h1>
        <button onClick={() => void save().then(() => (initial.id ? back() : navigate("/routines", { replace: true })))} disabled={!ok} className="justify-self-end rounded-full bg-accent px-5 py-2 font-semibold text-white disabled:opacity-40">Save</button>
      </header>
      <input aria-label="Routine name" value={name} maxLength={80} onChange={(e) => setName(e.target.value)} placeholder="Routine name" className="w-full border-b border-border bg-transparent px-1 pb-2 text-2xl font-bold outline-none placeholder:text-muted/70 focus:border-accent" />
      <PartFields part={part} draft={{ ...initial, parts: [part], exercises: [] }} kit={kit} userId={userId} onExercises={() => undefined} onPart={(patch) => { setPart((p) => ({ ...p, ...patch })); if (patch.name) setName(patch.name); }} />
      <Button disabled={!ok} onClick={() => void start()}>Save and start</Button>
      {initial.id && <Button variant="ghost" onClick={() => void remove()} className="text-danger">Delete routine</Button>}
    </main>
  );
}
