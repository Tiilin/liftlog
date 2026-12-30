/**
 * The body drawn by hand straight from the side. Arms, legs and trunk lie on top of each other here, so each is a part of its own,
 * laid down from the far side to the near one; a nearer part hides the lines behind it.
 */
import { bend, FORE, GRIP, hipOf, lerp, type Pose3, project, SHIN, shoulderOf, THIGH, TORSO, UPPER, type V, type View } from "./body";
import { add, clamp, COLOURS, dim, IN, layPart, mix, OUT, type P, type Part, type Pen, shape, unit, type Wear, type Worked } from "./ink";

/** What the body holds, as thick lines. */
export interface Rod { a: V; b: V; r: number }
/** Lays rods on the picture as one piece with an ink line around it. A rod that points at us becomes a round end. */
function rods(ctx: CanvasRenderingContext2D, list: Rod[], flat: (v: V) => P, ink: string, metal: string) {
  ctx.save(); ctx.lineCap = ctx.lineJoin = "round";
  for (const [colour, extra] of [[ink, 0.8], [metal, 0]] as const) for (const { a, b, r } of list) { const p = flat(a), q = flat(b); ctx.strokeStyle = colour; ctx.lineWidth = 2 * (r + extra); ctx.beginPath(); ctx.moveTo(...p); ctx.lineTo(q[0] + 0.01, q[1]); ctx.stroke(); }
  ctx.restore();
}

