import type { RoutineShare, RoutineSharePreview } from "@liftlog/shared";
import { useEffect, useState } from "react";
import { apiErrorText } from "../data/api";
import { previewShare } from "../data/routine-shares";
import { toRoutineFull } from "../data/routines";
import { RoutineExercises } from "../routines/RoutineExercises";
import { Sheet } from "../sheet";
import { Button } from "../ui";

/** What a friend wants to share, to look through before answering. Nothing is saved on this device until it's accepted. */
export function RoutinePreview({ userId, share, onAnswer, onClose }: { userId: string; share: RoutineShare; onAnswer: (accept: boolean) => void; onClose: () => void }) {
  const [preview, setPreview] = useState<RoutineSharePreview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    previewShare(share.id)
      .then((p) => !cancelled && (setPreview(p), setError(null)))
      .catch((e: unknown) => !cancelled && setError(apiErrorText(e, "Couldn't load the routine.", "Couldn't reach the server. Try again in a moment.")));
    return () => {
      cancelled = true;
    };
  }, [share.id, attempt]);

  return (
    <Sheet label={`${share.routineName}, shared by ${share.ownerName}`} onClose={onClose}>
      <div className="flex flex-col gap-4 pt-2">
        <div className="px-1">
          <h2 className="text-2xl font-bold">{share.routineName}</h2>
          <p className="mt-1 text-sm text-muted">From {share.ownerName}. If you accept, it stays up to date when {share.ownerName} changes it.</p>
          {preview?.routine.notes && <p className="mt-3 whitespace-pre-wrap text-sm">{preview.routine.notes}</p>}
        </div>
        {preview ? (
          <RoutineExercises full={toRoutineFull(preview.routine, preview.routineExercises, preview.routineExerciseTargets)} userId={userId} extra={preview.exercises} inSheet />
        ) : (
          <p role={error ? "alert" : "status"} className="py-6 text-center text-muted">{error ?? "Loading routine…"}</p>
        )}
        {error && <Button variant="secondary" onClick={() => setAttempt((n) => n + 1)}>Try again</Button>}
        <div className="sticky bottom-0 flex gap-2 bg-surface pt-2">
          <Button variant="secondary" onClick={() => onAnswer(false)}>Decline</Button>
          <Button onClick={() => onAnswer(true)}>Accept</Button>
        </div>
      </div>
    </Sheet>
  );
}
