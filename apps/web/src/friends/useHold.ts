import { useEffect, useRef, useState, type MouseEvent, type PointerEvent } from "react";

const HOLD_MS = 450;
/** Further than this (px) is a scroll, not a hold. */
const SLOP = 10;

/**
 * Lifting the finger after a hold can still count as a click, on the button or on whatever has opened
 * under the finger (a sheet's backdrop, which would close it). Swallow that one click.
 */
function swallowClick() {
  const stop = (e: Event) => {
    e.preventDefault();
    e.stopPropagation();
  };
  const end = () => setTimeout(() => window.removeEventListener("click", stop, true), 50);
  window.addEventListener("click", stop, true);
  window.addEventListener("pointerup", end, { once: true, capture: true });
  window.addEventListener("pointercancel", end, { once: true, capture: true });
}

/** Press and hold (or right-click) on a button, next to its normal tap. The tap doesn't fire after a hold. */
export function useHold(onHold: (() => void) | undefined) {
  const [holding, setHolding] = useState(false);
  const press = useRef<{ x: number; y: number; timer: number } | null>(null);
  const held = useRef(false);

  function stop() {
    if (press.current) clearTimeout(press.current.timer);
    press.current = null;
    setHolding(false);
  }
  useEffect(() => () => clearTimeout(press.current?.timer), []);
  if (!onHold) return {};

  const fire = () => {
    const pressed = press.current !== null;
    stop();
    if (held.current) return;
    held.current = pressed;
    if (pressed) swallowClick();
    onHold();
  };
  return {
    "data-holding": holding || undefined,
    onPointerDown: (e: PointerEvent) => {
      held.current = false;
      if (e.button !== 0) return;
      press.current = { x: e.clientX, y: e.clientY, timer: window.setTimeout(fire, HOLD_MS) };
      setHolding(true);
    },
    onPointerMove: (e: PointerEvent) => {
      if (press.current && Math.hypot(e.clientX - press.current.x, e.clientY - press.current.y) > SLOP) stop();
    },
    onPointerUp: stop,
    onPointerLeave: stop,
    onPointerCancel: stop,
    // Android sends this for a long press too, just after our own timer.
    onContextMenu: (e: MouseEvent) => {
      e.preventDefault();
      fire();
    },
  };
}
