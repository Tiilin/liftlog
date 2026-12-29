import type { Routine, RoutineShare, RoutineSharePreview } from "@liftlog/shared";
import { useLiveQuery } from "dexie-react-hooks";
import { useEffect, useState } from "react";
import { apiErrorText } from "../data/api";
import { db } from "../data/db";
import { knownFrom } from "../data/routine-kind";
import { previewShare } from "../data/routine-shares";
import { toDraft, toRoutineFull } from "../data/routines";
import { RoutineExercises } from "../routines/RoutineExercises";
import { PartsToRead } from "../session/PartContents";
import { Sheet } from "../sheet";
import { Button } from "../ui";

const fullOf = (p: RoutineSharePreview, r: Routine) => toRoutineFull(r, p.routineExercises.filter((re) => re.routineId === r.id), p.routineExerciseTargets);

/** A session, or a routine that isn't strength. */
function PreviewParts({ preview }: { preview: RoutineSharePreview }) {
  const ids = [...new Set(preview.routineExercises.map((re) => re.exerciseId))];
  const local = useLiveQuery(() => db.exercises.bulkGet(ids), [ids.join()]);
  const byId = new Map([...(local ?? []).filter((e) => !!e), ...preview.exercises].map((e) => [e.id, e]));
  return <PartsToRead draft={toDraft(fullOf(preview, preview.routine))} routines={knownFrom((preview.linked ?? []).map((r) => fullOf(preview, r)))} byId={byId} />;
}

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
          preview.routine.parts ? <PreviewParts preview={preview} /> : <RoutineExercises full={fullOf(preview, preview.routine)} userId={userId} extra={preview.exercises} inSheet />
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
