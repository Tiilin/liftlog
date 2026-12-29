import type { Wood } from "@liftlog/shared";
import { localDayKey, workoutsByDay, type WorkoutFacts } from "../data/profile-stats";
import { type TreeRing, type TreeYear } from "../data/tree-rings";
import { mainWood, OFF, shapeOf, WOOD } from "./TreeSlice";

/**
 * The way through a year: one scroll that starts with the tree seen whole, goes in to its last week,
 * then week by week towards the middle. Distances are in pixels as they are close up, where a pixel
 * of scroll is a pixel of wood.
 */

/** Wood a workout adds close up: room for its knot in its own layer. */
export const LAYER = 32;
/** Room for the dates in the outermost layer, and how thick a week of rest is. */
export const DATES = 20;
const REST = 32;
/** The middle, where the year began. */
const HEART = 105;
/** Scroll from the whole tree to its weeks. */
const DIVE = 520;

export interface JourneyWeek {
  ring: TreeRing;
  main: Wood | undefined;
  inner: number;
  outer: number;
  /** Workouts by weekday, Monday first, in the order they were done. */
  days: WorkoutFacts[][];
  dates: Date[];
}
export interface JourneyYear {
  tree: TreeYear;
  /** Oldest first, from the middle and out. */
  weeks: JourneyWeek[];
  heart: number;
  wood: number;
  shape: ReturnType<typeof shapeOf>;
  /** Length of the scroll. */
  length: number;
  /** How small the whole tree is. */
  far: number;
  /** Middle of the outermost week. */
  top: number;
}
export interface View { w: number; h: number; /** Where the week in focus is. */ focus: number; /** Middle of a whole tree. */ middle: number; /** Radius of a whole tree. */ radius: number }
/** What is being looked at: how far from the middle, and how close (0 whole tree, 1 weeks). */
export interface Look { r: number; close: number }
/** `x`, `y`: where the middle of the bark is on the screen. */
export interface Camera { s: number; x: number; y: number }

/** Height of the page's top and of what is below the whole tree, and room for its bark. */
const [TOP, FOOT, BARK] = [100, 278, 16];
export function viewOf(w: number, h: number): View {
  // Smaller on a short screen, such as in Safari with its bars, so the tree isn't cut off.
  const radius = Math.max(60, Math.min(w * 0.43, (h - TOP - FOOT) / 2 - BARK));
  return { w, h, focus: h * 0.36, middle: Math.min(h * 0.41, h - FOOT - BARK - radius), radius };
}

/** Oldest year first. `facts` come newest first. */
export function journeyOf(trees: readonly TreeYear[], facts: readonly WorkoutFacts[], userId: string, view: View): JourneyYear[] {
  const byDay = workoutsByDay(facts);
  return trees.map((tree): JourneyYear => {
    let r = HEART;
    const weeks = tree.rings.map((ring): JourneyWeek => {
      const dates = Array.from({ length: 7 }, (_, d) => new Date(ring.start.getFullYear(), ring.start.getMonth(), ring.start.getDate() + d));
      const inner = r;
      r += ring.workouts ? DATES + LAYER * ring.workouts : REST;
      return { ring, main: mainWood(ring), inner, outer: r, dates, days: dates.map((d) => [...(byDay.get(localDayKey(d)) ?? [])].reverse()) };
    });
    const last = weeks.at(-1)!;
    const top = (last.inner + last.outer) / 2;
    return { tree, weeks, heart: HEART, wood: r, shape: shapeOf(`${userId}${tree.year}`), length: DIVE + top - (weeks[0]!.inner + weeks[0]!.outer) / 2, far: view.radius / r, top };
  });
}

export const smooth = (x: number) => { const t = Math.min(1, Math.max(0, x)); return t * t * (3 - 2 * t); };

export function lookAt(y: JourneyYear, pos: number): Look {
  const p = Math.min(y.length, Math.max(0, pos));
  return p < DIVE ? { r: y.top, close: smooth(p / DIVE) } : { r: y.top - (p - DIVE), close: 1 };
}

export const posOfWeek = (y: JourneyYear, week: number) => DIVE + y.top - (y.weeks[week]!.inner + y.weeks[week]!.outer) / 2;
export const weekAt = (y: JourneyYear, r: number) => { const i = y.weeks.findIndex((w) => r < w.outer); return i < 0 ? y.weeks.length - 1 : i; };

/** Middle of the rings at this distance, seen from the middle of the bark: the heart is off centre. */
export function middleAt(y: JourneyYear, r: number) {
  const off = (y.wood / WOOD) * (1 - Math.min(1, r / y.wood));
  return [OFF.x * off, OFF.y * off] as const;
}
export function pointAt(y: JourneyYear, r: number, angle: number) {
  const [x, z] = middleAt(y, r);
  const d = r * y.shape(angle, Math.min(1, r / y.wood));
  return [x + d * Math.sin(angle), z - d * Math.cos(angle)] as const;
}

export function cameraFor(y: JourneyYear, look: Look, view: View): Camera {
  const [px, py] = pointAt(y, look.r, 0);
  const x = view.w / 2 - px;
  const z = view.focus - py;
  if (look.close >= 1) return { s: 1, x, y: z };
  const s = y.far ** (1 - look.close);
  const part = (s - y.far) / (1 - y.far);
  return { s, x: view.w / 2 + (x - view.w / 2) * part, y: view.middle + (z - view.middle) * part };
}

/** Which week is at this place on the screen; null in the heart and outside the wood. */
export function weekUnder(y: JourneyYear, cam: Camera, sx: number, sy: number): number | null {
  const [px, py] = [(sx - cam.x) / cam.s, (sy - cam.y) / cam.s];
  const inside = (r: number) => {
    const [mx, my] = middleAt(y, r);
    const [dx, dy] = [px - mx, py - my];
    return Math.hypot(dx, dy) <= r * y.shape(Math.atan2(dx, -dy), Math.min(1, r / y.wood));
  };
  if (inside(y.heart)) return null;
  const i = y.weeks.findIndex((w) => inside(w.outer));
  return i < 0 ? (inside(y.wood + 24 / cam.s) ? y.weeks.length - 1 : null) : i;
}

/** "16 – 22 Nov", without the years when a week has two of them. */
export function datesOf(w: JourneyWeek): string {
  const day = new Intl.DateTimeFormat(undefined, { day: "numeric", month: "short" });
  const [from, to] = [w.dates[0]!, w.dates[6]!];
  return from.getFullYear() === to.getFullYear() ? day.formatRange(from, to) : `${day.format(from)} – ${day.format(to)}`;
}
