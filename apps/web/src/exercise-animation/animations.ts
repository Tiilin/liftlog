import { balanced, lerp, limb, pullArm, reach, straightArm, type Pose } from "./poses";
import { LENGTH as L } from "./figure";

export type Prop = "bar" | "low-bar" | "parallel-bars" | "floor" | "wall" | "bench";
export interface Animation {
  /** The library exercise it shows. */
  slug: string;
  prop: Prop;
  /** Into the hard position, staying there, back out, and the start position. Label and milliseconds. */
  phases: [string, number][];
  /** The pose for how far each body part has come. */
  pose: (body: Body) => Pose;
  /** How hard it is at the start; it is 1 in the hardest position. */
  rest?: number;
}

/**
 * How far each part of the body has come, 0 (start) to 1 (hardest). A person doesn't move every joint
 * at once: the eyes and hands lead, the legs follow the trunk and the feet come last.
 */
export interface Body {
  k: number;
  head: number;
  legs: number;
  farLegs: number;
  feet: number;
  /** -1 to 1, slow. */
  breath: number;
  /** Small balance corrections, about -1 to 1. Two that don't follow each other. */
  sway: number;
  sway2: number;
  /** 0 to 1 around the turn in the start position: momentum carries on a little, then loads the next rep. */
  swing: number;
}

const HOLD = 3400;
/** Height of the shoulder in floor moves: wrist to floor. */
const PALM = 4;
export const FLOOR = 0;
const hold = (into: string, out: string, start: string, ms = 1700): [string, number][] => [[into, ms], ["Hold", HOLD], [out, ms * 1.15], [start, 900]];

/** 0 at both ends, 1 halfway. */
const midway = (k: number) => Math.sin(Math.PI * Math.max(0, Math.min(1, k)));
const smooth = (t: number) => { const c = Math.max(0, Math.min(1, t)); return c * c * (3 - 2 * c); };
/** The part of the movement between two moments, as its own 0 to 1. */
const part = (k: number, from: number, to: number) => smooth((k - from) / (to - from));

/** Legs that end at this hip and knee angle, folding a little on the way as they are lifted. */
const legs = (b: Body, hip: number, knee: number, pike = 0, soft = 0) => {
  const leg = (k: number, sway: number) => ({
    hip: hip * k + pike * midway(k) - 6 * b.swing + sway * k,
    knee: knee * k + soft * midway(k) + 5 * b.swing + 1.5 * (1 - k),
    point: lerp(26, 45, b.feet) + 6 * midway(b.feet),
  });
  return { ...leg(b.legs, b.sway2), far: leg(b.farLegs, b.sway) };
};

const frontLever = (hip: number, knee: number, curl: number) => (b: Body) =>
  // Shoulder blades first, then straight arms at the angle that keeps the body's weight under the bar.
  balanced((a) => ({ torso: lerp(0, -90, part(b.k, 0.05, 1)) + 3 * b.swing + 0.7 * b.sway, ...legs(b, hip, knee, hip ? 0 : 20, hip ? 0 : 13), curl: curl * b.k + 8 * midway(b.k) - 7 * b.swing + 1.5 * b.breath,
    shrug: lerp(5, -1, part(b.k, 0, 0.35)), head: lerp(-4, 16, b.head), arm: straightArm(a), fixed: "hand" }), -180, -95);

const backLever = (hip: number, knee: number, curl: number) => (b: Body) => {
  const leg = (k: number, sway: number) => ({ hip: hip + (hip ? 0 : 16 * midway(k)) + sway * k, knee: knee + (hip ? 0 : 9 * midway(k)), point: lerp(32, 45, b.feet) });
  return balanced((a) => ({ torso: lerp(180, 90, b.k) + 0.7 * b.sway + 1.5 * b.breath * (1 - b.k), ...leg(b.legs, b.sway2), far: leg(b.farLegs, b.sway), curl: lerp(curl + 8, curl, b.k) + 1.5 * b.breath,
    shrug: lerp(3, 0, b.k), head: lerp(10, -18, b.head), arm: straightArm(a), fixed: "hand" }), 180, 95);
};

const lSit = (hip: number, knee: number) => (b: Body) =>
  // Push the shoulders down, lean back a touch as the legs come up, then sit tall.
  balanced((a) => ({ torso: -7 * midway(b.k) + 2 * b.swing + 0.6 * b.sway, ...legs(b, hip, knee, 0, knee ? 0 : 16), curl: 9 * b.legs + 1.5 * b.breath,
    shrug: lerp(3.5, -2, part(b.k, 0, 0.4)) + 0.4 * b.breath, head: 5 * midway(b.head) - 4 * b.head, arm: straightArm(a), fixed: "hand" }), 40, -45);

