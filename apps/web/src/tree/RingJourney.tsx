import { isoWeek, WOODS, type Wood } from "@liftlog/shared";
import { useLiveQuery } from "dexie-react-hooks";
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type MouseEvent, type PointerEvent } from "react";
import { ownPost } from "../activity/post";
import { KindMark } from "../activity/PostCard";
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
import { cameraFor, datesOf, journeyOf, lengthOf, lookAt, posOfWeek, smooth, viewOf, weekAt, weekUnder, type JourneyYear, type Look } from "./journey";
import { dayX, paint, type Knot, type Scene } from "./paint";
import { WOOD_TEXT } from "./woods";

const LETTERS = ["M", "T", "W", "T", "F", "S", "S"];
const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
const kindOf = (f: WorkoutFacts) => (f.workout.wod ? "wod" : (f.logged?.activity.icon ?? "strength"));
const plural = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString()} ${n === 1 ? one : many}`;
const woodsIn = (t: Pick<TreeYear, "rings">) => WOODS.map((wood) => ({ wood, n: t.rings.reduce((n, r) => n + (r.woods[wood] ?? 0), 0) })).filter((w) => w.n > 0).sort((a, b) => b.n - a.n);

/** Where one was when a workout was opened, to come back to the same week. */
let left: { pos: number; at: number } | null = null;

/** All training as one long way in through the trees, see journey.ts. `close` starts at this week. */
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
  const [at, setAt] = useState<{ year: number; week: number | null }>({ year: 0, week: null });
  const [made, setMade] = useState(false);
  const view = useMemo(() => size && viewOf(size.w, size.h), [size]);
  const years = useMemo(() => view && journeyOf(trees, facts, userId, view), [trees, facts, userId, view]);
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
    if (!c || !el || !years || !view) return;
    const dpr = Math.min(3, devicePixelRatio || 1);
    if (c.width !== Math.round(view.w * dpr) || c.height !== Math.round(view.h * dpr)) { c.width = Math.round(view.w * dpr); c.height = Math.round(view.h * dpr); }
    const g = c.getContext("2d")!;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    const look = over.current ?? lookAt(years, el.scrollTop);
    const scene: Scene = { years, view, goal, today, bg: getComputedStyle(document.documentElement).getPropertyValue("--color-bg").trim() || "#15100c", icons: (f) => icons?.get(kindOf(f)) ?? null, trophy: icons?.get("trophy") ?? null };
    knots.current = paint(g, scene, look);
    const y = years[look.year]!;
    // Past the first week the year before takes over.
    const older = look.close === 1 && look.r < y.heart * 0.45 && look.year + 1 < years.length;
    const next = older ? { year: look.year + 1, week: null } : { year: look.year, week: look.close > 0.6 ? weekAt(y, look.r) : null };
    setAt((old) => (old.year === next.year && old.week === next.week ? old : next));
    const seen = older ? 0 : smooth((look.close - 0.8) / 0.2);
    if (letters.current) letters.current.style.opacity = String(seen);
    if (marker.current) marker.current.style.top = `${(1 - (Math.max(y.heart, look.r) - y.heart) / (y.top - y.heart)) * 100}%`;
  };

  useEffect(() => () => { cancelAnimationFrame(frame.current); cancelAnimationFrame(flight.current); }, []);

  /** From one look to another in the same year, then the scroll is put where that is. */
  const fly = (from: Look, to: Look, pos: number, ms: number) => {
    cancelAnimationFrame(flight.current);
    const start = performance.now();
    const step = () => {
      const p = calm() ? 1 : Math.min(1, (performance.now() - start) / ms);
      const e = p < 0.5 ? 4 * p ** 3 : 1 - (-2 * p + 2) ** 3 / 2;
      over.current = { year: to.year, r: from.r + (to.r - from.r) * e, close: from.close + (to.close - from.close) * e };
      if (p < 1) flight.current = requestAnimationFrame(step);
      else { scroller.current!.scrollTop = pos; over.current = null; }
      now();
    };
    over.current = from;
    step();
  };
  useEffect(() => {
    if (!years || !icons) return;
    const el = scroller.current!;
    if (!begun.current) {
      begun.current = true;
      const back = left && Date.now() - left.at < 15 * 60_000 ? left.pos : null;
      left = null;
      const start = years[0]!;
      if (back !== null) el.scrollTop = back;
      else if (close) fly({ year: 0, r: start.top, close: 0 }, { year: 0, r: start.top, close: 1 }, posOfWeek(start, start.weeks.length - 1), 1100);
      // Pulls out from this week to the whole tree, which shows that it can be entered.
      else fly({ year: 0, r: start.top, close: 0.85 }, { year: 0, r: start.top, close: 0 }, 0, 1300);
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
    if (!look || !years) return;
    // Touched on the way: go on from the nearest place on the scroll.
    over.current = null;
    const y = years[look.year]!;
    scroller.current!.scrollTop = look.close < 0.5 ? y.from : posOfWeek(y, weekAt(y, look.r));
  };
  const lookNow = () => over.current ?? lookAt(years!, scroller.current!.scrollTop);
  const intoWeek = (year: number, week: number) => {
    const y = years![year]!;
    const r = (y.weeks[week]!.inner + y.weeks[week]!.outer) / 2;
    fly({ year, r, close: 0 }, { year, r, close: 1 }, posOfWeek(y, week), 1000);
  };
  const wholeTree = () => {
    const look = lookNow();
    fly(look, { ...look, close: 0 }, years![look.year]!.from, 900);
  };

  // Two fingers go between the whole tree and the week under them.
  useEffect(() => {
    const el = scroller.current;
    if (!el || !years || !view) return;
    let from: { gap: number; look: Look } | null = null;
    const gap = (e: TouchEvent) => Math.hypot(e.touches[0]!.clientX - e.touches[1]!.clientX, e.touches[0]!.clientY - e.touches[1]!.clientY);
    const onStart = (e: TouchEvent) => {
      if (e.touches.length !== 2) return;
      e.preventDefault();
      cancelAnimationFrame(flight.current);
      let look = lookNow();
      if (look.close < 0.3) {
        const y = years[look.year]!;
        const top = el.getBoundingClientRect();
        const week = weekUnder(y, cameraFor(y, look, view), (e.touches[0]!.clientX + e.touches[1]!.clientX) / 2 - top.left, (e.touches[0]!.clientY + e.touches[1]!.clientY) / 2 - top.top);
        if (week !== null && week >= 0) look = { ...look, r: (y.weeks[week]!.inner + y.weeks[week]!.outer) / 2 };
      }
      from = { gap: gap(e), look };
    };
    const onMove = (e: TouchEvent) => {
      if (!from || e.touches.length !== 2) return;
      e.preventDefault();
      const y = years[from.look.year]!;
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
      const y = years[look.year]!;
      const week = weekAt(y, look.r);
      const r = (y.weeks[week]!.inner + y.weeks[week]!.outer) / 2;
      fly(look, { year: look.year, r: into ? r : look.r, close: into ? 1 : 0 }, into ? posOfWeek(y, week) : y.from, 450);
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
    left = { pos: scroller.current!.scrollTop, at: Date.now() };
    navigate(`/workouts/${f.workout.id}`);
  };
  const tap = (e: MouseEvent<HTMLDivElement>) => {
    if (!years || !view || over.current) return;
    const place = e.currentTarget.getBoundingClientRect();
    const [x, z] = [e.clientX - place.left, e.clientY - place.top];
    const look = lookNow();
    const y = years[look.year]!;
    const cam = cameraFor(y, look, view);
    const knot = look.close > 0.8 && knots.current.map((k) => ({ k, d: Math.hypot(k.x - x, k.y - z) })).sort((a, b) => a.d - b.d)[0];
    if (knot && knot.d < 25) return open(knot.k.facts);
    const week = weekUnder(y, cam, x, z);
    if (week === null) return;
    if (week === -1) { if (years[look.year + 1] && look.close > 0.8) travel(years[look.year + 1]!.from, 500); return; }
    if (look.close > 0.8) travel(posOfWeek(y, week), 380);
    else intoWeek(look.year, week);
  };

  const year = years?.[at.year];
  const week = year && at.week !== null ? year.weeks[at.week] : undefined;
  return (
    <main ref={box} className="fixed inset-0 z-10 overflow-hidden bg-bg">
      <div ref={sprites} hidden>
        {ACTIVITIES.map((a) => <span key={a.slug} data-kind={a.icon}><ActivityIcon activity={a} /></span>)}
        <span data-kind="strength"><DumbbellIcon /></span><span data-kind="wod"><FlameIcon /></span><span data-kind="trophy"><TrophyIcon strokeWidth={3} /></span>
      </div>
      <canvas ref={canvas} aria-hidden="true" className="absolute inset-0 h-full w-full" />
      <div ref={scroller} data-testid="journey" onScroll={() => { if (!over.current) draw(); }} onPointerDown={stop} onClick={tap} className="tree-journey absolute inset-0 overflow-y-scroll">
        {years && size && <div style={{ height: lengthOf(years) + size.h }} />}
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
          {week && year ? <WeekPanel week={week} current={year.tree.current && at.week === year.weeks.length - 1} facts={facts} onOpen={open} />
            : year && years ? <YearPanel tree={year.tree} trees={years.map((y) => y.tree)} onYear={(i) => travel(years[i]!.from, 900 + 700 * Math.abs(i - at.year))} onIn={() => intoWeek(at.year, year.weeks.length - 1)} onMade={() => setMade(true)} /> : null}
        </div>
      </section>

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

/** The week in focus: how much, and its workouts to open. */
function WeekPanel({ week, current, facts, onOpen }: { week: JourneyYear["weeks"][number]; current: boolean; facts: WorkoutFacts[]; onOpen: (f: WorkoutFacts) => void }) {
  const done = week.days.flat();
  const names = useLiveQuery(async () => new Map(await Promise.all([...new Set(facts.flatMap((f) => f.workout.routineId ?? []))].map(async (id) => [id, await routineNameFor(db, id)] as const))), [facts]);
  const { ring } = week;
  return (
    <>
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
    </>
  );
}

function YearPanel({ tree, trees, onYear, onIn, onMade }: { tree: TreeYear; trees: TreeYear[]; onYear: (i: number) => void; onIn: () => void; onMade: () => void }) {
  const sum = (key: "workouts" | "minutes" | "records") => tree.rings.reduce((n, r) => n + r[key], 0);
  return (
    <>
      <p className="text-center text-sm tabular-nums"><b>{plural(sum("workouts"), "workout")}</b><span className="text-muted"> · {Math.round(sum("minutes") / 60).toLocaleString()} h{sum("records") ? ` · ${plural(sum("records"), "record")}` : ""}</span></p>
      <button onClick={onMade} className="mx-auto mt-2 flex max-w-full items-center gap-3 rounded-full bg-surface px-4 py-2 text-xs">
        {woodsIn(tree).slice(0, 4).map(({ wood, n }) => <span key={wood} className="flex shrink-0 items-center gap-1.5 tabular-nums"><Swatch wood={wood} />{n} {n === 1 ? WOOD_TEXT[wood].one : WOOD_TEXT[wood].many}</span>).slice(0, 3)}
        <ChevronRight />
      </button>
      {trees.length > 1 && (
        <div role="radiogroup" aria-label="Year" className="mt-3 flex justify-center gap-2">
          {trees.map((t, i) => <button key={t.year} role="radio" aria-checked={t === tree} onClick={() => onYear(i)} className={`rounded-full px-4 py-1.5 text-sm font-semibold tabular-nums ${t === tree ? "bg-accent text-white" : "bg-surface"}`}>{t.year}</button>).reverse()}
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
