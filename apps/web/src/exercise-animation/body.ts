/** A body in three dimensions. x right, y down, z towards the viewer; cm on a 185 cm person. */
import { LENGTH as L, lerp } from "./poses";

export { lerp };
export type V = [number, number, number];
const RAD = Math.PI / 180;
export const add = (a: V, b: V, k = 1): V => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
export const sub = (a: V, b: V): V => add(a, b, -1);
export const mul = (a: V, k: number): V => [a[0] * k, a[1] * k, a[2] * k];
export const dot = (a: V, b: V) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a: V, b: V): V => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const len = (a: V) => Math.hypot(...a);
export const unit = (a: V): V => mul(a, 1 / (len(a) || 1));
export const mix = (a: V, b: V, k: number): V => add(mul(a, 1 - k), b, k);
/** v turned around a unit axis. */
export const spin = (v: V, axis: V, deg: number): V => {
  const c = Math.cos(deg * RAD), s = Math.sin(deg * RAD);
  return add(add(mul(v, c), cross(axis, v), s), axis, dot(axis, v) * (1 - c));
};

/** side = the body's own left (screen right when it faces us), up = towards the head, front = out of the chest. */
export interface Frame { side: V; up: V; front: V }
export const FACING: Frame = { side: [1, 0, 0], up: [0, -1, 0], front: [0, 0, 1] };
export const turned = (f: Frame, axis: V, deg: number): Frame => ({ side: spin(f.side, axis, deg), up: spin(f.up, axis, deg), front: spin(f.front, axis, deg) });

export const { upper: UPPER, fore: FORE, grip: GRIP, thigh: THIGH, shin: SHIN, torso: TORSO, sole: SOLE } = L;
const SHOULDER = 18, HIP = 9.5;

export interface Arm { hand: V; /** Which way the elbow points. */ elbow: V; kind: "grip" | "flat" | "free" | "open" | /** Fingers laced with the other hand. */ "clasp"; /** How far the fingers are laced, 0 to 1. */ lace?: number; /** Direction of what it holds, from the little finger's side, so the back of the hand stays where it is. */ along?: V; /** Fingers, for a flat hand. */ fingers?: V }
export interface Leg { ankle: V; knee: V; /** Which way the toes point and which way the sole faces. */ toes: V; sole: V }
export interface Pose3 {
  hips: V; pelvis: Frame; chest: Frame; /** Middle between the shoulders. */ shoulders: V; head?: V; shrug?: [number, number];
  /** Left (+side) then right. */
  arms: [Arm, Arm]; legs: [Leg, Leg];
}
export const mirror = (p: Pose3): Pose3 => {
  const m = (v: V): V => [-v[0], v[1], v[2]];
  const f = (a: Frame): Frame => ({ side: mul(m(a.side), -1), up: m(a.up), front: m(a.front) });
  const arm = (a: Arm): Arm => ({ ...a, hand: m(a.hand), elbow: m(a.elbow), ...(a.fingers ? { fingers: m(a.fingers) } : {}) });
  const leg = (l: Leg): Leg => ({ ankle: m(l.ankle), knee: m(l.knee), toes: m(l.toes), sole: m(l.sole) });
  return { hips: m(p.hips), shoulders: m(p.shoulders), pelvis: f(p.pelvis), chest: f(p.chest), ...(p.head ? { head: m(p.head) } : {}), ...(p.shrug ? { shrug: [p.shrug[1], p.shrug[0]] as [number, number] } : {}),
    arms: [arm(p.arms[1]), arm(p.arms[0])], legs: [leg(p.legs[1]), leg(p.legs[0])] };
};
export const shoulderOf = (p: Pose3, i: 0 | 1): V => add(add(p.shoulders, p.chest.side, i ? -SHOULDER : SHOULDER), p.chest.up, (p.shrug?.[i] ?? 0) - 1.5);
export const hipOf = (p: Pose3, i: 0 | 1): V => add(p.hips, p.pelvis.side, i ? -HIP : HIP);

/** Two bones between two points; also says how far the end misses, 0 when it is reached. */
export function bend(a: V, b: V, l1: number, l2: number, pole: V): { mid: V; end: V; miss: number } {
  const d0 = len(sub(b, a));
  const d = Math.min(d0, l1 + l2 - 0.02);
  const dir = unit(sub(b, a));
  const x = (l1 * l1 - l2 * l2 + d * d) / (2 * d);
  const h = Math.sqrt(Math.max(0, l1 * l1 - x * x));
  const out = unit(sub(pole, mul(dir, dot(pole, dir))));
  return { mid: add(add(a, dir, x), out, h), end: add(a, dir, d), miss: d0 - d };
}

export interface View { yaw: number; pitch: number }
/** Where a point lands in the picture. */
export const project = (view: View) => (v: V): [number, number] => {
  const [cy, sy, cp, sp] = [Math.cos(view.yaw * RAD), Math.sin(view.yaw * RAD), Math.cos(view.pitch * RAD), Math.sin(view.pitch * RAD)];
  const x = v[0] * cy + v[2] * sy, z = v[2] * cy - v[0] * sy;
  return [x, v[1] * cp + z * sp];
};