const wrist = { x: 0, y: FLOOR - PALM };
const still = (k: number): Body => ({ k, head: k, legs: k, farLegs: k, feet: k, breath: 0, sway: 0, sway2: 0, swing: 0 });

export const ANIMATIONS: Animation[] = [
  { slug: "Calisthenics_Dead_Hang", prop: "bar", phases: [["Hang still", 3600], ["Hang still", 200], ["Hang still", 3600], ["Hang still", 200]], rest: 1,
    pose: (b) => ({ torso: lerp(1.6, -1.6, b.k), hip: lerp(-3, 3, b.legs), knee: 4 + 1.5 * b.sway2, point: 24 + 5 * b.feet, far: { hip: lerp(-1, 4, b.farLegs), knee: 7, point: 22 },
      curl: 3 * b.breath, shrug: 4.5 + 0.7 * b.breath, head: 5 + 2.5 * b.breath, arm: straightArm(lerp(-179, -181, b.k)), fixed: "hand" }) },
  { slug: "Calisthenics_Front_Lever", prop: "bar", phases: hold("Pull up", "Lower", "Hang", 2300), pose: frontLever(0, 0, 7) },
  { slug: "Calisthenics_Front_Lever_Tuck", prop: "bar", phases: hold("Tuck and lean back", "Lower", "Hang", 2100), pose: frontLever(116, 128, 26) },
  { slug: "Calisthenics_Front_Lever_Raise", prop: "bar", phases: [["Pull up", 1700], ["Pause", 500], ["Lower", 2100], ["Hang", 600]], pose: frontLever(0, 0, 7) },
  { slug: "Calisthenics_Back_Lever", prop: "bar", phases: hold("Lower behind you", "Return", "Upside down", 2100), pose: backLever(0, 0, -5) },
  { slug: "Calisthenics_Back_Lever_Tuck", prop: "bar", phases: hold("Lower behind you", "Return", "Upside down"), pose: backLever(126, 135, 24) },
  { slug: "Calisthenics_Planche", prop: "floor", phases: hold("Lean and lift the feet", "Lower the feet", "Straight arms", 2000),
    pose(b) {
      const full = (a: number): Pose => ({ torso: 90, hip: 0, knee: 0, point: 45, arm: straightArm(a, true), hand: "flat", fixed: "hand", at: wrist });
      // Lean forward over the hands first; the feet only float once the weight is there.
      const a = lerp(10, turn(balanced(full, 0, 70).arm.elbow), part(b.k, 0, 0.8)) + 0.6 * b.sway;
      const lift = part(b.k, 0.4, 1);
      const legLift = part(b.legs, 0.4, 1);
      const drop = Math.asin((limb(a, L.upper + L.fore).y + PALM - 21) / (L.torso + L.thigh + L.shin)) * (180 / Math.PI);
      const leg = (sway: number) => ({ hip: 9 * midway(legLift) + sway * lift, knee: 5 * midway(legLift), point: 45 * part(b.feet, 0.4, 1) });
      return { ...full(a), torso: 90 - drop * (1 - lift) + 0.5 * b.sway2 * lift, ...leg(b.sway2), far: leg(b.sway), curl: 6 + 6 * b.k + 1.5 * b.breath,
        shrug: -1.5 * b.k, head: lerp(-8, -30, b.head) };
    } },
  { slug: "Calisthenics_Planche_Tuck", prop: "floor", phases: hold("Lean and lift the feet", "Lower the feet", "Squat down"),
    pose(b) {
      const p = balanced((a) => ({ torso: 88, hip: 122, knee: 132, point: 40, arm: straightArm(a, true), hand: "flat", fixed: "hand", at: wrist }), -10, 70);
      const lift = part(b.k, 0.3, 1);
      const up = part(b.legs, 0.3, 1);
      const leg = (sway: number) => ({ hip: lerp(132, 122, up) + sway * lift, knee: lerp(145, 132, up) + 5 * midway(up), point: lerp(-28, 40, part(b.feet, 0.3, 1)) });
      return { ...p, torso: lerp(71, 88, lift) + 0.6 * b.sway, ...leg(b.sway2), far: leg(b.sway), curl: lerp(14, 28, b.k) + 1.5 * b.breath,
        shrug: -1.5 * b.k, head: lerp(-22, -34, b.head), arm: straightArm(lerp(-4, turn(p.arm.elbow), part(b.k, 0, 0.85)) + 0.6 * b.sway, true) };
    } },
  { slug: "Calisthenics_L_Sit", prop: "parallel-bars", phases: hold("Lift straight legs", "Lower", "Straight arms"), pose: lSit(90, 0) },
  { slug: "Calisthenics_L_Sit_Tuck", prop: "parallel-bars", phases: hold("Lift the knees", "Lower", "Straight arms"), pose: lSit(92, 95) },
  { slug: "Calisthenics_Hollow_Body_Hold", prop: "floor", phases: hold("Lift shoulders and legs", "Lower", "Lie flat", 1500),
    pose(b) {
      const leg = (k: number, sway: number) => ({ hip: 30 * k + 1.2 * sway * k, knee: 4 * midway(k), point: lerp(24, 42, b.feet) });
      // The lower back presses down first, then the shoulders peel off the floor and the legs follow.
      const torso = lerp(-90, -75, part(b.k, 0.15, 1)) + 0.6 * b.sway * b.k;
      return { torso, ...leg(b.legs, b.sway2), far: leg(b.farLegs, b.sway), curl: 20 * part(b.k, 0, 0.8) + 2 * b.breath,
        head: lerp(5, 9, b.head), arm: straightArm(lerp(92, 101, b.farLegs) + 0.8 * b.sway2 * b.k, true), hand: "open", fixed: "hip", at: { x: 0, y: FLOOR - 10 } };
    } },
  { slug: "Calisthenics_Handstand_Hold_Wall", prop: "wall", phases: hold("Kick up", "Come down", "Hands on the floor", 2200),
    pose(b) {
      const torso = lerp(135, 183, part(b.k, 0, 0.85)) + 0.5 * b.sway * b.k;
      // One leg swings up, the other pushes off and follows. The angle is the leg's own, so the feet start on the floor.
      const leg = (t: number, bent: number) => ({ hip: torso - lerp(3, 187, t), knee: bent * midway(t), point: lerp(8, 42, t) });
      return { torso, ...leg(part(b.legs, 0.3, 1), 42), far: leg(part(b.k, 0, 0.72), 10), curl: lerp(16, -4, b.k) + 1.2 * b.breath, shrug: lerp(-1, 4, part(b.k, 0.4, 1)),
        head: lerp(16, -18, b.head), arm: straightArm(0.6 * b.sway2 * b.k, true), hand: "flat", fixed: "hand", at: wrist };
    } },
  { slug: "Calisthenics_L_Sit_Pull_Up", prop: "bar", phases: [["Pull up", 1150], ["Chin over the bar", 350], ["Lower", 2000], ["Straight arms", 550]], rest: 0.4,
    pose(b) {
      // The legs dip a little when the body speeds up and float back at the top.
      const leg = (t: number, k: number) => ({ hip: 90 + t - 9 * midway(k) - 3 * b.swing, knee: 5 * midway(k) + 2, point: 40 - 6 * b.swing });
      return balanced((t) => ({ torso: t, ...leg(t, b.legs), far: leg(t, b.farLegs), curl: lerp(9, -3, b.k) + 1.5 * b.breath, shrug: lerp(4, -1.5, part(b.k, 0, 0.35)),
        head: lerp(-4, -14, b.head), arm: pullArm(lerp(67.5, 7, part(b.k, 0.08, 1)), lerp(4, 17, b.k)), fixed: "hand" }), -45, 25);
    } },
  { slug: "Calisthenics_Toes_to_Bar", prop: "bar", phases: [["Lift the legs", 1250], ["Toes at the bar", 300], ["Lower", 2000], ["Hang", 600]],
    pose: (b) => balanced((t) => ({ torso: t, ...legs(b, 137, 0, 0, 15), curl: 30 * part(b.k, 0.35, 1) - 11 * b.swing, shrug: lerp(5, 0, part(b.k, 0, 0.3)), head: lerp(-2, 6, b.head),
      arm: straightArm(t - lerp(180, 114, part(b.k, 0.1, 1))), fixed: "hand" }), 12, -85) },
  { slug: "Calisthenics_Dragon_Flag", prop: "bench", phases: [["Lower", 2600], ["Just above the bench", 450], ["Raise", 1500], ["Top", 550]],
    pose(b) {
      const torso = lerp(-164, -100, b.k);
      // The feet trail the hips on the way down and are pulled along on the way up.
      const leg = (k: number, sway: number) => ({ hip: (b.k - k) * 60 + sway * b.k, knee: 3 + 4 * midway(k), point: lerp(34, 45, b.feet) });
      return { torso, ...leg(b.legs, b.sway2), far: leg(b.farLegs, b.sway), curl: lerp(14, 4, b.k) + 1.5 * b.breath, head: -86 - torso - lerp(6, 0, b.k), arm: reach({ x: -33, y: 5 }, 1), fixed: "shoulder", at: { x: 0, y: -53.5 } };
    } },
  { slug: "Calisthenics_Straight_Bar_Dip", prop: "low-bar", phases: [["Lower", 1800], ["Chest at the bar", 250], ["Press up", 1200], ["Straight arms", 600]],
    pose: (b) => balanced((h) => ({ torso: lerp(13, 46, b.k), hip: h, knee: 4 + 9 * b.legs, point: lerp(30, 42, b.feet), far: { hip: h - 3 - 3 * b.farLegs, knee: 8 + 11 * b.farLegs, point: 36 },
      curl: lerp(4, 13, b.k) + 1.5 * b.breath, shrug: lerp(-1.5, 2, b.k), head: lerp(-4, -24, b.head), arm: reach({ x: lerp(-4, -17, b.k), y: lerp(66, 31, b.k) }, 1), fixed: "hand" }), -30, 95) },
  { slug: "Calisthenics_Pistol_Squat", prop: "floor", phases: [["Sit down", 2000], ["Bottom", 250], ["Stand up", 1350], ["Top", 700]],
    pose(b) {
      // Arms reach out first, then the hip sits back, and the knee follows forward.
      const shin = lerp(2, 38, part(b.k, 0.05, 1)) + 0.8 * b.sway * midway(b.k);
      const thigh = lerp(0, 116, b.k);
      return balanced((t) => ({ torso: t, hip: t + thigh, knee: shin + thigh, point: -shin, head: lerp(0, -t * 0.55, b.head), curl: 15 * part(b.k, 0.5, 1) + 1.5 * b.breath,
        far: { hip: t + lerp(20, 91, part(b.k, 0, 0.62)), knee: lerp(14, 1, b.legs) + 5 * midway(b.legs), point: lerp(12, -4, b.feet) },
        arm: { elbow: limb(lerp(-6, -84, part(b.head, 0, 0.75)), L.upper), hand: limb(lerp(-20, -90, part(b.k, 0, 0.8)), L.fore) }, hand: "open", shrug: 1.2 * b.k, fixed: "foot", at: { x: 0, y: FLOOR - L.sole } }), -25, 75, 6.5);
    } },
];

