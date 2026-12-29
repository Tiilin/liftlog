import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { TrashIcon } from "../icons";

/** Width (px) of the Delete button when it rests open. */
const OPEN = 88;
/** Dragged past this share of the row, letting go deletes at once. */
const FULL = 0.55;
/** A flick this fast (px/ms) opens or closes without going halfway. */
const FLICK = 0.3;
/** Leave the edges of the screen to the browser's own back and forward swipes. */
const EDGE = 24;

/**
 * Swipe a row to the left for Delete, like in iOS lists (issue #237). A long swipe deletes at once.
 * Touch only: the same action must also be in a menu.
 */
export function SwipeToDelete({ label, onDelete, disabled = false, children }: { label: string; onDelete: () => void; disabled?: boolean; children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  const row = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  /** Mounted while there is something to see, so a closed row has no hidden button. */
  const [shown, setShown] = useState(false);
  const remove = useRef(onDelete);
  const off = useRef(disabled);
  useLayoutEffect(() => {
    remove.current = onDelete;
    off.current = disabled;
  });
  const control = useRef<{ close: () => void; remove: () => void } | null>(null);

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    let start: { x: number; y: number; t: number; from: number } | null = null;
    let dragging = false;
    let gone = false;
    let offset = 0;
    let hide = 0;

    const place = (x: number, animate: boolean) => {
      offset = x;
      const transition = animate ? "0.22s cubic-bezier(0.2, 0.9, 0.3, 1)" : "none";
      if (row.current) {
        row.current.style.transition = animate ? `transform ${transition}` : "none";
        row.current.style.transform = x ? `translateX(${-x}px)` : "";
      }
      if (button.current) {
        button.current.style.transition = animate ? `width ${transition}` : "none";
        button.current.style.width = `${Math.max(0, x - 6)}px`;
        button.current.toggleAttribute("data-full", x > el.offsetWidth * FULL);
      }
    };
    const rest = (toOpen: boolean) => {
      place(toOpen ? OPEN : 0, true);
      setOpen(toOpen);
      window.clearTimeout(hide);
      if (!toOpen) hide = window.setTimeout(() => setShown(false), 230);
    };
    const away = () => {
      if (gone) return;
      gone = true;
      // Saves a number that is still being typed, here or in another row.
      (document.activeElement as HTMLElement | null)?.blur?.();
      place(el.offsetWidth, true);
      window.setTimeout(() => remove.current(), 200);
    };
    control.current = { close: () => rest(false), remove: away };

    const onStart = (e: TouchEvent) => {
      start = null;
      if (gone || off.current || e.touches.length !== 1) return;
      const { clientX: x, clientY: y } = e.touches[0]!;
      if (x < EDGE || x > window.innerWidth - EDGE) return;
      const target = e.target as HTMLElement;
      // In a number being edited a sideways drag moves the cursor. On the button it is a tap.
      if (target === document.activeElement && target.matches("input, textarea")) return;
      if (button.current?.contains(target)) return;
      start = { x, y, t: e.timeStamp, from: offset };
      dragging = false;
    };
    const onMove = (e: TouchEvent) => {
      if (!start) return;
      const t = e.touches[0]!;
      const mx = t.clientX - start.x;
      const my = t.clientY - start.y;
      if (!dragging) {
        if (Math.abs(mx) < 8 && Math.abs(my) < 8) return;
        // Scrolling the page, or to the right on a closed row.
        if (Math.abs(my) >= Math.abs(mx) || (mx > 0 && !start.from)) {
          start = null;
          return;
        }
        dragging = true;
        window.clearTimeout(hide);
        setShown(true);
      }
      e.preventDefault();
      place(Math.min(el.offsetWidth, Math.max(0, start.from - mx)), false);
    };
    const onEnd = (e: TouchEvent) => {
      if (!start) return;
      const from = start.from;
      const velocity = (offset - from) / Math.max(1, e.timeStamp - start.t);
      start = null;
      if (!dragging) return;
      dragging = false;
      if (e.type === "touchcancel") return rest(from > 0);
      if (offset > el.offsetWidth * FULL) return away();
      rest(velocity > FLICK || (velocity > -FLICK && offset > OPEN / 2));
    };
    el.addEventListener("touchstart", onStart, { passive: true });
    el.addEventListener("touchmove", onMove, { passive: false });
    el.addEventListener("touchend", onEnd);
    el.addEventListener("touchcancel", onEnd);
    return () => {
      window.clearTimeout(hide);
      el.removeEventListener("touchstart", onStart);
      el.removeEventListener("touchmove", onMove);
      el.removeEventListener("touchend", onEnd);
      el.removeEventListener("touchcancel", onEnd);
    };
  }, []);

  // A touch anywhere else closes it, so only one row is open at a time.
  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (!box.current?.contains(e.target as Node)) control.current?.close();
    };
    document.addEventListener("pointerdown", onDown);
    return () => document.removeEventListener("pointerdown", onDown);
  }, [open]);

  return (
    <div
      ref={box}
      className={`relative touch-pan-y touch-pinch-zoom ${shown ? "overflow-clip rounded-lg" : ""}`}
      onClick={(e) => open && !button.current?.contains(e.target as Node) && control.current?.close()}
    >
      {/* While open, a tap on the row only closes it. */}
      <div ref={row} className={open ? "pointer-events-none" : undefined}>{children}</div>
      {shown && (
        <button ref={button} aria-label={label} onClick={() => control.current?.remove()} className="swipe-delete absolute inset-y-0 right-0 flex items-center justify-center gap-1.5 overflow-hidden rounded-lg bg-danger text-sm font-semibold text-white" style={{ width: 0 }}>
          <TrashIcon />
        </button>
      )}
    </div>
  );
}
