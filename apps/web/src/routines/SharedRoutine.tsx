import type { RoutineShare } from "@liftlog/shared";
import { useState } from "react";
import { db } from "../data/db";
import { endShare } from "../data/routine-shares";
import { type RoutineFull } from "../data/routines";
import { confirmDialog } from "../dialog";
import { ChevronLeft } from "../icons";
import { navigate } from "../router";
import { Button } from "../ui";
import { RoutineExercises } from "./RoutineExercises";

/**
 * A friend's routine (issue #81): read-only, follows the owner's edits. The user can save their
 * own copy to change it, or unsubscribe.
 */
export function SharedRoutine({ full, share, userId }: { full: RoutineFull; share: RoutineShare; userId: string }) {
  const { routine } = full;
  const [error, setError] = useState<string | null>(null);
  const back = () => (history.length > 1 ? history.back() : navigate("/routines", { replace: true }));

  async function unsubscribe() {
    const ok = await confirmDialog({
      title: `Unsubscribe from ${routine.name}?`,
      message: `It leaves your routines. Workouts you've done from it are kept. ${share.ownerName} can share it again later.`,
      confirmLabel: "Unsubscribe",
      destructive: true,
    });
    if (!ok) return;
    try {
      await endShare(db, userId, share.id);
      navigate("/routines", { replace: true });
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }

  return (
    <main className="mx-auto flex max-w-md flex-col gap-4 px-4 pb-28 pt-4">
      <header>
        <button onClick={back} data-back className="-ml-2 flex items-center text-accent"><ChevronLeft />Back</button>
      </header>
      <div>
        <h1 className="text-2xl font-bold">{routine.name}</h1>
        <p className="mt-1 text-sm text-muted">Shared by {share.ownerName}. Only they can change it; their edits show up here.</p>
        {routine.notes && <p className="mt-3 whitespace-pre-wrap text-sm">{routine.notes}</p>}
      </div>

      <RoutineExercises full={full} userId={userId} />

      <Button onClick={() => navigate(`/routines/new?copy=${routine.id}`)}>Save as my own copy</Button>
      <Button variant="ghost" onClick={() => void unsubscribe()} className="text-danger">Unsubscribe</Button>
      {error && <p role="alert" className="text-center text-sm text-danger">{error}</p>}
    </main>
  );
}
