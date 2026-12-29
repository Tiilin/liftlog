import { isoWeek, WOODS, type Wood } from "@liftlog/shared";
import { useLiveQuery } from "dexie-react-hooks";
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type MouseEvent, type PointerEvent } from "react";
import { ownPost } from "../activity/post";
import { KindMark } from "../activity/PostCard";
import { Stats, type Stat } from "../activity/Stats";
import { ACTIVITIES } from "../data/activities";
import { db } from "../data/db";
import { workoutFacts, type WorkoutFacts } from "../data/profile-stats";
import { routineNameFor } from "../data/routine-shares";
import { useWeeklyGoal } from "../data/settings";
import { useToday } from "../data/today";
import { treeYears, type TreeYear } from "../data/tree-rings";
import { ChevronLeft, ChevronRight, DumbbellIcon, FlameIcon, TrophyIcon } from "../icons";
import { formatWeekly } from "../profile/WeeklyChart";
import { VariantBadge } from "../routines/VariantBadge";
import { navigate } from "../router";
import { Sheet } from "../sheet";
import { ActivityIcon } from "../workout/ActivityIcon";
import { cameraFor, datesOf, journeyOf, lookAt, posOfWeek, smooth, viewOf, weekAt, weekUnder, type JourneyWeek, type JourneyYear, type Look } from "./journey";
import { dayX, paint, type Knot, type Scene } from "./paint";
import { WOOD_TEXT } from "./woods";

