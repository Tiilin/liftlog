import { formatElapsed } from "@liftlog/shared";
import { useLiveQuery } from "dexie-react-hooks";
import { useEffect, useRef, useState } from "react";
import { db } from "../data/db";
import { adjustTimer, clearTimer, getTimer, remainingMs, shouldWarn } from "../data/rest";
import { useRestWarning } from "../data/settings";
import { GrowingRing } from "../tree/Rings";
import { playChime, playWarning } from "./sound";

/** The timer (by `startedAt`) that already played its warning; module-level so a remount doesn't repeat it. */
let warnedFor: number | null = null;

/** Floating rest countdown above the tab bar. Rendered only during a workout. */
export function RestTimerBar() {
  const timer = useLiveQuery(() => getTimer(db), [], null);
  const exercise = useLiveQuery(() => (timer ? db.exercises.get(timer.exerciseId) : undefined), [timer?.exerciseId]);
  const [now, setNow] = useState(() => Date.now());
  const chimedFor = useRef<number | null>(null);
  const warning = useRestWarning();

  useEffect(() => {
    if (!timer) return;
    const tick = () => setNow(Date.now());
    tick();
    const id = setInterval(tick, 250);
    // Catch up immediately when returning to the app.
    document.addEventListener("visibilitychange", tick);
    return () => {
      clearInterval(id);
      document.removeEventListener("visibilitychange", tick);
    };
  }, [timer]);

  const left = timer ? remainingMs(timer, now) : 0;
  const done = !!timer && left === 0;

  useEffect(() => {
    if (!timer || !warning || !shouldWarn(timer, now, warnedFor)) return;
    warnedFor = timer.startedAt;
    playWarning();
  }, [timer, now, warning]);

  useEffect(() => {
    if (!timer || !done || chimedFor.current === timer.endsAt) return;
    chimedFor.current = timer.endsAt;
    // Only chime if we noticed the end promptly (not hours later on reopening).
    if (Date.now() - timer.endsAt < 10_000) playChime();
    const hide = setTimeout(() => void clearTimer(db), 4000);
    return () => clearTimeout(hide);
  }, [timer, done]);

  if (!timer) return null;
  const total = timer.endsAt - timer.startedAt;
  const progress = total > 0 ? 1 - left / total : 1;

  return (
    <div
      role="timer"
      aria-label="Rest timer"
      className="fixed inset-x-0 z-20 px-3"
      style={{ bottom: "calc(var(--tab-bar-bottom) + 4.5rem)" }}
    >
      <div className={`mx-auto max-w-md overflow-hidden rounded-2xl shadow-lg shadow-black/40 ${done ? "bg-emerald-600 text-white" : "bg-surface-2"}`}>
        <div className="flex items-center gap-2 px-3 py-2">
          {!done && <GrowingRing part={progress} className="h-11 w-11 shrink-0" />}
          <div className="min-w-0 flex-1">
            <p className="truncate text-xs opacity-70">{done ? "Rest over" : `Rest · ${exercise?.name ?? ""}`}</p>
            <p className="text-2xl font-bold tabular-nums" aria-live={done ? "assertive" : "off"}>
              {done ? "Go!" : formatElapsed(left + 999)}
            </p>
          </div>
          {!done && (
            <>
              <button onClick={() => adjustTimer(db, -15)} className="rounded-lg bg-surface px-3 py-2 text-sm font-semibold" aria-label="Subtract 15 seconds">−15</button>
              <button onClick={() => adjustTimer(db, 15)} className="rounded-lg bg-surface px-3 py-2 text-sm font-semibold" aria-label="Add 15 seconds">+15</button>
            </>
          )}
          <button onClick={() => clearTimer(db)} className="rounded-lg bg-accent px-3 py-2 text-sm font-semibold text-white">
            {done ? "Close" : "Skip"}
          </button>
        </div>
      </div>
    </div>
  );
}
