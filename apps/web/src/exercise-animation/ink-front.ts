/**
 * The body drawn by hand from behind or from the front: every part has its own outline, placed on the joints of a pose.
 * The inner lines are the edges of muscles and move with them.
 */
import { add as addV, bend, FORE, GRIP, hipOf, lerp, type Pose3, project, SHIN, shoulderOf, THIGH, TORSO, UPPER, type V, type View } from "./body";
import { add, areaOf, clamp, COLOURS, IN, land, layer, layPart, mix, OUT, type P, paintSkin, type Part, type Pen, shape, stroke, unit, type Worked } from "./ink";

export interface Look { /** The legs in front of the trunk or behind it, each a part of its own. */ legs?: "over" | "under"; /** The arms lie in front of the chest. */ armsOver?: boolean; /** Seen from the front instead of from behind. */ front?: boolean; /** Straight at what the hands hold: up at a bar, sideways at a pole. */ grip: P }

export function drawFront(ctx: CanvasRenderingContext2D, pose: Pose3, view: View, effort: number[], scale: number, origin: P, { front = false, grip, main, also, legs: layers, armsOver = false }: Look & Worked, colour = COLOURS) {
  const cam = project(view), flat = (v: V): P => { const q = cam(v); return [q[0], q[1]]; };
  const way = (a: V): P => { const o = flat([0, 0, 0]), q = flat(a); return [q[0] - o[0], q[1] - o[1]]; };

  // How broad each part is. Lean, like the body seen from the side.
  const lean = front ? { waist: 0.92, chest: 0.83, joint: 3.4, arm: 0.76, fore: 0.8, leg: 0.85 } : { waist: 0.94, chest: 0.88, joint: 2.2, arm: 0.85, fore: 0.86, leg: 0.89 };

  // ---- Trunk. x is out to the side, u is height above the hips.
  const hips = flat(pose.hips), top = flat(pose.shoulders);
  const upC = unit(way(pose.chest.up)), upP = unit(way(pose.pelvis.up));
  const T = (s: number, x: number, u: number): P => {
    const v = clamp(u / TORSO), span = Math.hypot(top[0] - hips[0], top[1] - hips[1]);
    const q1 = add(hips, upP, span / 3), q2 = add(top, upC, -span / 3);
    const at = add(add(add([hips[0] * (1 - v) ** 3, hips[1] * (1 - v) ** 3], q1, 3 * v * (1 - v) ** 2), q2, 3 * v * v * (1 - v)), top, v ** 3);
    const up = unit(mix(upP, upC, v)), over = u > TORSO ? u - TORSO : u < 0 ? u : 0;
    return add(add(at, up, over), [-up[1], up[0]], s * x * lerp(lean.waist, lean.chest, clamp((u - 8) / 30)));
  };

  // Which side of the body a point is on, however the body is turned.
  const sideOf = (q: P, from: P, up: P) => ((q[0] - from[0]) * -up[1] + (q[1] - from[1]) * up[0] < 0 ? -1 : 1);
  const over: Path2D[] = [];
  type Bin = Required<Pick<Part, "skin" | "pens" | "shade" | "light" | "blue">>;
  const fresh = (): Bin => ({ skin: [], pens: [], shade: [], light: [], blue: [] });
  const body = fresh(), limbs: Bin[] = [], foreBins: Bin[] = [], armBins: (Bin & { open: Path2D })[] = [], elbows = new Path2D();
  let { skin, pens, shade, light, blue } = body;
  /** What follows is drawn into this part. */
  const into = (b: Bin) => { ({ skin, pens, shade, light, blue } = b); };
  const clothPens: Pen[] = [];
  const sides = ([0, 1] as const).map((i) => {
    const S3 = addV(shoulderOf(pose, i), pose.chest.side, i ? lean.joint : -lean.joint), a = pose.arms[i], reach = a.kind === "flat" ? FORE : FORE + GRIP, b = bend(S3, a.hand, UPPER + lean.joint * 0.5, reach + lean.joint * 0.4, a.elbow);
    const S = flat(S3), E = flat(b.mid), G = flat(b.end), s = sideOf(S, top, upC);
    const k = clamp((effort[i]! - 0.12) / 0.88); // How hard this side pulls.
    const limb = (from: P, to: P, full: number) => { const d = unit(add(to, from, -1)), l = Math.hypot(to[0] - from[0], to[1] - from[1]), n: P = [s * d[1], -s * d[0]]; return (t: number, w: number): P => add(add(from, d, t < 0 ? t * 30 : t * l), n, w * full); };
    const A = limb(S, E, 1.09 * lean.arm), W = mix(E, G, FORE / reach), F = limb(E, W, 1.04 * lean.fore);
    const dA = unit(add(E, S, -1)), dF = unit(add(G, E, -1));
    const flex = clamp((1 - (dA[0] * dF[0] + dA[1] * dF[1])) / 1.6); // 0 straight, 1 fully bent.
    const lift = clamp(-(dA[0] * upC[0] * -1 + dA[1] * upC[1] * -1) * 0.5 + 0.5); // 0 arm down, 1 straight up.
    return { i, s, S, E, G, W, A, F, dF, flex, lift, k };
  });

  // ---- Legs
  const legs = ([0, 1] as const).map((i) => {
    const H3 = hipOf(pose, i), l = pose.legs[i], b = bend(H3, l.ankle, THIGH, SHIN, l.knee);
    const H = flat(H3), K = flat(b.mid), N = flat(b.end), s = sideOf(H, hips, upP);
    const limb = (from: P, to: P) => { const d = unit(add(to, from, -1)), l2 = Math.hypot(to[0] - from[0], to[1] - from[1]); const n: P = [s * d[1], -s * d[0]]; return (t: number, w: number): P => add(add(from, d, t * l2), n, w * lean.leg); };
    const L = limb(H, K), C = limb(K, N), long = Math.min(1, Math.hypot(...way(l.toes))), toe = add(add(N, way(l.toes), 19), way(l.sole), 7.5 * (1 - long));
    const O = limb(N, toe);
    if (layers) { const own = fresh(); limbs.push(own); into(own); }
    skin.push(
      shape([L(0.3, 6), L(0.4, 8.8), L(0.55, 8.5), L(0.75, 7), L(0.9, 5.9), L(1, 5.3), L(1.08, 3), L(1.08, -3), L(1, -5), L(0.9, -5.7), L(0.72, -6.6), L(0.55, -7.5), L(0.4, -7.9), L(0.3, -6)]),
      shape([C(-0.09, 3), C(-0.04, 5), C(0.06, 5.5), C(0.2, 6.5), C(0.34, 6.4), C(0.52, 5), C(0.74, 3.5), C(0.92, 3), C(1.04, 3.2), C(1.04, -3.1), C(0.9, -2.9), C(0.74, -3.3), C(0.56, -4.7), C(0.4, -6.4), C(0.24, -6.3), C(0.08, -5.2), C(-0.04, -4.8), C(-0.09, -3)]),
      shape([O(-0.16, 1), O(-0.06, 2.8), O(0.12, 3.1), O(0.3, 3.2), O(0.5, 4), O(0.76, 4.7), O(0.94, 3.8), O(1.02, 1), O(1.03, -2.4), O(0.9, -4.1), O(0.7, -4), O(0.4, -3), O(0.15, -2.8), O(-0.06, -2.7), O(-0.16, -1)]),
    );
    if (front) pens.push(
      // The front of the thigh: a long line in the middle, and the two muscles that end beside the kneecap.
      { p: [L(0.56, 1.6), L(0.7, 1), L(0.85, 1.4)], w: IN * 0.9 }, { p: [L(0.57, 5.6), L(0.75, 5), L(0.91, 2.8)], w: IN },
      { p: [L(0.6, -2.4), L(0.76, -4.6), L(0.9, -4.7), L(0.96, -2.6)], w: IN },
      { p: [C(-0.05, 2.7), C(0.03, 3.1), C(0.1, 1.4)], w: IN }, { p: [C(-0.02, -2.6), C(0.05, -2.5), C(0.1, -0.9)], w: IN },
      { p: [C(0.15, -0.9), C(0.4, -0.3), C(0.74, -1.2)], w: IN }, { p: [C(0.17, 3), C(0.36, 3.2), C(0.6, 1.2)], w: IN * 0.9 },
      { p: [C(0.22, -4.2), C(0.38, -4.2), C(0.52, -3)], w: IN * 0.9 }, { p: [C(0.8, 0.9), C(0.9, 0.5), C(1, 0.9)], w: IN * 0.8 },
      ...[-2.4, -0.9, 0.6, 2.1].map((x) => ({ p: [O(1, x), O(0.9, x * 0.98), O(lerp(0.76, 0.84, long), x * 0.95)] as P[], w: IN * 0.9, start: 1 })),
      { p: [O(0.3, 0.8), O(0.5, 1.2), O(0.68, 1)], w: IN * 0.7 * long },
    );
    else pens.push(
      { p: [L(0.6, 1.2), L(0.76, 2.2), L(0.95, 4.4)], w: IN, end: 0.3 }, { p: [L(0.62, -1.6), L(0.8, -2.4), L(0.97, -4)], w: IN, end: 0.3 },
      { p: [C(0.02, 2.6), C(0.05, 0.4), C(0.02, -1.6)], w: IN * 0.8 },
      { p: [C(0.3, 3.6), C(0.46, 3.8), C(0.55, 2.2), C(0.52, 0.8)], w: IN }, { p: [C(0.34, -3.8), C(0.52, -4), C(0.62, -2.4), C(0.58, -0.6)], w: IN },
      { p: [C(0.12, 0.4), C(0.26, 0.9), C(0.42, 0.3)], w: IN * 0.8 },
      { p: [C(0.7, 1.4), C(0.84, 1), C(0.98, 1.5)], w: IN * 0.8 }, { p: [C(0.72, -1.3), C(0.86, -0.9), C(0.99, -1.4)], w: IN * 0.8 },
      { p: [O(0.12, 2), O(0.17, 0), O(0.12, -2)], w: IN * 0.8 }, { p: [O(0.34, -1.4), O(0.55, 0.2), O(0.74, -0.8)], w: IN * 0.8 },
    );
    shade.push(shape([L(0.42, -9), L(0.7, -8), L(0.94, -6.4), L(0.9, -4), L(0.72, -4.2), L(0.52, -4.4)]), shape([C(0.06, -6), C(0.3, -7), C(0.6, -5.4), C(0.84, -3.6), C(0.62, -2.6), C(0.4, -3.4), C(0.2, -3.6)]));
    if (front) shade.push(shape([C(-0.02, 2.4), C(0.06, 2.8), C(0.12, 0.6), C(0.08, -2.4), C(0.02, -2.4), C(0.06, 0.4)]));
    const e = clamp((effort[i]! - 0.16) / 0.7) ** 0.8;
    const zone = (tint: string, p: P[], much = 1) => { const first = main.includes(tint); if (first || also.includes(tint)) blue.push({ path: shape(p), a: e * (first ? 1 : 0.7) * much, tone: first ? colour.main : colour.also }); };
    if (front) {
      zone("quadriceps", [L(0.34, 6), L(0.56, 7), L(0.78, 5.6), L(0.92, 2.6), L(0.92, -2.6), L(0.78, -4.6), L(0.56, -4), L(0.34, -2)]);
      zone("adductors", [L(0.34, -5), L(0.5, -7), L(0.72, -6), L(0.6, -3.6)]);
      zone("calves", [C(0.12, 5), C(0.3, 6), C(0.5, 4), C(0.34, 2.8)]); zone("calves", [C(0.12, -4.6), C(0.32, -6), C(0.52, -4), C(0.34, -2.8)]);
    } else {
      zone("hamstrings", [L(0.34, 6), L(0.6, 6.4), L(0.9, 4.4), L(0.8, 0), L(0.9, -4.4), L(0.6, -6), L(0.34, -6)]);
      zone("calves", [C(0.1, 3.6), C(0.28, 5.4), C(0.52, 3.6), C(0.56, 0), C(0.52, -3.6), C(0.28, -5.4), C(0.1, -3.6)]);
    }
    return { s, L, H, K };
  });
  into(body);

  // ---- Trunk, neck and head
  const half = (q: (typeof sides)[number]): P[] => {
    const { s, A, k } = q;
    const trapIn = T(s, 6.4, 64.6), delt = A(0.02, 6.2);
    return [T(s, 13.6, 0), T(s, 13.2, 8), T(s, 12.9, 14), T(s, 14 + 0.3 * k, 20.5), T(s, 16.6 + 0.7 * k, 28.5), T(s, 19 + 1.2 * k, 37), mix(T(s, 20.4 + 1 * k, 44), A(0.2, -5.4), 0.5), A(0.34, -4.6), A(0.3, 0), A(0.1, 5), add(mix(delt, trapIn, 0.34), upC, -0.5), add(mix(delt, trapIn, 0.72), upC, -0.4), trapIn];
  };
  const [r, l] = sides.sort((a, b) => b.s - a.s) as [(typeof sides)[number], (typeof sides)[number]];
  skin.push(shape([...half(r), ...half(l).reverse()]));
  const upH = unit(way(pose.head ?? pose.chest.up)), nape = T(1, 0, 60), skull = add(add(nape, upC, 4), upH, 12.6);
  const Hd = (x: number, y: number): P => add(add(skull, upH, y * 0.95), [-upH[1], upH[0]], x * 0.94);
  if (front) {
    // The face stays empty; the chin lies in front of the neck.
    skin.push(shape([T(1, 7.8, 56), T(1, 6.2, 62), Hd(6, -7), Hd(5, 0), Hd(-5, 0), Hd(-6, -7), T(-1, 6.2, 62), T(-1, 7.8, 56)]));
    // The slope from the neck to the shoulder stays soft when the arm goes up.
    for (const { s, A } of sides) skin.push(shape([T(s, 2, 68), T(s, 6.2, 65.4), mix(T(s, 6.2, 65.4), A(0.1, 7), 0.5), A(0.1, 6.6), A(0.24, 4), A(0.1, 0), T(s, 8, 48), T(s, 2, 52)]));
    over.push(shape([Hd(0, 12), Hd(4.2, 11), Hd(7.3, 7.4), Hd(8, 2), Hd(7.2, -3.6), Hd(5, -8.4), Hd(2, -11), Hd(-2, -11), Hd(-5, -8.4), Hd(-7.2, -3.6), Hd(-8, 2), Hd(-7.3, 7.4), Hd(-4.2, 11)]));
  } else {
    shade.push(shape([Hd(-8.4, 5), Hd(-6.4, 1), Hd(-5.6, -5), Hd(-3, -9), Hd(3, -9.4), Hd(6.8, -7), Hd(6.8, -13), Hd(-6.8, -13), Hd(-9, -4)]));
    light.push(shape([Hd(3.6, 9.4), Hd(6, 6.4), Hd(5.6, 2.6), Hd(3, 3), Hd(1.2, 6.4)]));
    skin.push(shape([T(1, 7.6, 58), T(1, 6.3, 64), Hd(6.5, -9.8), Hd(7.1, -5.6), Hd(8, -1), Hd(8, 3.6), Hd(6.6, 8.6), Hd(3.4, 11.4), Hd(0, 12), Hd(-3.4, 11.4), Hd(-6.6, 8.6), Hd(-8, 3.6), Hd(-8, -1), Hd(-7.1, -5.6), Hd(-6.5, -9.8), T(-1, 6.3, 64), T(-1, 7.6, 58)]));
  }

  for (const { i, s, A, F, W, G, E, dF, flex, lift, k } of sides) {
    const seen = clamp((Math.hypot(W[0] - E[0], W[1] - E[1]) / FORE - 0.55) / 0.3);
    const bulge = clamp(0.25 * k + 0.75 * flex);
    // The forearm and hand are a part of their own, so that both keep their outline where the arm folds. Nothing is drawn between the two in the elbow.
    const low = fresh(), own = armsOver ? { ...fresh(), open: shape([A(-0.5, 12), A(0.12, 12), A(0.2, 0), A(0.12, -12), A(-0.5, -12)]) } : { ...body, open: new Path2D() };
    if (armsOver) { armBins.push(own); body.skin.push(shape([A(-0.08, 1.5), A(0, 4.6), A(0.1, 7.5), A(0.2, 7), A(0.24, 0), A(0.14, -5.4), A(-0.1, -3)])); into(own); }
    // Upper arm: shoulder cap, dip, then biceps on one side and triceps on the other.
    skin.push(shape([A(front ? -0.08 : -0.16, 1.5), A(front ? 0 : -0.05, front ? 4.6 : 5.2), A(0.1, 7.5), A(0.27, 7.2), A(0.42, 5.5), A(0.54, 5.1 + 0.3 * bulge), A(0.7, 5.2 + 1.1 * bulge), A(0.87, 4.6 + 0.4 * bulge), A(0.98, 4.1), A(1.07, 2.4), A(1.09, 0), A(1.05, -3), A(0.96, -4.4), A(0.86, -4.8), A(0.7, -5.4), A(0.5, -6.2 - 0.3 * k), A(0.32, -6.2), A(0.14, -5.4), A(front ? -0.03 : -0.08, -3)]));
    // Forearm: thick below the elbow, thin at the wrist.
    const fore = shape([F(-0.12, 0), F(-0.08, 2.6), F(0.02, 4.2), F(0.2, 5.5 + 0.4 * k), F(0.36, 5.2 + 0.2 * k), F(0.56, 4), F(0.8, 3), F(1.05, 2.8), F(1.05, -2.8), F(0.8, -3.1), F(0.56, -4.2), F(0.36, -5.1), F(0.18, -5.3 - 0.4 * k), F(0.04, -4.8), F(-0.06, -3.8)]); low.skin.push(fore);
    if (armsOver) armBins.push({ ...low, open: shape([A(0.84, 3.6), A(1, 3.2), A(1.09, 0), A(1.02, -3.4), A(0.84, -3.8)]) });
    else { foreBins.push(low); const t = lerp(0.2, 0.06, clamp(flex * 1.6)); elbows.addPath(shape([F(-0.12, 0), F(-0.08, 2.6), F(0.02, 4.2), F(t, 5.5 + 0.4 * k), F(t, -5.3 - 0.4 * k), F(0.04, -4.8), F(-0.06, -3.8)])); }
    into(low);
    if (pose.arms[i].kind === "flat") {
      // The back of a hand flat on the floor, fingers spread a little.
      const dH = unit(add(unit(way(pose.arms[i].fingers ?? [0, 0, 1])), dF, 0.45)), nH: P = [s * dH[1], -s * dH[0]], M = (y: number, x: number): P => add(add(G, dH, y), nH, -x);
      // The thumb is on the side of the body.
      skin.push(shape([add(add(W, dF, -1), [s * dF[1], -s * dF[0]], -2.6), M(-1.4, 3), M(2, 3.8), M(6, 4.3), M(8.6, 3.6), M(9.2, 0), M(8.2, -3.8), M(5, -4.1), M(1, -3.4), M(-1.4, -2.8), add(add(W, dF, -1), [s * dF[1], -s * dF[0]], 2.6)]));
      const fingers = [[3.3, 14, 5.6], [1.15, 17, 1.9], [-1.1, 17.4, -1.6], [-3.1, 16, -5]] as const;
      for (const [x, y, tip] of fingers) { const mid = (x + tip) / 2; skin.push(shape([M(6.4, x + 1.1), M(10.5, mid + 1.05), M(y - 1.6, tip + 0.85), M(y, tip), M(y - 1.4, tip - 0.95), M(10.5, mid - 1.05), M(6.4, x - 1.1)])); pens.push({ p: [M(10.6, mid + 0.7), M(11, mid), M(10.6, mid - 0.7)], w: IN * 0.6 }); }
      skin.push(shape([M(0.4, -2), M(1.6, -4.6), M(4, -7), M(7, -8.8), M(8.4, -8.6), M(8, -7), M(6, -4.8), M(4.8, -2)]));
      for (const x of [-2.1, 0, 2.2]) pens.push({ p: [M(8.4, x * 1.04), M(6, x * 0.9), M(3, x * 0.6)], w: IN * 0.8, start: 1 });
    } else {
    // Hand: the back of a fist with four fingers over the bar.
    const dH = unit(add(mix(dF, grip, 0.45), [0, 0])), nH: P = [s * dH[1], -s * dH[0]];
    const M = (y: number, x: number): P => add(add(G, dH, y * 0.92), nH, x * 0.88);
    skin.push(shape([add(W, dF, -1.5), add(add(W, dF, -1), [s * dF[1], -s * dF[0]], 2.8), M(-4.6, 3.5), M(-1.6, 4.7), M(1.4, 5), M(2.6, 3), M(2.6, -3), M(1.4, -4.9), M(-1.8, -4.5), M(-4.8, -3.4), add(add(W, dF, -1), [s * dF[1], -s * dF[0]], -2.8)]));
    for (const [x, y] of [[3.75, 2], [1.25, 2.5], [-1.25, 2.4], [-3.65, 1.7]] as const) skin.push(shape([M(y + 1.5, x), M(y + 0.9, x + 1.2), M(y - 1.4, x + 1.35), M(y - 2.6, x), M(y - 1.4, x - 1.35), M(y + 0.9, x - 1.2)]));
    skin.push(shape([M(-3.4, 3), M(-2.6, 5.6), M(-0.4, 6.2), M(0.8, 5), M(-1, 3)])); // Thumb.
    for (const x of [2.5, 0, -2.45]) pens.push({ p: [M(3, x), M(1.2, x * 1.02), M(-0.8, x)], w: IN, start: 1 });
    pens.push({ p: [M(-1.4, 1.7), M(-3.4, 1.3)], w: IN * 0.8 }, { p: [M(-1.6, -1), M(-3.8, -0.7)], w: IN * 0.8 }, { p: [M(-3.4, 3.6), M(-2, 4), M(-0.6, 4.6)], w: IN * 0.8 });
    }

    pens.push(
      { p: [F(0.05, 1.6), F(0.24, 2.5 + 0.5 * k), F(0.48, 1.8), F(0.66, 0.6)], w: IN * seen }, { p: [F(0.14, -2.4), F(0.32, -2.2), F(0.5, -2.6)], w: IN * 0.9 * seen },
      { p: [F(0.6, -1.2), F(0.78, -0.8), F(0.98, -1.1)], w: IN * 0.8 * seen }, { p: [F(0.72, 1.6), F(0.88, 1.2), F(1.02, 1.5)], w: IN * 0.7 * seen },
    );
    into(own);
    // ---- Inner lines of the upper arm.
    pens.push(
      // The shoulder muscle: its two edges meet a third down the arm.
      { p: [A(0.52, 0.4), A(0.36, 2.6), A(0.14, 3.6), A(-0.04, 2.6)], w: IN },
      { p: [A(0.5, -0.8), A(0.3, -2.6), A(0.08, -3), T(s, lerp(13, 14, lift), lerp(49, 50, lift))], w: IN * 1.1 },
      // Biceps and triceps.
      { p: [A(0.58, 2.6), A(0.74, 2.8 + 0.8 * bulge), A(0.92, 1.6)], w: IN * lerp(0.8, 1.1, bulge) },
      { p: [A(0.46, -3.4), A(0.62, -2.6 - 0.6 * k), A(0.8, -2.2)], w: IN }, { p: [A(0.84, -3), A(0.94, -1.4), A(1.03, -1.2)], w: IN * 0.8 },
    );
    into(body);

    if (front) pens.push(
      // The two cords of the neck meet between the collarbones.
      { p: [T(s, 5.2, 63), T(s, 3.4, 58.6), T(s, 1, 54.6)], w: IN }, { p: [T(s, 1.6, 53.6), T(s, 5.4, 52.8), T(s, 9.8, 54.6), mix(T(s, 14, 56.6), A(0, 3), 0.4)], w: IN },
      // The chest: down beside the breastbone and out under the muscle in one stroke, and an outer edge that comes from the arm. They don't meet.
      { p: [T(s, 3.6, 50.2), T(s, 1.5, 47), T(s, 1, 42), T(s, 1.9, 38.8), T(s, 5.8, 37 + 0.4 * lift)], w: IN * 1.15 },
      { p: [mix(T(s, 16.4, 48), A(0.14, -2.6), 0.55), T(s, 15, 43.6 + lift), T(s, 13.4, 39.6 + lift), T(s, 11, 37.4 + lift)], w: IN * 1.2 },
      { p: [mix(T(s, 13, 49.6), A(0.1, -1), 0.3), T(s, 11.2, 47.4), T(s, 9.8, 44.8)], w: IN * 0.8 * clamp(lift * 3 - 1.8) },
      // Slips of muscle grip the ribs like fingers, each below the last.
      { p: [T(s, 17.8, 39.4), T(s, 15, 36), T(s, 11.6, 34.6)], w: IN * 1.1 }, { p: [T(s, 16.8, 34.6), T(s, 14, 31.6), T(s, 10.9, 30.6)], w: IN * lerp(1, 1.2, k) }, { p: [T(s, 15.2, 29.8), T(s, 13, 27.2), T(s, 10.6, 26.6)], w: IN * lerp(0.9, 1.1, k) },
      // The arch of the ribs.
      { p: [T(s, 1.2, 35.2), T(s, 4.8, 33.6), T(s, 8, 30.6), T(s, 10, 27)], w: IN * lerp(1, 1.2, k) },
      // The belly in three rows; the strokes are a little different left and right.
      { p: [T(s, 0.8, 29 + 0.3 * s), T(s, 3.4, 29.9 + 0.2 * s), T(s, 6.8, 29)], w: IN * lerp(0.85, 1.2, k) },
      { p: [T(s, 0.8, 23.2 - 0.3 * s), T(s, 3.8, 23.9 - 0.2 * s), T(s, 7.6, 22.6)], w: IN * lerp(0.95, 1.25, k) },
      { p: [T(s, 1, 17.4 + 0.3 * s), T(s, 3.8, 17.9), T(s, 6.8, 16.6)], w: IN * lerp(0.7, 1.15, k) },
      { p: [T(s, 8.6, 27.4), T(s, 9.3, 24.4), T(s, 9, 21.4)], w: IN * lerp(1, 1.2, k) }, { p: [T(s, 8.6, 19.8), T(s, 8.5, 15.6), T(s, 6.6, 10.6)], w: IN },
      // The side of the belly and the groove above the hip.
      { p: [T(s, 13, 23.6), T(s, 11.4, 20.6), T(s, 11.2, 17.2)], w: IN * lerp(0.9, 1.1, k) }, { p: [T(s, 12.8, 15), T(s, 10.6, 11.8), T(s, 7.8, 9.8)], w: IN * 1.15 },
    );
    else {
    // ---- The back. The blades glide apart and turn when the arm goes up, and in and down when the back pulls.
    const up = clamp(lift * 2 - 1), inn = 1.6 * k, drop = 2 * k, B = (x: number, y: number) => T(s, x - inn, y - drop);
    pens.push(
      // The top of the spine: a small V where the neck, the shoulders and the back meet.
      { p: [T(s, 4.2, 67.4), T(s, 3.4, 64.6), T(s, 3.7, 62)], w: IN }, { p: [T(s, 4.6, 55.8), T(s, 2.4, 53.8), T(s, 0.7, 50.8)], w: IN * 0.9 },
      // The trapezius: its upper edge along the shoulder, and a long bow from the blade down to the spine.
      { p: [B(16.4, lerp(52.6, 56.6, up)), B(13, lerp(53, 52.6, up)), B(8.6, lerp(51.6, 49.4, up)), T(s, 2.6, 48.8)], w: IN * 1.15 },
      { p: [B(lerp(9.4, 11.4, up), 47.4), B(lerp(8, 9.6, up), 42), T(s, 5.6 - 0.6 * k, 36.6), T(s, 2.2, 31)], w: IN * lerp(1.2, 1.4, k) },
      // The lower corner of the blade, clearer the further in it glides.
      { p: [B(18, 43), B(15.6, 39.4), B(12.2, 37.4), B(9, 37.8)], w: IN * lerp(1.25, 0.95, up) },
      { p: [B(19, 48.2), B(16, 46), B(12.8, 46.2)], w: IN * 0.95 },
      // The big back muscle: from the armpit down, its outer edge along the side, and its inner edge to the hip.
      { p: [mix(T(s, 20.4 + k, 44), A(0.2, -5.4), 0.5), T(s, 18.6, 42), T(s, 17, 38.6)], w: IN * 1.4 * clamp(1.5 - 2.2 * lift), start: 1 },
      { p: [T(s, 16.8, 35.4), T(s, 14.4, 31.8 - 0.6 * k), T(s, 11.2 - k, 29.4)], w: IN * lerp(1, 1.3, k) },
      { p: [T(s, 12.4 - k, 33.4), T(s, 10 - k, 30.4), T(s, 7.6 - k, 28.6)], w: IN * 1.2 * k },
      { p: [T(s, 16.4, 29.6), T(s, 14, 23.6), T(s, 12.4, 17.2)], w: IN * 1.05 },
      { p: [T(s, 11.6, 23), T(s, 9.8, 17), T(s, 7.4, 11.4)], w: IN * lerp(1.1, 1.3, k) },
      // The two columns beside the spine.
      { p: [T(s, 2, 28.6), T(s, 2.9, 23.4), T(s, 5.6, 16.6)], w: IN * lerp(1.05, 1.2, k) }, { p: [T(s, 1.6, 14.6 + 0.3 * s), T(s, 3.2, 15), T(s, 5, 14.4)], w: IN * 0.75 },
    );
    shade.push(
      // Under the blade towards the side, the groove of the spine, and the side of the body.
      shape([B(18.4, 43.4), B(15.6, 39.4), B(12.2, 37.4), B(9, 37.8), T(s, 5.6 - 0.6 * k, 36.4), T(s, 2.2, 31), T(s, 5.6, 33), T(s, 9.6, 34.4), T(s, 14, 35.6), T(s, 17.6, 38.4)]),
      shape([T(s, 0, 30), T(s, 1.6, 28.6), T(s, 2.7, 23.4), T(s, 5.2, 16.6), T(s, 2.6, 17), T(s, 1, 14), T(s, 0, 11)]), shape([T(s, 9.4, 17), T(s, 7.4, 11.4), T(s, 9.6, 9), T(s, 12, 9.4), T(s, 12.2, 15), T(s, 11.4, 21)]),
      shape([T(s, 19.8, 36), T(s, 17.6, 28), T(s, 15, 20), T(s, 14.2, 8), T(s, 11.6, 9), T(s, 12.2, 17), T(s, 13.8, 23.6), T(s, 16.4, 30)]),
      shape([T(s, 0.2, 68), T(s, 3.4, 67.4), T(s, 2.6, 62.4), T(s, 1, 57.6), T(s, 0, 56.4)]),
    );
    light.push(shape([T(s, 4.8, 54.6), T(s, 8.6, 55.6), T(s, 12.6, 57), T(s, 11.8, 54.6), T(s, 8.4, 52.4), T(s, 5, 51.8)]));
    }
    if (front) {
      shade.push(
        // Under the chest, beside the breastbone, along the side, over the ribs and in the groove of the hip.
        shape([T(s, 0, 47), T(s, 1, 46), T(s, 1.1, 41), T(s, 3, 37.8), T(s, 7.6, 36.2 + 0.6 * lift), T(s, 12, 38 + lift), T(s, 15, 43), T(s, 14.8, 38.4), T(s, 11, 35.4), T(s, 6, 34.4), T(s, 2, 35.8), T(s, 0, 37)]),
        shape([T(s, 16.4, 34), T(s, 15.8, 29), T(s, 14, 20), T(s, 13.4, 8), T(s, 11, 9), T(s, 12, 15), T(s, 11.6, 21), T(s, 12.8, 27), T(s, 13.6, 34)]),
        shape([T(s, 8.8, 28), T(s, 11, 26), T(s, 11, 20), T(s, 9.6, 14), T(s, 6.6, 10.6), T(s, 8.5, 15.6), T(s, 9, 21), T(s, 9.2, 24.6)]),
        shape([T(s, 0.4, 62), T(s, 4.6, 63), T(s, 3, 58.6), T(s, 0.4, 55.4)]),
      );
      light.push(shape([T(s, 3, 50.6), T(s, 7, 50.8), T(s, 11.4, 52.4), T(s, 11, 50.2 + lift), T(s, 7, 48.4), T(s, 3.4, 48.6)]));
    }
    // The underside of the arm, and the light on the shoulder.
    own.shade.push(shape([A(0.3, -7), A(0.5, -7), A(0.84, -5.4), A(0.98, -4.2), A(0.84, -3), A(0.62, -3.6), A(0.44, -4)]));
    low.shade.push(shape([F(0.02, -5), F(0.2, -6), F(0.5, -5), F(0.84, -3.4), F(0.6, -2.4), F(0.36, -3), F(0.18, -3)]));
    own.light.push(shape([A(0.06, 4.8), A(0.2, 5.4), A(0.34, 4), A(0.24, 2.4), A(0.1, 2.8)]));
    // ---- Where it works.
    const e = clamp((effort[i]! - 0.16) / 0.7) ** 0.8;
    const zone = (tint: string, p: P[], much = 1) => { const first = main.includes(tint); if (first || also.includes(tint)) (tint === "forearms" ? low : /shoulders|ceps/.test(tint) ? own : body).blue.push({ path: shape(p), a: e * (first ? 1 : 0.7) * much, tone: first ? colour.main : colour.also }); };
    if (front) {
      zone("lats", [A(0.22, -4.6), T(s, 18.4, 41), T(s, 15.6, 30), T(s, 13.8, 22), T(s, 12.6, 24), T(s, 13.4, 34), T(s, 15, 41)]);
      zone("abdominals", [T(s, 0.6, 35), T(s, 4.4, 33), T(s, 6.4, 29), T(s, 6.6, 21), T(s, 5.4, 13), T(s, 3, 6), T(s, -0.6, 6), T(s, -0.6, 35)]);
      zone("abdominals", [T(s, 9.4, 28), T(s, 12.6, 25), T(s, 12.6, 13), T(s, 9, 11), T(s, 8.4, 19)], 0.7);
      zone("shoulders", [A(-0.04, 4), A(0.12, 6), A(0.3, 5), A(0.46, 1), A(0.28, -2), A(0.04, -1)]);
      zone("chest", [T(s, 1.6, 50), T(s, 2, 39), T(s, 6, 37), T(s, 11, 38.4), T(s, 15, 45), T(s, 11, 51)]);
      zone("triceps", [A(0.34, -3.4), A(0.5, -5.8), A(0.74, -5), A(0.9, -3), A(0.6, -2.2)]);
    } else {
      zone("lats", [A(0.22, -4), T(s, 19, 41), T(s, 17, 34), T(s, 13.4, 24), T(s, 10, 15), T(s, 4, 10), T(s, 2, 16), T(s, 2, 27), T(s, 7, 36), T(s, 13, 43)]);
      zone("shoulders", [A(-0.04, 4), A(0.12, 6), A(0.3, 5), A(0.46, 1), A(0.28, -2), A(0.04, -1)]); zone("triceps", [A(0.34, -3.4), A(0.5, -5.8), A(0.74, -5), A(0.92, -3), A(0.8, 0.6), A(0.5, 0.4)]);
      // The chest is on the other side; it shows as a glow at the edge below the armpit.
      zone("chest", [A(0.16, -5), T(s, 20, 42), T(s, 17.6, 34), T(s, 15.4, 36), T(s, 16, 44)]);
      zone("middle back", [T(s, 1.6, 49), T(s, 1.6, 36), T(s, 5, 39), T(s, 7.6, 47)]);
    }
    zone("biceps", [A(0.5, 1.6), A(0.68, 5.4), A(0.9, 4), A(0.86, 0.6)]);
    // On a straight arm the blue of the forearm fades out over the elbow.
    const past = low.blue.length;
    zone("forearms", [F(0.04, 3), F(0.24, 4.6), F(0.52, 3), F(0.5, -2.6), F(0.22, -4), F(0.06, -2.6)], 0.86);
    for (const b of low.blue.slice(past)) own.blue.push({ ...b, a: b.a * clamp(1.3 - 2.6 * flex) });
  }
  if (front) pens.push({ p: [T(1, 0.2, 34.6), T(1, -0.2, 29), T(1, 0.1, 22.6)], w: IN * 1.1 }, { p: [T(1, 0, 21), T(1, 0.2, 15), T(1, 0, 9)], w: IN });
  else pens.push({ p: [T(1, 0, 51), T(1, 0.2, 41), T(1, 0, 30)], w: IN * 1.1 }, { p: [T(1, 0, 25.6), T(1, -0.2, 17), T(1, 0, 8)], w: IN * 1.1 });

  const under = [...(layers === "under" ? limbs : []), ...foreBins];
  for (const b of under) layPart(ctx, b, scale, origin, colour);
  // The shorts are laid on the same sheet and are wider than the legs.
  const loose = layers ? [] : legs.flatMap(({ s, L }) => [shape([L(0.6, 14), L(0.6, -14), T(s, 0, -14), T(s, 20, -4), T(s, 18, 12), T(s, 0, 12)])]);
  const area = areaOf(ctx.canvas, [...body.skin, ...over, ...loose], body.pens, scale, origin), { c, from } = layer(area, scale, origin);
  paintSkin(c, { ...body, open: elbows }, scale, from, colour, area);

  c.strokeStyle = colour.ink; c.lineWidth = OUT * 2;
  for (const p of over) { c.stroke(p); c.fillStyle = colour.skin; c.fill(p); c.save(); c.clip(p); c.fillStyle = "rgba(52,72,120,0.18)"; c.fill(shape([Hd(-8.6, 6), Hd(-5.8, 1), Hd(-4, -5), Hd(0, -8), Hd(4.6, -9), Hd(3, -12), Hd(-4, -13), Hd(-9, -6)])); c.fillStyle = "rgba(255,255,255,0.36)"; c.fill(shape([Hd(3.4, 9), Hd(5.8, 6), Hd(5.2, 2.4), Hd(2.8, 3.2), Hd(1.2, 6.4)])); c.restore(); }

  if (layers) {
    land(ctx, c, area);
    if (layers === "over") for (const b of limbs) layPart(ctx, b, scale, origin, colour);
    // Shorts in pieces, a seat and two legs, so that the thighs can point any way.
    const tube = ({ L }: (typeof legs)[number]) => shape([L(-0.1, 6), L(0.05, 9.6), L(0.28, 10.2), L(0.44, 10), L(0.5, 9.4), L(0.52, 8), L(0.54, 0), L(0.52, -9.4), L(0.5, -11.4), L(0.42, -12.8), L(0.2, -13), L(0, -10.6), L(-0.1, -4)]);
    const seat = layers === "over"
      ? shape(Array.from({ length: 12 }, (_, k) => T(1, 15.8 * Math.cos((k * Math.PI) / 6), -1.5 + 10.6 * Math.sin((k * Math.PI) / 6))))
      : shape([T(1, 13.4, 9.8), T(1, 14, 8.6), T(1, 15.4, 3), T(1, 16, -3), T(1, 11, -8), T(1, 0, -9.4), T(-1, 11, -8), T(-1, 16, -3), T(-1, 15.4, 3), T(-1, 14, 8.6), T(-1, 13.4, 9.8), T(-1, 7, 8.4), T(1, 0, 8), T(1, 7, 8.4)]);
    const folds: Pen[] = legs.flatMap(({ s, L }) => [{ p: [L(0.5, 5), L(0.38, 6), L(0.26, 5)], w: IN, start: 0.6 }, { p: [L(0.51, -3), L(0.4, -2.4), L(0.28, -3.4)], w: IN, start: 0.6 }, ...(layers === "over" ? [{ p: [L(0.02, 4), L(0.12, 5.4), L(0.24, 5)], w: IN }, { p: [L(0.06, -2), L(0.18, -1), L(0.3, -1.6)], w: IN }] : [{ p: [T(s, 3, -5.4), L(0.1, -2), L(0.26, 1)], w: IN * 1.1 }, { p: [T(s, 5, -3), L(0.02, 1.6), L(0.14, 5)], w: IN }])]);
    folds.push(...(layers === "over" ? [{ p: [T(1, 0, -12), T(1, 0.3, -7), T(1, 0, -2.4)], w: IN * 1.3, start: 0.8 }] : [{ p: [T(-1, 13.8, 6.4), T(-1, 7, 5), T(1, 0, 4.7), T(1, 7, 5), T(1, 13.8, 6.4)] as P[], w: IN, start: 0.8, end: 0.8 }, { p: [T(1, 0, 4.4), T(1, 0.5, -2), T(1, 0, -8.6)] as P[], w: IN, end: 0.8 }]));
    layPart(ctx, { skin: [seat, ...legs.map(tube)], pens: folds, fill: colour.cloth, shadeTone: ["#0a0e1c", 0.24], shade: legs.map(({ s, L }) => shape([L(0.56, -10), L(0.56, -4), L(0.3, -4.4), T(s, 5, -5), T(s, 0, -4), T(s, 0, -13), T(s, 9, -13)])) }, scale, origin, colour);
    for (const b of armBins) layPart(ctx, b, scale, origin, colour);
    return;
  }

  // ---- Shorts
  const [lr, ll] = legs.sort((a, b) => b.s - a.s) as [(typeof legs)[number], (typeof legs)[number]];
  const leg = (q: typeof lr): P[] => [T(q.s, 13.6, 9.4), T(q.s, 14.6, 5), mix(T(q.s, 17.2, -3), q.L(0.1, 8.6), 0.35), q.L(0.3, 9.6), q.L(0.5, 9.9)];
  const crotch = mix(lr.L(0.4, -9), ll.L(0.4, -9), 0.5);
  const cloth = new Path2D();
  // Sides are smooth, corners at the hem and the waist are sharp.
  const smooth = (p: P[], begin: boolean) => { const n = p.length; if (begin) cloth.moveTo(...p[0]!); else cloth.lineTo(...p[0]!); for (let i = 0; i < n - 1; i++) { const [a, b, d, e] = [p[Math.max(0, i - 1)]!, p[i]!, p[i + 1]!, p[Math.min(n - 1, i + 2)]!]; cloth.bezierCurveTo(b[0] + (d[0] - a[0]) / 6, b[1] + (d[1] - a[1]) / 6, d[0] - (e[0] - b[0]) / 6, d[1] - (e[1] - b[1]) / 6, d[0], d[1]); } };
  smooth(leg(lr), true);
  smooth([lr.L(0.5, 9.9), lr.L(0.535, 3), lr.L(0.52, -8.4)], false);
  smooth([lr.L(0.52, -8.4), add(crotch, upP, 1.5), ll.L(0.52, -8.4)], false);
  smooth([ll.L(0.52, -8.4), ll.L(0.535, 3), ll.L(0.5, 9.9)], false);
  smooth(leg(ll).reverse(), false);
  smooth([T(-1, 13.6, 9.4), T(1, 0, 7.8), T(1, 13.6, 9.4)], false);
  cloth.closePath();
  c.strokeStyle = colour.ink; c.lineWidth = OUT * 2; c.stroke(cloth); c.fillStyle = colour.cloth; c.fill(cloth);
  clothPens.push({ p: [T(-1, 13.4, 6.4), T(-1, 7, 5), T(1, 0, 4.7), T(1, 7, 5), T(1, 13.4, 6.4)], w: IN, start: 0.8, end: 0.8 }, { p: [T(1, 0, 4.4), T(1, 0.5, -3), add(crotch, upP, 1.2)], w: IN, end: 0.8 });
  c.save(); c.clip(cloth); c.fillStyle = "rgba(10,14,28,0.24)";
  for (const { s, L } of legs) c.fill(shape([L(0.56, -9.6), L(0.56, -3.6), L(0.4, -4.4), T(s, 4.6, -4), T(s, 1.4, 2), T(s, 0, 3), crotch]));
  for (const { s, L } of legs) c.fill(shape([T(s, 15, 4), T(s, 17.6, -3), L(0.56, 11), L(0.56, 7.4), L(0.34, 6.6), T(s, 12.6, -2)]));
  c.restore();
  // Folds: down from the waistband, and out from the crotch like a fan.
  for (const { s, L } of legs) clothPens.push({ p: [T(s, 11.4, 3.4), T(s, 12, 0.4), T(s, 10.8, -3)], w: IN }, { p: [T(s, 6, 3), T(s, 6.6, 0.6), T(s, 5.6, -1.6)], w: IN * 0.9 }, { p: [add(crotch, upP, 4.6), mix(add(crotch, upP, 5.6), T(s, 8, 0), 0.5), T(s, 7, -1.6)], w: IN * 1.1 }, { p: [add(add(crotch, upP, 2.6), T(s, 1.6, 0), 0), L(0.24, -3.4), L(0.2, 0.6)], w: IN }, { p: [L(0.38, -5.4), L(0.36, -2.6), L(0.4, 0.4)], w: IN }, { p: [L(0.51, 6.6), L(0.4, 7.4), L(0.26, 5.8)], w: IN, start: 0.6 }, { p: [L(0.52, -2.4), L(0.46, -1.2), L(0.42, -2)], w: IN, start: 0.6 });
  c.fillStyle = colour.ink; for (const p of clothPens) stroke(c, p);

  land(ctx, c, area);
}
