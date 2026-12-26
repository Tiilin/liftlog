import { add, cross, FACING, type Frame, hipOf, len, lerp, type Leg, mix, mul, type Pose3, sub, TORSO, turned, unit, type V, type View } from "./body";
import type { Move } from "./moves";
import { SIDE } from "./side";

const X: V = [1, 0, 0], Y: V = [0, 1, 0], Z: V = [0, 0, 1];
const sm = (t: number) => { const c = Math.max(0, Math.min(1, t)); return c * c * (3 - 2 * c); };
const part = (k: number, a: number, b: number) => sm((k - a) / (b - a));
const midway = (k: number) => Math.sin(Math.PI * Math.max(0, Math.min(1, k)));
const down = (l: V, f: Frame, d: number = TORSO): V => add(l, f.up, -d);
const DOWN: V = [0, 1, 0];
const FRONT: View = { yaw: 0, pitch: 0 };

const bare = (p: Omit<Pose3, "arms" | "legs">) => ({ ...p, arms: [] as never, legs: [] as never });
const deg = Math.PI / 180;
/** Values along a smooth line through `[k, ...values]`; goes on straight outside it. */
function path(k: number, keys: number[][]): number[] {
  const last = keys.length - 1;
  let i = 0;
  while (i < last - 1 && k > keys[i + 1]![0]!) i++;
  const [a, b] = [keys[i]!, keys[i + 1]!];
  const w = b[0]! - a[0]!, t = (k - a[0]!) / w;
  const slope = (j: number, c: number) => { const [p, q] = [keys[Math.max(0, j - 1)]!, keys[Math.min(last, j + 1)]!]; return ((q[c]! - p[c]!) / (q[0]! - p[0]!)) * w; };
  return a.slice(1).map((from, n) => {
    const c = n + 1;
    if (t < 0) return from + slope(i, c) * t;
    if (t > 1) return b[c]! + slope(i + 1, c) * (t - 1);
    const u = t * t, v = u * t;
    return from * (2 * v - 3 * u + 1) + slope(i, c) * (v - 2 * u + t) + b[c]! * (3 * u - 2 * v) + slope(i + 1, c) * (v - u);
  });
}

/** How far apart up and down the picture the legs of the straddle planche are, against their length. */
const SPLAY = 0.14;
/** Legs spread towards and away from us look shorter and shorter from the side. They keep their length here, and part up and down instead, as if seen from slightly above. */
function spread(p: Pose3): Pose3 {
  const lifted = sm((-Math.max(p.legs[0].ankle[1], p.legs[1].ankle[1]) - 18) / 45);
  const leg = (i: 0 | 1): Leg => {
    const l = p.legs[i], hip = hipOf(p, i), d = sub(l.ankle, hip), long = len(d);
    const y = d[1] + (i ? 1 : -1) * SPLAY * lifted * long, z = -Math.sqrt(Math.max(0, long * long - y * y));
    const turn = Math.atan2(y, -z) - Math.atan2(d[1], Math.hypot(d[0], d[2])), c = Math.cos(turn), s = Math.sin(turn);
    const along = (v: V): V => { const back = -Math.sign(v[2] || -1) * Math.hypot(v[0], v[2]); return [0, v[1] * c + back * s, v[1] * s - back * c]; };
    return { ankle: [hip[0], hip[1] + y, hip[2] + z], knee: [0, 1, 0.2], toes: along(l.toes), sole: along(l.sole) };
  };
  return { ...p, legs: [leg(0), leg(1)] };
}

