import { useState, type ReactNode } from "react";
import { GripIcon } from "../icons";
import { ExerciseThumb, type Pictured } from "../library/ExerciseImage";
import { Sheet } from "../sheet";
import { Button } from "../ui";

const ROW = 60;

export interface ReorderItem {
  key: string;
  name: string;
  exercise: Pictured | undefined;
  inSuperset: boolean;
  /** Instead of the exercise's picture. */
  icon?: ReactNode;
}

/** Drag exercises into a new order by the handle; arrow keys move the focused one. */
export function ReorderSheet({ items, onMove, onClose, title = "Reorder exercises" }: { title?: string; items: ReorderItem[]; onMove: (from: number, to: number) => void; onClose: () => void }) {
  /** The list keeps its order until the finger lifts (a moved element would lose the pointer); rows only shift out of the way. */
  const [drag, setDrag] = useState<{ from: number; startY: number; dy: number } | null>(null);
  const to = drag && Math.min(items.length - 1, Math.max(0, drag.from + Math.round(drag.dy / ROW)));
  const shift = (i: number) => {
    if (!drag || to === null) return 0;
    if (i === drag.from) return drag.dy;
    if (i > drag.from && i <= to) return -ROW;
    return i < drag.from && i >= to ? ROW : 0;
  };

  return (
    <Sheet label={title} title={title} onClose={onClose}>
      <ul data-no-swipe className="overflow-hidden rounded-2xl bg-surface-2">
        {items.map((it, i) => {
          const dragging = drag?.from === i;
          return (
            <li
              key={it.key}
              style={{ height: ROW, transform: `translateY(${shift(i)}px)` }}
              className={`flex select-none items-center gap-3 pl-3 ${it.inSuperset ? "border-l-4 border-violet-500" : ""} ${dragging ? "relative z-10 rounded-xl bg-border shadow-lg" : drag ? "transition-transform" : ""}`}
            >
              {it.icon ?? <ExerciseThumb exercise={it.exercise} name={it.name} className="h-10 w-10" />}
              <span className="min-w-0 flex-1 truncate font-medium">{it.name}</span>
              <button
                type="button"
                aria-label={`Move ${it.name}, ${i + 1} of ${items.length}`}
                className="flex h-full w-14 shrink-0 touch-none items-center justify-center text-muted"
                onKeyDown={(e) => {
                  const next = e.key === "ArrowUp" ? i - 1 : e.key === "ArrowDown" ? i + 1 : i;
                  if (next === i || next < 0 || next >= items.length) return;
                  e.preventDefault();
                  onMove(i, next);
                }}
                onPointerDown={(e) => {
                  e.currentTarget.setPointerCapture(e.pointerId);
                  setDrag({ from: i, startY: e.clientY, dy: 0 });
                }}
                onPointerMove={(e) => {
                  const y = e.clientY;
                  if (dragging) setDrag((d) => d && { ...d, dy: y - d.startY });
                }}
                onPointerUp={() => {
                  if (dragging && to !== null && to !== i) onMove(i, to);
                  setDrag(null);
                }}
                onPointerCancel={() => setDrag(null)}
              >
                <GripIcon />
              </button>
            </li>
          );
        })}
      </ul>
      <Button className="mt-4" onClick={onClose}>Done</Button>
    </Sheet>
  );
}
