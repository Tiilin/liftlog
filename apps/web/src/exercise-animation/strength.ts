/** Strength exercises as poses in three dimensions, seen at an angle from the front. x is the body's left, y is down, z is ahead of the body. */
import type { Body, Timed } from "./animations";
import { add, type Arm, bend, dot, FORE, type Frame, GRIP, type Leg, mix, mul, type Pose3, SHIN, shoulderOf, spin, sub, THIGH, turned, unit, UPPER, type V, type View } from "./body";
import type { Layers, Load } from "./ink-turned";
import { lerp, limb, type Point, through } from "./poses";

/** Benches, boxes and cable machines. */
export type Station = "bench" | "incline" | "side bench" | "tower" | "boom" | "row" | "long mat" | "box" | "track";
export interface Lift extends Timed, Layers {
  /** The library exercise it shows. */
  slug: string;
  view: View;
  /** What the picture has to hold: body, equipment and floor for the whole rep. */
  box: { x: number; y: number; w: number; h: number };
  /** The mat on the floor: half its width, and from where to where along the body. */
  mat: [half: number, from: number, to: number];
  scene?: Station;
  /** Every other rep goes to the other side. */
  alternate?: true;
  /** `ms` is how far into the rep it is. */
  pose: (b: Body, ms: number) => { pose: Pose3; load: Load };
}

/** How high the seat of a bench is. */
export const BENCH = -42;
const MAT: Lift["mat"] = [50, -44, 44];
const RAD = Math.PI / 180, at = (p: Point, x = 0): V => [x, p.y, p.x];
const frameAt = (deg: number): Frame => ({ side: [1, 0, 0], up: [0, -Math.cos(deg * RAD), Math.sin(deg * RAD)], front: [0, Math.sin(deg * RAD), Math.cos(deg * RAD)] });
const midway = (k: number) => Math.sin(Math.PI * Math.max(0, Math.min(1, k)));
const part = (k: number, a: number, b: number) => { const t = Math.max(0, Math.min(1, (k - a) / (b - a))); return t * t * (3 - 2 * t); };
type Trunk = Omit<Pose3, "arms" | "legs">;
/** Trunk at this lean on these hips, rounded by `curl`; `turn` twists the chest to its left. */
const trunk = (hip: Point, lean: number, curl: number, head: number, shrug = 0, turn = 0): Trunk => {
  const top: Point = { x: hip.x - limb(lean, 54).x, y: hip.y - limb(lean, 54).y }, chest = frameAt(lean + curl / 2), pelvis = frameAt(lean - curl / 2), up = frameAt(lean + curl / 2 + head).up;
  return { hips: at(hip), shoulders: at(top), chest: turned(chest, chest.up, turn), pelvis, head: up, shrug: [shrug, shrug] };
};
const pair = <T,>(f: (s: 1 | -1) => T): [T, T] => [f(1), f(-1)];
const bare = (t: Trunk): Pose3 => ({ ...t, arms: [] as never, legs: [] as never });
/** A foot on the floor, or tipped up on its ball by `pitch` degrees. `z` is where the ankle is when the foot is flat. */
const foot = (s: 1 | -1, z: number, wide: number, { pitch = 0, y = 0, turn = 8 } = {}): Leg => {
  const c = Math.cos(pitch * RAD), n = Math.sin(pitch * RAD), out = [s * Math.sin(turn * RAD), Math.cos(turn * RAD)] as const;
  return { ankle: [s * wide, y - 6.5 * c - 11 * n, z + 11 - 11 * c + 6.5 * n], knee: unit([out[0], -0.15, out[1]]), toes: unit([out[0] * c, n, out[1] * c]), sole: [0, c, -n] };
};
/** An arm by the angles of upper arm and forearm seen from the side (0 down, -90 ahead, 180 up, 90 back), ending this far from the middle. */
const swing = (t: Trunk, s: 1 | -1, u: number, f: number, x: number, kind: Arm["kind"] = "grip"): Arm => {
  const S = shoulderOf(bare(t), s === 1 ? 0 : 1), E = limb(u, UPPER - 0.4), H = limb(f, FORE + GRIP - 0.6), hand: V = [s * x, S[1] + E.y + H.y, S[2] + E.x + H.x];
  // A nearly straight arm still bends the right way: the elbow stays behind the line.
  return { hand, elbow: unit(add([s * 9, E.y, E.x], [0, 0, -4], Math.max(0, 1 - Math.abs(u - f) / 25))), kind };
};
/** The bar of a dumbbell held with the thumb up. */
const thumbUp = (f: number): V => { const d = limb(f, 1); return [0, -d.x, d.y]; };
const STAND: Point = { x: 0, y: -98 };
const reps = (a: string, ms: number, b: string, stay: number, c: string, ms2: number, d: string, rest: number): [string, number][] => [[a, ms], [b, stay], [c, ms2], [d, rest]];
/** A hand behind the head, or beside it, with the elbow out to the side and a little up. */
const behindHead = (t: Trunk, s: 1 | -1, [z, x, y]: V = [-7.5, 6.5, 0]): Arm => {
  const c = add(add(t.shoulders, t.chest.up, 9), unit(t.head!), 9 + y);
  return { hand: add(add(c, t.chest.front, z), t.chest.side, s * x), elbow: unit(add(add(mul(t.chest.side, s), t.chest.up, 0.7), t.chest.front, 0.25)), kind: "open" };
};
const FRONT = { yaw: 34, pitch: 7 }, CABLE = { yaw: 60, pitch: 8 };
/** Where the cable comes from. */
const PULLEY_HIGH: V = [0, -206, 80];