/** Moves that only make sense from the front, from behind or from above, and the straddle planche, whose legs go out to the sides. */
export const FRONT_MOVES: Move[] = [
  { slug: "Calisthenics_Human_Flag", prop: "pole", view: FRONT, seen: "front", phases: [["Kick up", 2000], ["Hold", 3400], ["Lower", 2600], ["Stand by the pole", 1100]],
    pose(b) {
      const body = b.spring(1.7, 0.72);
      const hipsK = b.spring(1.5, 0.62, 40);
      const lean = lerp(20, 89, body) + 0.8 * b.sway * b.k - 3 * b.swing;
      const chest = turned(turned(FACING, Y, 10 * midway(b.k)), Z, -lean);
      // The hips lead the kick, then line up with the shoulders.
      const pelvis = turned(turned(FACING, Y, -8 * midway(b.k)), Z, -(lean + 16 * midway(b.k) + 3 * (hipsK - body) * 20 + 0.8 * b.sway2 * b.k));
      const shoulders: V = [lerp(39, 57.5, body) - 2 * midway(b.k), lerp(-126, -120, body) + 5 * midway(b.k) + 0.9 * b.breath * b.k + 4 * b.swing, 3 * midway(b.k)];
      const hips = down(shoulders, turned(FACING, Z, -(lean + 7 * midway(b.k) + 14 * (hipsK - body) - 1.5 * b.k)));
      const p = { shoulders, chest, pelvis, hips, head: turned(turned(FACING, X, -12), Z, -lerp(27, 78, b.spring(1.9, 0.85, -60))).up, shrug: [lerp(5, 2, b.k), lerp(2, -2, b.k)] as [number, number] };
      const legAt = (i: 0 | 1, k: number, foot: V): Leg => {
        const hip = hipOf(bare(p), i);
        const from = sub(foot, hip);
        const free = part(k, 0.02, 0.4);
        const a0 = Math.atan2(from[0], from[1]), a1 = (90 + (i ? -2 : 3) + 1.4 * (i ? b.sway : b.sway2) * b.k) * deg, a = lerp(a0, a1, k);
        const d = Math.min(91.7, lerp(Math.min(91.7, Math.hypot(from[0], from[1])), 91.7, part(k, 0.3, 0.95)) - (i ? 7 : 3) * midway(k) - 1.2 * b.swing);
        const dir: V = unit([Math.sin(a), Math.cos(a), (i ? -0.1 : 0.16) * midway(k)]);
        const low = -6.5 - 13 * free;
        const room = dir[1] > 0.05 ? (low - hip[1]) / dir[1] : 999;
        const ease = part(k, 0.08, 0.7);
        return { ankle: add(hip, dir, Math.min(d, Math.max(60, room))), knee: [0.15, 0, 1], toes: unit(mix(unit([i ? -0.15 : 0.35, 0, 1]), add(mul(dir, 1), Z, 0.32), ease)), sole: unit(mix(Y, add(mul(dir, 0.32), Z, -1), ease)) };
      };
      return { ...p, arms: [{ hand: [0, -172, 0], elbow: [0.2, 0.5, -1], kind: "grip" }, { hand: [0, -68, 0], elbow: [0.4, 1, -0.4], kind: "grip" }],
        legs: [legAt(0, b.spring(1.5, 0.6, 60), [97, -6.5, 6]), legAt(1, b.spring(1.35, 0.6, 190), [73, -6.5, -3])] };
    } },
  { slug: "Calisthenics_Archer_Pull_Up", prop: "bar", view: { yaw: 180, pitch: 0 }, seen: "back", zoom: 0.62, phases: [["Pull to one side", 1600], ["Chin at the hand", 450], ["Lower", 2300], ["Hang", 750]], alternate: true, other: 0.4,
    pose(b) {
      const x = b.spring(2, 0.8);
      const swing = b.spring(0.75, 0.22, 60); // Legs hang like a pendulum.
      const [sx, sy, sz, tilt, turn] = path(x, [[0, 0, 58, -3, 0, 0], [0.25, 4, 45, -7, -3, -4], [0.6, 18, 25, -10, 2, -10], [1, 31, 11, -5, 9, -14]]) as [number, number, number, number, number];
      const chest = turned(turned(turned(FACING, X, 8 * midway(b.k) + 2 * b.swing), Y, turn), Z, tilt + 0.5 * b.sway);
      const trail = 17 * (x - swing);
      const pelvis = turned(turned(turned(FACING, X, -4 * b.swing), Y, turn * 0.4), Z, tilt * 0.3 - trail * 0.5);
      const shoulders: V = [sx, sy - 2 * b.swing + 0.6 * b.breath, sz];
      const hips = add(down(shoulders, turned(turned(FACING, X, 5 * midway(b.k)), Z, tilt * 0.55 - trail * 0.35)), Z, 2 * b.swing);
      const p = { shoulders, chest, pelvis, hips, shrug: [lerp(6, -2, part(b.late(-60), 0, 0.45)), lerp(6, 2, part(b.k, 0, 0.5))] as [number, number], head: unit(add(add(chest.up, X, 0.2 * b.head), Z, 0.12 - 0.3 * midway(b.head))) };
      const leg = (i: 0 | 1, late: number): Leg => {
        const s = i ? -1 : 1;
        const lag = 17 * (x - b.spring(0.75, 0.22, 60 + late * Math.min(1, 3 * b.k)));
        const a = (lag * 0.9 + 0.8 * b.sway2) * deg;
        const cross = 0.05;
        const dir = unit([-Math.sin(a) - s * cross * 0.6, Math.cos(a), -0.26 - 0.1 * midway(b.legs) + 0.05 * b.swing]);
        return { ankle: add(hipOf(bare(p), i), dir, 87), knee: [s * 0.15, 0, 1], toes: unit([-Math.sin(a) + s * 0.1, 0.9, -0.05]), sole: [0, 0.05, -1] };
      };
      return { ...p, arms: [{ hand: [56, 0, 0], elbow: [0.5, 1, 0.3], kind: "grip" }, { hand: [-56, 0, 0], elbow: [-0.1, 1, -0.35], kind: "grip" }], legs: [leg(0, 0), leg(1, 90)] };
    } },
  { slug: "Calisthenics_Archer_Push_Up", prop: "floor", view: { yaw: 180, pitch: 52 }, seen: "back", phases: [["Lower to one side", 2100], ["Chest at the hand", 350], ["Press up", 1500], ["Straight arms", 750]], alternate: true, other: 0.4,
    pose(b) {
      const k = b.spring(2.4, 0.85), hipK = b.spring(1.7, 0.7, 70);
      const [sx, h] = path(k, [[0, 0, -53], [0.3, 6, -46], [0.7, 18.5, -30], [1, 25.5, -19]]) as [number, number];
      const x = sx + 0.4 * b.sway;
      const ease = part(k, 0, 0.4);
      const feet: V = [0, -15, -142];
      const y = h + 0.4 * b.breath + 0.5 * b.swing;
      const shoulders: V = [x, y, feet[2] + Math.sqrt(145.5 ** 2 - x * x - (y + 15) ** 2)];
      const up = unit(sub(shoulders, feet));
      const side = unit(sub(X, mul(up, up[0])));
      const f0: V = cross(up, side);
      const front = f0[1] < 0 ? mul(f0, -1) : f0;
      const body: Frame = { up, side, front };
      const chest = turned(turned(body, up, 9 * midway(b.k) + 5 * b.k), front, -5 * b.k);
      const pelvis = turned(turned(body, up, -5 * midway(b.legs) - 2 * b.k), front, 4 * hipK);
      const hips = add(add(down(shoulders, body), front, -2 + 2.2 * midway(b.legs)), side, -7 * (k - hipK) - 2.5 * b.k);
      const p = { shoulders, chest, pelvis, hips, head: unit(add(add(up, [0, -0.2 - 0.12 * b.head, 0]), X, 0.12 * b.head)), shrug: [lerp(0, 3, b.k), 0] as [number, number] };
      const leg = (i: 0 | 1): Leg => ({ ankle: [(i ? -11 : 11) + 1.6 * hipK, -15, feet[2]], knee: add(front, X, i ? -0.1 : 0.1), toes: unit([-0.08 * hipK, 1, 0.3]), sole: [0, 0.3, -1] });
      return { ...p, arms: [{ hand: [52, -4, 0], elbow: mix([0.12, -0.4, -0.95], [0.25, -0.5, -0.9], ease), kind: "flat", fingers: [lerp(0.45, 0.35, ease), 0, 1] }, { hand: [-52, -4, 0], elbow: mix([-0.12, -0.4, -0.95], [0, -0.3, -1], ease), kind: "flat", fingers: [lerp(-0.45, -0.55, ease), 0, 1] }], legs: [leg(0), leg(1)] };
    } },
  { slug: "Calisthenics_Cossack_Squat", prop: "floor", view: FRONT, seen: "front", legs: "under", armsOver: true, phases: [["Sit to one side", 2200], ["Bottom", 450], ["Push back up", 1600], ["Wide stance", 700]], alternate: true, other: 0.35,
    pose(b) {
      const k = b.spring(1.9, 0.72), chestK = b.spring(1.5, 0.7, 60);
      // Weight goes over the foot first, then the hips sit back and down.
      const [hx, hy, hz, lean] = path(k, [[0, 0, -86.5, -3, 5], [0.3, 17, -78, -9, 13], [0.65, 32, -57, -17, 25], [1, 38, -36.5, -19, 27]]) as [number, number, number, number];
      const roll = -6 * chestK + 5 * (k - chestK) * 3;
      const pelvis = turned(turned(turned(FACING, Y, 10 * k), X, -lean * 0.75), Z, -7 * midway(b.k) - 4 * k);
      const chest = turned(turned(turned(FACING, Y, 5 * chestK), X, -lean * 1.02), Z, roll + 0.6 * b.sway);
      const hips: V = [hx + 0.7 * b.sway * (1 - 0.5 * b.k), hy + 1 * b.swing + 0.3 * b.breath, hz];
      const shoulders = add(hips, unit(add(turned(turned(FACING, X, -lean), Z, -5 * k + 6 * (k - chestK) * 2).up, chest.up)), TORSO - 0.8);
      const p = { shoulders, chest, pelvis, hips, head: unit(add(add(chest.up, Z, -0.22 - 0.12 * k), X, 0.1 * k)), shrug: [0.4 * b.breath, 0.4 * b.breath] as [number, number] };
      const reach = b.spring(1.3, 0.65, 90);
      const mid = add(add(shoulders, chest.front, lerp(22, 33, reach)), chest.up, lerp(-17, -10, reach));
      const toe = part(b.spring(1.6, 0.8, 80), 0.35, 0.95);
      // Both sides are alike in the resting pose, so nothing hops when they change places.
      const ease = part(k, 0, 0.4);
      return { ...p, arms: [{ hand: add(mid, chest.side, 5.4), elbow: [0.4, 1, -0.1], kind: "grip" }, { hand: add(mid, chest.side, -5.4), elbow: [-0.4, 1, -0.1], kind: "grip" }],
        legs: [{ ankle: [51, -6.5, 0], knee: mix([0.53, -0.05, 0.85], [0.66, -0.1, 0.8], ease), toes: [lerp(0.5, 0.55, ease), 0, 0.85], sole: DOWN },
          { ankle: [-51, -6.5 - 0.8 * toe, 0], knee: unit(mix([-0.53, -0.05, 0.85], [-0.4, -0.4 * toe, 0.9], ease)), toes: unit([lerp(-0.5, -0.25, toe), -1.4 * toe, lerp(0.85, 0.6, toe)]), sole: unit([-0.75 * toe, 1, 0.35 * toe]) }] };
    } },
  { slug: "Calisthenics_Hanging_Windshield_Wipers", prop: "bar", view: FRONT, seen: "front", legs: "over", phases: [["Legs to one side", 1700], ["Pause", 350], ["Back to the middle", 1500], ["Legs up", 300]], alternate: true, rest: 0.6,
    pose(b) {
      const k = b.spring(2.2, 0.85), legK = b.spring(1.5, 0.7, 40), chestK = b.spring(1.2, 0.6, 80);
      const back = 56 + 1.5 * b.breath;
      const chest = turned(turned(turned(FACING, Y, -7 * k), X, back), Z, 11 * chestK + 0.5 * b.sway);
      const shoulders: V = [-8 * chestK, 60 - 2.5 * midway(b.k), -27];
      const hips = add(down(shoulders, turned(turned(FACING, X, back), Z, 8 * k)), Y, 1.5 * b.k);
      const pelvis = turned(turned(turned(FACING, Y, -10 * k), X, back + 24), Z, 38 * k);
      const p = { shoulders, chest, pelvis, hips, head: unit(add(add(chest.up, [0, -0.6, 0.45]), X, 0.12 * k)), shrug: [2 - 3 * k, 2 + 3 * k] as [number, number] };
      const leg = (i: 0 | 1, q: number): Leg => {
        const s = i ? -1 : 1;
        const a = (80 * q + 0.8 * b.sway2 - s * 1) * deg;
        const dir: V = unit([Math.sin(a), -Math.cos(a), 0.2 + 0.1 * midway(b.k)]);
        return { ankle: add(hipOf(bare(p), i), dir, 90.4 - 1.6 * midway(b.legs)), knee: unit([-0.2 * Math.sin(a), 0.2, -1]), toes: unit(add(mul(dir, 1), Z, -0.25)), sole: unit(add(mul(dir, 0.25), Z, 1)) };
      };
      return { ...p, arms: [{ hand: [27, 0, 0], elbow: [0.7, 0.4, 0.5], kind: "grip" }, { hand: [-27, 0, 0], elbow: [-0.7, 0.4, 0.5], kind: "grip" }], legs: [leg(0, legK), leg(1, lerp(legK, b.spring(1.5, 0.7, 130), 0.7 * Math.min(1, 3 * b.k)))] };
    } },
  { slug: "Calisthenics_Planche_Straddle", prop: "floor", view: SIDE, seen: "side", phases: [["Lean and lift the feet", 2400], ["Hold", 3400], ["Lower the feet", 2600], ["Straight arms", 1000]],
    pose(b) {
      const k = b.spring(1.8, 0.8);
      const wobble = b.k * (0.8 * b.sway + 0.3 * b.sway2);
      const lean = path(k, [[0, 4], [0.4, 22], [0.75, 35], [1, 35.5]])[0]! + wobble - 1.5 * b.swing;
      const a = lean * deg, arm = 59.7;
      const shoulders: V = [0.7 * b.sway2 * b.k, -5 - arm * Math.cos(a), arm * Math.sin(a)];
      const [angle, tuck] = path(b.spring(1.5, 0.68, 60), [[0, 120, 36], [0.35, 119, 38], [0.7, 100, 16], [1, 89.5, 1]]) as [number, number];
      const body = turned(FACING, X, -(angle + 0.6 * wobble));
      const hips = down(shoulders, body, TORSO - 0.6);
      const chest = turned(FACING, X, -(angle - 5 + 7 * b.k));
      const p = { shoulders, chest, pelvis: turned(FACING, X, -(angle - tuck - 1.5 * wobble)), hips, head: unit(add(body.up, [0, lerp(0.1, -0.5, b.head), 0])), shrug: [-1 + 0.3 * b.breath, -1 + 0.3 * b.breath] as [number, number] };
      const leg = (i: 0 | 1, q: number): Leg => {
        const s = i ? -1 : 1;
        const hip = hipOf(bare(p), i);
        const [open, lift] = path(q, [[0, 0.6, 0], [0.35, 0.62, 0.02], [0.7, 0.86, 0.68], [1, 0.97, 1]]) as [number, number];
        const height = lerp(-16 - hip[1], 1.5 - 1.8 * wobble + (i ? 1 : -1) * b.sway2 * b.k, lift) / 91.5;
        const flat = Math.sqrt(Math.max(0, 1 - height * height));
        const dir: V = unit([s * flat * Math.sin(open), height, -flat * Math.cos(open)]);
        const up = part(q, 0.35, 0.95);
        return { ankle: add(hip, dir, 91.5 - 2.5 * midway(q)), knee: [s * 0.25, 1, 0.2], toes: unit(mix([s * 0.2, 1, 0], add(mul(dir, 1), Y, 0.22), up)), sole: unit(mix([0, 0.2, -1], add(mul(dir, 0.22), Y, -1), up)) };
      };
      const x = 18.5;
      return spread({ ...p, arms: [{ hand: [x, -4, 0], elbow: [0.6, 0, -1], kind: "flat", fingers: [0.55, 0, 1] }, { hand: [-x, -4, 0], elbow: [-0.6, 0, -1], kind: "flat", fingers: [-0.55, 0, 1] }], legs: [leg(0, b.spring(1.5, 0.62, 60)), leg(1, b.spring(1.4, 0.62, 150))] });
    } },
];
