/** Yoga poses seen from the front. Right on the picture is plus. */
import type { Body, Timed } from "./animations";
import { lerp } from "./body";
import { add, mix, type P } from "./ink";
import { type CalmPose, FORE, joint, type Layer, part, SHIN, shoulderAt, THIGH, TRUNK, trunkAt, UPPER } from "./ink-calm";
import type { Box } from "./moves";
import { through } from "./poses";

/** A pose drawn flat on the picture, without depth. */
export interface Calm extends Timed {
  /** The library exercise it shows. */
  slug: string;
  /** Every other round goes to the other side. Left out for a pose that starts turned to one side. */
  alternate?: true;
  /** What the picture has to hold. */
  box: Box;
  pose: (b: Body) => CalmPose;
}

const RAD = Math.PI / 180, FEET = 66;
type Trunk = ReturnType<typeof trunkAt>;
type Bones = [number, number];
const blend = (a: Bones, b: Bones, k: number): Bones => [lerp(a[0], b[0], k), lerp(a[1], b[1], k)];
/** Angles that bring the wrist to a place. The elbow bends out (1) or in (-1). */
const armTo = (T: Trunk, s: 1 | -1, to: P, chest: number, rel: number, way = 1): Bones => {
  let u = 0, f = 0;
  for (let n = 0; n < 3; n++) { const S = shoulderAt(T, s, rel), E = joint(S, to, UPPER, FORE, -s * way); u = Math.atan2(s * (E[0] - S[0]), E[1] - S[1]) / RAD; f = Math.atan2(s * (to[0] - E[0]), to[1] - E[1]) / RAD; rel = u + s * chest; }
  return [u, f];
};
/** The same angle, written so that it is nearest to another. */
const near = (v: Bones, to: Bones): Bones => v.map((x, i) => x + 360 * Math.round((to[i]! - x) / 360)) as Bones;
const phases = (into: string, stay: string, back: string, ms = 3200, hold = 4000): [string, number][] => [[into, ms], [stay, hold], [back, ms * 0.95], ["Breathe", 900]];
/** Hips over two feet with straight legs, as high as the legs allow. */
const standing = (x: number, a0: number, right: P, left: P, most = 91.6): P => {
  let y = 0;
  for (const [s, foot] of [[1, right], [-1, left]] as const) { const hx = x + s * 8.5 * Math.cos(a0 * RAD), dy = s * 8.5 * Math.sin(a0 * RAD), d = Math.sqrt(Math.max(0, most ** 2 - (hx - foot[0]) ** 2)); y = s === 1 ? foot[1] - d - dy : Math.max(y, foot[1] - d - dy); }
  return [x, y];
};
const half = (a: P, b: P): P => mix(a, b, 0.5);
const HANG: Bones = [9, 0];
const base = (b: Body): Pick<CalmPose, "neck" | "look" | "breath"> => ({ neck: [0, 0], look: 0, breath: b.breath });
const LEGS_OVER: Layer[] = ["trunk", "head", "thigh1", "thigh0", "shin1", "shin0", "arm0", "arm1"];

/** The legs of the warrior: the front knee bent over the foot, the back leg straight. */
const warrior = (b: Body, deep = 16) => {
  const out = deep + 0.3 * b.sway, hips: P = [out, -6.5 - Math.sqrt(91.2 ** 2 - (FEET - 8.5 + out) ** 2)], front: P = [FEET, -6.5], back: P = [-FEET, -6.5];
  return { hips, legs: (T: Trunk): CalmPose["legs"] => [{ ankle: front, knee: joint(T(1, 8.5, 0), front, THIGH, THIGH, -1), turn: 1 }, { ankle: back, knee: joint(T(-1, 8.5, 0), back, THIGH, THIGH, 1), turn: -0.3 }] };
};
const WIDE: Bones = [91.5, 91.5];

