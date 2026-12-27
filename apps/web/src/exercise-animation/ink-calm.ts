/** A slim, dressed figure seen from the front, for yoga: soft outlines, almost no muscle lines, folds in the cloth. */
import { lerp } from "./body";
import { add, clamp, COLOURS, IN, layPart, mix, type P, type Part, type Pen, shape, unit, type Wear, type Worked } from "./ink";

const sm = (t: number) => { const c = clamp(t); return c * c * (3 - 2 * c); };
/** The part of the movement between two moments, as its own 0 to 1. */
export const part = (k: number, a: number, b: number) => sm((k - a) / (b - a));
/** Where a foot points on the picture: 0 at us, 1 or -1 to the side. */
interface CalmLeg { ankle: P; knee: P; turn: number; /** Sole against the other thigh, toes down. */ rest?: number; /** Where the sole faces when it isn't on the floor: 0 down, 90 out to its own side. */ sole?: number; /** A foot seen along its length, toes this way: 0 down, 90 out to its own side. */ point?: number; /** How long that foot is on the picture, 1 for its whole length. */ long?: number }
interface CalmArm { hand: P; elbow: 1 | -1; palm?: number; /** Angles of the upper arm and the forearm instead of a place for the hand: 0 hangs down, 90 points out, 180 up. */ bones?: [number, number]; /** The elbow and the wrist (`hand`) as places, for arms that come towards us. */ at?: P; /** Where the fingers point: 0 down, 90 out to its own side. */ way?: number; /** A hand seen from its edge, or flat on the floor. */ thin?: number; /** A hand with every finger drawn, resting on something: 0 stretched, 1 closed around it. */ curl?: number }
export interface CalmPose { hips: P; neck: P; /** How far the hips tip, in degrees. */ tip?: number; look: number; breath: number; arms: [CalmArm, CalmArm]; legs: [CalmLeg, CalmLeg]; over?: 0 | 1;
  /** The trunk as a curve: the way up at the hips and at the chest in degrees, plus is towards the right. The neck then follows from it. */ curve?: P;
  /** The trunk bowed towards us: 1 is its whole height, less is shorter on the picture. */ tall?: number; /** The head in front of the chest, 0 to 1. */ bow?: number;
  /** The chest turned towards the right, in degrees. */ twist?: number; /** The head tipped sideways, in degrees. */ nod?: number;
  /** What is drawn first. A leg can be split in a thigh and a shin. */ order?: Layer[]; /** How closed the line around a split knee is, 0 to 1. */ knees?: P; /** Thighs opened wide, so that their inside is seen. */ apart?: boolean; /** Sitting, so that the underside of the thigh is the seat. */ seat?: boolean; /** How deep the squat is, 0 to 1, for tights drawn in one piece ("pants"). */ squat?: number }
export type Layer = "leg0" | "leg1" | "thigh0" | "thigh1" | "shin0" | "shin1" | "pants" | "trunk" | "head" | "arm0" | "arm1";
/** Places on a curved trunk: x out to the side s, u above the hips. */
export function trunkAt(hips: P, [a0, a1]: P, tall = 1, twist = 0) {
  const angle = (u: number) => ((a0 + (a1 - a0) * sm((u + 4) / 54)) * Math.PI) / 180, line: P[] = [hips];
  for (let u = 2; u <= 56; u += 2) { const a = angle(u - 1), q = line[line.length - 1]!; line.push([q[0] + 2 * tall * Math.sin(a), q[1] - 2 * tall * Math.cos(a)]); }
  return (s: number, x: number, u: number): P => {
    const v = clamp(u / 56) * 28, i = Math.min(27, Math.floor(v)), q = mix(line[i]!, line[i + 1]!, v - i), a = angle(u), d: P = [Math.sin(a), -Math.cos(a)], over = u < 0 ? u : Math.max(0, u - 56);
    const t = ((twist * sm(u / 46)) * Math.PI) / 180, y = s * x * Math.cos(t) + 9 * Math.sin(t) * Math.max(0, 1 - (x / 15) ** 2);
    return add(add(q, d, over * tall), [-d[1], d[0]], y);
  };
}
/** Where the arm starts; the shoulder follows a raised arm. `rel` is the angle of the upper arm against the trunk. */
export const shoulderAt = (T: ReturnType<typeof trunkAt>, s: number, rel: number) => { const h = sm((rel - 70) / 98); return T(s, 14.2 - 1.8 * h, 48.6 + 2.5 * h); };
export const THIGH = 46, SHIN = 46, UPPER = 32, FORE = 26, TRUNK = 52;
/** The middle joint of two bones, bent to this side. */
export const joint = (a: P, b: P, l1: number, l2: number, way: number): P => { const d = Math.min(Math.hypot(b[0] - a[0], b[1] - a[1]), l1 + l2 - 0.01), u = unit(add(b, a, -1)), x = (l1 * l1 - l2 * l2 + d * d) / (2 * d), h = Math.sqrt(Math.max(0, l1 * l1 - x * x)); return add(add(a, u, x), [-u[1], u[0]], h * way); };

