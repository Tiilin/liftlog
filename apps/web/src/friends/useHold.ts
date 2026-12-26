import { useEffect, useRef, useState, type MouseEvent, type PointerEvent } from "react";

const HOLD_MS = 450;
/** Further than this (px) is a scroll, not a hold. */
const SLOP = 10;

/**
 * iOS starts selecting text after about as long as a hold takes, and by then the finger is on what the
 * hold opened, so the button's own `user-select: none` isn't enough. Nothing can be selected from the
 * press until a moment after the finger is lifted (index.css, "html.pressing").
 */
function blockSelection() {
  const root = document.documentElement;
  const stop = (e: Event) => e.preventDefault();
  let timer = 0;
  root.classList.add("pressing");
  document.addEventListener("selectstart", stop);
  const end = () => {
    clearTimeout(timer);
    timer = window.setTimeout(() => {
      document.removeEventListener("selectstart", stop);
      for (const t of ENDS) window.removeEventListener(t, end, true);
      root.classList.remove("pressing");
    }, 400);
  };
  for (const t of ENDS) window.addEventListener(t, end, true);
}
const ENDS = ["pointerup", "pointercancel", "touchend", "touchcancel"] as const;

/**
 * Lifting the finger after a hold can still count as a click, on the button or on whatever has opened
 * under the finger (a sheet's backdrop, which would close it). Swallow that one click.
 */
function swallowClick() {
  const stop = (e: globalThis.MouseEvent) => {
    // Not from a pointer: a keyboard or a screen reader.
    if (e.detail === 0) return;
    e.preventDefault();
    e.stopPropagation();
    end();
  };
  // It can come late on a busy phone, so wait for it until the next press rather than for a time.
  const end = () => {
    window.removeEventListener("click", stop, true);
    window.removeEventListener("pointerdown", end, true);
  };
  window.addEventListener("click", stop, true);
  window.addEventListener("pointerdown", end, true);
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
      blockSelection();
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
