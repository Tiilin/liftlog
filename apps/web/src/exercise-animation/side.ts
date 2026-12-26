/** Gives the movements in `animations.ts` a body with a left and a right half, and what it holds or stands on. */
import { type Animation, ANIMATIONS, type Body, LOW_RINGS, WALL_BEHIND } from "./animations";
import { add, type Arm, type Frame, FORE, GRIP, type Leg, mul, type Pose3, shoulderOf, sub, unit, UPPER, type V, type View } from "./body";
import type { Rod } from "./ink-side";
import type { Feel, Move, Scene } from "./moves";
import { joints, type Point } from "./poses";

const RAD = Math.PI / 180;
/** The old picture's right is this body's front. */
const at = (p: Point, x = 0): V => [x, p.y, p.x];
const frameAt = (deg: number): Frame => ({ side: [1, 0, 0], up: [0, -Math.cos(deg * RAD), Math.sin(deg * RAD)], front: [0, Math.sin(deg * RAD), Math.cos(deg * RAD)] });

/** Straight from the side, so arms and legs keep their length in the picture. */
export const SIDE: View = { yaw: 90, pitch: 0 };

interface Setup {
  /** Half the distance between the hands, and between the feet. */
  hands?: number; feet?: number;
  /** How hard the far leg works, when one leg does the job. */
  far?: number;
  /** Moves the body, not the hands, so that it goes past the equipment: along the picture and up/down. */
  clear?: (k: number) => Point;
  /** Moves the box or bench along the picture. */
  box?: number;
  /** How much lower than the pose says the floor is. */
  sink?: number;
}
const SETUP: Record<string, Setup> = {
  Back_Lever: { clear: (k) => ({ x: -12 * (1 - k) ** 2, y: -1.2 * (1 - k) ** 2 }) }, Straight_Bar_Dip: { clear: (k) => ({ x: -5.2 * (1 - k), y: 0 }) },
  Skin_the_Cat: { hands: 23 }, Ring_Push_Up: { hands: 30, clear: (k) => ({ x: 0, y: 1.4 * (1 - k) }) }, L_Sit_Pull_Up: { hands: 24 }, Negative_Pull_Up: { box: 4, hands: 24 }, Bar_Muscle_Up: { hands: 22 },
  Pistol_Squat: { far: 0.25, feet: 6 }, Pike_Push_Up: { hands: 24 }, Knee_Push_Up: { hands: 26 }, Pseudo_Planche_Push_Up: { hands: 21 }, Dragon_Flag: { hands: 11 }, Hollow_Body_Hold: { sink: 4.4 },
  Shrimp_Squat: { far: 0.3, feet: 6 }, Single_Leg_Calf_Raise_Bodyweight: { far: 0.1, feet: 6 }, Bulgarian_Split_Squat_Bodyweight: { far: 0.5, box: -5, hands: 15.5 }, Wall_Sit: { feet: 11 },
};

