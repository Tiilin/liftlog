import type { SessionPart, Workout } from "@liftlog/shared";
import { useState } from "react";
import { db } from "../data/db";
import { expand } from "../data/routine-kind";
import { addPart, showPart } from "../data/sessions";
import { newPart } from "../data/class-plan";
import { addExercises } from "../data/workouts";
import { ExercisePicker } from "../workout/ExercisePicker";
import { Button } from "../ui";
import { AddPartSheet } from "./AddPart";
import { PartEditor, type SessionDraft } from "./PartEditor";
import { KIND_TEXT, useKit } from "./parts";

/** Another part for the workout that is going on: one of your routines, or something new. */
export function AddToWorkout({ workout, exerciseIds, exercisesToo = false }: { workout: Workout; exerciseIds: readonly string[]; /** Exercises right away, in a strength part of their own. */ exercisesToo?: boolean }) {
  const kit = useKit(workout.userId);
  const [picking, setPicking] = useState(false);
  const [adding, setAdding] = useState(false);
  /** A new one that has to be filled in first. */
  const [fresh, setFresh] = useState<SessionDraft | null>(null);
  const part = fresh?.parts[0];
  const add = (p: SessionPart) => {
    setAdding(false);
    if (p.routineId) {
      const { parts, exercises } = expand({ parts: [p], exercises: [] }, kit!.routines);
      if (parts?.[0]) void addPart(db, workout.id, parts[0], exercises);
    } else if (p.kind === "circuit" || p.kind === "skill") setFresh({ name: "", notes: "", variantsEnabled: false, alternation: "weekly", heavyWeekParity: "even", parts: [p], exercises: [] });
    else void addPart(db, workout.id, p, []);
  };
  async function addStrength(ids: string[]) {
    setPicking(false);
    // On to the one that is waiting, if there is one.
    const waiting = workout.session?.parts.find((p) => p.kind === "strength" && !p.state && !p.routineId);
    const strength = waiting ?? newPart("strength", KIND_TEXT.strength.label);
    if (!waiting) await addPart(db, workout.id, strength, []);
    await addExercises(db, workout, ids, undefined, strength.id);
    await showPart(db, workout.id, strength.id);
  }
  function close() {
    if (part && (part.circuit?.moves.length || part.items?.length)) void addPart(db, workout.id, part, []);
    setFresh(null);
  }
  return (
    <>
      {exercisesToo && <Button variant="secondary" onClick={() => setPicking(true)}>+ Add exercises</Button>}
      {picking && <ExercisePicker userId={workout.userId} onCancel={() => setPicking(false)} onAdd={(ids) => void addStrength(ids)} />}
      <Button variant="secondary" disabled={!kit} onClick={() => setAdding(true)}>+ Add a part</Button>
      {adding && kit && <AddPartSheet around={{ parts: workout.session?.parts ?? [], exercises: exerciseIds.map((exerciseId) => ({ exerciseId })) }} kit={kit} onAdd={add} onClose={() => setAdding(false)} />}
      {fresh && part && kit && <PartEditor part={part} draft={fresh} kit={kit} userId={workout.userId} onPart={(c) => setFresh({ ...fresh, parts: [{ ...part, ...c }] })} onExercises={(exercises) => setFresh({ ...fresh, exercises })} onClose={close} />}
    </>
  );
}
