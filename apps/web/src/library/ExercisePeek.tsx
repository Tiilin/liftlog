import { useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { ExerciseDetail } from "./ExerciseDetail";

/** Look at an exercise on top of a page with unsaved changes, which stays as it was. `peek` is put last on the page. */
export function useExercisePeek(userId: string): { open: (id: string) => void; peek: ReactNode } {
  const [id, setId] = useState<string | null>(null);
  const peek = id && createPortal(
    <div role="dialog" aria-modal="true" aria-label="Exercise" className="fixed inset-0 z-40 overflow-y-auto bg-bg" style={{ paddingTop: "env(safe-area-inset-top)" }}>
      <ExerciseDetail id={id} userId={userId} onBack={() => setId(null)} />
    </div>,
    document.body,
  );
  return { open: setId, peek };
}
