import { type Body, bodyAt, duration, moment, type Timed } from "./animations";
import { mirror, type Pose3, type V, type View } from "./body";
import { FRONT_MOVES } from "./front";
import { STRETCH_FRONT } from "./stretch";
import type { Rod } from "./ink-side";
import { SIDE_MOVES } from "./side";
import { type Lift, LIFTS } from "./strength";
import { YOGA_MOVES } from "./yoga";
import { type Calm, YOGA_FRONT } from "./yoga-front";

/** A part of the picture. */
export interface Box { x: number; y: number; w: number; h: number }
/** What the exercise is done on: bars, rails and rings, boxes and benches, and where a wall stands. */
export interface Scene { rods: Rod[]; boxes: { from: V; to: V }[]; wall?: number | undefined }
export interface Move extends Timed {
  /** The library exercise it shows. */
  slug: string;
  prop: "pole" | "bar" | "floor" | "air";
  view: View;
  /** Which drawing of the body is used. */
  seen: "side" | "front" | "back";
  /** The legs in front of the trunk or behind it, instead of melted into it. */
  legs?: "over" | "under";
  /** The arms lie in front of the chest. */
  armsOver?: boolean;
  /** Shows only this much of the picture, from the top, and larger. */
  zoom?: number;
  /** How much lower than the pose says the floor is. */
  sink?: number | undefined;
  /** Every other rep goes to the other side. */
  alternate?: true;
  /** How hard it is at the start; it is 1 in the hardest position. */
  rest?: number | undefined;
  /** How hard the other half of the body works, 0 to 1. */
  other?: number;
  /** The half that works hardest, 0 (left) unless given. */
  lead?: 1;
  scene?: Scene;
  /** Dressed for yoga, on a mat with a disc behind that swells with the breath. */
  yoga?: { /** The near arm goes in between the legs. */ armUnder?: true; /** What the picture has to hold, when it isn't worked out from the pose. */ box?: Box };
  pose: (b: Feel) => Pose3;
}
/** Yoga poses seen from the front are drawn flat, strength exercises at an angle in a gym, everything else straight from one side. */
export type Drawn = Move | Calm | Lift;
export const isLift = (m: Drawn): m is Lift => "mat" in m;
export const isCalm = (m: Drawn): m is Calm => !("seen" in m) && !isLift(m);
/** `late` is the movement as it was some milliseconds ago, `spring` how a weight on a spring follows it. */
export interface Feel extends Body { late: (ms: number) => number; spring: (hz: number, damping: number, delay?: number) => number }

export const MOVES: readonly Move[] = [...SIDE_MOVES, ...FRONT_MOVES, ...YOGA_MOVES];
export const DRAWN: readonly Drawn[] = [...MOVES, ...YOGA_FRONT, ...STRETCH_FRONT, ...LIFTS];
const BY_SLUG = new Map(DRAWN.map((m) => [m.slug, m]));
/** The animation for a library exercise. It is shown instead of pictures. */
export const animationFor = (e: { slug: string } | undefined) => e && BY_SLUG.get(e.slug);

/** One loop: a rep, or one to each side. */
export const loop = (m: Drawn) => duration(m) * (m.alternate ? 2 : 1);
/** A moment when it is held still in the hardest position. */
export const hardest = (m: Drawn) => m.phases[0]![1] + m.phases[1]![1] * 0.7;

/**
 * The movement followed by a weight on a spring: it starts late, carries on a little too far and settles.
 * Worked out once per move for a whole loop, with the other side as negative, so it carries over between sides.
 */
const springs = new Map<string, Float32Array>();
const STEP = 8;
function spring(m: Move, ms: number, hz: number, damping: number): number {
  const key = `${m.slug} ${hz} ${damping} ${m.phases.map(([, t]) => t).join()}`; // A guided session has its own times.
  const all = loop(m), one = duration(m), n = Math.round(all / STEP);
  let line = springs.get(key);
  if (!line) {
    line = new Float32Array(n);
    let x = 0, v = 0;
    const w = 2 * Math.PI * hz, dt = STEP / 1000;
    // Two loops to settle in, so that the end meets the start.
    for (let i = 0; i < 3 * n; i++) {
      const t = (i % n) * STEP;
      const goal = moment(m, t % one).k * (m.alternate && t >= one ? -1 : 1);
      v += (w * w * (goal - x) - 2 * damping * w * v) * dt;
      x += v * dt;
      line[i % n] = x;
    }
    springs.set(key, line);
  }
  const at = (((ms / STEP) % n) + n) % n, i = Math.floor(at);
  return line[i % n]! + (line[(i + 1) % n]! - line[i % n]!) * (at - i);
}

/** The body at a moment, which phase it is in and how hard its left and right half work. */
export function frame(m: Move, ms: number): { pose: Pose3; phase: string; effort: [number, number] } {
  const one = duration(m), t = ms % one;
  const second = !!m.alternate && ms % (2 * one) >= one;
  const b = bodyAt(m, t);
  // Standing still between two sides, so nothing hops when they change places.
  if (m.alternate) { const calm = Math.min(1, b.k * 4); b.sway *= calm; b.sway2 *= calm; }
  const pose = m.pose({ ...b, late: (d) => moment(m, t - d).k, spring: (hz, damping, delay = 0) => spring(m, ms - delay, hz, damping) * (second ? -1 : 1) });
  const rest = m.rest ?? 0.15, e = rest + (1 - rest) * b.k;
  const weak = m.other === undefined ? e : 0.12 + (e - 0.12) * m.other;
  return { pose: second ? mirror(pose) : pose, phase: moment(m, t).phase, effort: second !== (m.lead === 1) ? [weak, e] : [e, weak] };
}
