/** Yoga poses seen from the side, written as a few key positions that the body glides between. Right is the body's front, up is minus, the floor is 0. */
import type { Body, Timed } from "./animations";
import { add, type Arm, bend, type Frame, FORE, GRIP, hipOf, type Leg, type Pose3, SHIN, shoulderOf, THIGH, TORSO, unit, UPPER, type V } from "./body";
import type { Box } from "./moves";
import { legTo, lerp, limb, plank, plankToes, type Point, reach, through, toes } from "./poses";

type XY = [number, number];
/** A leg by where the ankle is, or by the angles of thigh and shin: 0 down, 90 back, -90 forward, 180 up. `foot` 0 is flat on the floor. */
type LegKey = { to: XY; foot: number } | { d: XY; foot: number };
/** An arm by where the hand is (the wrist, for a hand flat on the floor), or by the angles of the upper arm and the forearm. */
type ArmKey = { to: XY } | { d: XY };
interface Key { /** How far the fingers are laced, 0 to 1. */ lace?: number; /** Hips, or the shoulders when those are what stays put. */ h?: XY; s?: XY; /** Lean: 0 upright, 90 face down, -90 on the back. */ t: number; /** Rounded back, minus is arched. */ c?: number; /** The head bent forward. */ n?: number; l: LegKey; f?: LegKey; a: ArmKey; g?: ArmKey }
export interface SidePose extends Timed { slug: string; keys: [number, Key][]; hand?: "flat" | "open" | "grip" | "clasp"; /** The near arm goes in behind the near leg. */ armUnder?: boolean; /** The far hand, when it does something else. */ hand2?: "flat" | "open" | "grip"; elbow?: 1 | -1; /** Which way they point on the floor, or up along a wall. */ fingers?: 1 | -1 | "up"; /** Where a wall stands. */ wall?: number; /** Elbows out to the sides, 0 to 1, at the start and in the pose. */ out?: XY; /** The near knee falls out towards us. */ open?: XY; /** How much the breath moves the back. */ breath?: number; fix?: (k: Key & { h: XY }, b: Body, S: XY) => void }

const RAD = Math.PI / 180, at = (p: Point, x = 0): V => [x, p.y, p.x];
const frameAt = (deg: number): Frame => ({ side: [1, 0, 0], up: [0, -Math.cos(deg * RAD), Math.sin(deg * RAD)], front: [0, Math.sin(deg * RAD), Math.cos(deg * RAD)] });
const turnOf = (x: number, y: number) => Math.atan2(-x, y) / RAD;
const near = (v: number, to: number) => { while (v - to > 180) v -= 360; while (v - to < -180) v += 360; return v; };
const hipOfKey = (k: Key): XY => { if (k.h) return k.h; const d = limb(k.t, TORSO); return [k.s![0] + d.x, k.s![1] + d.y]; };
const topOf = (h: XY, t: number): XY => { const d = limb(t, TORSO); return [h[0] - d.x, h[1] - d.y]; };
const angles = (l: LegKey, h: XY, t: number): XY => { if ("d" in l) return l.d; const q = legTo({ x: l.to[0] - h[0], y: l.to[1] - h[1] }, t); return [t - q.hip, t - q.hip + q.knee]; };
const armAngles = (a: ArmKey, S: XY, side: 1 | -1, flat: boolean): XY => { if ("d" in a) return a.d; const r = reach({ x: a.to[0] - S[0], y: a.to[1] - S[1] }, side, { wrist: flat }); return [turnOf(r.elbow.x, r.elbow.y), turnOf(r.hand.x, r.hand.y)]; };