const TREE: Calm = { slug: "Yoga_Tree_Pose", alternate: true, box: { x: -85, y: -240, w: 170, h: 252 }, phases: [["Breathe in", 3600], ["Stand tall, breathe", 4200], ["Breathe out", 3200], ["Stand still", 1000]],
  pose(b) {
    // First the weight goes over one foot, then the other foot climbs, and the arms rise last.
    const shift = part(b.k, 0, 0.35), climb = part(b.legs, 0.18, 0.82), rise = part(b.farLegs, 0.12, 1), sway = 0.7 * b.sway * b.k;
    const hips: P = [lerp(0, -8.4, shift) + sway * 0.6, -98.6], neck: P = [hips[0] + lerp(0, 1.2, climb) + sway * 0.5, hips[1] - TRUNK - 0.5 * b.breath];
    const hip: P = [hips[0] + 8.5, hips[1]];
    const a = lerp(0.4, 58, climb) * Math.PI / 180, knee: P = [hip[0] + THIGH * Math.sin(a) * lerp(0.9, 1, climb), hip[1] + THIGH * Math.cos(a)];
    const foot: P = [lerp(8.6, hips[0] + 5.4, part(climb, 0.1, 0.9)) + 10 * Math.sin(Math.PI * climb), lerp(-6.5, -79, climb)];
    // The arms turn at the shoulder and the elbow, so the elbow never changes side at once. The forearm folds in over the head last.
    const lift = lerp(11, 168, rise), fold = lerp(-9, 53.3, part(rise, 0.1, 1) * 0.35 + 0.65 * part(rise, 0.35, 1)), bones: [number, number] = [lift, lift + fold];
    return { hips, neck, tip: -3 * climb, look: 0, breath: b.breath, arms: [{ hand: neck, elbow: 1, bones, palm: part(rise, 0.45, 1) }, { hand: neck, elbow: -1, bones, palm: part(rise, 0.45, 1) }],
      legs: [{ ankle: foot, knee, turn: 0.14, rest: climb }, { ankle: [-8.6, -6.5], knee: [-8.8 + sway * 0.4, -52.5], turn: -0.14 }], over: 0 };
  } };

/** The back leg stays straight all the way. */
const WARRIOR: Calm = { slug: "Yoga_Warrior_II", alternate: true, box: { x: -106, y: -186, w: 212, h: 198 }, phases: [["Breathe out and sink", 3200], ["Breathe calmly", 4200], ["Breathe in and rise", 3000], ["Breathe", 900]],
  pose(b) {
    const k = b.k, out = 16 * k + 0.4 * b.sway * k, hips: P = [out, -6.5 - Math.sqrt(91.2 ** 2 - (FEET - 8.5 + out) ** 2)], neck: P = [hips[0] - 0.6 * k, hips[1] - TRUNK - 0.6 * b.breath];
    const open = part(b.legs, -0.2, 0.75), t = lerp(38, 91.5, open) * Math.PI / 180;
    const hand = (s: 1 | -1): P => [neck[0] + s * (15.4 + 57.6 * Math.sin(t)), neck[1] + 3.4 + 57.6 * Math.cos(t) + s * 0.5 * b.sway2 * k];
    const right: P = [hips[0] + 8.5, hips[1]], left: P = [hips[0] - 8.5, hips[1]], front: P = [FEET, -6.5], back: P = [-FEET, -6.5];
    return { hips, neck, look: part(b.head, 0.2, 0.95), breath: b.breath, arms: [{ hand: hand(1), elbow: 1 }, { hand: hand(-1), elbow: -1 }],
      legs: [{ ankle: front, knee: joint(right, front, THIGH, SHIN, -1), turn: lerp(0.45, 1, part(k, 0, 0.5)) }, { ankle: back, knee: joint(left, back, THIGH, SHIN, 1), turn: lerp(-0.45, -0.3, k) }] };
  } };
