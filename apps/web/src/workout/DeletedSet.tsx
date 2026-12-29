import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";

const SHOWN_MS = 5000;
const FOLD_MS = 250;

/** Takes the place of a set that was just deleted, so nothing jumps, and folds away if it isn't undone. */
export function DeletedSet({ label, onUndo, onGone }: { label: string; onUndo: () => void; onGone: () => void }) {
  const [folding, setFolding] = useState(false);
  const gone = useRef(onGone);
  const undo = useRef(onUndo);
  useLayoutEffect(() => {
    gone.current = onGone;
    undo.current = onUndo;
  });
  useEffect(() => {
    const fold = setTimeout(() => setFolding(true), SHOWN_MS);
    const end = setTimeout(() => gone.current(), SHOWN_MS + FOLD_MS);
    return () => {
      clearTimeout(fold);
      clearTimeout(end);
    };
  }, []);
  const onClick = () => {
    // Saves a number that is still being typed, and only then puts the set back.
    flushSync(() => (document.activeElement as HTMLElement | null)?.blur?.());
    undo.current();
  };
  return (
    <div className="deleted-set" data-folding={folding || undefined}>
      <div className="min-h-0 overflow-hidden">
        <div className="flex h-(--set-row-height,3rem) items-center justify-between rounded-lg bg-surface-2/50 pl-3 pr-1 text-sm">
          <span role="status" className="text-muted">{label} deleted</span>
          <button onClick={onClick} disabled={folding} aria-label={`Undo delete ${label.toLowerCase()}`} className="rounded-lg px-4 py-2 font-semibold text-accent active:bg-surface-2">
            Undo
          </button>
        </div>
      </div>
    </div>
  );
}
