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

/**
 * Arm that reaches a point given from the shoulder. `side` picks which way the elbow bends, `wrist` is
 * for flat and open hands, and `flare` turns the elbow out to the side, in degrees.
 */
export function reach(to: Point, side: 1 | -1, { wrist = false, flare = 0 } = {}) {
  const fore = wrist ? L.fore : HELD;
  const d = Math.min(Math.hypot(to.x, to.y), L.upper + fore - 0.01);
  const bend = Math.acos((L.upper ** 2 + d * d - fore ** 2) / (2 * L.upper * d)) / RAD;
  const turn = turnOf(to);
  const out = limb(turn + side * 90, L.upper * Math.sin(bend * RAD) * Math.cos(flare * RAD));
  const elbow = add(limb(turn, L.upper * Math.cos(bend * RAD)), out);
  return { elbow, hand: sub(limb(turn, d), elbow) };
}

/** Leg whose ankle reaches a point given from the hip, knee forward. `foot` is the foot's own angle, 0 = flat. */
export function legTo(to: Point, torso: number, foot = 0): Required<Leg> {
  const bend = Math.acos(Math.min(1, Math.hypot(to.x, to.y) / (L.thigh + L.shin))) / RAD;
  const thigh = turnOf(to) - bend;
  return { hip: torso - thigh, knee: 2 * bend, point: foot - thigh - 2 * bend };
}

/** From the ankle to where the rounded tip of the toes touches the floor, for a foot at this angle. */
export const toes = (foot: number): Point => {
  const [c, s] = [Math.cos(foot * RAD), Math.sin(foot * RAD)];
  return { x: 17.4 * c - 3.8 * s, y: 17.4 * s + 3.8 * c + 2.7 };
};
const LEG = L.thigh + L.shin;
type OnToes = Required<Leg> & Pick<Pose, "torso" | "fixed" | "at">;

/** Straight body from the shoulder to toes that stay put: the feet roll over them as the body moves. */
export function plank(shoulder: Point, toe: Point): OnToes {
  let lo = 20;
  let hi = 150;
  for (let i = 0; i < 24; i++) {
    const m = (lo + hi) / 2;
    const ankle = sub(toe, toes(m));
    if (Math.hypot(ankle.x - shoulder.x, ankle.y - shoulder.y) > L.torso + LEG) lo = m;
    else hi = m;
  }
  const torso = turnOf(sub(sub(toe, toes(lo)), shoulder));
  return { torso, hip: 0, knee: 0, point: lo - torso, fixed: "shoulder", at: shoulder };
}
/** Where the toes go so that a plank from this shoulder has its feet at this angle. */
export function plankToes(shoulder: Point, foot: number): Point {
  const t = toes(foot);
  return { x: shoulder.x - Math.sqrt((L.torso + LEG) ** 2 - (shoulder.y + t.y) ** 2) + t.x, y: 0 };
}

/** Straight legs and high hips between a shoulder and an ankle that are both given. */
export function pike(shoulder: Point, ankle: Point, foot: number): OnToes {
  const to = sub(ankle, shoulder);
  const d = Math.min(Math.hypot(to.x, to.y), L.torso + LEG - 0.01);
  const torso = turnOf(to) + Math.acos((L.torso ** 2 + d * d - LEG ** 2) / (2 * L.torso * d)) / RAD;
  const hip = 180 - Math.acos((L.torso ** 2 + LEG ** 2 - d * d) / (2 * L.torso * LEG)) / RAD;
  return { torso, hip, knee: 0, point: foot - torso + hip, fixed: "shoulder", at: shoulder };
}

/** A smooth line through values given at moments: `[k, ...values]`. */
export function through(k: number, keys: number[][]): number[] {
  const last = keys.length - 1;
  let i = 0;
  while (i < last - 1 && k > keys[i + 1]![0]!) i++;
  const [a, b] = [keys[i]!, keys[i + 1]!];
  const w = b[0]! - a[0]!;
  const t = Math.max(0, Math.min(1, (k - a[0]!) / w));
  return a.slice(1).map((from, n) => {
    const to = b[n + 1]!;
    const slope = (j: number) => {
      const [p, q] = [keys[Math.max(0, j - 1)]!, keys[Math.min(last, j + 1)]!];
      return ((q[n + 1]! - p[n + 1]!) / (q[0]! - p[0]!)) * w;
    };
    const [u, v] = [t * t, t * t * t];
    return from * (2 * v - 3 * u + 1) + slope(i) * (v - 2 * u + t) + to * (3 * u - 2 * v) + slope(i + 1) * (v - u);
  });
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