function fromSide(a: Animation): Move {
  const name = a.slug.slice(13);
  const { hands = 20, feet = 7.5, far, clear, box = 0, sink } = SETUP[name] ?? {};
  const pose = (b: Feel): Pose3 => {
    const near = (k: number) => Math.max(-0.02, Math.min(1.02, k));
    // The same movement, but with weight: the body settles and the legs follow a little later.
    const body: Body = { ...b, k: near(b.spring(2.4, 0.85)), legs: near(b.spring(1.9, 0.75, 50)), farLegs: near(b.spring(1.75, 0.72, 95)), feet: near(b.spring(1.6, 0.72, 130)) };
    if (name === "Toes_to_Bar") { body.legs *= 0.965; body.farLegs *= 0.965; } // The feet touch the bar and stop there.
    const p = a.pose(body), j = joints(p);
    const curl = p.curl ?? 0;
    const past = clear?.(Math.max(0, Math.min(1, body.k))) ?? { x: 0, y: 0 };
    const move = (q: Point, x = 0) => at({ x: q.x + j.move.x + past.x, y: q.y + j.move.y + past.y }, x);
    const grab = (q: Point, x: number) => at({ x: q.x + j.move.x, y: q.y + j.move.y }, x);
    const chest = frameAt(p.torso + curl / 2), pelvis = frameAt(p.torso - curl / 2);
    const base = { shoulders: move({ x: 0, y: 0 }), hips: move(j.hip), chest, pelvis, head: frameAt(p.torso + curl / 2 + (p.head ?? 0)).up, shrug: [(p.shrug ?? 0) + 1.5, (p.shrug ?? 0) + 1.5] as [number, number] };
    const bare = { ...base, arms: [] as never, legs: [] as never };
    const grip = (p.hand ?? "grip") === "grip";
    const arm = (i: 0 | 1): Arm => {
      const s = i ? -1 : 1;
      const S = shoulderOf(bare, i);
      // One hand holds the back foot, the other reaches forward for balance.
      const holds = name === "Shrimp_Squat";
      if (holds && i) {
        const a = (52 + 36 * body.k + 1.2 * b.sway) * RAD;
        return { hand: add(S, [-1, 56.5 * Math.cos(a), 56.5 * Math.sin(a)]), elbow: [-0.5, 1, -0.2], kind: "open" };
      }
      if (name === "Wall_Sit") return { hand: add(S, [s * 3, 66, 10]), elbow: [s * 0.4, 0, -1], kind: "open" };
      const hand = holds ? move(j.hand, 14.5) : grab(j.hand, s * hands);
      const fore = grip ? FORE + GRIP : FORE;
      const line = sub(hand, S), d = Math.hypot(...line), dir = unit(line);
      const along = Math.min(UPPER, (UPPER ** 2 - fore ** 2 + d * d) / (2 * d));
      const bent = Math.sqrt(Math.max(0, UPPER ** 2 - along ** 2));
      // How far the elbow is from the line in the side view; the rest of the bend goes out to the side.
      const off = sub(add(at(p.arm.elbow), mul([0, dir[1], dir[2]], -(dir[1] * p.arm.elbow.y + dir[2] * p.arm.elbow.x) / (dir[1] ** 2 + dir[2] ** 2 || 1))), [0, 0, 0]);
      const flat = Math.min(bent, Math.hypot(...off));
      const back = mul(chest.front, -1);
      const lazy = 4 * Math.max(0, 1 - bent / 10); // A straight arm has no bend to go by.
      const elbow = add(add(add(off, back, lazy), [s, 0, 0], lazy * 0.4), [s * Math.max(1.5, Math.sqrt(Math.max(0, bent ** 2 - flat ** 2))), 0, 0]);
      const parallel = a.prop === "parallel-bars" || a.prop === "bench" && p.fixed === "shoulder";
      return { hand, elbow: unit(elbow), kind: p.hand === "flat" ? "flat" : p.hand === "open" ? "open" : "grip", ...(p.hand === "flat" ? { fingers: [s * 0.18, 0, 1] as V } : {}), ...(parallel ? { along: [0, 0, s] as V } : grip ? { along: [-1, 0, 0] as V } : {}) };
    };
    const leg = (i: 0 | 1): Leg => {
      const s = i ? -1 : 1, l = i ? j.near : j.far;
      const foot = frameAt(l.foot), mid = frameAt((l.thigh + l.shin) / 2);
      return { ankle: move(l.ankle, name === "Shrimp_Squat" && !i ? 11.5 : s * feet), knee: add(mid.front, [1, 0, 0], s * 0.12), toes: unit(add(foot.front, [1, 0, 0], s * 0.1)), sole: mul(foot.up, -1) };
    };
    return { ...base, arms: [arm(0), arm(1)], legs: [leg(0), leg(1)] };
  };
  const hangs = a.prop === "bar" || a.prop === "low-bar" || a.prop === "rings" || a.prop === "parallel-bars";
  return { slug: a.slug, prop: hangs ? "air" : "floor", view: SIDE, seen: "side", phases: a.phases, rest: a.rest, sink, ...(far === undefined ? {} : { other: far, lead: 1 }), pose, scene: sceneOf(a, hands, box) };
}

const iron = (a: V, b: V, r: number): Rod => ({ a, b, r });
function sceneOf(a: Animation, hands: number, shift: number): Scene {
  const rods: Rod[] = [], boxes: Scene["boxes"] = [];
  let wall: number | undefined;
  if (a.prop === "bar" || a.prop === "low-bar") rods.push(iron([-58, 0, 0], [58, 0, 0], 1.7));
  if (a.prop === "parallel-bars") for (const x of [-hands, hands]) rods.push(iron([x, 0, -42], [x, 0, 42], 1.8));
  if (a.prop === "rings" || a.prop === "low-rings") for (const x of [-hands, hands]) {
    const y = a.prop === "rings" ? 0 : -LOW_RINGS, r = 9.5, n = 16, lean = a.prop === "rings" ? 0 : 38 * RAD; // The arm presses low rings forward.
    const spot = (i: number): V => [x + r * Math.sin((i / n) * 2 * Math.PI), y - (r - r * Math.cos((i / n) * 2 * Math.PI)) * Math.cos(lean), (r - r * Math.cos((i / n) * 2 * Math.PI)) * Math.sin(lean)];
    for (let i = 0; i < n; i++) rods.push(iron(spot(i), spot(i + 1), 1.3));
    // The straps of low rings lean out, clear of the shoulders.
    rods.push(iron(spot(n / 2), a.prop === "rings" ? [x, y - 2 * r - 60, 0] : [x * 1.6, y - 2 * r - 110, 6], 0.6));
  }
  if (a.prop === "wall") wall = 27.5;
  if (a.prop === "wall-behind") wall = WALL_BEHIND;
  const ground = a.prop === "bar" ? a.seat && a.seat.y + 30 : 0;
  if (a.seat) boxes.push({ from: [a.prop === "bench" ? -17 : -24, a.seat.y, a.seat.x + shift], to: [a.prop === "bench" ? 17 : 24, a.prop === "bench" ? a.seat.y + 9 : ground!, a.seat.x + a.seat.w + shift] });
  return { rods, boxes, wall };
}
export const SIDE_MOVES = ANIMATIONS.map(fromSide);
