import { useCallback, useEffect, useState, type ReactNode } from "react";

/** How long a confirmation stays before it folds away; the fold itself is `.confirmed-fold` in index.css. */
const SHOWN_MS = 2_400;

interface Answered<T> {
  item: T;
  index: number;
  done: boolean;
}

/**
 * Keeps an accepted item in its place in the list, so a confirmation can take over its card. The
 * server's list no longer has the item once it is accepted. `accept` holds on to it while `action`
 * runs; if that fails (returns false or throws) the item is as before.
 */
export function useAccepted<T extends { id: string }>(items: T[]) {
  const [answered, setAnswered] = useState<Answered<T>[]>([]);

  const shown = items.slice();
  for (const a of answered) if (!shown.some((i) => i.id === a.item.id)) shown.splice(a.index, 0, a.item);
  const state = (id: string) => answered.find((a) => a.item.id === id);

  async function accept(item: T, action: () => Promise<boolean>): Promise<boolean> {
    setAnswered((all) => [...all, { item, index: shown.indexOf(item), done: false }].sort((a, b) => a.index - b.index));
    let ok = false;
    try {
      ok = await action();
      return ok;
    } finally {
      setAnswered((all) => (ok ? all.map((a) => (a.item.id === item.id ? { ...a, done: true } : a)) : all.filter((a) => a.item.id !== item.id)));
    }
  }
  const remove = useCallback((id: string) => setAnswered((all) => all.filter((a) => a.item.id !== id)), []);

  return {
    shown,
    accept,
    remove,
    isBusy: (id: string) => state(id)?.done === false,
    isDone: (id: string) => state(id)?.done === true,
    /** Everything left is a confirmation, so the section folds away with it. */
    allDone: shown.length > 0 && shown.every((i) => state(i.id)?.done),
  };
}

/** Takes over an accepted card: a green check draws itself, then the card folds away and `onGone` runs. */
export function Confirmed({ id, title, detail, onGone, alone = false }: { id: string; title: ReactNode; detail: string; onGone: (id: string) => void; /** Not in a list with gaps. */ alone?: boolean }) {
  useEffect(() => {
    const t = setTimeout(() => onGone(id), SHOWN_MS);
    return () => clearTimeout(t);
  }, [id, onGone]);
  return (
    <div className={`confirmed-fold ${alone ? "confirmed-alone" : ""}`}>
      <div className={`min-h-0 overflow-hidden ${alone ? "pt-3" : ""}`}>
        <div role="status" className="confirmed-card flex items-center gap-3 rounded-2xl p-4">
          <span className="reward-pop flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-good text-bg">
            <svg viewBox="0 0 24 24" width={24} height={24} fill="none" stroke="currentColor" strokeWidth={3} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path className="confirmed-check" pathLength={1} d="m5 12.5 4.5 4.5L19 7.5" />
            </svg>
          </span>
          <div className="min-w-0 flex-1">
            <p className="truncate font-semibold">{title}</p>
            <p className="truncate text-sm text-muted">{detail}</p>
          </div>
        </div>
      </div>
    </div>
  );
}

let added: { workoutId: string; from: string } | null = null;

/** Call before opening a workout that was just added from a friend; its page then confirms it once. */
export function confirmAdded(workoutId: string, from: string) {
  added = { workoutId, from };
}

export function AddedWorkout({ workoutId }: { workoutId: string }) {
  const [note, setNote] = useState(added?.workoutId === workoutId ? added : null);
  const gone = useCallback(() => {
    added = null;
    setNote(null);
  }, []);
  return note && <Confirmed alone id={workoutId} title="Added to your history" detail={`Your workout with ${note.from}`} onGone={gone} />;
}