/** Glides through the keys. A hand or foot that has a place in every key stays on the line between the places; otherwise the angles turn. */
export function sideAt(p: SidePose, b: Body): Pose3 {
  const glide = (k: number, of: (key: Key) => number[]) => through(k, p.keys.map(([at2, key]) => [at2, ...of(key)]));
  const side = p.elbow ?? 1, nearFlat = p.hand === "flat", farFlat = (p.hand2 ?? p.hand) === "flat";
  const [t, c] = glide(b.k, (q) => [q.t, q.c ?? 0]) as XY, [n] = glide(b.head, (q) => [q.n ?? 0]) as [number];
  const byShoulder = p.keys.every(([, q]) => q.s), [hx, hy] = (byShoulder ? glide(b.k, (q) => q.s!) : glide(b.k, hipOfKey)) as XY;
  const h: XY = byShoulder ? hipOfKey({ s: [hx, hy], t } as Key) : [hx, hy + 0.25 * b.breath], S = topOf(h, t);
  /** Worked-out angles turn the short way; written ones are meant as they stand. */
  const turns = (list: XY[], own: boolean[]) => { for (let i = 1; i < list.length; i++) if (!own[i]) for (const j of [0, 1] as const) list[i]![j] = near(list[i]![j], list[i - 1]![j]); return list; };
  const legKey = (pick: (q: Key) => LegKey, k: number): LegKey => {
    const foot = glide(k, (q) => [pick(q).foot])[0]!;
    if (p.keys.every(([, q]) => "to" in pick(q))) return { to: glide(k, (q) => (pick(q) as { to: XY }).to) as XY, foot };
    const list = turns(p.keys.map(([, q]) => [...angles(pick(q), hipOfKey(q), q.t)] as XY), p.keys.map(([, q]) => "d" in pick(q)));
    return { d: through(k, p.keys.map(([a], i) => [a, ...list[i]!])) as XY, foot };
  };
  const armKey = (pick: (q: Key) => ArmKey, k: number, flat: boolean): ArmKey => {
    if (p.keys.every(([, q]) => "to" in pick(q))) return { to: glide(k, (q) => (pick(q) as { to: XY }).to) as XY };
    const list = turns(p.keys.map(([, q]) => [...armAngles(pick(q), topOf(hipOfKey(q), q.t), side, flat)] as XY), p.keys.map(([, q]) => "d" in pick(q)));
    return { d: through(k, p.keys.map(([a], i) => [a, ...list[i]!])) as XY };
  };
  const now: Key & { h: XY } = { h, t, c: c + (p.breath ?? 1.4) * b.breath, n, l: legKey((q) => q.l, b.legs), f: legKey((q) => q.f ?? q.l, b.farLegs), a: armKey((q) => q.a, b.k, nearFlat), g: armKey((q) => q.g ?? q.a, lerp(b.k, b.legs, 0.35), farFlat) };
  p.fix?.(now, b, S);
  const curl = now.c!, chest = frameAt(t + curl / 2), pelvis = frameAt(t - curl / 2);
  const base = { shoulders: at({ x: S[0], y: S[1] }), hips: at({ x: h[0], y: h[1] }), chest, pelvis, head: frameAt(t + curl / 2 + now.n!).up, shrug: [1.5, 1.5] as [number, number] }, bare = { ...base, arms: [] as never, legs: [] as never };
  const arm = (i: 0 | 1): Arm => {
    const key = i ? now.a : now.g!, kind = i ? p.hand ?? "open" : p.hand2 ?? p.hand ?? "open", flat = kind === "flat", s = i ? -1 : 1, P0 = shoulderOf(bare, i), from: XY = [P0[2], P0[1]];
    const [u, f] = armAngles(key, from, side, flat), l = flat ? FORE : FORE + GRIP, e = limb(u, UPPER), w = limb(f, l);
    const hand: V = "to" in key ? at({ x: key.to[0], y: key.to[1] }, P0[0]) : add(P0, at({ x: e.x + w.x, y: e.y + w.y }));
    const mid = frameAt((u + f) / 2).front, wide = p.out ? lerp(p.out[0], p.out[1], b.k) : 0, pole: V = add([s * wide * 2, 0, 0], "to" in key ? at(e) : [0, -mid[1], -mid[2]], "to" in key ? 1 / UPPER : 1);
    return { hand, elbow: unit(pole), kind, ...(now.lace === undefined ? {} : { lace: now.lace }), fingers: p.fingers === "up" ? [0, -1, 0] : [0, 0, p.fingers ?? 1] };
  };
  const leg = (i: 0 | 1): Leg => {
    const key = i ? now.l : now.f!, s = i ? -1 : 1, x = s * 9.5, [th, sh] = angles(key, h, t), k = limb(th, THIGH), e = limb(sh, SHIN);
    const ankle: Point = "to" in key ? { x: key.to[0], y: key.to[1] } : { x: h[0] + k.x + e.x, y: h[1] + k.y + e.y }, wide = i && p.open ? lerp(p.open[0], p.open[1], b.legs) : 0, foot = frameAt(key.foot);
    return { ankle: at(ankle, x), knee: unit(add(frameAt((th + sh) / 2).front, [s, 0, 0], wide * 2)), toes: foot.front, sole: [-foot.up[0], -foot.up[1], -foot.up[2]] };
  };
  return { ...base, arms: [arm(0), arm(1)], legs: [leg(0), leg(1)] };
}