export const YOGA_FRONT: Calm[] = [
  TREE, WARRIOR,
  { slug: "Yoga_Butterfly_Pose", alternate: true, box: { x: -75, y: -104, w: 150, h: 114 }, phases: phases("Let the knees sink", "Sit tall and breathe", "Knees up again"), pose(b) {
    const k = b.legs, hips: P = [0, -11], knee = (s: number): P => [s * lerp(39, 50, k), lerp(-34, -12, k) + 0.6 * b.sway * k];
    const arm = (s: 1 | -1) => ({ elbow: s, hand: [s * 11.4, -18] as P, at: [s * 27, -39 - 0.4 * b.breath] as P, way: -34, thin: 0, curl: 0.75 });
    return { ...base(b), hips, curve: [0, 0], arms: [arm(1), arm(-1)], legs: [{ ankle: [15.4, -7.8], knee: knee(1), turn: 0, point: -78, long: 0.74 }, { ankle: [-15.4, -7.8], knee: knee(-1), turn: 0, point: -78, long: 0.74 }], order: LEGS_OVER, apart: true };
  } },
  { slug: "Yoga_Lotus_Pose", box: { x: -75, y: -104, w: 150, h: 114 }, phases: phases("Feet up on the thighs", "Sit tall and breathe", "Let go", 3200, 5000), pose(b) {
    const k = b.legs, k2 = b.farLegs, hips: P = [0, -10];
    const arm = (s: 1 | -1) => ({ elbow: s, hand: [s * lerp(33, 37, k), lerp(-27, -18, k)] as P, at: [s * lerp(26, 27, k), -39.5 - 0.4 * b.breath] as P, way: lerp(48, 56, k), thin: 0, curl: 0.35 });
    const leg = (s: number, q: number) => ({ ankle: [-s * lerp(6, 14, q), lerp(-8.6, -16 - (s > 0 ? 1.5 : 0), q)] as P, knee: [s * lerp(43, 45, q), lerp(-22, -8.5, q)] as P, turn: 0, point: lerp(-74, -100, q) });
    return { ...base(b), hips, curve: [0, 0], arms: [arm(1), arm(-1)], legs: [leg(1, k2), leg(-1, k)], order: LEGS_OVER, seat: true };
  } },
  { slug: "Yoga_Half_Lord_of_the_Fishes_Pose", box: { x: -75, y: -104, w: 150, h: 114 }, phases: phases("Breathe in, turn", "Long back, breathe", "Turn back"), pose(b) {
    const k = b.k, hips: P = [0, -11], T = trunkAt(hips, [0, 0], 1, -38 * k), knee: P = [-7 + 0.3 * b.sway, -56];
    const S0 = T(1, 14.2, 48.6), S1 = T(-1, 14.2, 48.6);
    return { ...base(b), hips, curve: [0, 0], twist: -38 * k, look: -part(b.head, 0.1, 1),
      arms: [{ elbow: 1, hand: mix([4, -52], [-21, -72], k), at: mix([S0[0] + 9, -40], [-12, -48], k), way: lerp(-60, -168, k), thin: 0.4 * k },
        { elbow: -1, hand: mix([-27, -8], [-33, -5], k), at: mix([-24, -38], [S1[0] - 13, -36], k), way: 84, thin: 0.5 }],
      legs: [{ ankle: [-17, -7], knee: [42, -9.5], turn: 0, point: -88 }, { ankle: [17, -7.5], knee, turn: 0.25 }],
      order: ["arm1", "trunk", "head", "thigh0", "shin0", "thigh1", "shin1", "arm0"] };
  } },
  { slug: "Yoga_Garland_Pose", alternate: true, box: { x: -92, y: -192, w: 184, h: 204 }, phases: phases("Breathe out and sink", "Sit deep and breathe", "Stand up slowly", 3600), pose(b) {
    const k = b.k, drop = part(b.legs, 0, 1), hips: P = [0, lerp(-96.6, -23, drop)], T = trunkAt(hips, [0, 0]), pray = part(k, 0.05, 0.6);
    const arm = (s: 1 | -1) => { const S = T(s, 14.2, 48.6); return { elbow: s, at: mix([S[0] + s * 4, S[1] + 31.5], T(s, lerp(23, 20, drop), lerp(29, 24, drop)), pray), hand: mix([S[0] + s * 3.4, S[1] + 57.4], T(s, 2.6, 33), pray), way: lerp(0, -180, pray), thin: pray }; };
    const leg = (s: 1 | -1) => ({ ankle: [s * 23, -6.5] as P, knee: [s * lerp(16.5, 37, Math.sin((Math.PI / 2) * drop)), lerp(-52, -50, drop)] as P, turn: s * 0.55 });
    return { ...base(b), hips, curve: [0, 0], arms: [arm(1), arm(-1)], legs: [leg(1), leg(-1)], order: ["trunk", "head", "shin0", "shin1", "pants", "arm0", "arm1"], squat: part(drop, 0.25, 1) };
  } },
  { slug: "Yoga_Seated_Wide_Angle_Forward_Bend", alternate: true, box: { x: -112, y: -110, w: 224, h: 122 }, phases: phases("Breathe out and fold", "Sink deeper, breathe", "Roll up slowly", 3600), pose(b) {
    const k = b.k, hips: P = [0, -11], tall = lerp(1, 0.46, k) + 0.008 * b.breath, T = trunkAt(hips, [0, 0], tall);
    const arm = (s: 1 | -1) => { const S = T(s, 14.2, 48.6); return { elbow: s, at: mix([S[0] + s * 8, S[1] + 29], [s * 33, -15], k), hand: mix([s * 24, -15.5], [s * 17, -5], k), way: lerp(10, -78, k), thin: lerp(0, 0.6, k) }; };
    const leg = (s: 1 | -1) => { const H = T(s, 8.5, 0), N: P = [s * 88, -8.6]; return { ankle: N, knee: add(half(H, N), [0, -1.5]), turn: s * 0.75, sole: 90 }; };
    return { ...base(b), hips, curve: [0, 0], tall, bow: part(b.head, 0.05, 1), arms: [arm(1), arm(-1)], legs: [leg(1), leg(-1)], order: ["leg0", "leg1", "trunk", "head", "arm0", "arm1"], apart: true };
  } },
  { slug: "Yoga_Eagle_Pose", alternate: true, box: { x: -88, y: -192, w: 176, h: 204 }, phases: phases("Cross the leg over and hook", "Balance and breathe", "Unwrap slowly", 4600, 3600), pose(b) {
    const w = part(b.legs, 0, 1), a = part(b.k, 0.05, 1), sway = 0.6 * b.sway * b.k, hips: P = [lerp(0, 1.5, w) + sway, lerp(-98.4, -88, w)], curve: P = [0, 0], T = trunkAt(hips, curve);
    // The arms open wide and come together in a big hug, one elbow under the other, and the forearms cross last.
    const arm = (s: 1 | -1) => { const under = s === 1, [ex, eu, wx, wu, way] = through(a, [[0, 18.4, 17, 18.4, -9, 0], [0.32, 40, 30, 63, 20, 66], [0.58, 34, 43, 52, 61, 132], [0.8, 14, under ? 35 : 40, 19, 61, 166], [1, under ? 3 : 1.4, under ? 34 : 40, under ? -5 : -3.4, under ? 60 : 63, 184]]) as [number, number, number, number, number];
      return { elbow: s, at: T(s, ex, eu), hand: T(s, wx, wu), way, thin: 0.8 * part(a, 0.45, 1) }; };
    // The whole leg swings over in front of the other one. Only when the shin is clear of it on the far side does it go behind and hook.
    const c = b.legs, [kx, ky, ax, ay, sole] = through(c, [[0, 8.8, -52.5, 8.6, -6.5, 0], [0.22, 7, -62, 9, -21, 4], [0.42, -7, -64, -12, -34, -12], [0.6, -14.5, -58.5, -27, -33, -26], [0.8, -12.5, -56, -10, -28, 14], [1, -11, -55, 9, -27, 38]]) as [number, number, number, number, number], stand = part(c, 0, 0.5);
    return { ...base(b), hips, curve, arms: [arm(1), arm(-1)],
      legs: [{ ankle: [ax, ay], knee: [kx, ky], turn: 0.14, sole }, { ankle: [lerp(-8.6, -1, stand), -6.5], knee: [lerp(-8.8, 0.5, stand) + sway * 0.4, lerp(-52.5, -47.5, w)], turn: -0.14 }],
      order: [...(c < 0.6 ? ["leg1", "shin0"] : ["shin0", "leg1"]) as Layer[], "thigh0", "trunk", "head", "arm0", "arm1"], knees: [part(c, 0.6, 1), 0] };
  } },
  { slug: "Yoga_Extended_Hand_to_Toe_Pose", alternate: true, box: { x: -88, y: -192, w: 198, h: 204 }, phases: phases("Lift, take the foot, stretch", "Stand tall and breathe", "Bend and lower", 4200, 3600), pose(b) {
    const k = b.legs, shift = part(k, 0, 0.3), up = part(k, 0.05, 0.62), out = part(k, 0.48, 1), sway = 0.6 * b.sway * b.k, lean = lerp(0, -5, out), hips: P = [lerp(0, -8.2, shift) + sway, -98.4], curve: P = [-7 * up, lean], T = trunkAt(hips, curve), H = T(1, 8.5, 0);
    const th = lerp(lerp(0.1, 128, up), 110, out), sh = lerp(lerp(0, -6, up), 110, out), long = lerp(1, 0.86, part(k, 0.1, 0.8)), knee: P = [H[0] + THIGH * long * Math.sin(th * RAD), H[1] + THIGH * long * Math.cos(th * RAD)], ankle: P = [knee[0] + THIGH * long * Math.sin(sh * RAD), knee[1] + THIGH * long * Math.cos(sh * RAD)];
    const foot: P = [ankle[0] + 4 * out, ankle[1] - 5], reach = near(armTo(T, 1, foot, lean, 60), [60, 60]), hold = part(k, 0.02, 0.5);
    const waist = near(armTo(T, -1, T(-1, 15.5, 12), lean, 40), [40, -40]);
    return { ...base(b), hips, curve, nod: -0.6 * lean, arms: [{ elbow: 1, hand: foot, bones: blend(HANG, reach, hold), thin: 0.2 }, { elbow: -1, hand: hips, bones: blend(HANG, waist, part(b.k, 0, 0.6)), way: lerp(0, -62, part(b.k, 0, 0.6)), thin: 0.3 }],
      legs: [{ ankle, knee, turn: lerp(0.2, -0.75, part(k, 0.3, 1)), sole: lerp(0, 106, part(k, 0.45, 1)) }, { ankle: [-8.6, -6.5], knee: half(T(-1, 8.5, 0), [-8.6, -6.5]), turn: -0.2 }], order: ["leg1", "leg0", "trunk", "head", "arm0", "arm1"] };
  } },
  { slug: "Yoga_Extended_Side_Angle_Pose", box: { x: -104, y: -194, w: 236, h: 206 }, phases: phases("Breathe out, lean over", "Long side, breathe", "Breathe in and rise", 3400), pose(b) {
    const k = b.k, { hips, legs } = warrior(b), curve: P = [lerp(0, 42, k), lerp(0, 70, k) - 0.5 * b.breath * k], T = trunkAt(hips, curve);
    const down = near(armTo(trunkAt(hips, [42, 70]), 1, [47, -17], 70, 0, -1), [0, 0]), t = part(k, 0, 0.9);
    return { ...base(b), hips, curve, nod: -6 * k, look: lerp(1, -1, part(b.head, 0.2, 0.95)), arms: [{ elbow: 1, hand: hips, bones: blend(WIDE, down, t) }, { elbow: -1, hand: hips, bones: blend(WIDE, [241, 245], part(k, 0.1, 1)) }], legs: legs(T) };
  } },
  { slug: "Yoga_Reverse_Warrior", box: { x: -106, y: -204, w: 212, h: 216 }, phases: phases("Breathe in, reach up and back", "Open the side, breathe", "Come back up"), pose(b) {
    const k = b.k, { hips, legs } = warrior(b), curve: P = [lerp(0, -10, k), lerp(0, -40, k) - 0.6 * b.breath * k], T = trunkAt(hips, curve), L = legs(T), rest = near(armTo(T, -1, add(mix(L[1].knee, L[1].ankle, 0.12), [-3, -6]), curve[1], 30), [30, 30]);
    return { ...base(b), hips, curve, nod: -6 * k, look: lerp(1, 0.9, k), arms: [{ elbow: 1, hand: hips, bones: blend(WIDE, [206, 214], k) }, { elbow: -1, hand: hips, bones: blend(WIDE, rest, part(k, 0, 0.9)) }], legs: L };
  } },
  { slug: "Yoga_Triangle_Pose", alternate: true, box: { x: -107, y: -216, w: 214, h: 228 }, phases: phases("Reach out and down", "Open the chest, breathe", "Breathe in and rise", 3400), pose(b) {
    const k = b.k, right: P = [48, -6.5], left: P = [-48, -6.5], curve: P = [lerp(0, 38, k), lerp(0, 84, k) - 0.5 * b.breath * k], hips = standing(lerp(0, -10, k), curve[0], right, left), T = trunkAt(hips, curve), down = near(armTo(trunkAt(standing(-10, 38, right, left), [38, 84]), 1, [47, -30], 84, 0, -1), [0, 0]);
    return { ...base(b), hips, curve, nod: -5 * k, look: lerp(0, -0.9, part(b.head, 0.25, 0.95)), arms: [{ elbow: 1, hand: hips, bones: blend(WIDE, down, part(k, 0.15, 1)) }, { elbow: -1, hand: hips, bones: blend(WIDE, [180, 180], part(k, 0.1, 1)) }],
      legs: [{ ankle: right, knee: half(T(1, 8.5, 0), right), turn: lerp(0.45, 1, part(k, 0, 0.5)) }, { ankle: left, knee: half(T(-1, 8.5, 0), left), turn: lerp(-0.45, -0.3, k) }] };
  } },
  { slug: "Yoga_Half_Moon_Pose", alternate: true, box: { x: -124, y: -196, w: 230, h: 208 }, phases: phases("Tip over, lift the leg", "Balance and breathe", "Leg down, stand up", 4000, 3600), pose(b) {
    const k = b.legs, sway = 0.6 * b.sway * b.k, foot: P = [8.5, -6.5], curve: P = [lerp(0, 96, k), lerp(0, 118, k) - 0.4 * b.breath * k], sock: P = [lerp(8.5, 4, k) + sway, -98.4], hips: P = [sock[0] - 8.5 * Math.cos(curve[0] * RAD), sock[1] - 8.5 * Math.sin(curve[0] * RAD)], T = trunkAt(hips, curve);
    const H = T(-1, 8.5, 0), a = lerp(0, 95, k) * RAD, at = (l: number): P => [H[0] - l * Math.sin(a), H[1] + l * Math.cos(a)], last = trunkAt([4 - 8.5 * Math.cos(96 * RAD), -98.4 - 8.5 * Math.sin(96 * RAD)], [96, 118]), down = near(armTo(last, 1, [shoulderAt(last, 1, 60)[0] + 2, -19], 118, 60, -1), [0, 0]);
    return { ...base(b), hips, curve, nod: -10 * k, look: -0.8 * part(b.head, 0.4, 1), arms: [{ elbow: 1, hand: hips, bones: blend(HANG, down, part(k, 0.35, 1)) }, { elbow: -1, hand: hips, bones: blend(HANG, [180, 180], part(k, 0.15, 1)) }],
      legs: [{ ankle: foot, knee: half(T(1, 8.5, 0), foot), turn: lerp(0.2, 0.8, part(k, 0, 0.4)) }, { ankle: at(91.8), knee: at(46), turn: -0.2, sole: lerp(0, 95, k) }], order: ["leg1", "leg0", "trunk", "head", "arm0", "arm1"] };
  } },
  { slug: "Yoga_Side_Plank_Pose", box: { x: -152, y: -174, w: 214, h: 186 }, phases: phases("Lift the hips, arm up", "Strong side, breathe", "Hips down to the mat", 3200, 3600), pose(b) {
    const k = b.k, up = lerp(17, 0, k), curve: P = [lerp(46, 63, k), lerp(0, 63, k)],
      // The hand stays on the mat and the arm leans over it, so that the hips come all the way down.
      S: P = [-58 * Math.sin(up * RAD), -3.5 - 58 * Math.cos(up * RAD) + 0.3 * b.breath], O = shoulderAt(trunkAt([0, 0], curve), 1, up + curve[1]), hips: P = [S[0] - O[0], S[1] - O[1]], T = trunkAt(hips, curve);
    const low: P = [-128.2, -9], top: P = [-126, -18], a = (s: 1 | -1, N: P): P => add(half(T(s, 8.5, 0), N), [0, 1.5 * (1 - k)]);
    return { ...base(b), hips, curve, nod: lerp(6, -8, k), look: -0.35 * part(b.head, 0.2, 1), arms: [{ elbow: 1, hand: hips, bones: [up, up], way: 88, thin: 0.5 }, { elbow: -1, hand: hips, bones: blend([12, 66], [180, 180], part(b.k, 0.1, 1)) }],
      legs: [{ ankle: low, knee: a(1, low), turn: 0.15, sole: -64 }, { ankle: top, knee: a(-1, top), turn: -0.15, sole: 64 }], order: ["leg0", "leg1", "trunk", "head", "arm0", "arm1"] };
  } },
  { slug: "Yoga_Crescent_Moon_Pose", alternate: true, box: { x: -95, y: -228, w: 200, h: 240 }, phases: phases("Arms up, then lean over", "Long side, breathe", "Come back up", 3800), pose(b) {
    const k = part(b.legs, 0.3, 1), rise = part(b.farLegs, 0, 0.62), right: P = [7.4, -6.5], left: P = [-7.4, -6.5], curve: P = [-9 * k, 40 * k + 0.6 * b.breath * k], hips = standing(-15 * k, curve[0], right, left, 91.9), T = trunkAt(hips, curve);
    const lift = lerp(10, 169, rise), fold = lerp(-8, 50, part(rise, 0.1, 1) * 0.35 + 0.65 * part(rise, 0.35, 1)), arm = (s: 1 | -1) => { const c = s * curve[1]; return { elbow: s, hand: hips, bones: [lift - c, lift + fold - c] as Bones, way: lerp(lift + fold - c, 180 - c, part(rise, 0.45, 1)), thin: part(rise, 0.45, 1) }; };
    return { ...base(b), hips, curve, nod: 2 * k, arms: [arm(1), arm(-1)], legs: [{ ankle: right, knee: half(T(1, 8.5, 0), right), turn: 0.14 }, { ankle: left, knee: half(T(-1, 8.5, 0), left), turn: -0.14 }] };
  } },
];