/** A finger or a toe: a rounded bar that tapers. */
const bar = (a: P, b: P, r0: number, r1: number): Path2D => { const d = unit(add(b, a, -1)), n: P = [-d[1], d[0]], e = (o: P, r: number, w: number, l: number) => add(add(o, n, r * w), d, r * l); return shape([e(a, r0, 1, 0), e(mix(a, b, 0.6), (r0 + r1) / 2, 1.06, 0), e(b, r1, 0.95, 0), e(b, r1, 0.6, 0.8), e(b, r1, 0, 1.05), e(b, r1, -0.6, 0.8), e(b, r1, -0.95, 0), e(mix(a, b, 0.6), (r0 + r1) / 2, -1.06, 0), e(a, r0, -1, 0), e(a, r0, 0, -0.9)]); };
/** The same closed line with its points spread evenly, so that two lines can turn into each other. */
const evenly = (p: P[], n = 26): P[] => {
  const q = [...p, p[0]!], far = [0]; for (let i = 1; i < q.length; i++) far.push(far[i - 1]! + Math.hypot(q[i]![0] - q[i - 1]![0], q[i]![1] - q[i - 1]![1]));
  let i = 1; return Array.from({ length: n }, (_, k) => { const d = (far[far.length - 1]! * k) / n; while (far[i]! < d) i++; return mix(q[i - 1]!, q[i]!, (d - far[i - 1]!) / Math.max(1e-6, far[i]! - far[i - 1]!)); });
};
/** The back of a hand with four fingers and a thumb. M is y towards the fingertips and x out to the little finger. */
const fingers = (M: (y: number, x: number) => P, curl: number): { skin: Path2D[]; pens: Pen[] } => {
  const reach = lerp(1, 0.5, curl), open = lerp(1, 0.75, curl), f = ([[-2.5, 7.2, -3.5], [-0.8, 8.2, -1.1], [0.9, 7.6, 1.3], [2.4, 5.9, 3.6]] as const).map(([x, l, to], n) => bar(M(6.6 - 0.3 * n, x), M(7.6 + l * reach, x + (to - x) * open), 1.12 - 0.05 * n, 0.92 - 0.04 * n));
  return { skin: [shape([M(-2, 2.2), M(0.6, 2.5), M(3.4, 3.3), M(6.4, 3.4), M(8, 2.6), M(8.6, 0), M(8.4, -2.4), M(6.4, -3.5), M(3.6, -3.3), M(0.8, -2.6), M(-2, -2.2)]), ...f, bar(M(2.4, -2.4), M(7.4 - 1.2 * curl, -5.3 + 0.8 * curl), 1.5, 1)],
    pens: [[-1.7, 9], [0.1, 9.2], [1.8, 8.4]].map(([x, y]): Pen => ({ p: [M(y! + 0.8, x! * 1.05), M(y! - 1, x!), M(y! - 2.6, x! * 0.94)], w: IN * 0.75, start: 0.9 })) };
};
export function drawCalm(ctx: CanvasRenderingContext2D, q: CalmPose, effort: number, scale: number, origin: P, { main, also }: Worked, wear: Wear, mirrored = false) {
  const X = mirrored ? -1 : 1, on = (p: P): P => [p[0] * X, p[1]];
  const hips = on(q.hips), curve: P | undefined = q.curve && [q.curve[0] * X, q.curve[1] * X], tall = q.tall ?? 1, bent = curve && trunkAt(hips, curve, tall, (q.twist ?? 0) * X), neck = bent ? bent(1, 0, 52) : on(q.neck), e = clamp((effort - 0.2) / 0.7);
  const lay = (p: Part) => layPart(ctx, { shadeTone: ["#0a0e1c", 0.15], ...p }, scale, origin, COLOURS);
  const zone = (tint: string, p: P[], much = 1) => { const first = main.includes(tint); return first || also.includes(tint) ? [{ path: shape(p), a: e * (first ? 1 : 0.7) * much, tone: first ? COLOURS.main : COLOURS.also }] : []; };
  const up = unit(add(neck, hips, -1)), tip = ((q.tip ?? 0) * X * Math.PI) / 180;
  /** x out to the side s, u above the hips. */
  const T = (s: number, x: number, u: number): P => { if (bent) return bent(s, x, u); const turn = tip * clamp(1 - u / 24), d: P = [up[0] * Math.cos(turn) - up[1] * Math.sin(turn), up[0] * Math.sin(turn) + up[1] * Math.cos(turn)]; return add(add(hips, u > 24 ? up : d, u), [-d[1], d[0]], s * x); };
  const limb = (a: P, b: P, s: number) => { const d = unit(add(b, a, -1)), l = Math.hypot(b[0] - a[0], b[1] - a[1]); return (t: number, w: number): P => add(add(a, d, t * l), [d[1] * s, -d[0] * s], w); };

  const legs = ([0, 1] as const).map((i) => {
    const s = (i ? -1 : 1) * X, l = q.legs[i], H = T(s, 8.5, 0), K = on(l.knee), N = on(l.ankle), L = limb(H, K, s), C = limb(K, N, s), rest = l.rest ?? 0, turn = l.turn * X;
    const crook = clamp(1 - (unit(add(K, H, -1))[0] * unit(add(N, K, -1))[0] + unit(add(K, H, -1))[1] * unit(add(N, K, -1))[1]));
    const split = (kind: "leg" | "thigh" | "shin") => {
      // The foot: towards us it is short and broad, turned out it is seen from the side.
      const a = Math.abs(turn), way = Math.sign(turn) || s, lifted = l.point === undefined ? sm(rest / 0.3) : 1, out = (deg: number): P => [s * Math.sin((deg * Math.PI) / 180), Math.cos((deg * Math.PI) / 180)];
      /** The foot along its length. */
      const long = (): { edge: P[]; pens: Pen[] } => {
        // Sole against the inner thigh, toes down.
        const g = l.point === undefined ? part(rest, 0, 0.5) : 1, dir = l.point !== undefined ? out(l.point) : unit(mix([way * 0.25, 1], [-s * 0.16, 1], g)), O = (y: number, x: number): P => add(add(N, dir, y), [dir[1] * s, -dir[0] * s], x);
        const len = lerp(9, 19, g);
        return { edge: [O(-6, -2.8), O(-6, 2.8), O(-1, 3.4), O(len * 0.4, 3.6), O(len * 0.75, 3.7), O(len, 2.6), O(len + 1.4, 0), O(len, -2.8), O(len * 0.7, -3.8), O(len * 0.3, -3.4), O(-2, -4)], pens: [{ p: [O(len * 0.25, 1), O(len * 0.6, 1.4)], w: IN * 0.8 }, ...[-1.6, 0, 1.5].map((x): Pen => ({ p: [O(len + 0.6, x), O(len - 2.2, x)], w: IN * 0.8, start: 1 }))] };
      };
      /** The foot from the front. */
      const flat = (): { edge: P[]; pens: Pen[]; shade: Path2D[] } => {
        const Y: P = out(l.sole ?? 0), O = (x: number, y: number): P => [N[0] + way * x * Y[1] + y * Y[0], N[1] - way * x * Y[0] + y * Y[1]], long = lerp(7, 19, a), heel = lerp(4.4, 6, a);
        return { edge: [O(-3.1, -6), O(3.1, -6), O(lerp(3.6, 5.4, a), -1.4), O(lerp(5, 11, a), 1.6), O(long, lerp(3, 3.6, a)), O(long + 0.8, 5.4), O(long * 0.7, 6.3), O(0, 6.4), O(-heel, 6), O(-heel - 0.4, 3.4), O(-3.8, -1)],
          pens: [{ p: [O(-1.4, 0.2), O(0.2, -0.9), O(1.6, 0.4)], w: IN * 0.8 }, ...[0.86, 0.66, 0.46].map((x): Pen => ({ p: [O(lerp(-heel + (long + heel) * x, long * lerp(x, 0.93, a), a), 5.9), O(lerp(-heel + (long + heel) * x, long * lerp(x, 0.9, a), a), 4)], w: IN * 0.8 * lerp(1, x > 0.8 ? 1 : 0, a), start: 1 }))], shade: [shape([O(-8, 4 + 4 * lifted), O(22, 4.8 + 4 * lifted), O(22, 9), O(-8, 9)])] };
      };
      // A foot that leaves the floor turns from one view into the other.
      const foot = (): Part => {
        if (l.point !== undefined) {
          const dir = out(l.point), z = l.long ?? 1, O = (y: number, x: number): P => add(add(N, dir, y > 0 ? y * z : y), [dir[1] * s, -dir[0] * s], x);
          return { skin: [shape([C(0.8, 2.8), C(1, 3), C(1.03, 0), C(1, -3), C(0.8, -2.8)]), shape([O(-3.6, -1.4), O(-2.4, -2.7), O(0, -3.3), O(3, -3), O(7, -2.1), O(10.6, -2.5), O(13.6, -3.7), O(16, -3.5), O(16.6, 0), O(15.4, 3), O(13, 4), O(9, 3.7), O(4, 3.5), O(0.4, 3.9), O(-1.8, 3.5), O(-3.4, 2.2), O(-4, 0.4)]),
            bar(O(15, -2.4), O(18.9, -2.5), 1.6, 1.45), bar(O(15, -0.3), O(18.7, -0.1), 1.05, 0.95), bar(O(14.6, 1.2), O(17.9, 1.6), 1, 0.9), bar(O(14, 2.5), O(16.8, 3), 0.95, 0.85), bar(O(13, 3.4), O(15.5, 4.1), 0.9, 0.8)],
            pens: [{ p: [O(17, -1.1), O(15.4, -1), O(14.2, -1.2)], w: IN * 0.8, start: 1 }, { p: [O(17, 0.7), O(15.6, 0.6)], w: IN * 0.7, start: 1 }, { p: [O(16.2, 2.2), O(15, 2)], w: IN * 0.7, start: 1 }, { p: [O(12.6, -2.2), O(9, -0.7), O(5, -0.8)], w: IN * 0.7 }, { p: [O(0.4, 2.2), O(-1.2, 1), O(-1, -0.8)], w: IN * 0.6 }],
            shade: [shape([O(-6, 1), O(0, 1.8), O(6, 1.7), O(12, 2), O(16, 2.6), O(16, 6), O(-6, 6)])] };
        }
        if (lifted <= 0) { const f = flat(); return { skin: [shape(f.edge)], pens: f.pens, shade: f.shade }; }
        const g = long(); if (lifted >= 1) return { skin: [shape(g.edge)], pens: g.pens };
        const f = flat(), a1 = evenly(f.edge), b1 = evenly(g.edge), thin = (list: Pen[], k: number) => list.map((x) => ({ ...x, w: x.w * k }));
        return { skin: [shape(a1.map((x, n) => mix(x, b1[n]!, lifted)))], pens: [...thin(f.pens, clamp(1 - 2.5 * lifted)), ...thin(g.pens, clamp(2.5 * lifted - 1.5))], shade: f.shade };
      };
      if (kind !== "thigh") lay({ shade: [], ...foot(), });
      const r = (n: number) => Array.from({ length: 10 }, (_, k): P => add(K, [Math.cos(k * 0.628), Math.sin(k * 0.628)], n));
      const thigh = shape([L(-0.1, 4), L(0, 6.4), L(0.16, 7.6), L(0.36, 7.6), L(0.6, 6.8), L(0.8, 5.9), L(1, 5.1), L(1.05, 0), L(1, -5.1), L(0.8, -5.8), L(0.6, -6.6), L(0.36, -7.4), L(0.16, -7.8), L(0, -7), L(-0.1, -4)]), shin = shape([C(-0.1, 0), C(-0.04, 5), C(0.12, 5), C(0.3, 4.9), C(0.5, 4.4), C(0.7, 3.8), C(0.87, 3.4), C(0.88, 0), C(0.87, -3.4), C(0.7, -3.8), C(0.5, -4.4), C(0.3, -4.9), C(0.12, -5), C(-0.04, -5)]);
      const hem: Pen = { p: [C(0.83, 3), C(0.845, 0), C(0.83, -3)], w: IN * 0.8, start: 0.8, end: 0.8 }, crease: Pen = { p: [C(-0.04, 2), C(0.04, 2.2), C(0.1, 0.8)], w: IN * 0.6 }, knee: Pen = { p: [L(0.8, -4.8), L(0.88, -1), L(0.86, 2)], w: IN * 1.2 * clamp(crook * 1.5) };
      const onThigh = () => [...zone("quadriceps", [L(0.2, 5), L(0.5, 6), L(0.78, 4.6), L(0.88, 1), L(0.78, -3), L(0.5, -3.4), L(0.2, -1)]), ...zone("adductors", q.apart ? [L(0.06, 3), L(0.3, 5), L(0.62, 4), L(0.7, -2), L(0.56, -6), L(0.3, -7), L(0.1, -5)] : [L(0.14, -3), L(0.3, -7), L(0.56, -6), L(0.44, -3)]), ...(q.seat ? zone("glutes", [L(-0.05, 0), L(0, -8), L(0.3, -8.4), L(0.5, -6), L(0.3, -2)]) : []), ...zone("glutes", [L(-0.04, 4), L(0.04, 7), L(0.24, 7.4), L(0.18, 3)]), ...(curve ? zone("hamstrings", [L(0.14, -2.6), L(0.3, -7.6), L(0.6, -6.8), L(0.8, -5.4), L(0.74, -2), L(0.4, -1.6)]) : [])], onShin = () => zone("calves", [C(0.12, 3), C(0.3, 5), C(0.56, 3), C(0.56, -3), C(0.3, -5), C(0.12, -3)]);
      const T1 = shape([L(0, -9), L(0.4, -9), L(0.8, -7), L(1.02, -6), L(0.94, -2.4), L(0.7, -3), L(0.4, -3.4), L(0.1, -2)]), T2 = shape([C(0, -6), C(0.3, -6.4), C(0.6, -5), C(0.9, -4), C(0.8, -1.4), C(0.5, -1.8), C(0.2, -2)]);
      // Between the two pieces of a leg there is no line, except around a knee that is closed.
      const free = 1 - (q.knees?.[i] ?? 0), gap = (B: typeof L, t0: number, t1: number, w: number) => free < 0.02 ? {} : { open: shape([B(t0, 0), B(t0, w * free), B((t0 + t1) / 2, w * free), B(t1, w * free * 0.8), B(t1, 0), B(t1, -w * free * 0.8), B((t0 + t1) / 2, -w * free), B(t0, -w * free)]) };
      if (kind === "leg") lay({ fill: wear.legs, skin: [thigh, shape(r(5)), shin], pens: [hem, crease, knee], shade: [T1, T2], blue: [...onThigh(), ...onShin()] });
      else if (kind === "thigh") lay({ fill: wear.legs, skin: [thigh, shape(r(5.1))], ...gap(C, -0.02, 0.2, 4.95), pens: [], shade: [T1], blue: onThigh() });
      else lay({ fill: wear.legs, skin: [shape(r(4.9)), shin], ...gap(L, 0.8, 1.03, 5), pens: [hem], shade: [T2], blue: onShin() });
    };
    /** The thigh as a piece of the whole tights: no end of its own at the hip. */
    const piece = () => { const f = q.squat ?? 0; return { skin: [shape([L(-0.1 * f, 4), L(0, 6.4), L(0.16, 7.6), L(0.36, 7.6), L(0.6, 6.8), L(0.8, 5.9), L(1, 5.1), L(1.05, 0), L(1, -5.1), L(0.8, -5.8), L(0.6, -6.6), L(0.36, -7.4), L(0.16, -7.8), L(0, -7), L(-0.1 * f, -4)]), shape(Array.from({ length: 10 }, (_, k): P => add(K, [Math.cos(k * 0.628), Math.sin(k * 0.628)], 5.1)))],
      open: shape([C(-0.02, 0), C(-0.02, 4.95), C(0.09, 4.95), C(0.2, 4), C(0.2, 0), C(0.2, -4), C(0.09, -4.95), C(-0.02, -4.95)]),
      shade: shape([L(0.12, -9), L(0.4, -9), L(0.8, -7), L(1.02, -6), L(0.94, -2.4), L(0.7, -3), L(0.4, -3.4), L(0.18, -4)]), fold: { p: [L(-0.02, 5.4), L(0.02, 2), L(0.1, -0.6)], w: IN * 1.1 * f, start: 1 } as Pen,
      blue: [...zone("adductors", [L(0.12, 0), L(0.3, 1), L(0.6, 1), L(0.7, -3), L(0.56, -6), L(0.3, -7), L(0.12, -5)]), ...zone("glutes", [L(0, -3), L(0.02, -8), L(0.24, -8), L(0.22, -4)])] }; };
    return { s, L, split, piece };
  });

  const trunk = () => {
    const both = (p: [number, number][]) => shape([...p.map(([x, u]) => T(1, x, u)), ...p.map(([x, u]) => T(-1, x, u)).reverse()]);
    const w = 0.4 * q.breath;
    // Hips of the tights.
    lay({ fill: wear.legs, open: shape([T(1, 20, 5), T(-1, 20, 5), T(-1, 20, -16), T(1, 20, -16)]), skin: [both([[9, 7], [12.6, 5.4], [14.6, 1], [14.8, -4], [12, -8], [4, -9.4]])], pens: [{ p: [T(1, 0, -9), T(1, 0.3, -5), T(1, 0, -1)], w: IN }, ...[1, -1].map((s): Pen => ({ p: [T(s, 12.6, -1), T(s, 8.6, -4), T(s, 4, -8)], w: IN * 0.9 }))], blue: zone("glutes", [T(1, 14, 2), T(1, 13, -5), T(1, 10, -2)], 0.7) });
    // Neck, then the top over it.
    lay({ skin: [both([[5, 66], [4.8, 60], [5.4, 56], [9, 53], [7, 46]])], shade: [both([[6, 64], [6, 60.4], [2, 57]])], pens: [1, -1].flatMap((s): Pen[] => [{ p: [T(s, 4, 61), T(s, 2.6, 56), T(s, 1.2, 52.4)], w: IN * 0.8 }, { p: [T(s, 1.8, 51.6), T(s, 5, 51.4), T(s, 9, 52.6)], w: IN * 0.8 }]) });
    lay({ fill: wear.top, skin: [shape([T(1, 6.4, 54.6), T(1, 10, 53.2), T(1, 14.4, 51.4), T(1, 16.4, 48), T(1, 14, 42), T(1, 13.2 + w, 36), T(1, 12 + w, 29), T(1, 10.7, 21), T(1, 10.9, 14), T(1, 12.6, 7.4), T(1, 13.8, 4), T(1, 7, 2.6), T(1, 0, 2.2), T(-1, 7, 2.6), T(-1, 13.8, 4), T(-1, 12.6, 7.4), T(-1, 10.9, 14), T(-1, 10.7, 21), T(-1, 12 + w, 29), T(-1, 13.2 + w, 36), T(-1, 14, 42), T(-1, 16.4, 48), T(-1, 14.4, 51.4), T(-1, 10, 53.2), T(-1, 6.4, 54.6), T(-1, 4.4, 50), T(1, 0, 47.4), T(1, 4.4, 50)])],
      pens: [{ p: [T(-1, 6.6, 52.4), T(-1, 4.2, 48.4), T(1, 0, 46), T(1, 4.2, 48.4), T(1, 6.6, 52.4)], w: IN * 0.8, start: 0.8, end: 0.8 },
        ...[1, -1].flatMap((s): Pen[] => [{ p: [T(s, 13.2, 42), T(s, 10, 39), T(s, 6.6, 38.4)], w: IN }, { p: [T(s, 12.4, 36.4), T(s, 10, 34.6), T(s, 8, 34.6)], w: IN * 0.8 }, { p: [T(s, 10.6, 22), T(s, 7.6, 19.6 + s), T(s, 4.4, 20)], w: IN }, { p: [T(s, 11, 14.4), T(s, 7.4, 12 - s), T(s, 3.4, 12.6)], w: IN * 0.9 }])],
      shade: [shape([T(-1, 17, 46), T(-1, 14, 38), T(-1, 13, 28), T(-1, 12, 20), T(-1, 15, 2), T(-1, 9, 2), T(-1, 7.6, 14), T(-1, 7.6, 26), T(-1, 10, 38)]), both([[13.6, 38.6], [8, 36], [2, 37], [2, 35.4], [9, 33.6], [13, 35.4]])], light: [shape([T(1, 5, 45), T(1, 9.6, 49), T(1, 12, 47), T(1, 8.6, 43)])],
      blue: [...zone("abdominals", [T(1, 6, 32), T(1, 7, 20), T(1, 5, 8), T(-1, 5, 8), T(-1, 7, 20), T(-1, 6, 32)], 0.8), ...(curve ? [1, -1].flatMap((s) => zone("lats", [T(s, 14, 42), T(s, 13.6, 32), T(s, 11, 22), T(s, 8, 27), T(s, 9.6, 38)])) : [])] });
  };

  /** Seat and thighs with one line around them, in front of the shirt, for a squat towards us. */
  const pants = () => {
    const f = q.squat ?? 0, two = legs.map((l) => l.piece()), half = (s: number): P[] => [T(s, 7, 2.6), T(s, 13.8, 4), T(s, 14.6, 1), T(s, 14.8, -4), T(s, lerp(12, 11.4, f), lerp(-8, -10.4, f)), T(s, lerp(4, 5.4, f), lerp(-9.4, -12.8, f))], open = new Path2D(); for (const t of two) open.addPath(t.open);
    lay({ fill: wear.legs, open, skin: [shape([T(1, 0, 2.2), ...half(1), T(1, 0, lerp(-9, -11.4, f)), ...half(-1).reverse()]), ...two.flatMap((t) => t.skin)],
      pens: [...two.map((t) => t.fold), { p: [T(1, 0, lerp(-9, -11.4, f)), T(1, 0.3, -5), T(1, 0, -1)], w: IN }, ...[1, -1].map((s): Pen => ({ p: [T(s, 12.6, -1), T(s, 8.6, -4), T(s, 4, -8)], w: IN * 0.9 * (1 - f) }))],
      shade: two.map((t) => t.shade), blue: two.flatMap((t) => t.blue) });
  };

  const arms = ([0, 1] as const).map((i) => {
    const s = (i ? -1 : 1) * X, a = q.arms[i], high = a.bones ? sm((a.bones[0] + (curve ? s * curve[1] : 0) - 70) / 98) : 0, S = T(s, 14.2 - 1.8 * high, 48.6 + 2.5 * high), turned = (o: P, deg: number, l: number): P => [o[0] + s * l * Math.sin((deg * Math.PI) / 180), o[1] + l * Math.cos((deg * Math.PI) / 180)], E = a.at ? on(a.at) : a.bones ? turned(S, a.bones[0], UPPER) : joint(S, on(a.hand), UPPER, FORE, -s), G = a.bones ? turned(E, a.bones[1], FORE) : on(a.hand);
    // The outside of a hanging arm is the top of a raised one.
    const A = limb(S, E, s), end = a.at ? G : add(E, unit(add(G, E, -1)), FORE), F = limb(E, end, s), palm = a.palm ?? 0, dF = unit(add(end, E, -1)), thin = a.thin ?? palm, dH = a.way !== undefined ? turned([0, 0], a.way, 1) : unit(mix(dF, [0, -1], palm)), M = (y: number, x: number): P => add(add(end, dH, y), [dH[1] * s, -dH[0] * s], x * lerp(1, 0.72, thin));
    return () => {
      const upper = shape([A(-0.08, 0), A(-0.04, 4), A(0.12, 5), A(0.4, 4.5), A(0.7, 4.1), A(1, 3.7), A(1.05, 0), A(1, -3.7), A(0.7, -4.2), A(0.4, -4.7), A(0.12, -5), A(-0.04, -3)]), fore = shape([F(-0.1, 0), F(-0.04, 3.6), F(0.2, 3.8), F(0.45, 3.4), F(0.8, 2.6), F(1.04, 2.3), F(1.04, -2.3), F(0.8, -2.6), F(0.45, -3.4), F(0.2, -3.8), F(-0.04, -3.6)]), fine = a.curl === undefined ? undefined : fingers(M, a.curl), hand = fine ? fine.skin : [shape([M(-1.6, 2.2), M(1.4, 2.9), M(5, 3.5), M(9, 3.2), M(13, 2.4), M(16.6, 1), M(17.4, 0), M(16.4, -1.2), M(13, -2.4), M(9, -3), M(5, -3.2), M(1.4, -2.7), M(-1.6, -2.2)]), ...(thin < 0.6 ? [shape([M(1.4, -2), M(4, -4.4), M(7.4, -5.4), M(9.6, -4.8), M(8, -3), M(5, -1)])] : [])], lines: Pen[] = fine ? fine.pens : [{ p: [M(16, 0.2), M(12, 0.3), M(8.6, 0.2)], w: IN * 0.8, start: 0.6 }, { p: [M(14.6, 1.6), M(11.4, 1.7), M(8.6, 1.6)], w: IN * 0.7, start: 0.6 }, { p: [M(14.4, -1.4), M(11.4, -1.5), M(8.6, -1.4)], w: IN * 0.7, start: 0.6 }], shadeTone: [string, number] = ["#344878", 0.18];
      const sleeve = () => lay({ fill: wear.top, open: shape([T(s, 2, 54), T(s, 10, 53.2), T(s, 14.4, 51.4), T(s, 16.2, 48), T(s, 14.6, 43.6), T(s, 8, 42), T(s, 2, 44)]),
        skin: [shape([A(-0.1, 0), A(-0.05, 3.4), A(0.1, 5.3), A(0.3, 5.4), A(0.42, 5.3), A(0.43, 0), A(0.42, -5.6), A(0.3, -5.7), A(0.1, -5.6), A(-0.08, -3.6)])],
        pens: [{ p: [A(0.38, 5), A(0.39, 0), A(0.38, -5.2)], w: IN * 0.8, start: 0.8, end: 0.8 }, { p: [A(0.04, -5), A(0.12, -2.4), A(0.26, -2)], w: IN }, { p: [A(0.02, 1.6), A(0.14, 2.6)], w: IN * 0.7 }],
        shade: [shape([A(0.02, -7), A(0.46, -7), A(0.46, -1.8), A(0.2, -2.4)])], blue: zone("shoulders", [A(-0.06, 0), A(0, 4), A(0.2, 5), A(0.4, 3), A(0.36, -2), A(0.1, -2.6)]) });
      if (a.at) {
        // The forearm comes towards us and lies over the upper arm, with a line of its own except at the elbow.
        lay({ skin: [upper], pens: [], shadeTone, shade: [shape([A(0.3, -6), A(1, -5), A(0.9, -1), A(0.4, -1.8)])] }); sleeve();
        lay({ skin: [fore, ...hand], pens: lines, open: shape([A(0.78, 0), A(0.78, 3.4), A(1.06, 3), A(1.06, -3), A(0.78, -3.4)]), shadeTone, shade: [shape([F(-0.05, -5), F(0.4, -5), F(1, -3.4), F(0.8, -1), F(0.3, -1.4), F(0, -1.4)])] });
      } else {
        lay({ skin: [upper, fore, ...hand], pens: lines, shadeTone, shade: [shape([A(0.3, -6), A(1, -5), F(0.4, -5), F(1, -3.4), F(0.8, -1), F(0.3, -1.4), A(0.9, -1), A(0.4, -1.8)])] }); sleeve();
      }
    };
  });

  const head = () => {
    // Looking to the side the face turns with it: the chin and the forehead move that way.
    const g = q.look * X, a = Math.abs(g), w = Math.sign(g) || 1, nod = ((q.nod ?? 0) * X * Math.PI) / 180, bow = q.bow ?? 0;
    const line: P = curve ? [Math.sin((curve[1] * Math.PI) / 180 + nod), -Math.cos((curve[1] * Math.PI) / 180 + nod)] : up, c = curve ? add(T(1, 0, 56), line, lerp(17, -4, bow)) : T(1, 0, 73), H = (x: number, y: number): P => add(add(c, line, y), [-line[1], line[0]], w * x);
    // The light stays where it is when the face turns.
    const Hl = (x: number, y: number) => H(w * x, y);
    lay({ skin: [shape([H(-0.8 * a, 12), H(4.4, 11), H(lerp(7.2, 7.4, a), 7), H(lerp(7.6, 8.2, a), 1.6), H(lerp(6.8, 8, a), -4), H(lerp(4.6, 7.4, a), -8.6), H(lerp(1.8, 5.2, a), -11), H(lerp(-1.8, 1.8, a), lerp(-11, -9.8, a)), H(lerp(-4.6, -3, a), lerp(-8.6, -6.6, a)), H(lerp(-6.8, -7.4, a), lerp(-4, -4.6, a)), H(lerp(-7.6, -9, a), 1.6), H(lerp(-7.2, -8.4, a), 7), H(-4.4, 11)])], pens: [], shadeTone: ["#344878", 0.18],
      shade: [shape([Hl(-10, 5), Hl(-6, 1), Hl(-4, -5), Hl(0, -8), Hl(5, -9), Hl(4, -13), Hl(-5, -13), Hl(-10, -6)])], light: [shape([Hl(3.2, 9), Hl(5.6, 6), Hl(5, 2.4), Hl(2.6, 3.2), Hl(1, 6.4)])] });
  };
  const top = q.over ?? 0;
  for (const l of q.order ?? ([`leg${1 - top}`, `leg${top}`, "trunk", "head", "arm0", "arm1"] as Layer[])) {
    const i = Number(l.slice(-1));
    if (l === "trunk") trunk(); else if (l === "pants") pants(); else if (l === "head") head(); else if (l.startsWith("arm")) arms[i]!(); else legs[i]!.split(l.slice(0, -1) as "leg");
  }
}