function turn(v: { x: number; y: number }) {
  return (Math.atan2(-v.x, v.y) * 180) / Math.PI;
}

const BY_SLUG = new Map(ANIMATIONS.map((a) => [a.slug, a]));
/** The animation for a library exercise that has no pictures of its own. */
export const animationFor = (e: { slug: string; imagePaths: string[] } | undefined) => (e && !e.imagePaths.length ? BY_SLUG.get(e.slug) : undefined);

/** Muscle starts a movement briskly and brakes it softly, so the fastest part comes early. */
const push = (t: number) => smooth(1 - (1 - t) ** 1.2);
/** Lowering is held back: an even pace with soft ends. */
const resist = (t: number) => lerp(smooth(t), t * t * t * (t * (6 * t - 15) + 10), 0.35);
export const duration = (a: Animation) => a.phases.reduce((n, [, ms]) => n + ms, 0);

/** Which phase a moment falls in, and how far into the movement (0 to 1) it is. */
export function moment(a: Animation, ms: number): { phase: string; k: number } {
  const all = duration(a);
  let i = 0;
  let left = ((ms % all) + all) % all;
  while (i < 3 && left >= a.phases[i]![1]) left -= a.phases[i++]![1];
  const t = Math.min(1, left / a.phases[i]![1]);
  // The slower of the two ways is the one that lowers the weight.
  const [there, back] = a.phases[0]![1] > a.phases[2]![1] ? [resist, push] : [push, resist];
  return { phase: a.phases[i]![0], k: [there(t), 1, 1 - back(t), 0][i]! };
}

/** The whole body at a moment: each part follows the same movement with its own delay. Repeats every loop. */
export function bodyAt(a: Animation, ms: number): Body {
  const all = duration(a);
  const late = (delay: number) => moment(a, ms - delay).k;
  const wave = (every: number, shift: number) => Math.sin(2 * Math.PI * ((ms / all) * Math.max(1, Math.round(all / every)) + shift));
  const rest = a.phases[3]![1];
  const width = rest + 700;
  const from = ((ms - (all - rest / 2 - width / 2)) % all + all) % all;
  return {
    k: late(0), head: late(-110), legs: late(130), farLegs: late(185), feet: late(240),
    breath: wave(3400, 0.1),
    sway: 0.6 * wave(1150, 0) + 0.4 * wave(610, 0.3),
    sway2: 0.6 * wave(930, 0.4) + 0.4 * wave(520, 0.7),
    swing: from < width ? Math.sin((Math.PI * from) / width) ** 2 : 0,
  };
}
/** The hardest position, standing still. */
export const hardest = (a: Animation): Pose => a.pose(still(1));
