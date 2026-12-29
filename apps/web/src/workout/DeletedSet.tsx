import { useEffect, useRef, useState } from "react";

const SHOWN_MS = 5000;
const FOLD_MS = 250;

/** Takes the place of a set that was just deleted, so nothing jumps, and folds away if it isn't undone. */
export function DeletedSet({ label, onUndo, onGone }: { label: string; onUndo: () => void; onGone: () => void }) {
  const [folding, setFolding] = useState(false);
  const gone = useRef(onGone);
  useEffect(() => {
    gone.current = onGone;
  });
  useEffect(() => {
    const fold = setTimeout(() => setFolding(true), SHOWN_MS);
    const end = setTimeout(() => gone.current(), SHOWN_MS + FOLD_MS);
    return () => {
      clearTimeout(fold);
      clearTimeout(end);
    };
  }, []);
  return (
    <div className="deleted-set" data-folding={folding || undefined}>
      <div className="min-h-0 overflow-hidden">
        <div className="flex h-12 items-center justify-between rounded-lg bg-surface-2/50 pl-3 pr-1 text-sm">
          <span role="status" className="text-muted">{label} deleted</span>
          <button onClick={onUndo} disabled={folding} aria-label={`Undo delete ${label.toLowerCase()}`} className="rounded-lg px-4 py-2.5 font-semibold text-accent active:bg-surface-2">
            Undo
          </button>
        </div>
      </div>
    </div>
  );
}