export function drawSide(ctx: CanvasRenderingContext2D, pose: Pose3, view: View, effort: number[], scale: number, origin: P, { main, also, rods: list = [], floor = false, wear, armUnder = false }: Worked & { /** Nothing goes below 0. */ floor?: boolean; rods?: Rod[]; /** Dressed instead of bare. */ wear?: Wear | undefined; /** The near arm goes in between the legs, so the near leg lies over it. */ armUnder?: boolean | undefined }, colour = COLOURS) {
  // One rod is a bar that points at us; several are rails and rings that run along the picture.
  const hold = list.length < 2 ? "end" : "along";
  const cam = project(view), flat = (v: V): P => { const q = cam(v); return [q[0], q[1]]; };
  const way = (a: V): P => { const o = flat([0, 0, 0]), q = flat(a); return [q[0] - o[0], q[1] - o[1]]; };
  const near = Math.sin((view.yaw * Math.PI) / 180) > 0 ? 1 : 0;
  const work = (i: number) => clamp((effort[i]! - 0.16) / 0.7) ** 0.8;
  const zone = (i: number, tint: string, p: P[], much = 1) => { const first = main.includes(tint); return first || also.includes(tint) ? [{ path: shape(p), a: work(i) * (first ? 1 : 0.7) * much, tone: first ? colour.main : colour.also }] : []; };
  const lay = (part: Part) => layPart(ctx, part, scale, origin, colour);
  // The far arm and leg are a little darker.
  const tone = (i: number) => (i === near ? colour.skin : "#b7c1d0"), cloth = (i: number) => (wear ? (i === near ? wear.legs : dim(wear.legs)) : i === near ? colour.cloth : "#3b4252");
  const slim = wear ?? { arm: 1, leg: 1, trunk: 1, lines: 1 };

  // ---- Trunk. x is out to the front, u is height above the hips.
  const hips = flat(pose.hips), top = flat(pose.shoulders), upC = unit(way(pose.chest.up)), upP = unit(way(pose.pelvis.up));
  const front = way(pose.chest.front), s = -upC[1] * front[0] + upC[0] * front[1] < 0 ? -1 : 1;
  const span = Math.hypot(top[0] - hips[0], top[1] - hips[1]), q1 = add(hips, upP, span / 3), q2 = add(top, upC, -span / 3);
  const T = (x: number, u: number): P => {
    const v = clamp(u / TORSO), at = add(add(add([hips[0] * (1 - v) ** 3, hips[1] * (1 - v) ** 3], q1, 3 * v * (1 - v) ** 2), q2, 3 * v * v * (1 - v)), top, v ** 3);
    const up = unit(mix(upP, upC, v));
    return add(add(at, up, u > TORSO ? u - TORSO : u < 0 ? u : 0), [-up[1], up[0]], s * x * slim.trunk);
  };
  const bow = clamp((upC[0] * upP[1] - upC[1] * upP[0]) * -s * 2.2); // How far the belly folds.

  // A bar that points at us is drawn slanted, so that it reads as a bar: the near end comes out in front of the body.
  const slant = unit([1, 0.3]), across: P = [slant[1], -slant[0]];
  const bar = (from: number, to: number) => { if (hold === "end") for (const { a, r } of list) rods(ctx, [{ a: [...add(flat(a), slant, from), 0], b: [...add(flat(a), slant, to), 0], r }], (v) => [v[0], v[1]], colour.ink, colour.metal); };

  // ---- Arms. w is out to the side the biceps is on.
  const armOf = (i: 0 | 1) => {
    const a = pose.arms[i], reach = a.kind === "flat" ? FORE : FORE + GRIP, b = bend(shoulderOf(pose, i), a.hand, UPPER, reach, a.elbow), S = flat(shoulderOf(pose, i)), E = flat(b.mid);
    let G = flat(b.end);
    // The biceps faces forward on a hanging arm and up on an arm that reaches out.
    const side = -s, dA = unit(add(E, S, -1));
    // A free hand never bends the elbow the wrong way.
    if (a.kind === "open" || a.kind === "free") { const d = add(G, E, -1), out = (d[0] * -dA[1] + d[1] * dA[0]) * side; if (out < 0) G = add(E, dA, Math.hypot(...d)); }
    if (floor && a.kind === "open") G = [G[0], Math.min(G[1], -3 - 2.4)];
    const W = mix(E, G, FORE / reach), dF = unit(add(G, E, -1));
    const limb = (o: P, d: P, l: number) => (t: number, w: number): P => add(add(o, d, t * l), [-d[1] * side, d[0] * side], w * slim.arm);
    const A = limb(S, dA, Math.hypot(E[0] - S[0], E[1] - S[1])), F = limb(E, dF, Math.hypot(W[0] - E[0], W[1] - E[1])), M = limb(W, dF, 1);
    const flex = clamp((1 - (dA[0] * dF[0] + dA[1] * dF[1])) / 1.6);
    // Where the arm meets the trunk there is no line; the trunk's own line goes round the shoulder.
    const joint = shape([A(-0.4, -10), A(-0.4, 10), A(0.2, 10), A(0.3, 5), A(0.3, -5), A(0.2, -10)]);
    const cap = shape([A(-0.22, 0), A(-0.17, 4.6), A(-0.02, 7), A(0.16, 7), A(0.3, 5.6), A(0.3, -5.6), A(0.16, -7), A(-0.02, -7), A(-0.17, -4.6)]);
    // A hand flat on the floor, a fist around a bar, or an open hand seen from its edge.
    let hand: Path2D[], lines: Pen[];
    if (a.kind === "flat") {
      const go = unit(way(a.fingers ?? [0, 0, 1])), wall = Math.abs(go[1]) > 0.7, H = (x: number, y: number): P => [G[0] + go[0] * x + (wall ? y : 0), G[1] + go[1] * x + (wall ? 0 : y)];
      // Seen a little from above: the heel under the wrist, a short palm, and four fingers fanned out on the floor.
      const fingers: [number, number, number, number][] = [[5.6, 0.9, 15.4, -0.9], [6.4, 0.9, 17.6, 0.3], [6, 1.5, 17, 1.7], [4.8, 2.1, 13.8, 2.6]];
      hand = [shape([add(H(-2.6, 0), dF, -4), add(H(2.6, 0), dF, -4), H(3.8, -1.6), H(6.4, -0.6), H(8, 0.8), H(7.6, 2.6), H(5.4, 3.3), H(2, 3.4), H(-1, 3.4), H(-2.6, 2.6), H(-3, 0.4)]),
        ...fingers.map(([x, y, x2, y2]) => { const k = (t: number, w: number): P => H(lerp(x, x2, t), lerp(y, y2, t) - Math.sin(t * Math.PI) * 0.5 + w); return shape([k(0, -1), k(0.45, -1), k(0.85, -0.75), k(1, 0), k(0.86, 0.8), k(0.45, 0.85), k(0, 1)]); })];
      lines = [...([[0, 1], [1, 2], [2, 3]] as const).map(([p, q]): Pen => { const a1 = fingers[p]!, b1 = fingers[q]!, e = Math.min(a1[2], b1[2]) - 0.6, on2 = (f: typeof a1, x: number) => { const t = (x - f[0]) / (f[2] - f[0]); return lerp(f[1], f[3], t) - Math.sin(clamp(t) * Math.PI) * 0.5; }, mid = (x: number): P => H(x, (on2(a1, x) + on2(b1, x)) / 2); return { p: [mid(e), mid(lerp(e, 6.6, 0.5)), mid(6.8)], w: IN * 1.2, start: 1 }; }),
        { p: [H(1.8, -0.6), H(3.8, 0), H(5.4, 0.7)], w: IN * 0.7 }, { p: [H(-1.6, 1), H(0.2, 1.9), H(2.8, 2)], w: IN * 0.8 }];
    } else if (a.kind === "grip") {
      // The back of the hand on top, four fingers side by side round the bar.
      const turn = hold === "end" && list.length ? unit(add(dF, across, dF[0] * across[0] + dF[1] * across[1] < 0 ? -0.9 : 0.9)) : dF, B = limb(G, turn, 1), fingers = [[3.35, 3.6], [1.15, 4.3], [-1.1, 4.2], [-3.2, 3.3]] as const;
      hand = [shape([M(-1.6, 2.7), M(1.6, 3), B(-4, 4.3), B(-1.4, 4.7), B(1.4, 4.4), B(2, 0), B(1.4, -4.2), B(-1.6, -4.4), B(-4.2, -3.8), M(1.6, -2.9), M(-1.6, -2.7)]),
        ...fingers.map(([x, y]) => shape([B(-1.6, x + 0.9), B(1, x + 1.25), B(y - 1, x + 1.15), B(y + 0.1, x), B(y - 1, x - 1.15), B(1, x - 1.25), B(-1.6, x - 0.9)]))];
      lines = [...[2.25, 0, -2.2].map((x): Pen => ({ p: [B(3.6, x), B(1.4, x * 1.02), B(-1.2, x * 0.96)], w: IN * 1.1, start: 1 })),
        ...fingers.map(([x, y]): Pen => ({ p: [B(y - 2.5, x + 0.7), B(y - 2.8, x), B(y - 2.5, x - 0.7)], w: IN * 0.6 })), { p: [M(1.4, 1), M(4, 1.7), M(6.2, 2.1)], w: IN * 0.8 }, { p: [M(1.6, -0.8), M(4.2, -1), M(6.4, -1.4)], w: IN * 0.8 }];
    } else if (a.kind === "clasp") {
      // A hand that reaches round something from the side: its back, short because the fingers go away from us, and the fingertips of the other hand laced over it.
      const z = a.lace ?? 1, at = [3.1, 1.05, -1, -3] as const;
      hand = [shape([M(-1.6, 2.7), M(1, 3), M(3.6, 4), M(6.6, 4.4), M(8, 3), M(8, -3), M(6.6, -4.3), M(3.6, -3.9), M(1, -2.9), M(-1.6, -2.7)]), ...at.map((x) => shape([M(6, x + 1), M(lerp(11.6, 8.2, z), x + 1.05), M(lerp(12.8, 9.4, z), x), M(lerp(11.6, 8.2, z), x - 1.05), M(6, x - 1)]))];
      lines = [...[2.1, 0, -2].map((x): Pen => ({ p: [M(lerp(12, 9, z), x), M(lerp(9.6, 8, z), x), M(lerp(7, 7.4, z), x * 0.97)], w: IN * 1.1, start: 1 })),
        ...at.map((x): Pen => ({ p: [M(8, x + 0.85), M(5.2, x + 0.9), M(4.1, x + 0.1), M(5.2, x - 0.8), M(7.8, x - 0.85)], w: IN * 1.2 * z, start: 0.5, end: 0.3 })), { p: [M(1, 0.8), M(2.4, 1), M(3.4, 1)], w: IN * 0.7 }];
    } else {
      // A loose hand: fingers a little bent and not the same length, the thumb beside them.
      const fingers = [[2.3, 15.4, 1.5], [0.8, 17.2, 0.1], [-0.8, 16.8, -1.5], [-2.2, 14.6, -2.8]] as const;
      hand = [shape([M(-1.6, 2.7), M(1.6, 2.9), M(5, 3.5), M(8.6, 3.4), M(9.4, 0), M(8.4, -3), M(4.6, -3.2), M(1.6, -2.9), M(-1.6, -2.7)]),
        ...fingers.map(([x, y, tip]) => shape([M(7, x + 0.9), M(11, x + 0.85), M(y - 1.6, (x + tip) / 2 + 0.8), M(y, tip - 0.1), M(y - 1.4, tip - 0.95), M(11, x - 0.85), M(7, x - 0.9)])),
        shape([M(1.6, 2.4), M(4, 4.3), M(7, 5.4), M(9.8, 5.7), M(10.8, 4.9), M(9.6, 4), M(7, 3.2), M(5, 1.4)])];
      lines = [...([[0, 1], [1, 2], [2, 3]] as const).map(([p, q]): Pen => { const [x, y, t] = fingers[p]!, [x2, y2, t2] = fingers[q]!, e = Math.min(y, y2) - 0.8; return { p: [M(e, (t + t2) / 2 + 0.1), M(11, (x + x2) / 2), M(7.6, (x + x2) / 2)], w: IN * 1.1, start: 1 }; }),
        { p: [M(10, 4.2), M(7.4, 3.2), M(5, 1.8)], w: IN * 1.1, start: 0.8 }, { p: [M(1.2, 0.6), M(3.6, 0.8), M(6, 0.6)], w: IN * 0.7 }, { p: [M(1.4, -1.2), M(3.8, -1.3), M(6, -1.7)], w: IN * 0.7 }];
    }
    // Where the hand meets the wrist, for a hand that is laid down again on top of what it holds.
    const wrist = shape([M(-4, -6), M(-4, 6), M(0.4, 6), M(0.4, -6)]);
    const heel = [M(0.8, 3.4), M(-1.2, 3), M(-2, 0), M(-1.2, -3), M(0.8, -3.4)];
    return { i, A, F, flex, cap, joint, hand, lines, wrist, heel };
  };
  const arms = [armOf(0), armOf(1)] as const;
  /** An arm in a short sleeve: one calm line from shoulder to wrist. */
  const sleeved = ({ i, A, F, flex, cap, joint, hand, lines }: (typeof arms)[number], { top }: Wear) => {
    const upper = shape([A(-0.2, 1.4), A(-0.12, 5.4), A(0.04, 6.8), A(0.24, 6.4), A(0.5, 5.6 + flex * 0.5), A(0.76, 5), A(1, 4.5), A(1.09, 0), A(1, -4.5), A(0.76, -5.1), A(0.5, -5.8), A(0.24, -6.4), A(0.04, -6.8), A(-0.1, -5.6), A(-0.2, -2)]);
    const fore = shape([F(-0.12, 0), F(-0.08, 3), F(0, 4.5), F(0.2, 4.7), F(0.45, 4.2), F(0.7, 3.5), F(0.9, 3), F(1.04, 2.9), F(1.04, -2.8), F(0.9, -2.9), F(0.7, -3.4), F(0.45, -4.1), F(0.2, -4.6), F(0, -4.5), F(-0.08, -3)]);
    // As on the bare arm, the forearm with its hand is a part of its own.
    const t = clamp(flex * 1.6), open = shape([F(-0.12, 0), F(-0.08, 3), F(lerp(0.06, 0.02, t), 4.8), F(lerp(0.24, 0.07, t), 5), F(lerp(0.18, 0.06, t), -4.9), F(0, -4.7), F(-0.08, -3)]);
    if (i === near) open.addPath(joint);
    lay({ skin: [fore, ...hand], fill: tone(i), pens: [{ p: [F(0.1, -1.4), F(0.34, -1.6), F(0.58, -1)], w: IN * 0.6 }, ...lines], shade: [shape([F(0, -5), F(0.2, -5.6), F(0.5, -4.8), F(0.9, -3.4), F(0.62, -2), F(0.34, -2.6), F(0.14, -2.6)])] });
    lay({ skin: [cap, upper], fill: tone(i), open, pens: [], shade: [shape([A(0.3, -7), A(0.5, -7), A(0.8, -5.4), A(1.02, -4), A(0.84, -2.6), A(0.6, -3), A(0.42, -3.6)])] });
    lay({ fill: i === near ? top : dim(top), shadeTone: ["#0a0e1c", 0.16], ...(i === near ? { open: joint } : {}),
      skin: [cap, shape([A(-0.2, 1.4), A(-0.12, 5.8), A(0.04, 7.7), A(0.24, 7.4), A(0.384, 6.7), A(0.408, 6), A(0.42, 0), A(0.408, -6.4), A(0.384, -7), A(0.24, -7.4), A(0.04, -7.4), A(-0.12, -5.8), A(-0.2, -2)])],
      pens: [...(i === near ? [{ p: [A(-0.02, 7.4), A(0.05, 7.8), A(0.2, 7.6), A(0.32, 7)], w: OUT, end: 1 }, { p: [A(-0.02, -7.2), A(0.05, -7.5), A(0.2, -7.5), A(0.32, -7.1)], w: OUT, end: 1 }] : []),
        { p: [A(0.344, 6.4), A(0.36, 0), A(0.344, -6.4)], w: IN * 0.8, start: 0.8, end: 0.8 }, { p: [A(0.02, -4.4), A(0.16, -3), A(0.28, -3.6)], w: IN }, { p: [A(0.02, 4), A(0.144, 3.6)], w: IN * 0.8 }],
      shade: [shape([A(0.02, -8), A(0.44, -8), A(0.44, -2.6), A(0.2, -3.6)])], blue: zone(i, "shoulders", [A(-0.08, 3), A(0.06, 5), A(0.24, 4), A(0.42, 0.4), A(0.24, -3.4), A(0.04, -4)]) });
  };
  const arm = (part: (typeof arms)[number]) => {
    if (wear) { sleeved(part, wear); return; }
    const { i, A, F, flex, cap, joint, hand, lines } = part;
    const upper = shape([A(-0.2, 1.4), A(-0.12, 5.4), A(0.04, 7.2), A(0.22, 6.6), A(0.36, 5.4), A(0.54, 5.6 + flex), A(0.72, 5.2 + flex), A(0.9, 4.2), A(1.04, 3.4), A(1.09, 0), A(1.04, -3.6), A(0.9, -4.5), A(0.7, -5.5), A(0.48, -6.2), A(0.28, -6.1), A(0.1, -7), A(-0.1, -5.6), A(-0.2, -2)]);
    const fore = shape([F(-0.12, 0), F(-0.07, 3), F(0.06, 4.6), F(0.24, 5.2), F(0.42, 4.6), F(0.66, 3.4), F(0.88, 2.7), F(1.04, 2.7), F(1.04, -2.6), F(0.86, -2.7), F(0.62, -3.5), F(0.4, -4.4), F(0.18, -4.7), F(0, -4), F(-0.09, -2.4)]);
    const e = i === near ? 1 : 0.75;
    // The forearm and hand are a part of their own, so that both keep their outline where the arm folds. Nothing is drawn between the two in the elbow.
    const working = zone(i, "forearms", [F(0.04, 3), F(0.26, 4), F(0.54, 2), F(0.36, -3), F(0.1, -2.6)], 0.86);
    lay({ skin: [fore, ...hand], fill: tone(i),
      pens: [{ p: [F(0.04, 1.8), F(0.26, 2.2), F(0.52, 0.8)], w: IN * e }, { p: [F(0.16, -1.8), F(0.38, -1.6), F(0.62, -0.8)], w: IN * 0.9 * e }, { p: [F(0.66, 1.2), F(0.82, 0.8), F(0.98, 1.2)], w: IN * 0.8 * e }, ...lines],
      shade: [shape([F(0, -5), F(0.2, -5.6), F(0.5, -4.8), F(0.9, -3.4), F(0.62, -2), F(0.34, -2.6), F(0.14, -2.6)])],
      blue: working });
    const t = clamp(flex * 1.6), open = shape([F(-0.12, 0), F(-0.07, 3), F(lerp(0.06, 0.02, t), 4.6), F(lerp(0.24, 0.07, t), 5.2), F(lerp(0.18, 0.06, t), -4.7), F(0, -4), F(-0.09, -2.4)]);
    if (i === near) open.addPath(joint);
    lay({ skin: [cap, upper], fill: tone(i), open,
      pens: [
        // The shoulder muscle runs down to a point; its edges carry on the line around the arm.
        { p: [A(0, 6.6), A(0.14, 6), A(0.32, 3.8), A(0.5, 0.8)], w: IN * 1.3 }, { p: [A(0.02, -6.6), A(0.14, -5.8), A(0.32, -3.2), A(0.47, -0.4)], w: IN * 1.3 },
        // The line around the arm starts as a fine point on the shoulder.
        ...(i === near ? [{ p: [A(-0.02, 7), A(0.1, 7.5), A(0.22, 7.05), A(0.36, 5.8)], w: OUT, end: 1 }, { p: [A(-0.02, -7), A(0.1, -7.4), A(0.22, -6.8), A(0.34, -6.6)], w: OUT, end: 1 }] : []),
        { p: [A(0.02, 2.4), A(0.16, 1.6), A(0.3, 1.2)], w: IN * 0.8 * e }, { p: [A(0.06, -2.4), A(0.18, -2), A(0.3, -1)], w: IN * 0.7 * e },
        { p: [A(0.5, 1.8), A(0.7, 1.4), A(0.92, 1.8)], w: IN * e }, { p: [A(0.44, -2.8), A(0.62, -2), A(0.82, -2.6)], w: IN * e }, { p: [A(0.96, -2.2), A(1.02, -0.8), A(1, 0.8)], w: IN * 0.8 * e },
      ],
      shade: [shape([A(0.3, -7), A(0.5, -7), A(0.8, -5.4), A(1.02, -4), A(0.84, -2.6), A(0.6, -3), A(0.42, -3.6)])],
      light: [shape([A(0.02, 4.8), A(0.12, 5.4), A(0.26, 4), A(0.18, 2.4), A(0.05, 2.8)])],
      blue: [...zone(i, "shoulders", [A(-0.08, 3), A(0.06, 5), A(0.24, 4), A(0.42, 0.4), A(0.24, -3.4), A(0.04, -4)]), ...zone(i, "biceps", [A(0.44, 4.6), A(0.66, 5), A(0.88, 3), A(0.66, 1.4)]), ...zone(i, "triceps", [A(0.32, -4), A(0.5, -5.4), A(0.8, -4.4), A(0.6, -1.6)]),
        // On a straight arm the blue of the forearm fades out over the elbow.
        ...working.map((b) => ({ ...b, a: b.a * clamp(1.3 - 2.6 * flex) }))] });
  };

  // ---- Legs. w is out to the front of the thigh and the shin.
  const legs = ([0, 1] as const).map((i) => {
    const l = pose.legs[i], b = bend(hipOf(pose, i), l.ankle, THIGH, SHIN, l.knee), H = flat(hipOf(pose, i)), K = flat(b.mid), N = flat(b.end);
    const dL = unit(add(K, H, -1)), dC = unit(add(N, K, -1)), limb = (o: P, d: P, l2: number) => (t: number, w: number): P => add(add(o, d, t * l2), [d[1] * s, -d[0] * s], w * slim.leg);
    const L = limb(H, dL, Math.hypot(K[0] - H[0], K[1] - H[1])), C = limb(K, dC, Math.hypot(N[0] - K[0], N[1] - K[1]));
    const to = unit(way(l.toes)), so = unit(way(l.sole)), room = floor && to[1] > 0.3 ? clamp((-N[1] - 1) / (to[1] * 20)) : 1, O = (a: number, d: number): P => add(add(N, to, a > 0 ? a * Math.max(0.6, room) : a), so, d);
    return { i, L, C, O, bent: clamp((1 - (dL[0] * dC[0] + dL[1] * dC[1])) / 1.7) };
  });
  const leg = ({ i, L, C, O, bent }: (typeof legs)[number]) => {
    const e = (i === near ? 1 : 0.75) * slim.lines, press = 1.4 * bent; // Calf and thigh spread where they press together.
    const K = L(1, 0), ring = (r2: number, n = 10) => shape(Array.from({ length: n }, (_, k) => add(K, [Math.cos((k / n) * 2 * Math.PI), Math.sin((k / n) * 2 * Math.PI)], r2)));
    const knee = ring(wear ? 5.2 : 5.4), thigh = wear ? shape([L(0.18, 5), L(0.22, 8.8), L(0.3, 9.4), L(0.42, 9), L(0.52, 8.6), L(0.7, 7.5), L(0.88, 6.4), L(1, 5.6), L(1.06, 3.6), L(1.08, 0), L(1.06, -3.4), L(1, -5.2), L(0.88, -6), L(0.7, -7.2 - press / 2), L(0.52, -8.4), L(0.42, -8.9), L(0.3, -9.5), L(0.22, -8.9), L(0.18, -5)]) : shape([L(0.16, 8.6), L(0.36, 9), L(0.56, 8.4), L(0.74, 7.1), L(0.88, 6), L(0.98, 5.4), L(1.06, 3.6), L(1.08, 0), L(1.05, -3), L(0.97, -4.8), L(0.86, -5.4), L(0.68, -6.4 - press / 2), L(0.46, -7.8 - press / 2), L(0.2, -8.4)]);
    // The thigh is laid down here too, so that the line runs on past the knee.
    const joint = ring(9);
    const shin: Part = { fill: tone(i),
      skin: [knee, thigh, wear ? shape([C(0.6, 2), C(0.8, 2.9), C(1.02, 3.2), C(1.04, -3.1), C(0.9, -2.9), C(0.6, -2)]) : shape([C(-0.08, 2), C(-0.03, 5.2), C(0.07, 5.4), C(0.16, 4.5), C(0.34, 4.3), C(0.56, 3.7), C(0.8, 3.1), C(1.02, 3.3), C(1.04, -3.2), C(0.9, -3), C(0.76, -3.6), C(0.58, -5.4 - press / 2), C(0.4, -7.5 - press), C(0.24, -7.4 - press), C(0.1, -5.6), C(-0.02, -4.4), C(-0.08, -2)]),
        shape([O(-3.4, -4), O(3.4, -4.4), O(6, -1.6), O(10, 0.6), O(14.4, 2), O(18, 2.8), O(20, 4.4), O(19, 5.7), O(14, 5.8), O(9, 5.2), O(4.4, 5), O(0, 5.8), O(-4.4, 5.8), O(-6.6, 4.2), O(-6.4, 1.4), O(-4.6, -1)])],
      pens: [
        { p: [C(0.14, 1.6), C(0.36, 1), C(0.7, 0.6)], w: IN * e }, { p: [C(0.1, -1.2), C(0.3, -2), C(0.5, -2.6), C(0.6, -4.4)], w: IN * 1.1 * e }, { p: [C(0.2, -4.8), C(0.36, -5), C(0.48, -4.4)], w: IN * 0.8 * e }, { p: [C(0.5, -0.6), C(0.72, -0.6), C(0.94, -1.2)], w: IN * 0.9 * e }, { p: [C(0.74, -2), C(0.86, -1.8), C(1, -2)], w: IN * 0.8 * e },
        // Ankle bone, the tendons on top of the foot, and the toes.
        { p: [O(-1.6, 0.4), O(0, -1), O(1.6, 0), O(1, 1.5)], w: IN * e }, { p: [O(4.6, -0.2), O(8.4, 2), O(12.4, 3.2)], w: IN * 0.8 * e }, { p: [O(-4.6, 2.4), O(-3.8, 4), O(-2, 4.6)], w: IN * 0.7 * e }, { p: [O(15.6, 5.6), O(15.8, 4.4), O(17, 3.6)], w: IN * e, start: 1 }, { p: [O(18, 3.4), O(18.8, 3.8), O(19, 4.6)], w: IN * 0.7 * e },
      ],
      shade: [shape([C(0.02, -5), C(0.22, -8.6), C(0.44, -8.8), C(0.7, -5), C(0.96, -3.6), C(0.76, -2.2), C(0.52, -3.8), C(0.32, -5), C(0.14, -3.4)]), shape([O(-7, 3), O(-2, 3.6), O(5, 3.4), O(12, 4.6), O(12, 7), O(-7, 7)])],
      light: [shape([C(0.18, 3.4), C(0.34, 3.4), C(0.48, 2.8), C(0.34, 2.4)])],
      blue: [...zone(i, "calves", [C(0.08, -3), C(0.22, -6), C(0.42, -6), C(0.6, -4), C(0.4, -1.6), C(0.2, -1.4)])] };
    if (wear) {
      // Bare feet below the hem of the tights.
      lay({ ...shin, blue: [], light: [] });
      lay({ fill: cloth(i), shadeTone: ["#0a0e1c", 0.18], shade: [shape([C(0.02, -5), C(0.22, -8.6), C(0.44, -8.8), C(0.7, -5), C(0.96, -4), C(0.86, -1.6), C(0.52, -3), C(0.32, -4), C(0.14, -3.4)])], blue: shin.blue ?? [],
        skin: [knee, thigh, shape([C(-0.1, 2), C(-0.03, 5.3), C(0.1, 5.4), C(0.28, 5.1), C(0.5, 4.6), C(0.7, 4.1), C(0.89, 3.8), C(0.905, 0), C(0.89, -3.8), C(0.74, -4.4), C(0.56, -5.6 - press / 2), C(0.38, -6.7 - press), C(0.2, -6.6 - press), C(0.06, -5.7), C(-0.03, -5), C(-0.1, -2)])],
        pens: [{ p: [C(0.845, 3.6), C(0.86, 0), C(0.845, -3.6)], w: IN * 0.7, start: 0.8, end: 0.8 }] });
    } else lay(shin);
    // The thigh lies over the calf when the knee folds.
    lay({ fill: wear ? cloth(i) : tone(i), open: joint,
      skin: [knee, thigh],
      pens: wear ? [{ p: [L(0.62, -3), L(0.8, -3.2), L(0.95, -2.4)], w: IN * 0.7 }, { p: [L(0.8, -6.6 - press / 3), L(0.88, -6), L(0.96, -4.8), L(1.02, -1.6)], w: OUT * clamp(bent * 1.6), start: 1 }] : [
        // The two muscles that end above the kneecap, the band along the outside and the tendon behind the knee.
        { p: [L(0.5, 5), L(0.7, 4.4), L(0.87, 2.4)], w: IN * 1.1 * e }, { p: [L(0.48, 0.4), L(0.68, 0.2), L(0.9, -0.8)], w: IN * e }, { p: [L(0.56, -3.4), L(0.76, -3.2), L(0.98, -3)], w: IN * 1.1 * e }, { p: [L(0.76, 1.6), L(0.86, 0.8), L(0.94, 1.4)], w: IN * 0.8 * e },
        { p: [L(0.9, 3.4), L(0.95, 1.2), L(1.01, 1), mix(L(1.04, 2.6), C(0.05, 3.4), 0.5)], w: IN * e },
        // The back edge fades out into the knee.
        { p: [L(0.76, -6.4 - press / 3), L(0.86, -5.8), L(0.96, -4.4), L(1.02, -1.6)], w: OUT * clamp(bent * 1.6), start: 1 },
      ],
      shade: [shape([L(0.3, -10), L(0.6, -9), L(0.84, -6), L(1, -4.6), L(0.9, -2.8), L(0.7, -3.4), L(0.4, -4)])],
      light: wear ? [] : [shape([L(0.54, 7), L(0.68, 6.4), L(0.8, 5), L(0.7, 4.8), L(0.56, 5.6)])],
      blue: [...zone(i, "quadriceps", [L(0.3, 7), L(0.56, 7), L(0.78, 5.4), L(0.9, 3), L(0.8, -0.6), L(0.5, -1), L(0.3, 0)]), ...zone(i, "hamstrings", [L(0.3, -3), L(0.5, -7), L(0.76, -5.6), L(0.86, -3.6), L(0.6, -2.4)])] });
    // The leg of the shorts.
    const dL = unit(add(L(1, 0), L(0, 0), -1)), fold = clamp((dL[1] * upP[0] - dL[0] * upP[1]) * s * 1.6 - 0.3);
    if (wear) {
      const glow = i === near ? zone(i, "glutes", [T(-3, 4), T(-9, 6), T(-12.4, 0), T(-10, -7), L(0.2, -7), L(0.16, -2)]) : [];
      lay({ fill: cloth(i), shadeTone: ["#0a0e1c", 0.18], open: shape([L(0.3, -14), L(0.3, 14), L(0.8, 14), L(0.8, -14)]), skin: [shape([L(-0.12, 6), L(0.02, 9.2), L(0.14, 9.7), L(0.3, 9.4), L(0.42, 9), L(0.5, 6), L(0.5, -5), L(0.42, -8.9), L(0.3, -9.5), L(0.14, -10), L(0, -10.2), L(-0.14, -8)]), ...(i === near ? [seat()] : [])],
        pens: [
          // The waistband goes in under the thigh when the hip bends, so it stops before the fold in the groin.
          ...(i === near ? [{ p: [T(lerp(9.8, -4.6, fold), lerp(6.2, 5.2, fold)), T(lerp(4, -6.4, fold), lerp(4.8, 5.5, fold)), T(lerp(-4, -8.4, fold), lerp(5, 6.1, fold)), T(-10.6, 7)] as P[], w: IN, start: 0.8, end: 0.8 }] : []), { p: [L(0.03, 9.2), L(0.06, 5.6), L(0.05, 2)], w: IN * 1.6 * fold, start: 1 }, { p: [L(0.14, -8.4), L(0.13, -5.4), L(0.08, -2.6)], w: IN * 1.1 }],
        shade: [shape([L(0.44, -10), L(0.44, -4), L(0.2, -4.6), L(0, -5.4), L(-0.1, -13), L(0.3, -13)])], blue: [...glow, ...zone(i, "hamstrings", [L(0.2, -3), L(0.24, -7), L(0.5, -7.2), L(0.76, -5.6), L(0.76, -2.4), L(0.5, -2.4)]), ...zone(i, "quadriceps", [L(0.2, 6), L(0.34, 7), L(0.56, 7), L(0.78, 5.4), L(0.78, -0.4), L(0.5, -1), L(0.24, 0)])] });
      return;
    }
    lay({ fill: cloth(i), shadeTone: ["#0a0e1c", 0.24], skin: [shape([L(-0.12, 7), L(0.02, 9.6), L(0.24, 10.4), L(0.42, 10), L(0.5, 9.4), L(0.51, 8.4), L(0.53, 0), L(0.5, -8.6), L(0.485, -9.6), L(0.4, -10.4), L(0.2, -11.4), L(0, -11.4), L(-0.14, -8)]), ...(i === near ? [seat()] : [])],
      pens: [
        { p: [L(0.49, 6.6), L(0.36, 6), L(0.24, 7)], w: IN * e, start: 0.6 }, { p: [L(0.5, -3.4), L(0.4, -2.6), L(0.26, -3.4)], w: IN * e, start: 0.6 }, { p: [L(0.38, -8.4), L(0.26, -7.6), L(0.12, -8.2)], w: IN * e }, { p: [L(0.36, 1.8), L(0.26, 3), L(0.14, 3)], w: IN * e },
        ...(i === near ? [{ p: [T(9.8, 6.2), T(4, 4.8), T(-4, 5), T(-10.6, 7)], w: IN, start: 0.8, end: 0.8 }, { p: [T(6, 3.6), T(5.6, 0.6), T(3.2, -1.6)], w: IN * (1 - fold) }, { p: [T(-6, 3.6), T(-6.8, 0.6), T(-6, -2.4)], w: IN }, { p: [T(0.4, 3.4), T(0.2, 1.4), T(-1.2, -0.8)], w: IN * 0.8 * (1 - fold) },
          // The fold in the groin gets deeper as the hip bends.
          { p: [L(-0.02, 9.8), L(0.05, 6), L(0.05, 1.4)], w: IN * 1.8 * fold, start: 1 }] : []),
      ],
      shade: [shape([L(0.52, -10.6), L(0.52, -3), L(0.3, -4.6), L(0.1, -5), L(-0.1, -7), L(-0.1, -13), L(0.3, -13)]), ...(i === near ? [shape([T(-14, 8), T(-8.6, 5), T(-8.8, -2), T(-6, -9), T(-14, -9)])] : [])] });
  };
  const seat = () => shape([T(10, 9.6), T(10.2, 8.8), T(10.2, 3), T(9.4, -3), T(6, -8), T(-2, -10.6), T(-9, -9.6), T(-12.8, -4.6), T(-13, 1), T(-11.2, 6), T(-10, 9.6), T(-9.4, 10.2), T(0, 8.2), T(9.4, 9.4)]);

  // ---- Trunk, neck and head. The chin points the way the face looks.
  const upH = unit(way(pose.head ?? pose.chest.up)), skull = add(add(T(-0.4, 60), upC, 4), upH, 12.2), Hd = (x: number, y: number): P => add(add(skull, upH, y * 0.95), [-upH[1], upH[0]], s * (x + 1.6) * 0.95);
  const trunk = () => {
    const row = (u: number): Pen[] => [{ p: [T(9.4 + 0.6 * bow, u), T(7, u - 0.5), T(4.6, u + 0.3)], w: IN * lerp(0.9, 1.3, bow), start: 0.8 }];
    const body: Part = { fill: colour.skin,
      skin: [arms[near as 0 | 1].cap,
        shape([T(7, -4), T(9.6, 4), T(9.6, 10), T(9.2 + bow, 16), T(9.2 + bow, 22), T(9.4, 28), T(10, 33), T(11.8, 38), T(12, 43), T(10.6, 48), T(7.4, 53), T(4.6, 57), T(0, 60), T(-6.4, 59.6), T(-9.4, 55.4), T(-11.2, 50), T(-11.6, 44), T(-10.6, 37), T(-8.8, 30), T(-7.6, 23), T(-7.6, 16), T(-9.2, 9), T(-11, 3), T(-9, -4)]),
        shape([T(5.6, 54), T(4.2, 58.6), T(4, 63), Hd(3.4, -8.6), Hd(0, 0), Hd(-7.4, -2), Hd(-7, -7), T(-5.8, 63), T(-7.2, 59), T(-9, 55), T(-2, 52)]),
        shape([Hd(-0.6, 12), Hd(3.8, 11), Hd(7, 7.8), Hd(8.4, 3.4), Hd(8.6, -1), Hd(8.4, -5.4), Hd(7.6, -9.4), Hd(5.4, -11.2), Hd(2.6, -10.4), Hd(-1, -7.6), Hd(-4.6, -6.6), Hd(-8, -4), Hd(-10, 0.6), Hd(-9.8, 5.4), Hd(-7.2, 9.6), Hd(-4, 11.6)]),
      ],
      pens: [
        // The jaw, the long muscle of the neck and the slope of the shoulder.
        { p: [Hd(4.4, -10.7), Hd(2.4, -10.1), Hd(-1, -7.4), Hd(-2.8, -3.8)], w: OUT * 0.9, start: 0.6 }, { p: [T(-3.4, 66), T(-0.6, 61.4), T(3.4, 56.6)], w: IN * 1.1 }, { p: [T(-5, 62), T(-5.4, 58.6), T(-4, 56)], w: IN },
        // Chest, ribs and the edge of the big back muscle.
        { p: [T(11.4, 37), T(8.8, 35.8), T(5.4, 36.8), T(3.2, 40)], w: IN * 1.4, start: 0.8 }, { p: [T(9, 45.6), T(7, 44), T(5, 44)], w: IN * 0.8 },
        { p: [T(6.4, 34), T(3.8, 31.8), T(1.4, 31.6)], w: IN }, { p: [T(6, 29.6), T(3.4, 27.6), T(0.8, 27.6)], w: IN }, { p: [T(5.6, 25), T(3.4, 23.4), T(1, 23.6)], w: IN * 0.9 },
        { p: [T(1, 42), T(-1, 35), T(-2.8, 28), T(-5.4, 21)], w: IN * 1.2 }, { p: [T(-3.4, 38), T(-5, 33), T(-6.2, 29)], w: IN * 0.9 },
        // Shoulder blade, the muscle beside the spine, and the side of the belly.
        { p: [T(-6, 49), T(-7.8, 44), T(-6.8, 38.6), T(-4.6, 37.4)], w: IN * 1.1 }, { p: [T(-5.8, 19), T(-5.4, 14.6), T(-6.6, 10.8)], w: IN },
        ...row(30), ...row(24.4), ...row(18.8), { p: [T(4.6, 21), T(4.2, 16), T(5.6, 11)], w: IN }, { p: [T(0.4, 18.6), T(-0.8, 15), T(0.6, 11.4)], w: IN * 0.9 },
      ],
      shade: [
        shape([T(-13, 46), T(-13, 30), T(-9, 18), T(-12, 6), T(-6.4, 8), T(-5.4, 18), T(-5.6, 27), T(-8, 36), T(-9.4, 44)]), shape([T(12.6, 37.6), T(8.6, 36), T(4.4, 37), T(6, 34.4), T(10.6, 33.4)]),
        shape([T(2.4, 24), T(0.4, 29), T(-1, 25), T(-2.6, 19), T(-1.6, 9), T(1.4, 9), T(1.4, 17)]), shape([Hd(5, -11), Hd(1, -9), Hd(-3, -5), Hd(-8, -4), T(-8, 60), T(-3, 60.6), T(4.6, 61)]),
        shape([Hd(-10.6, 3), Hd(-7.4, 2), Hd(-4.4, -3), Hd(1, -5.6), Hd(6.6, -8.4), Hd(8, -12), Hd(0, -12), Hd(-10, -7)]),
      ],
      light: [shape([Hd(2, 10), Hd(5, 7.6), Hd(6, 4), Hd(3.6, 4), Hd(1, 7)]), shape([T(9.8, 45), T(8.6, 48), T(5.6, 48.6), T(6.6, 45.6)])],
      blue: ([["abdominals", [T(9.6, 33), T(9.8, 20), T(9, 8), T(5, 9), T(4.6, 20), T(5.6, 31)]], ["chest", [T(11, 38), T(11, 45), T(7, 50), T(3, 46), T(4, 39)]], ["lats", [T(-1, 42), T(-2.6, 31), T(-6, 20), T(-8, 30), T(-10, 42), T(-6, 47)]], ["lower back", [T(-6.4, 24), T(-6, 10), T(-9, 8), T(-8, 24)]]] as [string, P[]][]).flatMap(([t, p]) => zone(effort[0]! > effort[1]! ? 0 : 1, t, p)) };
    lay(body);
    if (!wear) return;
    lay({ fill: wear.top, shadeTone: ["#0a0e1c", 0.16], blue: body.blue ?? [],
      skin: [arms[near as 0 | 1].cap, shape([T(7, -4), T(10, 4), T(10.1, 10), T(9.8 + bow, 16), T(9.8 + bow, 22), T(10, 28), T(10.7, 33), T(12.2, 38), T(12.4, 43), T(10.9, 48), T(8, 52.6), T(5.4, 55.6), T(2, 57), T(-3, 59.4), T(-6.8, 60.2), T(-9.8, 55.8), T(-11.7, 50), T(-12.1, 44), T(-11.1, 37), T(-9.3, 30), T(-8.2, 23), T(-8.2, 16), T(-9.7, 9), T(-11.4, 3), T(-9, -4)])],
      pens: [
        // The neckline, then folds in the cloth: from the armpit, and across the waist when the body bends.
        { p: [T(7.4, 51.2), T(3, 54.4), T(-2.4, 57.6), T(-6, 58.6)], w: IN * 0.9, start: 0.8 },
        { p: [T(11.8, 38), T(8.6, 35.6), T(5, 35.4)], w: IN }, { p: [T(4, 41), T(6, 38.4), T(8.6, 38)], w: IN * 0.8 }, { p: [T(-4, 40), T(-5.6, 34), T(-5, 28)], w: IN },
        { p: [T(9.6 + 0.6 * bow, 24), T(6, 22), T(2, 23)], w: IN * lerp(0.8, 1.5, bow), start: 0.8 }, { p: [T(9.6 + 0.6 * bow, 17), T(5.4, 15.4), T(1.6, 16.8)], w: IN * lerp(0.6, 1.5, bow), start: 0.8 },
        { p: [T(-8, 20), T(-5, 18.4), T(-2, 19.4)], w: IN * lerp(1, 0.4, bow), start: 0.8 }, { p: [T(-8.6, 13.4), T(-5.4, 12.6), T(-2.6, 14)], w: IN * lerp(0.9, 0.4, bow), start: 0.8 },
      ],
      shade: [shape([T(-13, 48), T(-13, 30), T(-10, 18), T(-13, 4), T(-6.4, 6), T(-5, 18), T(-5.4, 27), T(-7.6, 36), T(-9, 46)]), shape([T(13, 37.6), T(8.6, 35.6), T(4.4, 36), T(6, 33), T(11.4, 31.6)])],
      light: [shape([T(10, 45), T(8.8, 48), T(5.8, 48.6), T(6.8, 45.6)])] });
  };

  const far = (1 - near) as 0 | 1;
  // Rods on the far side lie behind the body, near ones in front of it, and a bar across is seen as a round end in the fist.
  const depth = (q: Rod) => (q.a[0] + q.b[0]) * (near ? -1 : 1), lay2 = (test: (d: number) => boolean) => rods(ctx, list.filter((q) => test(depth(q))), flat, colour.ink, colour.metal);
  lay2((d) => d < -2); bar(-12, 0); arm(arms[far]); leg(legs[far]!); trunk(); if (armUnder) arm(arms[near as 0 | 1]); leg(legs[near as 0 | 1]!); bar(0, 12); if (!armUnder) arm(arms[near as 0 | 1]);
  // Straps and rails on the near side pass outside the arm; only the hand closes over them.
  const outer = list.filter((q) => depth(q) > 2);
  if (outer.length) {
    lay2((d) => d > 2);
    const { hand, lines, wrist, heel } = arms[near as 0 | 1], held = new Path2D();
    for (const { a, b, r } of outer) { const p = flat(a), q = flat(b), l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1, n: P = [((p[1] - q[1]) / l) * (r + 0.8), ((q[0] - p[0]) / l) * (r + 0.8)]; held.addPath(shape([add(p, n), add(q, n), add(q, n, -1), add(p, n, -1)])); }
    // The heel of the hand has a line of its own only where it lies on a strap or a rail.
    lay({ skin: hand, pens: [...lines, { p: heel, w: OUT, on: held }], open: wrist });
  }
  if (hold !== "end") lay2((d) => Math.abs(d) <= 2);
}