/** Feet flat on the floor with the ankles at `z`, this far apart, toes turned out as many degrees; the knees follow the toes. */
const stand = (z: number, wide: number, turn: number): [Leg, Leg] => pair((s) => foot(s, z, wide, { turn }));
/** How far a frog hop goes. */
export const HOP = 80;
/** When the feet leave the floor and when they land. */
const HOP_FROM = 540, HOP_TO = 900;
/** How far the picture has followed a hop, 0 to 1. */
export const travel = (ms: number) => part(ms, 1120, 2080);

const BARE_LIFTS: readonly Lift[] = [
  { slug: "Barbell_Squat", box: { x: -82, y: -188, w: 164, h: 206 }, mat: MAT, view: { yaw: 50, pitch: 8 }, legsFirst: true, hips: true, phases: [["Sit down", 1700], ["Bottom", 250], ["Stand up", 1250], ["Stand tall", 800]],
    pose(b) {
      const [x, y, lean] = through(b.k, [[0, -1, -96.6, 3], [0.35, -11, -85, 20], [0.7, -20, -65, 32], [1, -24, -48, 36]]) as [number, number, number];
      const hip = { x: x + 0.3 * b.sway, y }, t = trunk(hip, lean, -4 + 1.2 * b.breath, lerp(-2, -26, b.head));
      const bar = add(add(t.shoulders, t.chest.up, 0.6), t.chest.front, -11);
      return { pose: { ...t, legs: stand(0, 17, 10), arms: pair((s) => ({ hand: [s * 37, bar[1], bar[2]], elbow: add(add([s * 0.25, 0, 0], t.chest.up, -1), t.chest.front, -0.25), kind: "grip" })) }, load: { kind: "bar", at: bar, behind: true } };
    } },
  { slug: "Barbell_Bench_Press_-_Medium_Grip", box: { x: -98, y: -160, w: 204, h: 196 }, mat: [44, -62, 92], view: { yaw: 48, pitch: 17 }, scene: "bench", phases: [["Lower the bar", 1700], ["Touch the chest", 250], ["Press up", 1150], ["Straight arms", 750]],
    pose(b) {
      const hip = { x: 26, y: BENCH - 11 }, t = trunk(hip, -90, -9 + 1.4 * b.breath, 2);
      const S = t.shoulders, [z, h] = through(b.k, [[0, 3, 64.6], [0.5, 10, 40], [1, 13, 15.4]]) as [number, number], bar: V = [0, S[1] - h, S[2] + z + 0.3 * b.sway];
      return { pose: { ...t, legs: stand(hip.x + 45, 17, 3), arms: pair((s) => ({ hand: [s * 38, bar[1], bar[2]], elbow: [s * 0.9, 1, 0.5], kind: "grip" })) }, load: { kind: "bar", at: bar } };
    } },
  { slug: "Romanian_Deadlift", box: { x: -80, y: -188, w: 160, h: 206 }, mat: MAT, view: { yaw: 52, pitch: 9 }, legsFirst: true, phases: [["Push the hips back", 2100], ["Stretch", 300], ["Stand up", 1350], ["Stand tall", 750]],
    pose(b) {
      const [x, y, lean, bar] = through(b.k, [[0, 0, -98, 1, 14], [0.4, -13, -95.6, 28, 14], [1, -27, -88.6, 70, 12.5]]) as [number, number, number, number];
      const hip = { x: x + 0.3 * b.sway, y }, t = trunk(hip, lean, -3 + b.breath, lerp(0, -24, b.head)), S = t.shoulders;
      const far = 67.2, dz = bar - S[2], held: V = [0, S[1] + 1.5 + Math.sqrt(far ** 2 - dz ** 2 - 7 ** 2), bar];
      return { pose: { ...t, legs: stand(0, 9.5, 6), arms: pair((s) => ({ hand: [s * 25, held[1], held[2]], elbow: [s * 0.6, 0, -1], kind: "grip" })) }, load: { kind: "bar", at: held } };
    } },
  { slug: "Barbell_Curl", box: { x: -82, y: -188, w: 164, h: 206 }, mat: MAT, view: { yaw: 30, pitch: 7 }, legsFirst: true, phases: [["Curl up", 1250], ["Squeeze", 350], ["Lower slowly", 1900], ["Straight arms", 550]],
    pose(b) {
      const lean = 1 - 2.5 * midway(b.k) + 0.4 * b.sway, hip = { x: 0.6 * midway(b.k), y: -98 }, t = trunk(hip, lean, -2 + 1.4 * b.breath, -2 + 3 * b.head), S = t.shoulders;
      const E = limb(lerp(3, -10, b.k), 32.6), H = limb(lerp(-18, -141, b.k), 34.4), bar: V = [0, S[1] + 1.5 + E.y + H.y, S[2] + E.x + H.x];
      return { pose: { ...t, legs: stand(0, 11, 12), arms: pair((s) => ({ hand: [s * 22, bar[1], bar[2]], elbow: unit([s * 9, E.y, E.x + -4 * Math.max(0, 1 - b.k / 0.25) ** 2]), kind: "grip" })) }, load: { kind: "bar", at: bar } };
    } },
  { slug: "Dumbbell_Shoulder_Press", box: { x: -82, y: -228, w: 164, h: 246 }, mat: MAT, view: { yaw: 32, pitch: 7 }, legsFirst: true, phases: [["Press up", 1300], ["Straight arms", 350], ["Lower slowly", 1800], ["At the shoulders", 500]],
    pose(b) {
      const lean = -1.5 * midway(b.k) + 0.3 * b.sway, hip = { x: 0, y: -98 }, t = trunk(hip, lean, -4 + 1.4 * b.breath, -3), S = t.shoulders;
      const [out, up] = through(b.k, [[0, 35, 7], [0.4, 38, 30], [0.75, 31, 51], [1, 21, 67.4]]) as [number, number];
      return { pose: { ...t, shrug: [5 * b.k, 5 * b.k], legs: stand(0, 12, 12), arms: pair((s) => ({ hand: [s * out, S[1] - up, S[2] + lerp(7, 1, b.k)], elbow: [s * 0.8, 1, 0.35], kind: "grip" })) }, load: { kind: "dumbbells", along: [1, 0, 0] } };
    } },
  { slug: "Dumbbell_Bicep_Curl", box: { x: -71, y: -190, w: 141, h: 207 }, mat: MAT, view: { yaw: 30, pitch: 7 }, legsFirst: true, phases: reps("Curl up", 1250, "Squeeze", 350, "Lower slowly", 1900, "Straight arms", 550),
    pose(b) {
      const t = trunk({ x: 0.6 * midway(b.k), y: -98 }, 1 - 2.5 * midway(b.k) + 0.4 * b.sway, -2 + 1.4 * b.breath, -2 + 3 * b.head);
      return { pose: { ...t, legs: pair((s) => foot(s, 0, 11, { turn: 12 })), arms: pair((s) => swing(t, s, lerp(3, -8, b.k), lerp(-10, -139, b.k), 23)) }, load: { kind: "dumbbells", along: [1, 0, 0] } };
    } },
  { slug: "Hammer_Curls", box: { x: -72, y: -190, w: 143, h: 207 }, mat: MAT, view: FRONT, legsFirst: true, phases: reps("Curl up, thumbs up", 1250, "Squeeze", 350, "Lower slowly", 1900, "Straight arms", 550),
    pose(b) {
      const f = lerp(-8, -136, b.k), t = trunk({ x: 0.6 * midway(b.k), y: -98 }, 1 - 2.5 * midway(b.k) + 0.4 * b.sway, -2 + 1.4 * b.breath, -2 + 3 * b.head);
      return { pose: { ...t, legs: pair((s) => foot(s, 0, 11, { turn: 12 })), arms: pair((s) => swing(t, s, lerp(3, -8, b.k), f, 23)) }, load: { kind: "dumbbells", along: thumbUp(f) } };
    } },
  { slug: "Standing_Dumbbell_Triceps_Extension", box: { x: -71, y: -234, w: 141, h: 250 }, mat: MAT, view: { yaw: 30, pitch: 6 }, legsFirst: true, overhead: true, phases: reps("Lower behind the head", 1700, "Stretch", 300, "Press up", 1250, "Straight arms", 600),
    pose(b) {
      // The elbows open a little on the way down; the hands stay together, so the forearms lean in towards each other.
      const t = trunk(STAND, -1 + 0.3 * b.sway, -4 + 1.2 * b.breath, 4, 4), out = lerp(0.1, 0.34, b.k), fwd = lerp(0.04, 0.26, b.k), tilt = lerp(176, 66, b.k);
      const arms = pair((s): Arm => {
        const S = shoulderOf(bare(t), s === 1 ? 0 : 1), E = add(S, unit([s * out, -1, fwd]), UPPER - 0.3), dx = s * 4.4 - E[0], H = limb(tilt, Math.sqrt((FORE + GRIP - 0.3) ** 2 - dx * dx));
        return { hand: [s * 4.4, E[1] + H.y, E[2] + H.x], elbow: sub(E, S), kind: "grip" };
      }), h = mix(arms[0].hand, arms[1].hand, 0.5);
      return { pose: { ...t, legs: pair((s) => foot(s, 0, 11, { turn: 10 })), arms }, load: { kind: "single", at: add(h, [0, 1.5, 0]), along: [0, 1, 0] } };
    } },
  { slug: "Dumbbell_Side_Bend", box: { x: -65, y: -190, w: 129, h: 205 }, mat: MAT, view: { yaw: 14, pitch: 6 }, legsFirst: true, farArm: "beside", phases: reps("Bend to the side", 1700, "Stretch", 300, "Come up", 1400, "Stand tall", 600),
    pose(b) {
      // The spine bends little by little from the hips up; the weight hangs straight down.
      const a = lerp(-2, 43, b.k), Z: V = [0, 0, 1], up = turned(frameAt(0), Z, a * 1.25), low = turned(frameAt(0), Z, a * 0.12), hips: V = [-6 * b.k, -98 + 0.7 * b.k, 0];
      const t: Trunk = { hips, pelvis: low, chest: up, shoulders: add(hips, spin([0, -54, 0], Z, a * 0.7)), head: spin([0, -1, 0], Z, a * 1.15), shrug: [0, 0] }, L = shoulderOf(bare(t), 0), waist = add(hips, spin([-17.5, -14, 2], Z, a * 0.3));
      return { pose: { ...t, legs: pair((s) => foot(s, 0, 12, { turn: 10 })), arms: [{ hand: [L[0] + lerp(12, 3, b.k), L[1] + lerp(66, 67, b.k), L[2] - 1], elbow: [0.4, 0, -1], kind: "grip" }, { hand: waist, elbow: unit([-1, 0.1, -0.35]), kind: "grip" }] }, load: { kind: "dumbbells", along: [0, 0, 1], only: 0 } };
    } },
  { slug: "Standing_Dumbbell_Calf_Raise", box: { x: -71, y: -194, w: 141, h: 211 }, mat: MAT, view: { yaw: 52, pitch: 7 }, legsFirst: true, farArm: "beside", phases: reps("Rise on your toes", 1100, "Hold", 500, "Lower slowly", 1700, "Heels down", 450),
    pose(b) {
      const pitch = 36 * b.k, legs = pair((s) => foot(s, 0, 9, { pitch, turn: 5 })), t = trunk({ x: legs[0].ankle[2] * 0.7 + 1.5 * b.k + 0.3 * b.sway * b.k, y: legs[0].ankle[1] - 91.6 }, 1, -3 + 1.2 * b.breath, -2);
      return { pose: { ...t, legs, arms: pair((s) => swing(t, s, 2, -3, 23)) }, load: { kind: "dumbbells", along: [0, 0, 1] } };
    } },
  { slug: "Dumbbell_Lunges", box: { x: -82, y: -189, w: 188, h: 210 }, mat: [44, -62, 92], view: { yaw: 56, pitch: 8 }, hips: true, legsFirst: true, farArm: "beside", alternate: true, phases: reps("Step forward and sink", 1600, "Knee just above the floor", 250, "Push back", 1300, "Stand tall", 600),
    pose(b) {
      const [z, y, lean, pitch] = through(b.k, [[0, 0, -98, 1, 0], [0.55, 27, -84, 3, 26], [1, 30, -56, 7, 56]]) as [number, number, number, number], step = 64 * part(b.k, 0.02, 0.58), high = 13 * midway(part(b.k, 0.02, 0.58));
      const t = trunk({ x: z, y }, lean, -4 + b.breath * 0.8, -4 * b.k);
      return { pose: { ...t, legs: [foot(1, step, 9, { y: -high, turn: 5, pitch: -10 * midway(part(b.k, 0.1, 0.58)) }), foot(-1, 0, 9, { pitch, turn: 4 })], arms: pair((s) => swing(t, s, lerp(2, 1, b.k), -3, 24)) }, load: { kind: "dumbbells", along: [0, 0, 1] } };
    } },
  { slug: "Kettlebell_Thruster", box: { x: -72, y: -229, w: 143, h: 247 }, mat: MAT, view: { yaw: 38, pitch: 8 }, legsFirst: true, hips: true, phases: reps("Lower and squat", 2300, "Bottom", 200, "Drive up and press", 1700, "Arms straight", 600),
    pose(b) {
      const press = 1 - part(b.k, 0, 0.4), [x, y, lean] = through(part(b.k, 0.3, 1), [[0, 0, -97.4, 1], [0.35, -10, -86, 11], [0.7, -18, -65, 19], [1, -22, -48, 22]]) as [number, number, number];
      const t = { ...trunk({ x: x + 0.3 * b.sway * b.k, y }, lean, -5 + b.breath, lerp(-4, -14, b.k)), shrug: [5 * press, 5 * press] as [number, number] }, S = t.shoulders;
      const [out, up, z] = through(press, [[0, 19, 6, 17], [0.4, 27, 30, 13], [1, 19, 67, 0]]) as [number, number, number];
      return { pose: { ...t, legs: pair((s) => foot(s, 0, 17, { turn: 14 })), arms: pair((s) => ({ hand: [s * out, S[1] - up, S[2] + z], elbow: unit([s * 0.55, 1, 0.35]), kind: "grip" })) }, load: { kind: "kettlebells", along: [0, 0, 1], hang: [0.7, 0.55, 0.2] } };
    } },
  { slug: "Dumbbell_Bench_Press", box: { x: -81, y: -140, w: 184, h: 176 }, mat: [44, -62, 92], view: { yaw: 48, pitch: 17 }, scene: "bench", phases: reps("Lower the weights", 1700, "Beside the chest", 250, "Press up", 1150, "Straight arms", 750),
    pose(b) {
      const hip = { x: 26, y: BENCH - 11 }, t = trunk(hip, -90, -9 + 1.4 * b.breath, 2), S = t.shoulders, [x, z, h] = through(b.k, [[0, 20, 3, 66], [0.5, 34, 9, 44], [1, 42, 13, 17]]) as [number, number, number];
      return { pose: { ...t, legs: pair((s) => foot(s, 71, 17, { turn: 3 })), arms: pair((s) => ({ hand: [s * x, S[1] - h, S[2] + z + 0.3 * b.sway], elbow: [s * 0.9, 1, 0.5], kind: "grip" })) }, load: { kind: "dumbbells", along: [1, 0, 0] } };
    } },
  { slug: "Incline_Dumbbell_Press", box: { x: -81, y: -173, w: 183, h: 198 }, mat: [44, -62, 92], view: { yaw: 46, pitch: 10 }, scene: "incline", phases: reps("Lower the weights", 1700, "Beside the chest", 250, "Press up", 1150, "Straight arms", 750),
    pose(b) {
      const t = trunk({ x: 12, y: BENCH - 11 }, -48, -6 + 1.4 * b.breath, 6), S = t.shoulders, [x, z, h] = through(b.k, [[0, 19, 9, 66], [0.5, 34, 14, 42], [1, 41, 17, 12]]) as [number, number, number];
      return { pose: { ...t, legs: pair((s) => foot(s, 60, 16, { turn: 6 })), arms: pair((s) => ({ hand: [s * x, S[1] - h, S[2] + z + 0.3 * b.sway], elbow: [s * 0.9, 1, 0.1], kind: "grip" })) }, load: { kind: "dumbbells", along: [1, 0, 0] } };
    } },
  { slug: "Barbell_Hip_Thrust", box: { x: -85, y: -101, w: 194, h: 129 }, mat: [50, -62, 92], view: { yaw: 58, pitch: 12 }, scene: "side bench", chestOver: 1, phases: reps("Lift the hips", 1300, "Squeeze", 600, "Lower slowly", 1700, "Rest", 350),
    pose(b) {
      const S: Point = { x: -30, y: -53 }, lean = lerp(-46, -91, b.k), d = limb(lean, 54), hip = { x: S.x + d.x, y: S.y + d.y }, t = trunk(hip, lean, lerp(8, -4, b.k), lerp(10, 34, b.k)), legs = pair((s) => foot(s, 62, 15, { turn: 10 }));
      // The bar rests in the fold of the hips, as far from the belly as from the thighs.
      const knee = bend(add(t.hips, [1, 0, 0], 9.5), legs[0].ankle, THIGH, SHIN, legs[0].knee).mid, th = unit([0, knee[1] - hip.y, knee[2] - hip.x]), n1: V = [0, -th[2], th[1]], n2 = frameAt(lean).front, m = unit(add(n1, n2)), bar = add(t.hips, m, 12.6 / dot(m, n2));
      return { pose: { ...t, legs, arms: pair((s) => ({ hand: [s * 33, bar[1], bar[2]], elbow: unit([s, 0.5, -0.4]), kind: "grip" })) }, load: { kind: "bar", at: bar, lap: true } };
    } },
  { slug: "Bent_Over_Barbell_Row", box: { x: -72, y: -142, w: 156, h: 161 }, mat: MAT, view: { yaw: 50, pitch: 9 }, legsFirst: true, farArm: "behind", phases: reps("Pull to the belly", 1150, "Squeeze", 350, "Lower slowly", 1700, "Straight arms", 450),
    pose(b) {
      const t = trunk({ x: -22 + 0.2 * b.sway, y: -89 }, lerp(64, 61, b.k), -5 + b.breath, -30), S = t.shoulders, [z, h] = through(b.k, [[0, -3, 66], [0.5, -9, 42], [1, -21, 27]]) as [number, number], bar: V = [0, S[1] + h, S[2] + z];
      return { pose: { ...t, legs: pair((s) => foot(s, 0, 12, { turn: 8 })), arms: pair((s) => ({ hand: [s * 27, bar[1], bar[2]], elbow: unit([s * 0.55, -0.5, -1]), kind: "grip" })) }, load: { kind: "bar", at: bar, under: true } };
    } },
  { slug: "Triceps_Pushdown_-_Rope_Attachment", box: { x: -86, y: -218, w: 200, h: 232 }, mat: [46, -66, 106], view: { yaw: 48, pitch: 3 }, scene: "tower", legsFirst: true, phases: reps("Press down and apart", 1150, "Straight arms", 400, "Up slowly", 1700, "Bend the elbows", 350),
    pose(b) {
      const t = trunk({ x: -6, y: -97.6 }, 9, 2 + b.breath, -2), arms = pair((s) => swing(t, s, lerp(-7, 0, b.k), lerp(-128, -16, b.k), lerp(6, 20, part(b.k, 0.35, 1)))), h = mix(arms[0].hand, arms[1].hand, 0.5), knot = add(h, unit(sub(PULLEY_HIGH, h)), lerp(15, 13, b.k));
      return { pose: { ...t, legs: pair((s) => foot(s, 0, 11, { turn: 8 })), arms }, load: { kind: "cable", end: "rope", at: knot, pulley: PULLEY_HIGH } };
    } },
  { slug: "Straight-Arm_Pulldown", box: { x: -86, y: -214, w: 206, h: 236 }, mat: [46, -66, 106], view: CABLE, scene: "tower", legsFirst: true, phases: reps("Pull down in an arc", 1300, "At the thighs", 400, "Up slowly", 1800, "Stretch", 350),
    pose(b) {
      const lean = lerp(34, 22, b.k), t = trunk({ x: lerp(-24, -20, b.k), y: -96 }, lean, lerp(4, -3, b.k) + b.breath, -12, lerp(3, 0, b.k)), S = t.shoulders, a = limb(lerp(-134, -14, b.k), 65.4), h: V = [0, S[1] + 1.5 + a.y, S[2] + a.x];
      return { pose: { ...t, legs: pair((s) => foot(s, -14, 11, { turn: 8 })), arms: pair((s) => ({ hand: [s * 23, h[1], h[2]], elbow: unit([s * 1, 0.2, -0.3]), kind: "grip" })) }, load: { kind: "cable", end: "bar", at: h, pulley: PULLEY_HIGH } };
    } },
  { slug: "Seated_Cable_Rows", box: { x: -70, y: -135, w: 209, h: 157 }, mat: [40, -54, 128], view: { yaw: 72, pitch: 10 }, farArm: "hand", hips: true, legsFirst: true, scene: "row", phases: reps("Pull to the belly", 1200, "Squeeze", 400, "Reach slowly", 1800, "Stretch", 350),
    pose(b) {
      const t = trunk({ x: -20, y: -43 }, lerp(20, -5, b.k), lerp(12, -8, b.k) + b.breath, lerp(-6, 0, b.k), 0), S = t.shoulders, [z, h] = through(b.k, [[0, 62, 23], [0.5, 40, 26], [1, 15, 27]]) as [number, number], g: V = [0, S[1] + h, S[2] + z];
      return { pose: { ...t, legs: pair((s) => ({ ankle: [s * 12, -32, 67], knee: unit([s * 0.25, -1, 0.2]), toes: unit([s * 0.1, -1, 0.25]), sole: unit([0, 0.25, 1]) })), arms: pair((s) => ({ hand: [s * 6, g[1], g[2]], elbow: unit([s * 0.35, 0.5, -1]), kind: "grip" })) }, load: { kind: "cable", end: "grip", at: add(g, [0, 0, 11]), pulley: [0, -70, 114] } };
    } },
  { slug: "Cable_Crunch", box: { x: -41, y: -214, w: 195, h: 239 }, mat: [46, -14, 146], view: CABLE, legsFirst: true, headLast: true, farArm: "behind", scene: "boom", phases: reps("Curl down", 1400, "Squeeze", 450, "Up slowly", 1800, "Long back", 350),
    pose(b) {
      // Kneeling right under the pulley, so that the rope comes straight down behind the head.
      const under = 50, lean = lerp(34, 102, b.k), t = trunk({ x: under + lerp(-20, -32, b.k), y: lerp(-49.5, -46, b.k) }, lean, lerp(22, 74, b.k) + b.breath, lerp(10, 22, b.k)), { up, front, side } = t.chest, S = t.shoulders;
      const by = (s: number, x: number, y: number, z: number) => add(add(add(S, side, s * x), up, y), front, z);
      // The two halves part above the head, run tight down to the neck and bend forward over the shoulders, where the hands hold them.
      const back = lerp(-4.5, -8, b.k), high = lerp(7.5, 9, b.k), nape = by(0, 0, high, back), knot = add(nape, unit(sub(PULLEY_HIGH, nape)), 38);
      return { pose: { ...t, legs: pair((s) => ({ ankle: [s * 11, -6, under - 60], knee: [s * 0.1, 0.2, 1], toes: [0, 0.12, -1], sole: [0, -1, -0.12] })), arms: pair((s) => ({ hand: by(s, 11, lerp(1, 4, b.k), 12.5), elbow: unit(add(add([s * 0.35, 0, 0], up, -1), front, 0.5)), kind: "grip" })) }, load: { kind: "cable", end: "rope", at: knot, pulley: PULLEY_HIGH, round: (s) => [by(s, 7, high, back)] } };
    } },
  { slug: "Sit-Up", box: { x: -106, y: -104, w: 206, h: 130 }, mat: [40, -92, 86], view: { yaw: 62, pitch: 13 }, scene: "long mat", chestOver: -0.15, nearHand: "behind", farArm: "behind", phases: reps("Breathe out, curl up", 1400, "At the top", 250, "Roll down slowly", 1700, "On the floor", 350),
    pose(b) {
      const t = trunk({ x: 0, y: -11 }, through(b.k, [[0, -89], [0.4, -62], [1, -14]])[0]!, 6 + 34 * midway(b.k) + 16 * b.k + b.breath, lerp(4, 14, b.head));
      return { pose: { ...t, legs: pair((s) => foot(s, 50, 11, { turn: 4 })), arms: pair((s) => behindHead(t, s)) }, load: { kind: "none" } };
    } },
  { slug: "Air_Bike", box: { x: -106, y: -84, w: 206, h: 111 }, mat: [40, -92, 86], view: { yaw: 62, pitch: 14 }, scene: "long mat", chestOver: 1, nearHand: "beside", farArm: "behind", alternate: true, phases: reps("Elbow to the other knee", 750, "Squeeze", 200, "Switch side", 700, "Switch side", 60),
    pose(b) {
      // Left knee in, right elbow towards it; the other leg stretches out.
      const t = trunk({ x: 0, y: -11 }, lerp(-70, -66, b.k), 34 + 6 * b.k + 0.5 * b.breath, 16, 0, -22 * b.k), leg = (s: 1 | -1, th: number, sh: number): Leg => { const p = limb(th, 46), q = limb(sh, 46); return { ankle: [s * 10, -11 + p.y + q.y, p.x + q.x], knee: [s * 0.1, -1, 0.2], toes: unit([0, limb(sh - 60, 1).y, limb(sh - 60, 1).x]), sole: unit([0, limb(sh, 1).y, limb(sh, 1).x]) }; };
      return { pose: { ...t, legs: [leg(1, lerp(-172, -205, b.k), lerp(-92, -98, b.k)), leg(-1, lerp(-172, -112, b.k), lerp(-92, -102, b.k))], arms: pair((s) => behindHead(t, s, [0, 9.5, 2])) }, load: { kind: "none" } };
    } },
  { slug: "Russian_Twist", box: { x: -84, y: -99, w: 165, h: 129 }, mat: [40, -92, 86], view: { yaw: 28, pitch: 13 }, scene: "long mat", farArm: "across", alternate: true, phases: reps("Turn to the side", 900, "Pause", 200, "Back to the middle", 800, "Middle", 60),
    pose(b) {
      const turn = 40 * b.k, t = trunk({ x: -8, y: -11 }, -38, 14 + b.breath, 14, 0, turn), h = add(add(t.shoulders, t.chest.front, 46), t.chest.up, -24);
      return { pose: { ...t, legs: pair((s) => foot(s, 46, 11, { turn: 4 })), arms: pair((s) => ({ hand: add(h, t.chest.side, s * 2.6), elbow: unit(add(mul(t.chest.side, s), t.chest.up, -0.8)), kind: "grip" })) }, load: { kind: "none" } };
    } },
  { slug: "Superman", box: { x: -128, y: -59, w: 259, h: 90 }, mat: [36, -122, 126], view: { yaw: 58, pitch: 13 }, scene: "long mat", legsFirst: true, phases: reps("Lift arms and legs", 1300, "Hold", 1200, "Lower slowly", 1500, "Rest", 500),
    pose(b) {
      const t = trunk({ x: -8, y: -11.5 }, lerp(89, 76, b.k), lerp(-2, -34, b.k) + b.breath, lerp(4, -14, b.head)), a = limb(lerp(-93, -112, b.k), 62), S = t.shoulders, l = limb(lerp(90, 103, b.legs), 91);
      return { pose: { ...t, legs: pair((s) => ({ ankle: [s * 11, Math.min(-5.4, -11.5 + l.y), -8 + l.x], knee: [s * 0.1, 1, 0], toes: unit([0, 0.1 - 0.35 * b.legs, -1]), sole: unit([0, -1, -0.2]) })), arms: pair((s) => ({ hand: [s * 21, Math.min(-3.5, S[1] + a.y + 1), S[2] + a.x], elbow: unit([s, 0.2, 0]), kind: "open" })) }, load: { kind: "none" } };
    } },
  { slug: "Front_Box_Jump", box: { x: -82, y: -228, w: 214, h: 251 }, mat: [46, -62, 88], view: { yaw: 62, pitch: 10 }, scene: "box", legsFirst: true, farArm: "beside", phases: reps("Swing and jump", 1800, "Stand tall", 450, "Step down", 1700, "Get ready", 450),
    pose(b) {
      const k = b.k, up = b.into > 0.5;
      if (up) {
        const [hz, hy, lean, fz, fy, pitch, u, f] = through(k, [[0, -34, -98, 1, -34, 0, 0, 2, -8], [0.24, -48, -70, 40, -34, 0, 4, 46, 28], [0.42, -26, -100, 10, -34, -3, 42, -92, -108], [0.6, 6, -132, 22, 4, -62, 20, -122, -134], [0.78, 28, -96, 38, 38, -40, 0, -78, -92], [1, 38, -138, 1, 38, -40, 0, 2, -8]]) as [number, number, number, number, number, number, number, number];
        const t = trunk({ x: hz, y: hy }, lean, 4, -lean * 0.4);
        return { pose: { ...t, legs: pair((s) => foot(s, fz, 10, { y: fy, pitch, turn: 5 })), arms: pair((s) => swing(t, s, u, f, 24)) }, load: { kind: "none" } };
      }
      const q = 1 - k, [hz, hy, lean, u, f] = through(q, [[0, 38, -138, 1, 2, -8], [0.3, 22, -114, 16, -14, -40], [0.55, -8, -91, 14, -12, -36], [0.75, -26, -94, 6, -6, -22], [1, -34, -98, 1, 2, -8]]) as [number, number, number, number, number], one = part(q, 0.02, 0.55), two = part(q, 0.55, 0.98), t = trunk({ x: hz, y: hy }, lean, 4, -lean * 0.4);
      const step = (s: 1 | -1, g: number) => foot(s, lerp(38, -34, g), 10, { y: lerp(-40, 0, part(g, 0.35, 1)) - 9 * midway(g), turn: 5, pitch: 26 * midway(g) });
      return { pose: { ...t, legs: [step(1, two), step(-1, one)], arms: pair((s) => swing(t, s, u, f, 24)) }, load: { kind: "none" } };
    } },
  { slug: "Frog_Hops", box: { x: -92, y: -212, w: 230, h: 246 }, mat: [44, -160, 200], view: { yaw: 50, pitch: 11 }, scene: "track", farArm: "beside", legsFirst: true, hips: "hem", phases: reps("Swing and hop", 640, "In the air", 180, "Land softly", 480, "Sit deep", 900),
    pose(_, ms) {
      // Set in the world, where every hop ends HOP further on; the picture follows once the feet have landed.
      const [hz, hy, lean, pitch, u, f] = through(ms, [[0, -20, -55, 36, 0, 30, 10], [110, -21, -53, 37, 0, 34, 14], [280, -20, -49, 42, 3, 46, 26], [430, 0, -76, 35, 22, -46, -62], [HOP_FROM, 20, -97, 25, 46, -104, -114], [730, 47, -119, 20, 38, -122, -132], [HOP_TO, 69, -88, 26, -8, -98, -110], [1090, 64, -50, 42, 0, -66, -84], [1500, 60, -52, 38, 0, 4, -14], [2000, 60, -55, 36, 0, 29, 9], [2200, 60, -55, 36, 0, 30, 10]]) as [number, number, number, number, number, number];
      const a = Math.max(0, Math.min(1, (ms - HOP_FROM) / (HOP_TO - HOP_FROM))), here = -HOP / 2 - travel(ms) * HOP, t = trunk({ x: hz + here, y: hy }, lean, -4, -lean * 0.5);
      return { pose: { ...t, legs: pair((s) => foot(s, here + HOP * part(a, 0, 1), 16, { y: -34 * midway(a), pitch, turn: 16 })), arms: pair((s) => swing(t, s, u, f, 23 + 9 * part(-u, 20, 100), "open")) }, load: { kind: "none" } };
    } },
];

/** The same lift, held still at the bottom. */
const paused = (slug: string, of: string, ms: number): Lift => {
  const lift = BARE_LIFTS.find((l) => l.slug === of)!;
  return { ...lift, slug, phases: lift.phases.map(([name, time], i) => (i === 1 ? ["Hold still", ms] : [name, time])) };
};
export const LIFTS: readonly Lift[] = [...BARE_LIFTS, paused("Paused_Squat", "Barbell_Squat", 2000), paused("Paused_Bench_Press", "Barbell_Bench_Press_-_Medium_Grip", 1500)];