const LETTERS = ["M", "T", "W", "T", "F", "S", "S"];
const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
const kindOf = (f: WorkoutFacts) => (f.workout.wod ? "wod" : (f.logged?.activity.icon ?? "strength"));
const plural = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString()} ${n === 1 ? one : many}`;
const woodsIn = (t: Pick<TreeYear, "rings">) => WOODS.map((wood) => ({ wood, n: t.rings.reduce((n, r) => n + (r.woods[wood] ?? 0), 0) })).filter((w) => w.n > 0).sort((a, b) => b.n - a.n);

/** Where one was when a workout was opened, to come back to the same week. */
let left: { year: number; pos: number; at: number; whole: boolean } | null = null;

/** A year of training as a way in through its tree, see journey.ts. `close` starts at this week. */
export function RingJourney({ userId, close = false }: { userId: string; close?: boolean }) {
  const today = useToday();
  const facts = useLiveQuery(() => workoutFacts(db, userId), [userId]);
  const goal = useWeeklyGoal();
  const trees = useMemo(() => facts && treeYears(facts, new Date(`${today}T12:00:00`)), [facts, today]);
  return facts && trees ? <Journey key={close ? "weeks" : "tree"} {...{ userId, facts, trees, goal, today, close }} /> : null;
}

function Journey({ userId, facts, trees, goal, today, close }: { userId: string; facts: WorkoutFacts[]; trees: TreeYear[]; goal: number; today: string; close: boolean }) {
  const box = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const sprites = useRef<HTMLDivElement>(null);
  const letters = useRef<HTMLDivElement>(null);
  const marker = useRef<HTMLSpanElement>(null);
  const [size, setSize] = useState<{ w: number; h: number } | null>(null);
  const [icons, setIcons] = useState<Map<string, HTMLImageElement> | null>(null);
  // Back from a workout: the same year and week.
  const [back] = useState(() => (left && Date.now() - left.at < 15 * 60_000 ? left : null));
  /** The year chosen, not its place in the list: history that is still being fetched adds years before it. */
  const [chosen, setChosen] = useState(back?.year);
  const shown = Math.max(0, trees.some((t) => t.year === chosen) ? trees.findIndex((t) => t.year === chosen) : trees.length - 1);
  /** The week in focus, null when the whole tree is seen. */
  const [at, setAt] = useState<number | null>(null);
  const [made, setMade] = useState(false);
  /** The week as a list, day by day. */
  const [whole, setWhole] = useState(back?.whole ?? false);
  const view = useMemo(() => size && viewOf(size.w, size.h), [size]);
  const years = useMemo(() => view && journeyOf(trees, facts, userId, view), [trees, facts, userId, view]);
  const year = years?.[shown];
  /** Looking somewhere else than the scroll says: on the way there, or while pinching. */
  const over = useRef<Look | null>(null);
  const knots = useRef<Knot[]>([]);
  const frame = useRef(0);
  const flight = useRef(0);
  const begun = useRef(false);

  useLayoutEffect(() => {
    const el = box.current!;
    const measure = () => setSize({ w: el.clientWidth, h: el.clientHeight });
    measure();
    const watch = new ResizeObserver(measure);
    watch.observe(el);
    return () => watch.disconnect();
  }, []);

  // The app's own icons as pictures the canvas can draw.
  useEffect(() => {
    let gone = false;
    const all = [...sprites.current!.querySelectorAll<HTMLElement>("[data-kind]")].map(async (el) => {
      const svg = el.querySelector("svg")!.cloneNode(true) as SVGElement;
      svg.setAttribute("xmlns", "http://www.w3.org/2000/svg");
      svg.setAttribute("width", "72");
      svg.setAttribute("height", "72");
      const img = new Image();
      img.src = `data:image/svg+xml,${encodeURIComponent(svg.outerHTML.replaceAll("currentColor", el.dataset.kind === "trophy" ? "#2b180b" : "#fdf0dc"))}`;
      await img.decode().catch(() => undefined);
      return [el.dataset.kind!, img] as const;
    });
    void Promise.all(all).then((list) => { if (!gone) setIcons(new Map(list)); });
    return () => { gone = true; };
  }, []);

  const draw = () => {
    cancelAnimationFrame(frame.current);
    frame.current = requestAnimationFrame(now);
  };
  const now = () => {
    const [c, el] = [canvas.current, scroller.current];
    if (!c || !el || !year || !view) return;
    const dpr = Math.min(3, devicePixelRatio || 1);
    if (c.width !== Math.round(view.w * dpr) || c.height !== Math.round(view.h * dpr)) { c.width = Math.round(view.w * dpr); c.height = Math.round(view.h * dpr); }
    const g = c.getContext("2d")!;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    const look = over.current ?? lookAt(year, el.scrollTop);
    const scene: Scene = { year, first: shown === 0, view, goal, today, icons: (f) => icons?.get(kindOf(f)) ?? null, trophy: icons?.get("trophy") ?? null };
    knots.current = paint(g, scene, look);
    setAt(look.close > 0.6 ? weekAt(year, look.r) : null);
    const seen = smooth((look.close - 0.8) / 0.2);
    if (letters.current) letters.current.style.opacity = String(seen);
    if (marker.current) marker.current.style.top = `${(1 - (look.r - year.heart) / (year.top - year.heart)) * 100}%`;
  };

  useEffect(() => () => { cancelAnimationFrame(frame.current); cancelAnimationFrame(flight.current); }, []);

  /** From one look to another then the scroll is put where that is. */
  const fly = (from: Look, to: Look, pos: number, ms: number) => {
    cancelAnimationFrame(flight.current);
    const start = performance.now();
    const step = () => {
      const p = calm() ? 1 : Math.min(1, (performance.now() - start) / ms);
      const e = p < 0.5 ? 4 * p ** 3 : 1 - (-2 * p + 2) ** 3 / 2;
      over.current = { r: from.r + (to.r - from.r) * e, close: from.close + (to.close - from.close) * e };
      if (p < 1) flight.current = requestAnimationFrame(step);
      else { scroller.current!.scrollTop = pos; over.current = null; }
      now();
    };
    over.current = from;
    step();
  };
  useEffect(() => {
    if (!year || !icons) return;
    const el = scroller.current!;
    if (!begun.current) {
      begun.current = true;
      left = null;
      const last = year.weeks.length - 1;
      if (back) el.scrollTop = back.pos;
      else if (close) fly({ r: year.top, close: 0 }, { r: year.top, close: 1 }, posOfWeek(year, last), 1100);
      // Pulls out from this week to the whole tree, which shows that it can be entered.
      else fly({ r: year.top, close: 0.85 }, { r: year.top, close: 0 }, 0, 1300);
    }
    draw();
  });
  /** Along the way itself, week by week. */
  const travel = (pos: number, ms: number) => {
    cancelAnimationFrame(flight.current);
    over.current = null;
    const el = scroller.current!;
    const [from, start] = [el.scrollTop, performance.now()];
    const step = () => {
      const p = calm() ? 1 : Math.min(1, (performance.now() - start) / ms);
      el.scrollTop = from + (pos - from) * smooth(p);
      if (p < 1) flight.current = requestAnimationFrame(step);
    };
    step();
  };
  const stop = () => {
    cancelAnimationFrame(flight.current);
    const look = over.current;
    if (!look || !year) return;
    // Touched on the way: go on from the nearest place on the scroll.
    over.current = null;
    scroller.current!.scrollTop = look.close < 0.5 ? 0 : posOfWeek(year, weekAt(year, look.r));
  };
  const lookNow = () => over.current ?? lookAt(year!, scroller.current!.scrollTop);
  const intoWeek = (week: number) => {
    const y = year!;
    const r = (y.weeks[week]!.inner + y.weeks[week]!.outer) / 2;
    fly({ r, close: 0 }, { r, close: 1 }, posOfWeek(y, week), 1000);
  };
  const wholeTree = () => {
    const look = lookNow();
    fly(look, { ...look, close: 0 }, 0, 900);
  };
  const toYear = (i: number) => {
    stop();
    scroller.current!.scrollTop = 0;
    setChosen(trees[i]!.year);
    if (!calm()) canvas.current!.animate([{ opacity: 0, transform: "scale(0.94)" }, { opacity: 1, transform: "none" }], { duration: 320, easing: "ease-out" });
  };

  // Two fingers go between the whole tree and the week under them.
  useEffect(() => {
    const el = scroller.current;
    if (!el || !year || !view) return;
    const y = year;
    let from: { gap: number; look: Look } | null = null;
    const gap = (e: TouchEvent) => Math.hypot(e.touches[0]!.clientX - e.touches[1]!.clientX, e.touches[0]!.clientY - e.touches[1]!.clientY);
    const onStart = (e: TouchEvent) => {
      if (e.touches.length !== 2) return;
      e.preventDefault();
      cancelAnimationFrame(flight.current);
      let look = lookNow();
      if (look.close < 0.3) {
        const top = el.getBoundingClientRect();
        const week = weekUnder(y, cameraFor(y, look, view), (e.touches[0]!.clientX + e.touches[1]!.clientX) / 2 - top.left, (e.touches[0]!.clientY + e.touches[1]!.clientY) / 2 - top.top);
        if (week !== null) look = { ...look, r: (y.weeks[week]!.inner + y.weeks[week]!.outer) / 2 };
      }
      from = { gap: gap(e), look };
    };
    const onMove = (e: TouchEvent) => {
      if (!from || e.touches.length !== 2) return;
      e.preventDefault();
      over.current = { ...from.look, close: Math.min(1, Math.max(0, from.look.close + (1.7 * Math.log(gap(e) / from.gap)) / -Math.log(y.far))) };
      draw();
    };
    const onEnd = (e: TouchEvent) => {
      if (!from || e.touches.length > 1) return;
      const [began, look] = [from.look, over.current];
      from = null;
      if (!look) return;
      const moved = look.close - began.close;
      const into = Math.abs(moved) > 0.12 ? moved > 0 : began.close > 0.5;
      const week = weekAt(y, look.r);
      const r = (y.weeks[week]!.inner + y.weeks[week]!.outer) / 2;
      fly(look, { r: into ? r : look.r, close: into ? 1 : 0 }, into ? posOfWeek(y, week) : 0, 450);
    };
    el.addEventListener("touchstart", onStart, { passive: false });
    el.addEventListener("touchmove", onMove, { passive: false });
    el.addEventListener("touchend", onEnd);
    el.addEventListener("touchcancel", onEnd);
    return () => {
      el.removeEventListener("touchstart", onStart);
      el.removeEventListener("touchmove", onMove);
      el.removeEventListener("touchend", onEnd);
      el.removeEventListener("touchcancel", onEnd);
    };
  });

  const open = (f: WorkoutFacts) => {
    left = { year: year!.tree.year, pos: scroller.current!.scrollTop, at: Date.now(), whole };
    navigate(`/workouts/${f.workout.id}`);
  };
  const tap = (e: MouseEvent<HTMLDivElement>) => {
    if (!year || !view || over.current) return;
    const place = e.currentTarget.getBoundingClientRect();
    const [x, z] = [e.clientX - place.left, e.clientY - place.top];
    const look = lookNow();
    const cam = cameraFor(year, look, view);
    const knot = look.close > 0.8 && knots.current.map((k) => ({ k, d: Math.hypot(k.x - x, k.y - z) })).sort((a, b) => a.d - b.d)[0];
    if (knot && knot.d < 25) return open(knot.k.facts);
    const week = weekUnder(year, cam, x, z);
    if (week === null) return;
    if (look.close > 0.8) travel(posOfWeek(year, week), 380);
    else intoWeek(week);
  };

  const week = year && at !== null ? year.weeks[at] : undefined;
  return (
    <main ref={box} className="fixed inset-0 z-10 overflow-hidden bg-bg">
      <div ref={sprites} hidden>
        {ACTIVITIES.map((a) => <span key={a.slug} data-kind={a.icon}><ActivityIcon activity={a} /></span>)}
        <span data-kind="strength"><DumbbellIcon /></span><span data-kind="wod"><FlameIcon /></span><span data-kind="trophy"><TrophyIcon strokeWidth={3} /></span>
      </div>
      <canvas ref={canvas} aria-hidden="true" className="absolute inset-0 h-full w-full" />
      <div ref={scroller} data-testid="journey" onScroll={() => { if (!over.current) draw(); }} onPointerDown={stop} onClick={tap} className="tree-journey absolute inset-0 overflow-y-scroll">
        {year && size && <div style={{ height: year.length + size.h }} />}
      </div>

      <header className="tree-top pointer-events-none absolute inset-x-0 top-0 px-4 pb-6">
        <div className="mx-auto flex max-w-md items-center gap-2">
          <button onClick={() => (history.length > 1 ? history.back() : navigate("/profile"))} aria-label="Back" className="tree-glassy pointer-events-auto flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-accent"><ChevronLeft /></button>
          <h1 className="min-w-0 flex-1 text-center text-xl font-bold tabular-nums">{week ? week.dates[3]!.toLocaleDateString(undefined, { month: "long", year: "numeric" }) : year ? `Your ${year.tree.year}` : "Your tree"}</h1>
          <button onClick={wholeTree} disabled={!week} aria-label="Whole tree" className={`tree-glassy pointer-events-auto flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-accent transition-opacity ${week ? "" : "opacity-0"}`}><RingsIcon /></button>
        </div>
        <div ref={letters} aria-hidden="true" className="relative mt-2 h-4 text-xs font-semibold text-muted" style={{ opacity: 0 }}>
          {size && LETTERS.map((l, d) => <span key={d} className="absolute -translate-x-1/2" style={{ left: dayX(d, size.w) - 16 }}>{l}</span>)}
        </div>
      </header>

      {year && <Months year={year} shown={!!week} marker={marker} onGo={(r) => { stop(); scroller.current!.scrollTop = posOfWeek(year, 0) + (year.weeks[0]!.inner + year.weeks[0]!.outer) / 2 - r; }} />}

      <section aria-label={week ? "Week" : "Year"} className="tree-bottom pointer-events-none absolute inset-x-0 bottom-0 px-4 pt-10">
        <div className="pointer-events-auto mx-auto flex h-44 max-w-md flex-col">
          {week && year ? <WeekPanel week={week} current={year.tree.current && at === year.weeks.length - 1} facts={facts} onOpen={open} onWhole={() => setWhole(true)} />
            : year ? <YearPanel tree={year.tree} trees={trees} onYear={toYear} onIn={() => intoWeek(year.weeks.length - 1)} onMade={() => setMade(true)} /> : null}
        </div>
      </section>

      {whole && week && year && (
        <Sheet label="The whole week" onClose={() => setWhole(false)}>
          <WholeWeek week={week} today={today} facts={facts} onOpen={open} onBefore={at! > 0 ? () => travel(posOfWeek(year, at! - 1), 380) : undefined} onAfter={at! < year.weeks.length - 1 ? () => travel(posOfWeek(year, at! + 1), 380) : undefined} />
        </Sheet>
      )}
      {made && year && (
        <Sheet label={`What ${year.tree.year} is made of`} title={`What ${year.tree.year} is made of`} onClose={() => setMade(false)}>
          <ul className="flex flex-col divide-y divide-border px-4 pb-4">
            {woodsIn(year.tree).map(({ wood, n }) => (
              <li key={wood} className="flex items-center gap-3 py-2.5">
                <Swatch wood={wood} big />
                <span className="min-w-0 flex-1"><span className="font-semibold">{WOOD_TEXT[wood].name}</span><span className="block text-sm text-muted">{WOOD_TEXT[wood].look}</span></span>
                <span className="text-right text-sm tabular-nums">{plural(n, WOOD_TEXT[wood].one, WOOD_TEXT[wood].many)}</span>
              </li>
            ))}
          </ul>
        </Sheet>
      )}
    </main>
  );
}

const useRoutineNames = (facts: WorkoutFacts[]) => useLiveQuery(async () => new Map(await Promise.all([...new Set(facts.flatMap((f) => f.workout.routineId ?? []))].map(async (id) => [id, await routineNameFor(db, id)] as const))), [facts]);
/** A finger has to go this far up to open the whole week. */
const LIFT = 22;

/** The week in focus: how much, and its workouts to open. Swipe it up, or tap the handle, for the whole week. */
function WeekPanel({ week, current, facts, onOpen, onWhole }: { week: JourneyWeek; current: boolean; facts: WorkoutFacts[]; onOpen: (f: WorkoutFacts) => void; onWhole: () => void }) {
  const done = week.days.flat();
  const names = useRoutineNames(facts);
  const { ring } = week;
  const from = useRef<{ x: number; y: number } | null>(null);
  const lifted = useRef(false);
  const move = (e: PointerEvent) => {
    if (!from.current || !e.buttons) return;
    const up = from.current.y - e.clientY;
    if (up < LIFT || up < Math.abs(e.clientX - from.current.x)) return;
    from.current = null;
    lifted.current = true;
    onWhole();
  };
  return (
    <div
      className="tree-week"
      onPointerDown={(e) => { from.current = { x: e.clientX, y: e.clientY }; lifted.current = false; }}
      onPointerMove={move}
      // The end of a swipe isn't a tap on the workout under it.
      onClickCapture={(e) => { if (lifted.current) e.stopPropagation(); }}
    >
      <button onClick={onWhole} aria-label="Show the whole week" className="touch-none mx-auto -mt-5 flex h-7 w-24 items-center justify-center"><span className="h-1.5 w-10 rounded-full bg-muted/60" /></button>
      <h2 className="text-lg font-bold tabular-nums">Week {isoWeek(ring.start)}<span className="ml-2 text-sm font-normal text-muted">{datesOf(week)}</span></h2>
      <p className="truncate text-sm text-muted">
        {done.length ? [plural(ring.workouts, "workout"), formatWeekly("duration", ring.minutes), ring.volumeKg ? formatWeekly("volume", ring.volumeKg) : null, ring.records ? plural(ring.records, "record") : null].filter(Boolean).join(" · ") : current ? "Your next workout starts this ring." : "A week of rest. Trees need those too."}
      </p>
      <ul key={ring.start.getTime()} data-no-swipe className="-mx-4 mt-2 flex snap-x gap-2 overflow-x-auto px-4 pb-2 [scrollbar-width:none]">
        {names && done.map((f) => {
          const post = ownPost(f, facts, names.get(f.workout.routineId ?? ""), null);
          return (
            <li key={f.workout.id} className={`shrink-0 snap-center ${done.length === 1 ? "w-full" : "w-60"}`}>
              <button onClick={() => onOpen(f)} className="flex h-[5.25rem] w-full items-center gap-3 rounded-2xl bg-surface px-3 text-left active:bg-surface-2">
                <KindMark kind={post.kind} />
                <span className="min-w-0 flex-1">
                  <span className="block text-xs text-muted">{new Date(f.workout.startedAt).toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "short" })}</span>
                  <span className="flex items-center gap-1.5"><span className="truncate font-semibold">{post.title}</span>{post.variant && <VariantBadge variant={post.variant} className="shrink-0" />}</span>
                  <span className="block truncate text-xs tabular-nums text-muted">{post.stats.slice(0, 2).map(([, v]) => v).join(" · ")}</span>
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/** The week as a list, to see all of it at a glance. */
function WholeWeek({ week, today, facts, onOpen, onBefore, onAfter }: { week: JourneyWeek; today: string; facts: WorkoutFacts[]; onOpen: (f: WorkoutFacts) => void; onBefore?: () => void; onAfter?: () => void }) {
  const names = useRoutineNames(facts);
  const { ring } = week;
  const step = "flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-surface-2 text-accent disabled:opacity-30";
  return (
    <div className="flex h-[74dvh] min-h-0 flex-col">
      <div className="flex shrink-0 items-center justify-between gap-2">
        <button onClick={onBefore} disabled={!onBefore} aria-label="Week before" className={step}><ChevronLeft /></button>
        <div className="text-center">
          <h2 className="text-xl font-bold tabular-nums">Week {isoWeek(ring.start)}</h2>
          <p className="text-sm text-muted">{datesOf(week)}</p>
        </div>
        <button onClick={onAfter} disabled={!onAfter} aria-label="Week after" className={step}><span className="scale-150"><ChevronRight /></span></button>
      </div>
      <Stats className="mt-3 shrink-0" stats={[["Workouts", String(ring.workouts)], ["Time", formatWeekly("duration", ring.minutes)], ...(ring.volumeKg ? [["Volume", formatWeekly("volume", ring.volumeKg)] satisfies Stat] : []), ...(ring.records ? [["Records", String(ring.records)] satisfies Stat] : [])]} />
      <ol className="mt-3 min-h-0 flex-1 divide-y divide-border overflow-y-auto overscroll-contain border-t border-border">
        {names && week.dates.map((date, d) => {
          const key = date.toLocaleDateString("sv-SE");
          const done = week.days[d]!;
          return (
            <li key={key} className={`flex gap-2 ${done.length ? "py-2" : "py-2.5"}`}>
              <span className={`w-14 shrink-0 whitespace-nowrap text-sm tabular-nums ${done.length ? "pt-2" : ""} ${key === today ? "font-bold text-accent" : done.length ? "font-semibold" : "text-muted"}`}>
                {date.toLocaleDateString(undefined, { weekday: "short" })} {date.getDate()}
              </span>
              {done.length ? (
                <ul className="flex min-w-0 flex-1 flex-col gap-1">
                  {done.map((f) => {
                    const post = ownPost(f, facts, names.get(f.workout.routineId ?? ""), null);
                    return (
                      <li key={f.workout.id}>
                        <button onClick={() => onOpen(f)} className="flex w-full items-center gap-3 rounded-xl py-1 text-left active:bg-surface-2">
                          <KindMark kind={post.kind} />
                          <span className="min-w-0 flex-1">
                            <span className="flex items-center gap-1.5"><span className="truncate font-semibold">{post.title}</span>{post.variant && <VariantBadge variant={post.variant} className="shrink-0" />}{post.records > 0 && <span className="flex shrink-0 items-center gap-0.5 text-xs font-semibold text-amber-500"><TrophyIcon strokeWidth={2.5} />{post.records}</span>}</span>
                            <span className="block truncate text-sm tabular-nums text-muted">{post.stats.slice(0, 2).map(([, v]) => v).join(" · ")}</span>
                            {post.exercises.length > 0 && <span className="block truncate text-xs text-muted">{post.exercises.map((e) => e.name).join(", ")}</span>}
                          </span>
                          <span className="shrink-0 text-muted"><ChevronRight /></span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              ) : <span className="text-sm text-muted">{key < today ? "Rest" : key === today ? "Today" : ""}</span>}
            </li>
          );
        })}
      </ol>
    </div>
  );
}

function YearPanel({ tree, trees, onYear, onIn, onMade }: { tree: TreeYear; trees: TreeYear[]; onYear: (i: number) => void; onIn: () => void; onMade: () => void }) {
  // The most common kinds, as many as there is room for.
  const top = woodsIn(tree).slice(0, 3).map(({ wood, n }) => ({ wood, text: `${n} ${n === 1 ? WOOD_TEXT[wood].one : WOOD_TEXT[wood].many}` })).filter((_, i, all) => all.slice(0, i + 1).reduce((n, t) => n + t.text.length, 0) < 38);
  const sum = (key: "workouts" | "minutes" | "records") => tree.rings.reduce((n, r) => n + r[key], 0);
  return (
    <>
      <p className="text-center text-sm tabular-nums"><b>{plural(sum("workouts"), "workout")}</b><span className="text-muted"> · {Math.round(sum("minutes") / 60).toLocaleString()} h{sum("records") ? ` · ${plural(sum("records"), "record")}` : ""}</span></p>
      <button onClick={onMade} className="mx-auto mt-2 flex max-w-full items-center gap-3 rounded-full bg-surface px-4 py-2 text-xs">
        {top.map(({ wood, text }) => <span key={wood} className="flex shrink-0 items-center gap-1.5 tabular-nums"><Swatch wood={wood} />{text}</span>)}
        <ChevronRight />
      </button>
      {trees.length > 1 && (
        <div role="radiogroup" aria-label="Year" className="mt-3 flex justify-center gap-2">
          {trees.map((t, i) => <button key={t.year} role="radio" aria-checked={t === tree} onClick={() => onYear(i)} className={`rounded-full px-4 py-1.5 text-sm font-semibold tabular-nums ${t === tree ? "bg-accent text-white" : "bg-surface"}`}>{t.year}</button>)}
        </div>
      )}
      <button onClick={onIn} className="mx-auto mt-1 px-4 py-2 text-sm font-semibold text-accent">Scroll in, or touch a ring</button>
    </>
  );
}

/** The months of the year along the edge, to slide through it quickly. */
function Months({ year, shown, marker, onGo }: { year: JourneyYear; shown: boolean; marker: React.RefObject<HTMLSpanElement | null>; onGo: (r: number) => void }) {
  const place = (r: number) => 1 - (r - year.heart) / (year.top - year.heart);
  const months = new Map<number, { r: number; name: string }>();
  for (const w of year.weeks) if (!months.has(w.dates[3]!.getMonth())) months.set(w.dates[3]!.getMonth(), { r: w.inner, name: w.dates[3]!.toLocaleDateString(undefined, { month: "narrow" }) });
  // Too close to the one before, as in a year that has just begun.
  const letters = [...months.values()].filter((m, i, all) => !i || place(all[i - 1]!.r) - place(m.r) > 0.045);
  const go = (e: PointerEvent<HTMLDivElement>) => {
    if (e.type === "pointermove" && !e.buttons) return;
    const box = e.currentTarget.getBoundingClientRect();
    onGo(year.top - Math.min(1, Math.max(0, (e.clientY - box.top - 14) / (box.height - 28))) * (year.top - (year.weeks[0]!.inner + year.weeks[0]!.outer) / 2));
  };
  return (
    <div data-no-swipe aria-hidden="true" onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); go(e); }} onPointerMove={go} className={`tree-months absolute right-0 w-9 touch-none select-none py-3.5 pl-2 pr-1 transition-opacity ${shown ? "" : "pointer-events-none opacity-0"}`}>
      <div className="tree-glassy absolute inset-y-0 left-2.5 right-1 rounded-full" />
      <div className="relative h-full">
        <span ref={marker} className="absolute inset-x-0.5 h-5 -translate-y-1/2 rounded-full bg-accent" />
        {letters.map((m) => <span key={m.r} className="absolute inset-x-0 -translate-y-1/2 text-center text-[0.6875rem] font-bold" style={{ top: `${Math.min(1, place(m.r)) * 100}%` }}>{m.name}</span>)}
      </div>
    </div>
  );
}

const Swatch = ({ wood, big = false }: { wood: Wood; big?: boolean }) => (
  <svg viewBox="0 0 10 10" aria-hidden="true" className={`shrink-0 rounded-full ${big ? "h-7 w-7" : "h-3.5 w-3.5"}`}><rect width="10" height="10" className={`wood-${wood}`} /></svg>
);
const RingsIcon = () => (
  <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><circle cx="12" cy="12" r="9.5" /><circle cx="11.5" cy="12.5" r="5.5" /><circle cx="11" cy="13" r="1.5" /></svg>
);
