import { isoWeek } from "@liftlog/shared";
import { useLiveQuery } from "dexie-react-hooks";
import { useEffect, useLayoutEffect, useMemo, useRef } from "react";
import { ownPost } from "../activity/post";
import { KindMark } from "../activity/PostCard";
import { db } from "../data/db";
import type { WorkoutFacts } from "../data/profile-stats";
import { routineNameFor } from "../data/routine-shares";
import { ChevronLeft, ChevronRight, TrophyIcon } from "../icons";
import { formatWeekly } from "../profile/WeeklyChart";
import { VariantBadge } from "../routines/VariantBadge";
import { datesOf, type JourneyWeek } from "./journey";

/** How fast (px/ms) a flick has to be to open or close the week, whatever the distance. */
const FLICK = 0.45;
/** How far a finger may slip and still be a tap. */
const SLIP = 6;
const plural = (n: number, one: string) => `${n} ${n === 1 ? one : `${one}s`}`;

/**
 * The week in focus, at the bottom of the rings. One panel in two sizes: low, with its workouts side
 * by side, or pulled up to a list of the whole week. It lies where the finger puts it, and settles in
 * the nearest size when let go. Not a `Sheet`: it is part of the page and never goes away.
 */
export function WeekDrawer({ week, current, today, facts, open, onOpen, onWorkout, onBefore, onAfter }: { week: JourneyWeek; /** The week that is still going on. */ current: boolean; today: string; facts: WorkoutFacts[]; /** Pulled up. */ open: boolean; onOpen: (open: boolean) => void; onWorkout: (f: WorkoutFacts) => void; onBefore?: () => void; onAfter?: () => void }) {
  const root = useRef<HTMLDivElement>(null);
  const panel = useRef<HTMLElement>(null);
  const list = useRef<HTMLOListElement>(null);
  const names = useLiveQuery(async () => new Map(await Promise.all([...new Set(facts.flatMap((f) => f.workout.routineId ?? []))].map(async (id) => [id, await routineNameFor(db, id)] as const))), [facts]);
  const days = useMemo(() => names && week.days.map((d) => d.map((f) => ({ f, post: ownPost(f, facts, names.get(f.workout.routineId ?? ""), null) }))), [names, week, facts]);
  const settle = useRef(onOpen);
  useLayoutEffect(() => { settle.current = onOpen; });

  /** `--up` is how far up the panel is, 0 to 1; index.css does the rest. */
  useLayoutEffect(() => { root.current!.style.setProperty("--up", open ? "1" : "0"); if (!open) list.current!.scrollTop = 0; }, [open]);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") settle.current(false); };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open]);

  // Native listeners: touchmove must be non-passive to keep the list from scrolling while the panel is pulled.
  useEffect(() => {
    const [el, whole] = [panel.current!, root.current!];
    let from: { x: number; y: number; up: number } | null = null;
    let pulling = false;
    let moved = false;
    let up = 0;
    let last = { y: 0, t: 0, speed: 0 };
    /** Pixels between the two sizes. */
    const way = () => el.offsetHeight - parseFloat(getComputedStyle(whole).getPropertyValue("--low-px") || "0");
    const start = (x: number, y: number, t: number) => {
      // Caught on its way: it goes on from where it is.
      const top = el.getBoundingClientRect().top - (whole.getBoundingClientRect().bottom - el.offsetHeight);
      from = { x, y, up: Math.min(1, Math.max(0, 1 - top / way())) };
      up = from.up;
      pulling = moved = false;
      last = { y, t, speed: 0 };
    };
    const move = (e: Event, x: number, y: number, t: number) => {
      if (!from) return;
      if (!pulling) {
        const [dx, dy] = [x - from.x, y - from.y];
        if (Math.hypot(dx, dy) < SLIP) return;
        const inList = list.current!.contains(e.target as Node) && from.up > 0.98;
        // Sideways is for the workouts. In the open list only a pull down from its top moves the panel.
        if (Math.abs(dx) > Math.abs(dy) || (inList && (dy < 0 || list.current!.scrollTop > 0))) { from = null; return; }
        pulling = moved = true;
        // Without the slip, so it doesn't jump.
        from.y += Math.sign(dy) * SLIP;
        whole.dataset.pulled = "";
      }
      if (e.cancelable) e.preventDefault();
      if (t > last.t) last = { y, t, speed: 0.6 * ((last.y - y) / (t - last.t)) + 0.4 * last.speed };
      up = Math.min(1, Math.max(0, from.up + (from.y - y) / way()));
      whole.style.setProperty("--up", String(up));
    };
    const end = (t: number) => {
      const pulled = pulling;
      from = null;
      pulling = false;
      delete whole.dataset.pulled;
      if (!pulled) return;
      // A finger that rested before it was lifted isn't a flick.
      const speed = t - last.t > 80 ? 0 : last.speed;
      const opens = Math.abs(speed) > FLICK ? speed > 0 : up > 0.5;
      whole.style.setProperty("--up", opens ? "1" : "0");
      settle.current(opens);
    };
    const onStart = (e: TouchEvent) => { if (e.touches.length === 1) start(e.touches[0]!.clientX, e.touches[0]!.clientY, e.timeStamp); else end(e.timeStamp); };
    const onMove = (e: TouchEvent) => move(e, e.touches[0]!.clientX, e.touches[0]!.clientY, e.timeStamp);
    const onEnd = (e: TouchEvent) => end(e.timeStamp);
    const onMouse = (e: MouseEvent) => {
      if (e.button) return;
      start(e.clientX, e.clientY, e.timeStamp);
      const drag = (m: MouseEvent) => move(m, m.clientX, m.clientY, m.timeStamp);
      addEventListener("mousemove", drag);
      addEventListener("mouseup", (m) => { removeEventListener("mousemove", drag); end(m.timeStamp); }, { once: true });
    };
    // The end of a pull isn't a tap on what is under it.
    const onClick = (e: MouseEvent) => { if (moved) { e.stopPropagation(); e.preventDefault(); moved = false; } };
    el.addEventListener("touchstart", onStart, { passive: true });
    el.addEventListener("touchmove", onMove, { passive: false });
    el.addEventListener("touchend", onEnd);
    el.addEventListener("touchcancel", onEnd);
    el.addEventListener("mousedown", onMouse);
    el.addEventListener("click", onClick, true);
    return () => {
      el.removeEventListener("touchstart", onStart);
      el.removeEventListener("touchmove", onMove);
      el.removeEventListener("touchend", onEnd);
      el.removeEventListener("touchcancel", onEnd);
      el.removeEventListener("mousedown", onMouse);
      el.removeEventListener("click", onClick, true);
    };
  }, []);

  const { ring } = week;
  const done = days?.flat() ?? [];
  const step = "flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-surface-2 text-accent disabled:opacity-30";
  return (
    <div ref={root} className="week-drawer pointer-events-none absolute inset-0 overflow-hidden">
      <div aria-hidden="true" onClick={() => onOpen(false)} className={`week-shade absolute inset-0 bg-black ${open ? "pointer-events-auto" : ""}`} />
      <section ref={panel} aria-label="Week" className="week-panel pointer-events-auto absolute inset-x-0 bottom-0 mx-auto flex max-w-md flex-col rounded-t-3xl bg-surface px-4">
        <div aria-hidden="true" className="flex h-5 shrink-0 items-center justify-center"><span className="h-1.5 w-10 rounded-full bg-muted/60" /></div>
        <button onClick={() => onOpen(!open)} aria-expanded={open} className="sr-only">Show the whole week</button>
        <div className="flex shrink-0 items-center gap-2">
          <h2 className="min-w-0 flex-1 truncate text-lg font-bold tabular-nums">Week {isoWeek(ring.start)}<span className="ml-2 text-sm font-normal text-muted">{datesOf(week)}</span></h2>
          <button onClick={onBefore} disabled={!onBefore} aria-label="Week before" className={step}><ChevronLeft /></button>
          <button onClick={onAfter} disabled={!onAfter} aria-label="Week after" className={step}><span className="scale-150"><ChevronRight /></span></button>
        </div>
        <p className="shrink-0 truncate text-sm tabular-nums text-muted">
          {ring.workouts ? [plural(ring.workouts, "workout"), formatWeekly("duration", ring.minutes), ring.volumeKg ? formatWeekly("volume", ring.volumeKg) : null, ring.records ? plural(ring.records, "record") : null].filter(Boolean).join(" · ") : current ? "Your next workout starts this ring." : "A week of rest. Trees need those too."}
        </p>
        <div className="relative mt-3 min-h-0 flex-1">
          <ul key={ring.start.getTime()} inert={open} aria-label="Workouts" className="week-low absolute -inset-x-4 top-0 flex snap-x gap-2 overflow-x-auto px-4 [scrollbar-width:none]">
            {done.map(({ f, post }) => (
              <li key={f.workout.id} className={`shrink-0 snap-center ${done.length === 1 ? "w-full" : "w-60"}`}>
                <button onClick={() => onWorkout(f)} className="flex h-[5.25rem] w-full items-center gap-3 rounded-2xl bg-surface-2 px-3 text-left active:bg-border">
                  <KindMark kind={post.kind} />
                  <span className="min-w-0 flex-1">
                    <span className="block text-xs text-muted">{new Date(f.workout.startedAt).toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "short" })}</span>
                    <span className="flex items-center gap-1.5"><span className="truncate font-semibold">{post.title}</span>{post.variant && <VariantBadge variant={post.variant} className="shrink-0" />}</span>
                    <span className="block truncate text-xs tabular-nums text-muted">{post.stats.slice(0, 2).map(([, v]) => v).join(" · ")}</span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
          <ol ref={list} inert={!open} aria-label="Days" className="week-high absolute inset-0 divide-y divide-border overflow-y-auto overscroll-contain border-t border-border">
            {days && week.dates.map((date, d) => {
              const key = date.toLocaleDateString("sv-SE");
              return (
                <li key={d} className={`flex gap-2 ${days[d]!.length ? "py-2" : "py-2.5"}`}>
                  <span className={`w-14 shrink-0 whitespace-nowrap text-sm tabular-nums ${days[d]!.length ? "pt-2" : ""} ${key === today ? "font-bold text-accent" : days[d]!.length ? "font-semibold" : "text-muted"}`}>{date.toLocaleDateString(undefined, { weekday: "short" })} {date.getDate()}</span>
                  {days[d]!.length ? (
                    <ul className="flex min-w-0 flex-1 flex-col gap-1">
                      {days[d]!.map(({ f, post }) => (
                        <li key={f.workout.id}>
                          <button onClick={() => onWorkout(f)} className="flex w-full items-center gap-3 rounded-xl py-1 text-left active:bg-surface-2">
                            <KindMark kind={post.kind} />
                            <span className="min-w-0 flex-1">
                              <span className="flex items-center gap-1.5"><span className="truncate font-semibold">{post.title}</span>{post.variant && <VariantBadge variant={post.variant} className="shrink-0" />}{post.records > 0 && <span className="flex shrink-0 items-center gap-0.5 text-xs font-semibold text-amber-500"><TrophyIcon strokeWidth={2.5} />{post.records}</span>}</span>
                              <span className="block truncate text-sm tabular-nums text-muted">{post.stats.slice(0, 2).map(([, v]) => v).join(" · ")}</span>
                              {post.exercises.length > 0 && <span className="block truncate text-xs text-muted">{post.exercises.map((e) => e.name).join(", ")}</span>}
                            </span>
                            <span className="shrink-0 text-muted"><ChevronRight /></span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  ) : <span className="text-sm text-muted">{key < today ? "Rest" : key === today ? "Today" : ""}</span>}
                </li>
              );
            })}
          </ol>
        </div>
      </section>
    </div>
  );
}
