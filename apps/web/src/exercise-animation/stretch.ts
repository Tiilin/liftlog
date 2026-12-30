/** Stretches for after a workout, drawn like the yoga poses. The keys work as in yoga-side.ts and yoga-front.ts. */
import type { Body } from "./animations";
import { lerp } from "./body";
import type { P } from "./ink";
import { type CalmPose, joint, type Layer, part, shoulderAt, trunkAt } from "./ink-calm";
import type { Calm } from "./yoga-front";
import type { SidePose } from "./yoga-side";

const phases = (into: string, stay: string, back: string, ms = 2800, hold = 4200): [string, number][] => [[into, ms], [stay, hold], [back, ms * 0.95], ["Breathe", 900]];
const STAND = { to: [0, -6.5] as [number, number], foot: 0 };
/** On the knee, with the back of the foot on the mat. */
const back = (x: number) => ({ to: [x, -5.4] as [number, number], foot: 178 });
const CLASPED: NonNullable<SidePose["fix"]> = (k) => { k.lace = 1; };

export const STRETCH_SIDE: SidePose[] = [
  { slug: "Calf_Stretch_Hands_Against_Wall", phases: phases("Lean in", "Heel down, breathe", "Push back"), hand: "flat", fingers: "up", wall: 38, breath: 1, keys: [
    [0, { h: [-36, -92.5], t: 12, l: { to: [6, -6.5], foot: 0 }, f: { to: [-66, -6.5], foot: 0 }, a: { to: [34, -140] } }],
    [1, { h: [-28, -89.6], t: 25, c: -2, l: { to: [6, -6.5], foot: 0 }, f: { to: [-66, -6.5], foot: 0 }, a: { to: [34, -140] } }]] },
  { slug: "Kneeling_Hip_Flexor", phases: phases("Shift forward", "Tall back, breathe", "Come back"), hand: "open", breath: 1.6, keys: [
    [0, { h: [-15, -49], t: 0, l: { to: [40, -6.5], foot: 0 }, f: back(-76), a: { to: [31, -61] } }],
    [1, { h: [5, -37.5], t: -4, c: -12, n: -2, l: { to: [40, -6.5], foot: 0 }, f: back(-76), a: { to: [40, -58] } }]] },
  { slug: "Standing_Biceps_Stretch", phases: phases("Lift the hands", "Open the chest, breathe", "Lower the hands"), hand: "clasp", breath: 2, fix: CLASPED, keys: [
    [0, { h: [0, -98], t: 0, l: STAND, a: { d: [22, 12] } }],
    [1, { h: [2, -98], t: -3, c: -18, n: -6, l: STAND, a: { d: [56, 58] } }]] },
  { slug: "Upper_Back_Stretch", phases: phases("Round the back, reach", "Reach away, breathe", "Come back up"), hand: "clasp", breath: 2.4, fix: CLASPED, keys: [
    [0, { h: [0, -98], t: 0, l: STAND, a: { d: [-30, -70] } }],
    [1, { h: [-7, -97.6], t: 9, c: 48, n: 20, l: STAND, a: { d: [-80, -86] } }]] },
  { slug: "Kneeling_Forearm_Stretch", phases: phases("Lean back", "Palms down, breathe", "Come forward"), hand: "flat", fingers: -1, breath: 1, keys: [
    [0, { h: [-51, -51.4], t: 79, c: 8, n: -4, l: back(-97), a: { to: [0, -4] } }],
    [1, { h: [-69, -47.5], t: 76, c: 8, n: 2, l: back(-97), a: { to: [0, -4] } }]] },
];

type Bones = [number, number];
const RAD = Math.PI / 180, HANG: Bones = [9, 0], HIPS: P = [0, -98.4];
const blend = (a: Bones, b: Bones, k: number): Bones => [lerp(a[0], b[0], k), lerp(a[1], b[1], k)];
const STANDING: CalmPose["legs"] = [{ ankle: [8.6, -6.5], knee: [8.8, -52.5], turn: 0.14 }, { ankle: [-8.6, -6.5], knee: [-8.8, -52.5], turn: -0.14 }];
const LEGS: Layer[] = ["leg0", "leg1"], BOX = { x: -95, y: -228, w: 200, h: 240 };
/** The angles of an arm with its elbow and wrist at two places. */
const bonesTo = (S: P, E: P, W: P, s: 1 | -1): Bones => [Math.atan2(s * (E[0] - S[0]), E[1] - S[1]) / RAD, Math.atan2(s * (W[0] - E[0]), W[1] - E[1]) / RAD];

export const STRETCH_FRONT: Calm[] = [
  { slug: "Shoulder_Stretch", alternate: true, box: BOX, phases: phases("Arm across the chest", "Shoulder down, breathe", "Let go"), pose(b: Body) {
    const k = part(b.k, 0, 0.8), hold = part(b.k, 0.25, 1);
    return { neck: [0, 0], hips: HIPS, look: 0, breath: b.breath, curve: [0, 0], legs: STANDING, order: [...LEGS, "trunk", "head", "arm0", "arm1"],
      arms: [{ elbow: 1, hand: HIPS, bones: blend(HANG, [-86, -91], k), thin: 0.3 * k },
        { elbow: -1, hand: [lerp(-22, -22, hold), lerp(-90, HIPS[1] - 42, hold)], at: [lerp(-19, -29, hold), lerp(-117, HIPS[1] - 21, hold)], way: lerp(0, -172, hold), thin: 0.3 * (1 - hold), curl: 0.8 * hold }] };
  } },
  { slug: "Triceps_Stretch", alternate: true, box: BOX, phases: phases("Hand behind the head", "Elbow up, breathe", "Let go", 3200), pose(b: Body) {
    const k = part(b.k, 0, 0.85), hold = part(b.k, 0.3, 1), T = trunkAt(HIPS, [0, 0]), up = 170, S = shoulderAt(T, 1, up), E: P = [S[0] + 32 * Math.sin(up * RAD), S[1] + 32 * Math.cos(up * RAD)];
    const S1 = shoulderAt(T, -1, 140), W: P = [E[0] - 11, E[1] + 1], E1 = joint(S1, W, 32, 26, -1), far = bonesTo(S1, E1, W, -1);
    return { neck: [0, 0], hips: HIPS, look: 0, breath: b.breath, curve: [0, 0], legs: STANDING, order: [...LEGS, "arm0", "arm1", "trunk", "head"],
      arms: [{ elbow: 1, hand: HIPS, bones: blend(HANG, [up, 336], k) }, { elbow: -1, hand: HIPS, bones: blend(HANG, far.map((x) => (x < 0 ? x + 360 : x)) as Bones, hold), curl: 0.7 * hold }] };
  } },
  { slug: "Side_Neck_Stretch", alternate: true, box: BOX, phases: phases("Tip the head", "Shoulders down, breathe", "Come back up"), pose(b: Body) {
    const k = part(b.k, 0, 0.75), tip = part(b.k, 0.3, 1);
    return { neck: [0, 0], hips: HIPS, look: 0, breath: b.breath, curve: [0, 0], nod: 24 * tip, legs: STANDING, order: [...LEGS, "trunk", "head", "arm0", "arm1"],
      arms: [{ elbow: 1, hand: HIPS, bones: blend(HANG, [138, 246], k), way: lerp(0, 298, k), thin: 0.3 * k }, { elbow: -1, hand: HIPS, bones: HANG }] };
  } },
];