const flow = (into: string, stay: string, back: string, ms = 3000, hold = 3600, rest = 900): [string, number][] => [[into, ms], [stay, hold], [back, ms * 0.95], ["Breathe", rest]];
const STAND: LegKey = { to: [0, -6.5], foot: 0 };
/** Lying on the front or the back of the foot, toes pointing back. */
const back = (x: number): LegKey => ({ to: [x, -5.4], foot: 178 });
const S0: Point = { x: 1, y: -63 }, PT = plankToes(S0, 72), PL = plank(S0, PT), PA: XY = [PT.x - toes(72).x, -toes(72).y];
const ankleOf = (k: Key & { h: XY }): XY => { const [a, s] = angles(k.l, k.h, k.t), p = limb(a, THIGH), q = limb(s, SHIN); return [k.h[0] + p.x + q.x, k.h[1] + p.y + q.y]; };

export const YOGA_SIDE: SidePose[] = [
  { slug: "Yoga_Boat_Pose", phases: flow("Lean back and lift", "Hold and breathe", "Lower slowly", 2600), keys: [
    [0, { h: [0, -10.5], t: -16, l: { to: [46, -6.5], foot: 0 }, a: { d: [-62, -84] } }],
    [0.5, { h: [0, -10.5], t: -32, l: { d: [-138, -84], foot: -70 }, a: { d: [-74, -86] } }],
    [1, { h: [0, -10.5], t: -42, c: -4, n: 8, l: { d: [-134, -131], foot: -98 }, a: { d: [-92, -95] } }]] },
  { slug: "Yoga_Half_Boat_Pose", phases: flow("Lean back and lift", "Hold and breathe", "Lower slowly", 2400), keys: [
    [0, { h: [0, -10.5], t: -12, l: { to: [44, -6.5], foot: 0 }, a: { d: [-55, -88] } }],
    [1, { h: [0, -10.5], t: -34, c: -4, n: 6, l: { d: [-138, -86], foot: -62 }, a: { d: [-72, -98] } }]] },
  { slug: "Yoga_Bow_Pose", phases: flow("Breathe in and lift", "Breathe calmly", "Breathe out and lower"), hand: "grip", breath: 2.4, keys: [
    [0, { h: [0, -9.5], t: 80, c: -14, n: -6, l: { d: [91, 230], foot: 258 }, a: { d: [90, 90] } }],
    [1, { h: [0, -10], t: 54, c: -66, n: -22, l: { d: [111, 208], foot: 240 }, a: { d: [90, 90] } }]],
    fix: (k) => { const [x, y] = ankleOf(k); k.a = k.g = { to: [x + 1.5, y - 2] }; } },
  { slug: "Yoga_Camel_Pose", phases: flow("Open the chest, reach back", "Breathe calmly", "Come up slowly", 3200), breath: 2, keys: [
    [0, { h: [0, -51.2], t: 0, l: back(-46), a: { d: [4, -6] } }],
    [0.5, { h: [4, -51], t: -24, c: -42, n: -14, l: back(-46), a: { d: [26, 14] } }],
    [1, { h: [8.6, -50.6], t: -54, c: -84, n: -26, l: back(-46), a: { to: [-46, -13] } }]] },
  ...([["Cat_Pose", 74, 52, 76, "Breathe out, round the back"], ["Cow_Pose", -46, -44, 79, "Breathe in, open the chest"]] as const).map(([name, c, n, t, into]): SidePose => ({ slug: `Yoga_${name}`, phases: [[into, 2900], ["Stay and breathe", 1800], [name === "Cat_Pose" ? "Breathe in, back to flat" : "Breathe out, back to flat", 2700], ["Flat back", 700]], hand: "flat", keys: [
    [0, { h: [-51, -51.4], t: 78, c: 8, n: -4, l: back(-97), a: { to: [0, -4] } }],
    [1, { h: [-51, name === "Cat_Pose" ? -52 : -50.8], t, c, n, l: back(-97), a: { to: [0, -4] } }]] })),
  { slug: "Yoga_Chair_Pose", phases: flow("Sit back, arms up", "Sit deep and breathe", "Stand up"), keys: [
    [0, { h: [0, -98], t: 0, l: STAND, a: { d: [2, -6] } }],
    [1, { h: [-29, -62], t: 30, c: -8, n: -10, l: STAND, a: { d: [-152, -154] } }]] },
  { slug: "Yoga_Childs_Pose", phases: flow("Sit back on the heels", "Rest and breathe", "Come up slowly", 3400, 4600), hand: "flat", breath: 3, keys: [
    [0, { h: [-51, -51.4], t: 79, c: 8, n: 4, l: back(-97), a: { to: [15, -4] } }],
    [0.5, { h: [-81, -41], t: 82, c: 20, n: 12, l: back(-97), a: { to: [15, -4] } }],
    [1, { h: [-95.4, -21.5], t: 84, c: 34, n: 24, l: back(-97), a: { to: [15, -4] } }]] },
  { slug: "Yoga_Corpse_Pose", phases: flow("Let the legs slide out", "Rest, breathe calmly", "Bend the knees", 3400, 6400), breath: 2.4, keys: [
    [0, { h: [0, -9.6], t: -90, n: 4, l: { to: [47, -6.5], foot: 0 }, a: { d: [-88, -118] } }],
    [1, { h: [0, -9.6], t: -90, n: 2, l: { to: [91.95, -7.4], foot: -62 }, a: { d: [-81, -88] } }]] },
  { slug: "Yoga_Crescent_Lunge", phases: flow("Bend the knee, arms up", "Hold and breathe", "Rise again"), keys: [
    [0, { h: [-6, -77], t: 0, l: { to: [51, -6.5], foot: 0 }, f: { to: [-77, -19.7], foot: 60 }, a: { d: [2, -8] } }],
    [1, { h: [7, -58], t: 0, c: -10, n: -4, l: { to: [51, -6.5], foot: 0 }, f: { to: [-77, -19.7], foot: 60 }, a: { d: [-176, -180] } }]] },
  { slug: "Yoga_Crow_Pose", phases: flow("Lean forward, feet lift", "Balance and breathe", "Feet back down", 3000, 3000), hand: "flat", keys: [
    [0, { s: [0, -62], t: 62, c: 34, n: -10, l: { to: [-40, -19.7], foot: 60 }, a: { to: [0, -4] } }],
    [0.55, { s: [9, -53], t: 92, c: 44, n: -26, l: { d: [-58, 74], foot: 82 }, a: { to: [0, -4] } }],
    [1, { s: [15, -47], t: 110, c: 48, n: -40, l: { d: [-46, 104], foot: 140 }, a: { to: [0, -4] } }]] },
  { slug: "Yoga_Dolphin_Pose", phases: flow("Press the hips up", "Breathe calmly", "Lower the knees"), hand: "flat", keys: [
    [0, { s: [0, -37], t: 104, l: { to: [-120.6, -17.5], foot: 52 }, a: { d: [0, -90] } }],
    [1, { s: [-15, -33.6], t: 136, c: -8, n: 4, l: { to: [-120.6, -11], foot: 20 }, a: { d: [-27, -90] } }]],
    fix: (k) => { k.a = k.g = { to: [27, -4] }; } },
  { slug: "Yoga_Forearm_Stand", phases: flow("Lift one leg, then the other", "Balance and breathe", "Lower the legs", 3600, 3200), hand: "flat", keys: [
    [0, { s: [-8, -36], t: 128, n: -8, l: { to: [-104, -14], foot: 34 }, a: { to: [27, -4] } }],
    [0.45, { s: [-3, -36.8], t: 158, n: -16, l: { d: [122, 128], foot: 168 }, f: { d: [66, 74], foot: 118 }, a: { to: [27, -4] } }],
    [1, { s: [1, -37], t: 181, c: -8, n: -24, l: { d: [181, 180], foot: 222 }, f: { d: [179, 181], foot: 222 }, a: { to: [27, -4] } }]] },
  { slug: "Yoga_Handstand", phases: flow("Lift one leg, then the other", "Balance and breathe", "Lower the legs", 3600, 3000), hand: "flat", keys: [
    [0, { s: [-10, -62], t: 138, n: -6, l: { to: [-71.5, -14.5], foot: 34 }, a: { to: [0, -4] } }],
    [0.45, { s: [2, -63.4], t: 158, n: -14, l: { d: [124, 130], foot: 170 }, f: { d: [58, 66], foot: 110 }, a: { to: [0, -4] } }],
    [1, { s: [1, -63.8], t: 181, c: -6, n: -20, l: { d: [181, 180], foot: 222 }, f: { d: [179, 181], foot: 222 }, a: { to: [0, -4] } }]] },
  { slug: "Yoga_Forward_Bend_with_Shoulder_Opener", phases: flow("Fold, arms over the back", "Hang and breathe", "Roll up slowly", 3400), keys: [
    [0, { h: [0, -98], t: 0, l: STAND, a: { d: [26, 14] } }],
    [1, { h: [-9, -97], t: 148, c: 42, n: 10, l: STAND, a: { d: [218, 212] } }]] },
  { slug: "Yoga_Standing_Forward_Bend", phases: flow("Breathe out and fold", "Hang and breathe", "Roll up slowly", 3400), keys: [
    [0, { h: [0, -98], t: 0, l: STAND, a: { d: [2, -8] } }],
    [0.5, { h: [-8, -97], t: 74, c: 24, n: 6, l: STAND, a: { d: [0, -8] } }],
    [1, { h: [-9, -97], t: 134, c: 44, n: 14, l: STAND, a: { to: [35, -10] } }]] },
  { slug: "Yoga_Low_Lunge", phases: flow("Sink forward, arms up", "Hold and breathe", "Come back up"), breath: 2, keys: [
    [0, { h: [-15, -49], t: 0, l: { to: [40, -6.5], foot: 0 }, f: back(-76), a: { d: [-8, -30] } }],
    [1, { h: [1, -39], t: -4, c: -26, n: -10, l: { to: [40, -6.5], foot: 0 }, f: back(-76), a: { d: [-184, -188] } }]] },
  { slug: "Yoga_Pigeon_Pose", phases: flow("Cross the ankle, hands behind the thigh", "Draw it in and breathe", "Let go slowly", 3800), hand: "clasp", open: [0, 1.4], armUnder: true, keys: [
    [0, { h: [0, -10], t: -88, n: 6, l: { to: [42, -6.5], foot: 0 }, f: { to: [42, -6.5], foot: 0 }, a: { d: [-80, -246] } }],
    [0.5, { h: [0, -10], t: -87, c: 4, n: 12, l: { to: [22, -48], foot: -76 }, f: { to: [40, -8], foot: 0 }, a: { d: [-104, -128] } }],
    [1, { h: [-1, -10.5], t: -86, c: 14, n: 24, l: { to: [2, -54], foot: -112 }, f: { d: [-180, -80], foot: -68 }, a: { d: [-100, -112] } }]],
    // One hand goes through between the legs, the other one round the outside, and they meet behind the thigh that is still free.
    fix: (k, b, S) => { const [th] = angles(k.f!, k.h, k.t), m = limb(th, 21), o = limb(th + 90, 9.6), u = limb((k.a as { d: XY }).d[0], UPPER), w = limb((k.a as { d: XY }).d[1], FORE + GRIP), v = Math.min(1, Math.max(0, (b.k - 0.45) / 0.4)), g = v * v * (3 - 2 * v);
      k.lace = Math.max(0, g * 2 - 1);
      k.a = k.g = { to: [lerp(S[0] + u.x + w.x, k.h[0] + m.x + o.x, g), lerp(S[1] + u.y + w.y, k.h[1] + m.y + o.y, g)] }; } },
  { slug: "Yoga_King_Pigeon_Pose", phases: flow("Bend the back leg, reach back", "Open the chest and breathe", "Let go slowly", 3400), hand: "grip", breath: 2.4, keys: [
    [0, { h: [0, -15], t: 8, l: { d: [-83, 84], foot: 170 }, f: { d: [80, 90], foot: 178 }, a: { d: [-6, -30] } }],
    [0.5, { h: [0, -15], t: 0, c: -18, l: { d: [-83, 84], foot: 170 }, f: { d: [80, 146], foot: 190 }, a: { d: [-120, -150] } }],
    [1, { h: [0, -15], t: -10, c: -52, n: -18, l: { d: [-83, 84], foot: 170 }, f: { d: [80, 194], foot: 206 }, a: { d: [-190, -326] } }]] },
  { slug: "Yoga_Plank_Pose", phases: flow("Straighten the legs", "Hold steady and breathe", "Knees down", 2000), hand: "flat", breath: 0.8, keys: [
    [0, { s: [1, -63], t: 54.4, c: 4, n: -18, l: { to: [-125, -17.5], foot: 58 }, a: { to: [1, -4] } }],
    [1, { s: [1, -63], t: PL.torso, c: 3, n: -6, l: { to: PA, foot: 72 }, a: { to: [1, -4] } }]] },
  { slug: "Yoga_Plow_Pose", phases: flow("Roll the legs over", "Breathe calmly", "Roll back down", 3800), keys: [
    [0, { s: [0, -10.5], t: -90, n: 6, l: { d: [-91, -90], foot: -70 }, a: { d: [-87, -90] } }],
    [0.5, { s: [0, -11.5], t: -126, c: 24, n: 40, l: { d: [-206, -198], foot: -170 }, a: { d: [-87, -90] } }],
    [1, { s: [0, -15.5], t: -176, c: 26, n: 76, l: { d: [-300, -299], foot: -286 }, a: { d: [-86, -90] } }]] },
  { slug: "Yoga_Shoulder_Stand", phases: flow("Lift the hips and legs", "Long body, breathe", "Roll back down", 3800), keys: [
    [0, { s: [0, -10.5], t: -90, n: 6, l: { d: [-91, -90], foot: -70 }, a: { d: [-87, -92] } }],
    [0.5, { s: [0, -11.5], t: -132, c: 22, n: 44, l: { d: [-196, -186], foot: -160 }, a: { d: [-84, -150] } }],
    [1, { s: [0, -15], t: -177, c: 6, n: 86, l: { d: [-181, -180], foot: -142 }, a: { d: [-78, -212] } }]] },
  { slug: "Yoga_Pyramid_Pose", phases: flow("Fold over the front leg", "Breathe calmly", "Rise with a long back", 3300), keys: [
    [0, { h: [3, -90.5], t: 0, l: { to: [39, -6.5], foot: 0 }, f: { to: [-33, -6.5], foot: 0 }, a: { d: [2, -8] } }],
    [0.5, { h: [1, -90], t: 66, c: 4, n: -4, l: { to: [39, -6.5], foot: 0 }, f: { to: [-33, -6.5], foot: 0 }, a: { d: [-4, -14] } }],
    [1, { h: [-1, -90], t: 118, c: 24, n: 10, l: { to: [39, -6.5], foot: 0 }, f: { to: [-33, -6.5], foot: 0 }, a: { to: [54, -9] } }]] },
  { slug: "Yoga_Seated_Forward_Bend", phases: flow("Breathe out and fold", "Soften and breathe", "Rise again", 3400), breath: 2, keys: [
    [0, { h: [0, -10.5], t: -2, l: { to: [92, -7], foot: -88 }, a: { d: [-172, -178] } }],
    [0.5, { h: [0, -10.5], t: 34, c: 14, n: 2, l: { to: [92, -7], foot: -88 }, a: { d: [-112, -110] } }],
    [1, { h: [0, -10.5], t: 67, c: 38, n: 16, l: { to: [92, -7], foot: -88 }, a: { to: [102, -24] } }]] },
  { slug: "Yoga_Sphinx_Pose", phases: flow("Breathe in and lift", "Breathe calmly", "Breathe out and lower"), hand: "flat", out: [5, 0], breath: 2.2, keys: [
    [0, { h: [0, -9.5], t: 84, c: -6, n: 8, l: back(-92), a: { to: [74, -4] } }],
    [1, { h: [0, -9.5], t: 60, c: -46, n: -8, l: back(-92), a: { to: [74, -4] } }]] },
  { slug: "Yoga_Upward_Facing_Dog", phases: flow("Breathe in and press up", "Open the chest and breathe", "Breathe out and lower"), hand: "flat", breath: 2, keys: [
    [0, { h: [-36, -11], t: 85, c: -6, n: 4, l: back(-127), a: { to: [0, -4] } }],
    [1, { h: [-35, -21], t: 39, c: -58, n: -14, l: back(-125), a: { to: [0, -4] } }]] },
  { slug: "Yoga_Splits", phases: flow("Slide the legs apart", "Sit tall and breathe", "Slide back", 3600), keys: [
    [0, { h: [0, -44], t: 6, l: { to: [66, -7], foot: -26 }, f: back(-70.4), a: { d: [-6, -26] } }],
    [0.5, { h: [0, -30], t: 3, l: { to: [83, -7.5], foot: -48 }, f: back(-84.6), a: { d: [-88, -104] } }],
    [1, { h: [0, -12.5], t: 0, c: -8, l: { to: [91.5, -8], foot: -70 }, f: { to: [-91.5, -5.4], foot: 178 }, a: { d: [-176, -180] } }]] },
  { slug: "Yoga_Warrior_I", phases: flow("Bend the knee, arms up", "Stand strong and breathe", "Rise again"), keys: [
    [0, { h: [-8, -78.6], t: 0, l: { to: [48, -6.5], foot: 0 }, f: { to: [-64, -6.5], foot: 0 }, a: { d: [2, -8] } }],
    [1, { h: [9, -60.5], t: -2, c: -14, n: -8, l: { to: [48, -6.5], foot: 0 }, f: { to: [-64, -6.5], foot: 0 }, a: { d: [-180, -184] } }]] },
  { slug: "Yoga_Warrior_III", phases: flow("Tip forward, lift the leg", "Balance and breathe", "Come back up", 3300), keys: [
    [0, { h: [0, -98], t: 0, l: STAND, a: { d: [-172, -178] } }],
    [1, { h: [-5, -97.6], t: 85, c: -6, n: -12, l: STAND, f: { d: [91, 92], foot: 122 }, a: { d: [-93, -94] } }]] },
  { slug: "Yoga_Wheel_Pose", phases: flow("Press the hips up", "Breathe calmly", "Lower slowly", 3200, 3000), hand: "flat", breath: 2, keys: [
    [0, { h: [0, -10.5], t: -90, n: 0, l: { to: [44, -6.5], foot: 0 }, a: { to: [-66, -4] } }],
    [0.45, { h: [0, -40], t: -104, c: -40, n: -30, l: { to: [44, -6.5], foot: 0 }, a: { to: [-66, -4] } }],
    [1, { h: [-2, -79], t: -112, c: -104, n: -34, l: { to: [44, -6.5], foot: 0 }, a: { to: [-66, -4] } }]] },
  { slug: "Yoga_Wild_Thing", phases: flow("Lift the hips, open the chest", "Breathe calmly", "Lower slowly", 3200), hand: "open", hand2: "flat", fingers: -1, breath: 2, keys: [
    [0, { h: [0, -13], t: -52, n: 4, l: { to: [44, -6.5], foot: 0 }, f: { to: [80, -7], foot: -20 }, a: { d: [-60, -80] }, g: { to: [-46, -4] } }],
    [1, { h: [6, -52], t: -76, c: -58, n: -34, l: { to: [50, -6.5], foot: 0 }, f: { to: [84, -7], foot: -6 }, a: { d: [-222, -236] }, g: { to: [-46, -4] } }]] },
];

