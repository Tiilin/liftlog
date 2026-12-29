import { useLiveQuery } from "dexie-react-hooks";
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type MouseEvent, type PointerEvent } from "react";
import { ACTIVITIES } from "../data/activities";
import { db } from "../data/db";
import { workoutFacts, type WorkoutFacts } from "../data/profile-stats";
import { useWeeklyGoal } from "../data/settings";
import { useToday } from "../data/today";
import { treeYears, type TreeYear } from "../data/tree-rings";
import { ChevronLeft, ChevronRight, DumbbellIcon, FlameIcon, TrophyIcon } from "../icons";
import { navigate } from "../router";
import { Sheet } from "../sheet";
import { ActivityIcon } from "../workout/ActivityIcon";
import { cameraFor, journeyOf, lookAt, posOfWeek, smooth, viewOf, weekAt, weekUnder, type JourneyYear, type Look } from "./journey";
import { countOf, MadeOf, Swatch, woodsIn } from "./MadeOf";
import { dayX, paint, type Knot, type Scene } from "./paint";
import { WeekDrawer, type WeekSize } from "./WeekDrawer";

const LETTERS = ["M", "T", "W", "T", "F", "S", "S"];
const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
const kindOf = (f: WorkoutFacts) => (f.workout.wod ? "wod" : (f.logged?.activity.icon ?? "strength"));
const plural = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString()} ${n === 1 ? one : many}`;

/** Where one was when a workout was opened. Kept in the history entry, so only going back comes to the same week. */
interface Place { year: number; pos: number; weekSize: WeekSize }
const placeLeft = () => (history.state as { rings?: Place } | null)?.rings ?? null;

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
  const [back] = useState(placeLeft);
  /** The year chosen, not its place in the list: history that is still being fetched adds years before it. */
  const [chosen, setChosen] = useState(back?.year);
  const shown = Math.max(0, trees.some((t) => t.year === chosen) ? trees.findIndex((t) => t.year === chosen) : trees.length - 1);
  /** The week in focus, null when the whole tree is seen. */
  const [at, setAt] = useState<number | null>(null);
  const [made, setMade] = useState(false);
  /** The week as a list, day by day. */
  const [weekSize, setWeekSize] = useState<WeekSize>(back?.weekSize ?? 0);
  const view = useMemo(() => size && viewOf(size.w, size.h), [size]);
  const years = useMemo(() => view && journeyOf(trees, facts, userId, view), [trees, facts, userId, view]);
  const year = years?.[shown];
  /** Looking somewhere else than the scroll says: on the way there, or while pinching. `leaving` is on the way out to the whole tree. */
  const over = useRef<(Look & { leaving?: boolean }) | null>(null);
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
    // On the way out the week is gone at once, so it doesn't flash by.
    const near = !over.current?.leaving;
    const scene: Scene = { year, first: shown === 0, view, goal, today, icons: (f) => icons?.get(kindOf(f)) ?? null, trophy: icons?.get("trophy") ?? null };
    knots.current = paint(g, scene, look);
    setAt(near && look.close > 0.6 ? weekAt(year, look.r) : null);
    const seen = near ? smooth((look.close - 0.8) / 0.2) : 0;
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
      over.current = { r: from.r + (to.r - from.r) * e, close: from.close + (to.close - from.close) * e, leaving: to.close === 0 };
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
  /** The button that was pressed goes away, so the rings get the focus. */
  const focus = () => scroller.current!.focus({ preventScroll: true });
  const intoWeek = (week: number) => {
    focus();
    const y = year!;
    const r = (y.weeks[week]!.inner + y.weeks[week]!.outer) / 2;
    fly({ r, close: 0 }, { r, close: 1 }, posOfWeek(y, week), 1000);
  };
  const wholeTree = () => {
    setWeekSize(0);
    focus();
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
      over.current = { r: from.look.r, close: Math.min(1, Math.max(0, from.look.close + (1.7 * Math.log(gap(e) / from.gap)) / -Math.log(y.far))) };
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
    history.replaceState({ ...history.state, rings: { year: year!.tree.year, pos: scroller.current!.scrollTop, weekSize } satisfies Place }, "");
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
    if (look.close > 0.8) toWeek(week);
    else intoWeek(week);
  };

  const week = year && at !== null ? year.weeks[at] : undefined;
  /** To a week, while it is weeks that are seen. */
  const toWeek = (i: number) => travel(posOfWeek(year!, Math.min(year!.weeks.length - 1, Math.max(0, i))), 380);
  // Down is towards the middle, like the scroll.
  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    if (!year || e.metaKey || e.ctrlKey || e.altKey) return;
    const last = year.weeks.length - 1;
    const steps: Record<string, () => void> = at === null
      ? { ArrowDown: () => intoWeek(last), Enter: () => intoWeek(last), End: () => intoWeek(0) }
      : { ArrowDown: () => toWeek(at - 1), ArrowUp: () => (at === last ? wholeTree() : toWeek(at + 1)), Home: () => toWeek(last), End: () => toWeek(0), Escape: wholeTree };
    const step = steps[e.key];
    // With the week pulled up, Escape is for its panel.
    if (!step || (e.key === "Escape" && weekSize === 1)) return;
    e.preventDefault();
    step();
  };
  return (
    <main ref={box} className="fixed inset-0 z-10 overflow-hidden bg-bg">
      <div ref={sprites} hidden>
        {ACTIVITIES.map((a) => <span key={a.slug} data-kind={a.icon}><ActivityIcon activity={a} /></span>)}
        <span data-kind="strength"><DumbbellIcon /></span><span data-kind="wod"><FlameIcon /></span><span data-kind="trophy"><TrophyIcon strokeWidth={3} /></span>
      </div>
      <canvas ref={canvas} aria-hidden="true" className="absolute inset-0 h-full w-full" />
      <div ref={scroller} data-testid="journey" tabIndex={0} role="group" aria-label={year ? `The rings of ${year.tree.year}. Arrow keys go from week to week.` : undefined} onKeyDown={onKey} onScroll={() => { if (!over.current) draw(); }} onPointerDown={stop} onClick={tap} className="tree-journey absolute inset-0 overflow-y-scroll">
        {year && size && <div style={{ height: year.length + size.h }} />}
      </div>

      <header className="tree-top pointer-events-none absolute inset-x-0 top-0 px-4 pb-6">
        <div className="mx-auto flex max-w-md items-center gap-2">
          <button data-back onClick={() => (history.length > 1 ? history.back() : navigate("/profile"))} aria-label="Back" className="tree-glassy pointer-events-auto flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-accent"><ChevronLeft /></button>
          <h1 className="min-w-0 flex-1 text-center text-xl font-bold tabular-nums">{week ? week.dates[3]!.toLocaleDateString(undefined, { month: "long", year: "numeric" }) : year ? `Your ${year.tree.year}` : "Your tree"}</h1>
          <button onClick={wholeTree} disabled={!week} aria-label="Whole tree" className={`tree-glassy pointer-events-auto flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-accent transition-opacity ${week ? "" : "opacity-0"}`}><RingsIcon /></button>
        </div>
        <div ref={letters} aria-hidden="true" className="relative mt-2 h-4 text-xs font-semibold text-muted" style={{ opacity: 0 }}>
          {size && LETTERS.map((l, d) => <span key={d} className="absolute -translate-x-1/2" style={{ left: dayX(d, size.w) - 16 }}>{l}</span>)}
        </div>
      </header>

      {year && <Months year={year} shown={!!week} marker={marker} onGo={(r) => { stop(); scroller.current!.scrollTop = posOfWeek(year, 0) + (year.weeks[0]!.inner + year.weeks[0]!.outer) / 2 - r; }} />}

      {week && year ? (
        <WeekDrawer week={week} current={year.tree.current && at === year.weeks.length - 1} today={today} facts={facts} size={weekSize} onSize={setWeekSize} onWorkout={open} onBefore={at! > 0 ? () => toWeek(at! - 1) : undefined} onAfter={at! < year.weeks.length - 1 ? () => toWeek(at! + 1) : undefined} />
      ) : year && (
        <section aria-label="Year" className="tree-bottom pointer-events-none absolute inset-x-0 bottom-0 px-4 pt-10">
          <div className="pointer-events-auto mx-auto flex h-44 max-w-md flex-col">
            <YearPanel tree={year.tree} trees={trees} onYear={toYear} onIn={() => intoWeek(year.weeks.length - 1)} onMade={() => setMade(true)} />
          </div>
        </section>
      )}
      {made && year && (
        <Sheet label={`What ${year.tree.year} is made of`} title={`What ${year.tree.year} is made of`} onClose={() => setMade(false)}>
          <MadeOf rings={year.tree.rings} className="pb-4" />
        </Sheet>
      )}
    </main>
  );
}

function YearPanel({ tree, trees, onYear, onIn, onMade }: { tree: TreeYear; trees: TreeYear[]; onYear: (i: number) => void; onIn: () => void; onMade: () => void }) {
  // The most common kinds, as many as there is room for.
  const top = woodsIn(tree.rings).slice(0, 3).map(({ wood, n }) => ({ wood, text: countOf(wood, n) })).filter((_, i, all) => all.slice(0, i + 1).reduce((n, t) => n + t.text.length, 0) < 38);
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

const RingsIcon = () => (
  <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><circle cx="12" cy="12" r="9.5" /><circle cx="11.5" cy="12.5" r="5.5" /><circle cx="11" cy="13" r="1.5" /></svg>
);
