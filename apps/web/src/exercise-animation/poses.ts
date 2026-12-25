import { LENGTH as L } from "./figure";

export interface Point { x: number; y: number }
interface Leg {
  /** Hip flexion: 0 = in line with the torso, 90 = thigh straight out in front. */
  hip: number;
  /** Knee bend, 0 = straight. */
  knee: number;
  /** Pointed toes: 0 = foot at a right angle to the shin. */
  point?: number;
}
/** Angles in degrees, clockwise. `torso`: 0 upright, 90 face down, -90 face up, 180 upside down. */
export interface Pose extends Leg {
  torso: number;
  /** Head tilt from the torso, + towards the chest. */
  head?: number;
  /** Rounded back in degrees from pelvis to chest, - arched. */
  curl?: number;
  /** Shoulders towards the ears, in cm. */
  shrug?: number;
  /** From shoulder to elbow and from elbow to hand. */
  arm: { elbow: Point; hand: Point };
  /** What the hands do. Default: holding a bar. */
  hand?: "grip" | "flat" | "open";
  /** The other leg, when it does something else. */
  far?: Leg;
  /** The joint that stays put, and where. */
  fixed: "hand" | "foot" | "hip" | "shoulder";
  at?: Point;
}

const RAD = Math.PI / 180;
export const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
/** Where a limb of this length ends when turned: 0 = down, 180 = up, 90 = back, -90 = forward. */
export const limb = (turn: number, length: number): Point => ({ x: -length * Math.sin(turn * RAD), y: length * Math.cos(turn * RAD) });
const turnOf = (v: Point) => Math.atan2(-v.x, v.y) / RAD;
const add = (a: Point, b: Point): Point => ({ x: a.x + b.x, y: a.y + b.y });
const sub = (a: Point, b: Point): Point => ({ x: a.x - b.x, y: a.y - b.y });

/** Elbow to where the hand holds the bar. */
const HELD = L.fore + L.grip;
/** `flat` or open hands are placed by the wrist, others by the grip. */
export const straightArm = (turn: number, wrist = false) => ({ elbow: limb(turn, L.upper), hand: limb(turn, wrist ? L.fore : HELD) });

/** Arm that reaches a point given from the shoulder. `side` picks which way the elbow bends. */
export function reach(to: Point, side: 1 | -1) {
  const d = Math.min(Math.hypot(to.x, to.y), L.upper + HELD - 0.01);
  const bend = Math.acos((L.upper ** 2 + d * d - HELD ** 2) / (2 * L.upper * d)) / RAD;
  const elbow = limb(turnOf(to) + side * bend, L.upper);
  return { elbow, hand: sub(to, elbow) };
}

/** Pull-up arm: the elbows go out to the sides, so seen from here the arm looks shorter on the way. */
export function pullArm(below: number, behind: number) {
  const cos = Math.max(-1, Math.min(1, (below - HELD + 1) / L.upper));
  const elbow = { x: 15 * Math.sqrt(1 - cos * cos), y: -L.upper * cos };
  return { elbow, hand: sub({ x: behind, y: -below }, elbow) };
}

/** Where a point of the straight torso ends up when the back is rounded. Hip and shoulder stay in place. */
export function spine(x: number, y: number, curl: number): Point {
  if (Math.abs(curl) < 0.05) return { x, y };
  const c = curl * RAD;
  const chord = (2 / c) * Math.sin(c / 2);
  const u = -y / L.torso;
  const v = Math.max(0, Math.min(1, u));
  const a = c * (v - 0.5);
  const s = L.torso / chord;
  const along = (u - v) * L.torso;
  return {
    x: (s * (Math.cos(c / 2) - Math.cos(a))) / c + x * Math.cos(a) + along * Math.sin(a),
    y: (-s * (Math.sin(a) + Math.sin(c / 2))) / c + x * Math.sin(a) - along * Math.cos(a),
  };
}

export function joints(p: Pose) {
  const shoulder = limb(p.torso + 180, p.shrug ?? 0);
  const hip = limb(p.torso, L.torso);
  const leg = (l: Leg) => {
    const thigh = p.torso - l.hip;
    const shin = thigh + l.knee;
    const knee = add(hip, limb(thigh, L.thigh));
    return { thigh, shin, foot: shin + (l.point ?? 0), knee, ankle: add(knee, limb(shin, L.shin)) };
  };
  const near = leg(p);
  const elbow = add(shoulder, p.arm.elbow);
  const hand = add(elbow, p.arm.hand);
  const fixed = p.fixed === "hand" ? hand : p.fixed === "foot" ? near.ankle : p.fixed === "hip" ? hip : { x: 0, y: 0 };
  return { shoulder, hip, elbow, hand, near, far: p.far ? leg(p.far) : near, move: sub(p.at ?? { x: 0, y: 0 }, fixed) };
}

/** Centre of mass, from the usual share of body weight per body part. */
export function centreOfMass(p: Pose): Point {
  const j = joints(p);
  const mid = (a: Point, b: Point, t = 0.45): Point => ({ x: lerp(a.x, b.x, t), y: lerp(a.y, b.y, t) });
  const parts: [number, Point][] = [
    [0.08, limb(p.torso + (p.head ?? 0) * 0.5, -18)],
    [0.5, mid({ x: 0, y: 0 }, j.hip, 0.55)],
    [0.055, mid(j.shoulder, j.elbow)],
    [0.045, mid(j.elbow, j.hand, 0.6)],
    ...[j.near, j.far].flatMap((l): [number, Point][] => [[0.1, mid(j.hip, l.knee)], [0.046, mid(l.knee, l.ankle)], [0.014, l.ankle]]),
  ];
  const sum = parts.reduce((a, [m]) => a + m, 0);
  return add(j.move, { x: parts.reduce((a, [m, q]) => a + m * q.x, 0) / sum, y: parts.reduce((a, [m, q]) => a + m * q.y, 0) / sum });
}

/** Finds the one angle that puts the centre of mass over (or under) `x`, so a pose could really be held. */
export function balanced(pose: (angle: number) => Pose, from: number, to: number, x = 0): Pose {
  let lo = from;
  let hi = to;
  const off = (a: number) => centreOfMass(pose(a)).x - x;
  const sign = Math.sign(off(lo));
  if (sign === Math.sign(off(hi))) return pose(Math.abs(off(lo)) < Math.abs(off(hi)) ? lo : hi);
  for (let i = 0; i < 24; i++) {
    const m = (lo + hi) / 2;
    if (Math.sign(off(m)) === sign) lo = m;
    else hi = m;
  }
  return pose((lo + hi) / 2);
}
