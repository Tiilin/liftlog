import type { SessionPart, Workout } from "@liftlog/shared";
import { useState } from "react";
import { db } from "../data/db";
import { expand } from "../data/routine-kind";
import { addPart } from "../data/sessions";
import { Button } from "../ui";
import { AddPartSheet } from "./AddPart";
import { PartEditor, type SessionDraft } from "./PartEditor";
import { useKit } from "./parts";

/** Another part for the workout that is going on: one of your routines, or something new. */
export function AddToWorkout({ workout, exerciseIds }: { workout: Workout; exerciseIds: readonly string[] }) {
  const kit = useKit(workout.userId);
  const [adding, setAdding] = useState(false);
  /** A new one that has to be filled in first. */
  const [fresh, setFresh] = useState<SessionDraft | null>(null);
  const part = fresh?.parts[0];
  const add = (p: SessionPart) => {
    setAdding(false);
    if (p.routineId) {
      const { parts, exercises } = expand({ parts: [p], exercises: [] }, kit!.routines);
      if (parts?.[0]) void addPart(db, workout.id, parts[0], exercises);
    } else if (p.kind === "circuit" || p.kind === "skill" || p.kind === "yoga") setFresh({ name: "", notes: "", variantsEnabled: false, alternation: "weekly", heavyWeekParity: "even", parts: [p], exercises: [] });
    else void addPart(db, workout.id, p, []);
  };
  function close() {
    if (part && (part.circuit?.moves.length || part.items?.length || part.yoga)) void addPart(db, workout.id, part, []);
    setFresh(null);
  }
  return (
    <>
      <Button variant="secondary" disabled={!kit} onClick={() => setAdding(true)}>+ Add a part</Button>
      {adding && kit && <AddPartSheet around={{ parts: workout.session?.parts ?? [], exercises: exerciseIds.map((exerciseId) => ({ exerciseId })) }} kit={kit} onAdd={add} onClose={() => setAdding(false)} />}
      {fresh && part && kit && <PartEditor part={part} draft={fresh} kit={kit} userId={workout.userId} onPart={(c) => setFresh({ ...fresh, parts: [{ ...part, ...c }] })} onExercises={(exercises) => setFresh({ ...fresh, exercises })} onClose={close} />}
    </>
  );
}