/** What a picture has to hold: the body through the whole movement, on a mat, with room for the disc behind. `last` is the pose it ends in. */
export function yogaBox(poses: Pose3[], last: Pose3): Box {
  let x0 = 1e9, x1 = -1e9, y0 = 1e9;
  for (const q of poses) {
    const spots: [V, number][] = [[q.hips, 13], [q.shoulders, 11], [add(add(q.shoulders, q.head!, 20), q.chest.up, 6), 13]];
    for (const i of [0, 1] as const) {
      const l = q.legs[i], a = q.arms[i], knee = bend(hipOf(q, i), l.ankle, THIGH, SHIN, l.knee), elbow = bend(shoulderOf(q, i), a.hand, UPPER, a.kind === "flat" ? FORE : FORE + GRIP, a.elbow);
      spots.push([knee.mid, 6], [knee.end, 6], [add(knee.end, l.toes, 20), 2], [elbow.mid, 5], [elbow.end, a.kind === "grip" ? 6 : a.kind === "flat" ? 16 : 11]);
    }
    for (const [v, r] of spots) { x0 = Math.min(x0, v[2] - r); x1 = Math.max(x1, v[2] + r); y0 = Math.min(y0, v[1] - r); }
  }
  // The pose itself comes close to the middle, also when the way there needs more room on one side.
  const middle = lerp((x0 + x1) / 2, (last.hips[2] + last.shoulders[2] + (last.legs[0].ankle[2] + last.legs[1].ankle[2]) / 2) / 3, 0.35);
  const w = Math.max(2 * Math.max(middle - x0, x1 - middle) + 14, 150, -y0 * 0.94), h = Math.max(-y0 + 16, w / 1.3);
  return { x: middle - w / 2, y: 10 - h, w, h };
}
