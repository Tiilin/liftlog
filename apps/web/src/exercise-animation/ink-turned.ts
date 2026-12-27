/**
 * The body in ink seen at an angle, for exercises with weights. Every part has a cross-section in three dimensions
 * (how far the skin is to the front, the outside, the back and the inside), so outlines, muscle lines and equipment share one perspective.
 */
import { add, bend, cross, dot, FORE, GRIP, hipOf, lerp, mix, mul, type Pose3, project, SHIN, shoulderOf, sub, THIGH, TORSO, unit, UPPER, type V, type View } from "./body";
import { areaOf, clamp, COLOURS, dim, IN, land, layPart, OUT, outside, type P, paintSkin, type Part, type Pen, shape, sheet, stroke, unit as unit2, type Worked } from "./ink";

const RAD = Math.PI / 180;
/** Place along the bone, then the distance to the skin: front, outside, back, inside. */
type Row = [t: number, front: number, out: number, back: number, inner: number];
const THIGH_ROWS: Row[] = [[-0.08, 5, 2.8, 5.6, 4], [0.04, 8.2, 6, 8.2, 6.4], [0.18, 9.7, 8.7, 9.4, 7.8], [0.36, 9.8, 9, 8.9, 7.8], [0.56, 9.2, 8.5, 8, 7.2], [0.74, 7.9, 7.2, 6.8, 6.7], [0.88, 6.2, 5.6, 5.6, 5.7], [1, 5.4, 5, 4.9, 4.9], [1.05, 4, 4, 4, 4]];
const SHIN_ROWS: Row[] = [[-0.05, 4.4, 4.2, 4, 4], [0.04, 5.2, 4.8, 4.8, 4.7], [0.16, 4.7, 5.8, 7.4, 5.7], [0.32, 4.5, 6, 8.3, 6], [0.5, 4, 5, 6.9, 4.9], [0.68, 3.5, 3.7, 4.6, 3.5], [0.84, 3.1, 2.9, 3.3, 2.8], [1.02, 3.2, 3, 3.2, 3]];
const UPPER_ROWS: Row[] = [[-0.12, 1.8, 1, 1.8, 2.4], [-0.09, 4.2, 3, 4.2, 4], [-0.02, 6.5, 5.3, 6.5, 5], [0.1, 7.7, 7, 7.5, 5.2], [0.22, 7.6, 7.4, 7.4, 5], [0.38, 6.6, 6, 7.1, 5.1], [0.56, 6.8, 5.4, 7, 5.3], [0.74, 6.2, 5, 6, 5], [0.9, 4.7, 4.5, 4.8, 4.5], [1.05, 3.8, 4, 4, 3.8]];
const FORE_ROWS: Row[] = [[-0.07, 3.6, 3.6, 3.6, 3.6], [0.06, 5.1, 5.1, 4.8, 4.8], [0.24, 5.8, 5.9, 5.1, 5.2], [0.44, 4.9, 5, 4.5, 4.5], [0.68, 3.5, 3.7, 3.3, 3.4], [0.9, 2.8, 3.1, 2.7, 2.9], [1.05, 2.6, 3, 2.5, 2.9]];
/** Trunk: place from hip to shoulder, then half the width, front and back. */
const TRUNK_ROWS: [t: number, w: number, front: number, back: number][] = [[-0.17, 8.4, 6.4, 8], [-0.08, 13.8, 8.8, 10.8], [0.02, 14.9, 9.1, 11.2], [0.14, 13.8, 9.1, 10], [0.28, 12.9, 9.1, 8.2], [0.44, 13.9, 9.5, 8.3], [0.6, 16.1, 11.3, 9.8], [0.74, 17.8, 12.7, 11.1], [0.86, 17.8, 11.7, 11], [0.95, 15.4, 9, 9.8], [1.02, 10.6, 6.8, 8], [1.07, 7, 5.8, 6.6]];

function row<T extends number[]>(rows: T[], t: number): number[] {
  let i = 0; while (i < rows.length - 2 && t > rows[i + 1]![0]!) i++;
  const a = rows[i]!, b = rows[i + 1]!, k = clamp((t - a[0]!) / (b[0]! - a[0]!)), g = k * k * (3 - 2 * k) * 0.5 + k * 0.5;
  return a.slice(1).map((v, n) => lerp(v, b[n + 1]!, g));
}
/** A bone with its muscles, and the piece of clothing around it. */
interface Bone { part: Part; cloth?: Part; /** What comes out of the clothing, for a bone that points at us. */ tip?: Path2D[]; /** The two edges of the bone, from the joint and on. */ edges: P[][] }
/** Everywhere: a part without any line around it. */
const whole = () => { const o = new Path2D(); o.rect(-900, -900, 1800, 1800); return o; };
const flatten = (v: V, axis: V) => unit(sub(v, mul(axis, dot(v, axis))));

/** What a hand holds. A bar goes through both hands; dumbbells are one in each. */
export type Load = { kind: "bar"; at: V; /** The bar lies behind the trunk. */ behind?: boolean; /** The bar lies in the lap, so raised legs hide the part beyond them. */ lap?: boolean; /** The bar is pulled up under the chest, which hides the far hand. */ under?: boolean } | { kind: "dumbbells"; along: V; /** Only one hand holds a weight. */ only?: 0 | 1 }
  /** One in each hand, with the ball hanging this way from the handle. */
  | { kind: "kettlebells"; along: V; hang: V }
  /** One dumbbell held by both hands. */
  | { kind: "single"; at: V; along: V }
  /** Something at the end of a cable: a short bar, a rope with two ends, or a grip for both hands. */
  | { kind: "cable"; end: "bar" | "rope" | "grip"; /** Where the cable ends. */ at: V; pulley: V; /** The rope goes behind the head and over the shoulders: the places it passes on either side. */ round?: (s: 1 | -1) => V[] }
  | { kind: "none" };
export interface Dress { top: string; legs: string; shoe: string; plate: string }
/** Which parts lie in front of which. It depends on the exercise and the angle it is seen from. */
export interface Layers {
  /** The trunk hangs in front of the legs. */
  legsFirst?: true;
  /** The thighs are lifted forward, in front of the shirt. "hem": only the near one, and only once it presses against the belly. */
  hips?: true | "hem";
  /** The elbow points at us, so the near hand lies under its own arm: behind the head, or beside it. */
  nearHand?: "behind" | "beside";
  /** "behind": the forearm on the far side stays behind the body. "beside": the arm hangs on the far side of the legs too. "across": the forearm reaches across the front of the body. "hand": only the hand comes round in front of the body. */
  farArm?: "behind" | "beside" | "across" | "hand";
  /** The weight and the forearms are behind the head. */
  overhead?: true;
  /** Bent forward: the neck is behind the shoulders and the head in front of them. */
  headLast?: true;
  /** The chest covers the neck once the trunk leans this far away from us. */
  chestOver?: number;
}
export interface Turned extends Layers, Worked { dress: Dress; load: Load }
const PLATE = 19.5, PLATE_AT = 66, SLEEVE = 79;

export function drawTurned(ctx: CanvasRenderingContext2D, pose: Pose3, view: View, effort: number, scale: number, origin: P, { main, also, dress, load, legsFirst, farArm, overhead, headLast, chestOver, hips, nearHand }: Turned) {
  const cam = project(view), flat = (v: V): P => { const q = cam(v); return [q[0], q[1]]; };
  const y = view.yaw * RAD, p = view.pitch * RAD;
  /** The direction towards us. */
  const us: V = [-Math.sin(y) * Math.cos(p), -Math.sin(p), Math.cos(y) * Math.cos(p)];
  const near: 0 | 1 = us[0] > 0 ? 0 : 1, far = (1 - near) as 0 | 1;
  const e = clamp((effort - 0.2) / 0.7) ** 0.8, skinOf = (i: number) => (i === near ? COLOURS.skin : "#bcc6d4");
  const lay = (part: Part) => layPart(ctx, part, scale, origin, COLOURS);
  const seen = (n: V) => clamp((dot(n, us) + 0.05) / 0.4);

  /**
   * An arm or a leg is one shape with one line around it, so nothing can jump at the elbow or the knee while it bends.
   * The nearer bone hides what is behind it, and its edge is drawn only where it lies over the other bone.
   */
  const limb = (behind: Bone, front: Bone, joint: Path2D, last: Pen[], clip?: Path2D[], /** No outline here, unless the nearer bone covers it. */ gap?: Path2D) => {
    const parts = [behind, front].flatMap(({ part, cloth, tip }) => [part, ...(cloth ? [cloth] : []), ...(tip ? [{ skin: tip, pens: [] }] : [])]);
    const area = areaOf(ctx.canvas, [joint, ...parts.flatMap((p) => p.skin)], [...last, ...parts.flatMap((p) => p.pens)], scale, origin), { w, h } = area;
    if (!w || !h) return;
    // The limb grows on one sheet; every piece of it is painted on another first.
    const from: P = [origin[0] - area.x, origin[1] - area.y], S = sheet("limb", w, h); S.setTransform(scale, 0, 0, scale, ...from);
    const piece = (paint: (c: CanvasRenderingContext2D) => void) => { const c = sheet("layer", w, h); c.setTransform(scale, 0, 0, scale, ...from); paint(c); S.save(); S.setTransform(1, 0, 0, 1, 0, 0); S.drawImage(c.canvas, 0, 0, w, h, 0, 0, w, h); S.restore(); };
    const put = (part: Part) => piece((c) => paintSkin(c, part, scale, from, COLOURS, area));
    const bone = ({ part, cloth, tip }: Bone) => { put({ ...part, open: whole() }); if (cloth) put(cloth); if (tip) put({ ...part, skin: tip, open: joint }); };
    bone(behind);
    S.globalCompositeOperation = "source-atop"; S.fillStyle = COLOURS.ink; for (const p of front.edges) stroke(S, { p, w: OUT * 2, start: 0.15, end: 0.8 });
    S.globalCompositeOperation = "source-over"; bone(front);
    S.fillStyle = COLOURS.ink; for (const p of last) stroke(S, p);
    S.globalCompositeOperation = "destination-over"; S.strokeStyle = COLOURS.ink; S.lineWidth = OUT * 2; S.lineJoin = "round"; for (const p of [joint, ...behind.part.skin, ...front.part.skin]) S.stroke(p);
    if (gap) { S.save(); S.clip(outside(front.part.skin[1] ?? joint), "evenodd"); S.globalCompositeOperation = "destination-out"; S.fill(gap); S.restore(); }
    if (clip) { S.globalCompositeOperation = "destination-in"; piece((c) => { c.fillStyle = "#000"; for (const p of clip) c.fill(p); }); }
    land(ctx, S, area);
  };

  /** A part with a bone from a to b. deg: 0 front, 90 outside, 180 back, -90 inside. */
  const tube = (a: V, b: V, rows: Row[], front: V, side: V | 1 | -1, size = 1) => {
    const axis = unit(sub(b, a)), f = flatten(front, axis), c0 = cross(axis, f), o = mul(c0, typeof side === "number" ? side : dot(c0, side) < 0 ? -1 : 1);
    const A = flat(a), B = flat(b), d2 = unit2([B[0] - A[0], B[1] - A[1]]), n2: P = [-d2[1], d2[0]];
    const normal = (deg: number): V => add(mul(f, Math.cos(deg * RAD)), o, Math.sin(deg * RAD));
    const at = (t: number, deg: number): V => { const [fr, ou, ba, inn] = row(rows, t) as [number, number, number, number], c = Math.cos(deg * RAD), s = Math.sin(deg * RAD); return add(add(add(a, sub(b, a), t), f, c * (c > 0 ? fr : ba) * size), o, s * (s > 0 ? ou : inn) * size); };
    /** How far the skin is to each side of the bone in the picture. */
    const reach = (t: number): [number, number] => { const c = flat(add(a, sub(b, a), t)); let lo = 0, hi = 0; for (let k = 0; k < 24; k++) { const q = flat(at(t, k * 15)), w = (q[0] - c[0]) * n2[0] + (q[1] - c[1]) * n2[1]; lo = Math.min(lo, w); hi = Math.max(hi, w); } return [lo, hi]; };
    const on = (t: number, w: number): P => { const c = flat(add(a, sub(b, a), t)); return [c[0] + n2[0] * w, c[1] + n2[1] * w]; };
    const outline = (from: number, to: number, loose = 0): Path2D[] => {
      const big = (t: number) => loose * clamp((t - from) / (to - from) * 1.6);
      const ts = rows.map((r) => r[0]).filter((t) => t > from + 0.03 && t < to - 0.03); ts.unshift(from); ts.push(to);
      const L = ts.map((t) => { const [lo] = reach(t); return on(t, lo - big(t)); }), R = ts.map((t) => { const [, hi] = reach(t); return on(t, hi + big(t)); });
      // Rings keep a part full when it points at us and there is little length left to see.
      const ring = (t: number) => shape(Array.from({ length: 12 }, (_, k) => flat(at(t, k * 30))));
      return [shape([...L, ...R.reverse()]), ...ts.slice(1, -1).map(ring)];
    };
    /** Both edges from one place to another. */
    const edges = (from: number, to: number): P[][] => { const ts = Array.from({ length: 9 }, (_, k) => lerp(from, to, k / 8)); return [0, 1].map((k) => ts.map((t) => on(t, reach(t)[k]!))); };
    const ring = (t: number) => shape(Array.from({ length: 16 }, (_, k) => flat(at(t, k * 22.5))));
    const pen = (list: [number, number][], w: number, more: Partial<Pen> = {}): Pen => { const k = list.reduce((s, [, deg]) => s + seen(normal(deg)), 0) / list.length; return { p: list.map(([t, deg]) => flat(at(t, deg))), w: w * clamp((k - 0.2) / 0.5), ...more }; };
    const patch = (list: [number, number][]) => shape(list.map(([t, deg]) => flat(at(t, deg))));
    /** The angle that faces us. */
    const facing = Math.atan2(dot(o, us), dot(f, us)) / RAD;
    const blue = (tint: string, list: [t: number, from: number, to: number][], much = 1) => {
      const first = main.includes(tint); if (!first && !also.includes(tint)) return [];
      const left: P[] = [], right: P[] = []; let wide = 0;
      // Only the part of the muscle that is on our side of the limb.
      for (const [t, from, to] of list) { const m = ((((from + to) / 2 - facing + 540) % 360) + 360) % 360 - 180, h = (to - from) / 2, a1 = Math.max(-82, Math.min(82, m - h)), b1 = Math.max(-82, Math.min(82, m + h)); wide = Math.max(wide, b1 - a1); left.push(flat(at(t, facing + a1))); right.push(flat(at(t, facing + b1))); }
      return wide > 14 ? [{ path: shape([...left, ...right.reverse()]), a: e * (first ? 1 : 0.7) * much * clamp((wide - 14) / 36), tone: first ? COLOURS.main : COLOURS.also }] : [];
    };
    // Light comes from above on the right, so the lower left edge is in shadow.
    const lit = n2[0] * -0.85 + n2[1] * 0.5, dark = lit > 0 ? 1 : -1, deep = lerp(1, 0.42, clamp(Math.abs(lit) * 3));
    const shade = (from: number, to: number) => { const ts = Array.from({ length: 6 }, (_, k) => lerp(from, to, k / 5)); const edge = (t: number) => reach(t)[dark > 0 ? 1 : 0]; return shape([...ts.map((t) => on(t, edge(t) * 1.3)), ...ts.reverse().map((t, k) => on(t, edge(t) * (k === 0 || k === 5 ? lerp(1, 0.9, clamp(Math.abs(lit) * 3)) : deep)))]); };
    const cuff = (t: number, w = IN): Pen => { const from = Array.from({ length: 36 }, (_, k) => k * 10).filter((deg) => dot(normal(deg), us) > 0); const i = from.findIndex((d, k) => k > 0 && d - from[k - 1]! > 10), l = i > 0 ? [...from.slice(i), ...from.slice(0, i)] : from; return { p: l.filter((_, k) => k % 3 === 0 || k === l.length - 1).map((deg) => flat(at(t, deg))), w, start: 0.9, end: 0.9 }; };
    return { a, b, axis, f, o, at, on, reach, edges, ring, outline, pen, patch, blue, shade, cuff, n2 };
  };

  // ---- Bones
  const arms = ([0, 1] as const).map((i) => {
    const s = i ? -1 : 1, S = add(shoulderOf(pose, i), pose.chest.side, i ? 1.2 : -1.2), a = pose.arms[i], j = bend(S, a.hand, UPPER, FORE + GRIP, a.elbow), W = mix(j.mid, j.end, FORE / (FORE + GRIP));
    const u = unit(sub(j.mid, S)), v = unit(sub(W, j.mid)), flex = clamp((1 - dot(u, v)) / 1.6);
    // The biceps is on the side the forearm folds to; on a straight arm it looks forward.
    const fold = sub(v, mul(u, dot(u, v))), front = flex > 0.02 ? unit(add(mul(unit(fold), clamp(flex * 5)), pose.chest.front, 1 - clamp(flex * 5))) : pose.chest.front;
    // The outside keeps its turn around the bone all the way, or the muscles would change side at once in the middle of a lift.
    return { i, s, S, E: j.mid, W, G: j.end, flex, up: tube(S, j.mid, UPPER_ROWS, front, s), fo: tube(j.mid, W, FORE_ROWS, front, s) };
  });
  const legs = ([0, 1] as const).map((i) => {
    const s = i ? -1 : 1, H = hipOf(pose, i), l = pose.legs[i], j = bend(H, l.ankle, THIGH, SHIN, l.knee), out = mul(pose.pelvis.side, s);
    // The front of the leg is away from the fold of the knee, also when the thigh points the way the knee does.
    const fold = flatten(l.knee, unit(sub(l.ankle, H)));
    return { i, s, l, th: tube(H, j.mid, THIGH_ROWS, fold, out), sh: tube(j.mid, j.end, SHIN_ROWS, fold, out) };
  });

  const ball = (v: V, r: number) => { const c = flat(v); return shape(Array.from({ length: 12 }, (_, n) => [c[0] + r * Math.cos(n * 0.5236), c[1] + r * Math.sin(n * 0.5236)] as P)); };

  // ---- Trunk
  const q1 = add(pose.hips, pose.pelvis.up, TORSO / 3), q2 = add(pose.shoulders, pose.chest.up, -TORSO / 3);
  const spine = (t: number): V => { const v = clamp(t), c = add(add(add(mul(pose.hips, (1 - v) ** 3), q1, 3 * v * (1 - v) ** 2), q2, 3 * v * v * (1 - v)), pose.shoulders, v ** 3); return t > 1 ? add(c, pose.chest.up, (t - 1) * TORSO) : t < 0 ? add(c, pose.pelvis.up, t * TORSO) : c; };
  const tn = (t: number, deg: number): V => { const v = clamp(t); return unit(add(mul(unit(mix(pose.pelvis.front, pose.chest.front, v)), Math.cos(deg * RAD)), unit(mix(pose.pelvis.side, pose.chest.side, v)), Math.sin(deg * RAD))); };
  /** On the skin of the trunk: 0 in front, 90 on the body's left. */
  const T3 = (t: number, deg: number, grow = 0): V => { const [w, a, b] = row(TRUNK_ROWS, t) as [number, number, number], v = clamp(t), c = Math.cos(deg * RAD), s = Math.sin(deg * RAD); return add(add(spine(t), unit(mix(pose.pelvis.front, pose.chest.front, v)), (c > 0 ? a + grow : b + grow) * c), unit(mix(pose.pelvis.side, pose.chest.side, v)), (w + grow) * s); };
  const T = (t: number, deg: number, grow = 0) => flat(T3(t, deg, grow));
  const nose = unit2((() => { const a = flat(spine(0)), b = flat(spine(1)); return [b[0] - a[0], b[1] - a[1]] as P; })()), nn: P = [-nose[1], nose[0]];
  const wide = (t: number, grow = 0): [P, P] => { let lo = T(t, 0, grow), hi = lo, l = Infinity, h = -Infinity; for (let k = 0; k < 36; k++) { const q = T(t, k * 10, grow), w = q[0] * nn[0] + q[1] * nn[1]; if (w < l) { l = w; lo = q; } if (w > h) { h = w; hi = q; } } return [lo, hi]; };
  const trunkShape = (from: number, to: number, grow: number | ((t: number) => number) = 0, end: P[] = [], hem: P[] = []) => { const ts = TRUNK_ROWS.map((r) => r[0]).filter((t) => t > from + 0.02 && t < to - 0.02); ts.unshift(from); ts.push(to); const e2 = ts.map((t) => wide(t, typeof grow === "number" ? grow : grow(t))); return shape([...e2.map((q) => q[0]), ...end, ...e2.reverse().map((q) => q[1]), ...hem]); };
  const tpen = (list: [number, number][], w: number, more: Partial<Pen> = {}): Pen => { const k = list.reduce((s, [t, deg]) => s + seen(tn(t, deg)), 0) / list.length; return { p: list.map(([t, deg]) => T(t, deg)), w: w * clamp((k - 0.2) / 0.5), ...more }; };
  const tblue = (tint: string, list: [number, number][], much = 1) => { let v: V = [0, 0, 0]; for (const [t, deg] of list) v = add(v, tn(t, deg)); const k = seen(unit(v)), first = main.includes(tint); return (first || also.includes(tint)) && k > 0.1 ? [{ path: shape(list.map(([t, deg]) => T(t, deg))), a: e * (first ? 1 : 0.7) * much * clamp((k - 0.1) * 2.2), tone: first ? COLOURS.main : COLOURS.also }] : []; };
  /** How far an arm is raised past the shoulder, 0 to 1. */
  const raisedOf = (up: (typeof arms)[number]["up"]) => { const v = clamp((dot(up.axis, pose.chest.up) + 0.75) / 1.6); return v * v * (3 - 2 * v); };
  /** Raised arms pull the shoulder blades apart, so the back widens evenly from the waist up to the armpits. */
  const spread = (raisedOf(arms[0]!.up) + raisedOf(arms[1]!.up)) / 2 * clamp(1.4 * Math.abs(dot(arms[near]!.up.axis, pose.chest.up)) + Math.abs(dot(arms[near]!.up.axis, pose.chest.side)));
  const lats = (t: number) => { const v = clamp((t - 0.3) / 0.5); return 2.4 * spread * v * v * (3 - 2 * v); };
  const lowSide = (-0.85 * nn[0] + 0.5 * nn[1]) > 0 ? 1 : 0;
  const tshade = (from: number, to: number) => { const ts = Array.from({ length: 7 }, (_, k) => lerp(from, to, k / 6)), pick = (t: number, k: number): P => { const w = wide(t, lats(t)), a = w[lowSide]!, b = w[1 - lowSide]!; return [lerp(a[0], b[0], k), lerp(a[1], b[1], k)]; }; return shape([...ts.map((t) => pick(t, -0.1)), ...ts.reverse().map((t, k) => pick(t, k === 0 || k === 6 ? 0.06 : 0.27))]); };

  /** How far a thigh is lifted forward, 0 to 1. The shirt then rides up at the hip instead of hanging over the thigh. */
  const lifted = legs.map(({ i, th }) => (hips === "hem" ? (i === near ? clamp((dot(th.axis, pose.chest.up) - 0.1) / 0.32) : 0) : hips === true ? clamp((dot(th.axis, pose.chest.front) - 0.2) / 0.6) : 0)), low = hips === "hem" ? -0.04 + 0.13 * clamp((Math.max(...legs.map(({ th }) => dot(th.axis, pose.chest.front))) - 0.1) / 0.7) : -0.04 + 0.09 * Math.max(...lifted);
  /** The shirt hangs loose at the hips when it is worn over the shorts. */
  const slack = (t: number) => 0.5 + lats(t) + (legsFirst ? 1.6 * clamp((0.3 - t) / 0.3) : 0);
  /** From the bone towards the armpit: inwards on a hanging arm, down on one held out, outwards on a raised one. */
  const under = ({ s, up }: Pick<(typeof arms)[number], "s" | "up">): V => add(mul(pose.chest.side, s * dot(up.axis, pose.chest.up)), pose.chest.up, -s * dot(up.axis, pose.chest.side));
  /** Where the shirt and the far sleeve are one piece of cloth, so no line runs between them. */
  const farJoin = (): Path2D => { const { up, s } = arms[far]!, r = raisedOf(up); return ball(add(add(add(add(up.a, pose.chest.side, -0.2 * (1 - r) * s), pose.chest.up, -1.9 * (1 - r)), up.axis, 5 * r), under({ s, up }), 1.5 * r), 5.4 + 1.6 * r); };
  const trunk = () => {
    lay({ fill: dress.top, shadeTone: ["#0a0e1c", 0.17], open: farJoin(), skin: [trunkShape(low, 1.04, slack, [], hem()), ...[0.5, 0.62, 0.74, 0.84, 0.92, 0.98].map((t) => shape(Array.from({ length: 16 }, (_, k) => T(t, k * 22.5, 0.5)))), ...[0, 0.025, 0.05, 0.08].map((d) => shape(Array.from({ length: 24 }, (_, n) => T(opening(n * 15) - d * (1 + Math.cos(n * 15 * RAD)) / 2, n * 15, 0.2)))), ...yoke()], shade: [tshade(-0.02, 0.92), shape(([[0.68, 62], [0.63, 30], [0.655, 0], [0.63, -30], [0.68, -62], [0.6, -50], [0.585, -20], [0.6, 0], [0.585, 20], [0.6, 50]] as [number, number][]).map(([t, d]) => T(t, d)))],
      pens: [
        // Under the chest, the middle, and folds at the waist.
        ...[1, -1].flatMap((s) => [tpen([[0.76, 66 * s], [0.68, 52 * s], [0.645, 28 * s], [0.665, 9 * s]], IN * 1.1), tpen([[0.36, 70 * s], [0.31, 46 * s], [0.33, 24 * s]], IN), tpen([[0.22, 74 * s], [0.175, 50 * s], [0.2, 20 * s]], IN), tpen([[0.52, 80 * s], [0.46, 64 * s], [0.43, 44 * s]], IN * 0.9),
          tpen([[0.84, 150 * s], [0.68, 142 * s], [0.6, 158 * s]], IN), tpen([[0.4, 150 * s], [0.34, 168 * s]], IN)]),
        tpen([[0.8, 0], [0.74, 1], [0.67, 0]], IN * 0.9), tpen([[0.8, 180], [0.55, 180], [0.3, 180]], IN),
      ],
      blue: [...[1, -1].flatMap((s) => [...tblue("chest", [[0.93, 14 * s], [0.9, 52 * s], [0.78, 66 * s], [0.68, 46 * s], [0.68, 10 * s]]), ...tblue("lats", [[0.8, 96 * s], [0.66, 80 * s], [0.4, 100 * s], [0.36, 140 * s], [0.62, 150 * s]])]), ...tblue("abdominals", [[0.6, 20], [0.46, 32], [0.28, 32], [0.12, 20], [0.05, 0], [0.12, -20], [0.28, -32], [0.46, -32], [0.6, -20], [0.65, 0]]), ...[1, -1].flatMap((s) => tblue("middle back", [[0.9, 172 * s], [0.88, 128 * s], [0.7, 112 * s], [0.52, 150 * s], [0.5, 174 * s]])), ...[1, -1].flatMap((s) => tblue("middle back", [[0.84, 100 * s], [0.7, 84 * s], [0.5, 98 * s], [0.46, 130 * s], [0.68, 150 * s], [0.84, 140 * s]])), ...tblue("lower back", [[0.36, 160], [0.36, -160], [0.06, -150], [0.06, 150]]), ...tblue("lower back", [[0.34, 100], [0.34, 170], [0.04, 170], [0.06, 110]], 0.8), ...tblue("lower back", [[0.34, -100], [0.34, -170], [0.04, -170], [0.06, -110]], 0.8)] });
  };
  /** The lower edge of the top follows the round of the hips. */
  const hem = (): P[] => { const l = tpenAll(low, 0.5).p.slice(1, -1), [, r] = wide(low, 0.5), d = (q: P) => Math.hypot(q[0] - r[0], q[1] - r[1]); return l.length > 1 && d(l[0]!) > d(l[l.length - 1]!) ? l.reverse() : l; };
  const neckTop = add(spine(1.07), unit(add(pose.chest.up, pose.head ?? pose.chest.up)), 6);
  const across = (c: V, r: number): [P, P] => { const o = flat(c); return [[o[0] - nn[0] * r, o[1] - nn[1] * r], [o[0] + nn[0] * r, o[1] + nn[1] * r]]; };
  const hull = (pts: P[]) => { const z = [...pts].sort((a, b) => a[0] - b[0] || a[1] - b[1]), half = (list: P[]) => { const o: P[] = []; for (const c of list) { while (o.length > 1 && (o[o.length - 1]![0] - o[o.length - 2]![0]) * (c[1] - o[o.length - 2]![1]) - (o[o.length - 1]![1] - o[o.length - 2]![1]) * (c[0] - o[o.length - 2]![0]) <= 0) o.pop(); o.push(c); } o.pop(); return o; }; return shape([...half(z), ...half(z.reverse())]); };
  const neck = () => {
    // Bent forward, only a bit of the neck shows between the shirt and the head.
    if (headLast) { const a = across(spine(1.02), 5), b = across(neckTop, 4.7); lay({ skin: [shape([a[0], b[0], b[1], a[1]])], pens: [] }); return; }
    // A round neck from the opening of the shirt up into the skull. The opening is low at the front and high at the back.
    const u3 = unit(pose.head ?? pose.chest.up);
    const rim = Array.from({ length: 24 }, (_, n) => { const deg = n * 15; return T(opening(deg), deg, 0.2 - 1.1 * (1 - Math.cos(deg * RAD))); }), disc = (v: V, r: number): P[] => { const o = flat(v); return Array.from({ length: 12 }, (_, n) => [o[0] + r * Math.cos(n * 0.5236), o[1] + r * Math.sin(n * 0.5236)] as P); };
    const c = across(neckTop, 4.7);
    lay({ skin: [hull([...rim, ...disc(neckTop, 4.6), ...disc(add(neckTop, u3, 5), 4.4)])], shade: [shape([c[0], T(1.2, -30), T(1.13, 0), T(1.2, 30), c[1], flat(add(neckTop, pose.chest.up, 6))])],
      pens: [...[1, -1].map((k): Pen => ({ p: [flat(add(spine(1.2), pose.chest.side, 4.2 * k)), T(1.08, 26 * k), T(1.0, 7 * k)], w: IN * clamp(dot(tn(1.05, 30 * k), us) * 3) })), ...[1, -1].map((k): Pen => ({ p: [T(1.0, 10 * k), T(1.015, 30 * k), T(1.05, 50 * k)], w: IN * 0.9 * clamp(dot(tn(1.02, 30 * k), us) * 3) }))] });
    // The ribbed edge of the collar.
    const front = Math.atan2(dot(pose.chest.side, us), dot(pose.chest.front, us)) / RAD;
    ctx.save(); ctx.setTransform(scale, 0, 0, scale, ...origin); ctx.fillStyle = COLOURS.ink; stroke(ctx, { p: Array.from({ length: 13 }, (_, n) => { const deg = front - 72 + n * 12; return T(opening(deg) - 0.03, deg, 0.6); }), w: IN * 0.9, start: 0.7, end: 0.7 }); ctx.restore();
  };
  /** How high the opening of the shirt is, all the way round. */
  const opening = (deg: number) => 0.955 + 0.11 * (1 - Math.cos(deg * RAD)) / 2 + 0.07 * Math.abs(Math.sin(deg * RAD));
  // Leaning back, the shirt lies over the root of the neck, so its opening must not climb up the throat.
  const top = headLast ? 1.02 : lerp(1.17, 1.02, clamp(((chestOver ?? -0.3) + 0.3 - dot(pose.chest.up, us)) / 0.3));
  /** The shirt from the neck out over the shoulders. */
  const yoke = (): Path2D[] => arms.map(({ s, up }) => {
    const lift = raisedOf(up), side = (v: V, x: number) => add(v, pose.chest.side, x * s), root = side(spine(top), 3.8), cap = side(add(up.a, pose.chest.up, 3.1 - 4 * lift), 0.6 - 4 * lift);
    const slope = add(mix(root, cap, 0.5), pose.chest.up, -0.3);
    // Under a raised arm the shirt runs on from the ribs to the sleeve.
    const ribs = side(spine(0.56), 13.6 + 1.2 * spread), pit = add(add(up.a, up.axis, 3 + 4 * lift), under({ s, up }), 5.4 + 1.4 * lift);
    return shape([flat(spine(top)), flat(root), flat(slope), flat(cap), flat(pit), flat(ribs), flat(spine(0.8))]);
  });
  const head = () => {
    // An egg whose chin and forehead point the way the face looks.
    const u3 = unit(pose.head ?? pose.chest.up), f3 = flatten(pose.chest.front, u3), c3 = add(add(neckTop, u3, 9.6), f3, 1.4), c = flat(c3), U = flat(add(c3, u3)), u: P = [U[0] - c[0], U[1] - c[1]], tall = Math.max(0.72, Math.hypot(...u)), u1 = unit2(u);
    const fx = flat(add(c3, f3)), look = (fx[0] - c[0]) * -u1[1] + (fx[1] - c[1]) * u1[0], g = Math.abs(look), w = look < 0 ? -1 : 1;
    const H = (x: number, v: number): P => [c[0] + u1[0] * v * tall - u1[1] * w * x, c[1] + u1[1] * v * tall + u1[0] * w * x], k = (a: number, b: number) => lerp(a, b, g);
    lay({ skin: [shape([H(-0.8 * g, 12), H(4.4, 11), H(k(7.2, 7.4), 7), H(k(7.6, 8.4), 1.6), H(k(6.8, 8.2), -4), H(k(4.6, 7.6), -8.8), H(k(1.8, 5.2), -11.2), H(k(-1.8, 1.6), k(-11, -9.8)), H(k(-4.6, -3), k(-8.6, -6.4)), H(k(-6.8, -7.6), k(-4, -4.4)), H(k(-7.6, -9.4), 1.6), H(k(-7.2, -8.8), 7), H(-4.6, 11)])],
      pens: [{ p: [H(k(1, 2.6), -10.3), H(k(-3, -0.6), -7.4), H(k(-6, -2.8), -3.4)], w: IN * g, start: 0.7 }],
      shade: [w > 0 ? shape([H(-11, 6), H(-6, 2), H(-3.4, -4), H(1, -7.4), H(6, -8.8), H(5, -13), H(-5, -13), H(-11, -7)]) : shape([H(11, 5), H(5.6, 0), H(2, -6), H(-4, -6), H(0, -13), H(8, -12)])], light: [shape([H(3 * w, 9), H(5.4 * w, 6), H(4.8 * w, 2.4), H(2.4 * w, 3.2), H(0.8 * w, 6.4)])] });
  };

  // ---- Legs
  const leg = ({ i, s, l, th, sh }: (typeof legs)[number]) => {
    const k = i === near ? 1 : 0.8;
    const knee = shape(Array.from({ length: 12 }, (_, n) => { const c = flat(sh.a); return [c[0] + 4.9 * Math.cos(n * 0.5236), c[1] + 4.9 * Math.sin(n * 0.5236)] as P; }));
    const shin: Part = ({ fill: skinOf(i), skin: [knee, ...sh.outline(-0.03, 1.02)], shade: [sh.shade(0.04, 1)],
      pens: [sh.pen([[0.12, 14], [0.36, 10], [0.66, 6]], IN * k), sh.pen([[0.14, 62], [0.32, 74], [0.52, 58]], IN * k), sh.pen([[0.14, -62], [0.34, -74], [0.54, -58]], IN * k), sh.pen([[0.3, 150], [0.5, 156], [0.56, 180]], IN * k), sh.pen([[0.3, -150], [0.5, -156]], IN * k)],
      blue: [...sh.blue("calves", [[0.08, 130, 230], [0.28, 72, 288], [0.5, 80, 280], [0.66, 140, 220]])] });
    const thigh: Part = ({ fill: skinOf(i), skin: [knee, ...th.outline(0.3, 1.04)], shade: [th.shade(0.3, 1)],
      pens: [th.pen([[0.56, 14], [0.72, 4], [0.86, 8]], IN * k), th.pen([[0.56, 62], [0.76, 52], [0.92, 34]], IN * k), th.pen([[0.6, -40], [0.8, -56], [0.93, -36]], IN * k), th.pen([[0.6, 150], [0.8, 140], [0.98, 130]], IN * k)],
      light: ((m) => (m > 0 ? [th.patch([[0.71 - 0.11 * m, 23 - 3 * m], [0.71 - 0.01 * m, 23 + 11 * m], [0.71 + 0.11 * m, 23 + 3 * m], [0.71 + 0.01 * m, 23 - 11 * m]])] : []))(clamp((seen(th.f) - 0.3) / 0.4)),
      blue: [...th.blue("quadriceps", [[0.25, -40, 66], [0.55, -58, 72], [0.8, -50, 56], [0.92, -24, 24]]), ...th.blue("hamstrings", [[0.3, 90, 270], [0.6, 80, 280], [0.88, 104, 256]])] });
    const lower: Bone = { part: shin, edges: sh.edges(0.02, 0.8) }, upper: Bone = { part: thigh, cloth: trouser(i), ...(dot(th.axis, us) > 0 ? { tip: ((t) => [th.ring(t), ...th.outline(t, 1.04)])(0.525 - 0.025 * clamp(dot(th.axis, us) * 4)) } : {}), edges: th.edges(0.98, 0.3) }, cap: Pen[] = [th.pen([[0.93, 34], [0.96, 0], [0.93, -34]], IN * 0.9 * k), { p: [flat(sh.at(0.0, 40)), flat(sh.at(0.085, 0)), flat(sh.at(0.0, -40))], w: IN * k * seen(sh.f) }];
    // The nearer bone lies on top at the knee.
    if (dot(sub(sh.b, th.a), us) > -3) limb(upper, lower, knee, cap); else limb(lower, upper, knee, cap);
    shoe(i, l.ankle, l.toes, l.sole, s);
  };
  /** The part of a lifted thigh that lies in front of the shirt. */
  const lap = (l: (typeof legs)[number]) => {
    const up = lifted[l.i]!; if (up <= 0) return;
    const from = lerp(0.42, hips === "hem" ? -0.02 : l.i === near ? 0.12 : 0.2, up), [lo, hi] = l.th.reach(from), m = (lo + hi) / 2, h = (hi - lo) / 2;
    // The fold at the hip is round, from one edge of the thigh to the other.
    const fold = (grow: number) => Array.from({ length: 11 }, (_, k) => { const a = (k / 10 - 0.5) * Math.PI; return l.th.on(from - 0.1 * Math.cos(a), m + (h + grow) * Math.sin(a)); });
    const [L, R] = l.th.edges(from, 1.04), wider = (list: P[], sign: number) => list.map((_, k) => { const t = lerp(from, 1.04, k / 8), r = l.th.reach(t); return l.th.on(t, r[sign > 0 ? 1 : 0] + sign * 5); });
    ctx.save(); ctx.setTransform(scale, 0, 0, scale, ...origin); const shirt = l.i === near ? trunkShape(low, 0.6, 1.6, [], hem()) : trunkShape(low - 0.06, 0.6, 3); ctx.save(); if (l.i !== near) ctx.clip(shirt); ctx.clip(shape([...fold(0.4), ...wider(R!, 1), ...wider(L!, -1).reverse()]));
    leg(l); ctx.restore(); ctx.clip(shirt); layPart(ctx, { fill: skinOf(l.i), skin: [], pens: [{ p: fold(0.6), w: OUT, start: 1, end: 1 },
      // The upper edge of the shorts against the shirt.
      ...(l.i === near ? [-1, 1] : []).map((sign): Pen => { const edge = (t: number) => l.th.on(t, l.th.reach(t)[sign > 0 ? 1 : 0] + sign * lerp(0.6, 1.4, clamp((t - from) * 5))), mid = edge(0.3), core = l.th.on(0.3, 0); return { p: [0, 1, 2, 3, 4].map((k) => edge(lerp(from, 0.5, k / 4))), w: OUT * clamp((core[1] - mid[1]) / 3), start: 1, end: 1 }; })] }, scale, origin, COLOURS); ctx.restore();
  };
  const shoe = (i: number, ankle: V, toes: V, sole: V, s: number) => {
    const fw = flatten(toes, sole), lat = mul(cross(sole, fw), dot(cross(sole, fw), pose.pelvis.side) * s < 0 ? -1 : 1), q = (x: number, d: number, w: number) => flat(add(add(add(ankle, fw, x), unit(sole), d), lat, w));
    const base: [number, number, number][] = [[-6.6, 6.4, 2.4], [-5, 6.5, 3.4], [2, 6.5, 3.8], [9, 6.5, 4.6], [15, 6.5, 4.6], [19, 6.4, 2.8], [20.6, 6.2, 0]], both = (list: [number, number, number][]) => list.flatMap(([x, d, w]) => [q(x, d, w), q(x, d, -w)]);
    const side2 = dot(lat, us) > 0 ? 1 : -1;
    lay({ fill: i === near ? dress.shoe : dim(dress.shoe, 0.88), shadeTone: ["#0a0e1c", 0.18], skin: [hull([...both(base), ...both([[-6.8, 2, 2.4], [6, 1.6, 3.4], [12, 3, 3.8], [19, 4, 2.4], [20.2, 4.6, 0]])]), hull([...both([[-5, -5.6, 2.4], [-1, -6, 3.4], [3.6, -5.4, 2.6], [-6.6, 1, 2.6], [8, 1.4, 3.4], [11, 3, 3.6]])])],
      shade: [hull([...both([[-7, 7, 3], [21, 7, 1], [-7, 5, 3], [15, 5, 4.8], [21, 5.2, 0]])])],
      pens: [{ p: [q(-6.8, 4.4, 2.2 * side2), q(0, 4.6, 3.8 * side2), q(9, 4.6, 4.6 * side2), q(15.6, 4.6, 4.5 * side2), q(19.6, 4.5, 2 * side2), ...(dot(fw, us) > 0.3 ? [q(20.6, 4.5, -0.6 * side2), q(18, 4.5, -3.4 * side2)] : [])], w: IN * 1.1, start: 0.8, end: 0.8 },
        ...[0, 1, 2].map((n): Pen => ({ p: [q(4.6 + 2.5 * n, -3 + 2 * n, 2.2), q(5.4 + 2.5 * n, -3.4 + 2.05 * n, 0), q(4.6 + 2.5 * n, -3 + 2 * n, -2.2)], w: IN, start: 0.6, end: 0.6 })), { p: [q(-4.4, -4.6, 2.4 * side2), q(-1, -5, 3.2 * side2), q(3.4, -4.4, 2.4 * side2)], w: IN * 0.9, start: 0.8, end: 0.8 }] });
  };
  /** Shorts: a seat and two legs that can point any way. */
  const trouser = (n: number): Part => {
    const g = legs[n]!, seat = n === far;
    return { fill: seat ? dim(dress.legs, 0.88) : dress.legs, shadeTone: ["#0a0e1c", 0.24], skin: [...g.th.outline(-0.06, 0.5, 1.3), ...(seat ? [trunkShape(-0.17, legsFirst ? low + 0.08 : 0.15, 0.8)] : [])],
      ...(seat ? {} : { open: trunkShape(-0.16, 0.15, 0.7) }),
      shade: [g.th.shade(-0.02, 0.52)],
      pens: [g.th.cuff(0.46, IN * 0.9), g.th.pen([[0.48, 40], [0.38, 30], [0.24, 38]], IN), g.th.pen([[0.47, -20], [0.36, -14], [0.26, -24]], IN), g.th.pen([[0.45, 100], [0.32, 92], [0.2, 104]], IN), g.th.pen([[0.4, 160], [0.24, 150]], IN),
        ...(seat ? [{ ...tpenAll(0.085, 0.8), w: IN, start: 0.9, end: 0.9 }, tpen([[0.07, 0], [-0.04, 1], [-0.12, 0]], IN * 1.1)] : [])],
      blue: [...(seat ? [...[1, -1].flatMap((s) => tblue("glutes", [[0.08, 100 * s], [0.08, 165 * s], [-0.1, 165 * s], [-0.12, 105 * s]]))] : []), ...g.th.blue("glutes", [[0, 100, 260], [0.16, 96, 264], [0.28, 130, 230]]), ...g.th.blue("adductors", [[0.1, -120, -50], [0.3, -120, -50], [0.5, -110, -60]]), ...g.th.blue("abductors", [[0, 50, 130], [0.2, 60, 120], [0.32, 74, 106]]), ...g.th.blue("hamstrings", [[0.2, 96, 264], [0.36, 86, 274], [0.54, 82, 278]]), ...g.th.blue("quadriceps", [[0.24, -30, 50], [0.4, -44, 64], [0.54, -44, 64]])] };
  };
  const tpenAll = (t: number, grow: number) => { const l = Array.from({ length: 36 }, (_, k) => k * 10 - 180).filter((deg) => dot(tn(t, deg), us) > 0); const i = l.findIndex((d, k) => k > 0 && d - l[k - 1]! > 10), o = i > 0 ? [...l.slice(i), ...l.slice(0, i)] : l; return { p: o.filter((_, k) => k % 3 === 0 || k === o.length - 1).map((deg) => T(t, deg, grow)) }; };

  // ---- Arms
  const arm = ({ i, up, fo, flex, W }: (typeof arms)[number], half: boolean | "upper" | "fore" | "elbow" = false) => {
    const k = i === near ? 1 : 0.8;
    const elbow = shape(Array.from({ length: 12 }, (_, n) => { const c = flat(fo.a); return [c[0] + 4.1 * Math.cos(n * 0.5236), c[1] + 4.1 * Math.sin(n * 0.5236)] as P; }));
    const upper: Part = ({ fill: skinOf(i), skin: [elbow, ...up.outline(0.24, 1.04)], shade: [up.shade(-0.04, 1)],
      pens: [up.pen([[0.5, 64], [0.7, 58], [0.9, 40]], IN * k), up.pen([[0.5, -40], [0.7, -46 - 8 * flex], [0.9, -30]], IN * k), up.pen([[0.5, 128], [0.7, 124], [0.88, 130]], IN * k)],
      blue: [...up.blue("shoulders", [[-0.1, -40, 150], [0.08, -56, 172], [0.24, -30, 150], [0.42, 30, 100]]), ...up.blue("biceps", [[0.34, -24, 30], [0.6, -54, 56], [0.86, -36, 36]]), ...up.blue("triceps", [[0.28, 146, 214], [0.54, 116, 244], [0.84, 140, 220]])] });
    // No line across the wrist when the hand is drawn first.
    const wrist = (): Path2D => { const [lo, hi] = fo.reach(1); return shape([fo.on(1.03, lo * 0.8), fo.on(1.16, lo * 0.8), fo.on(1.16, hi * 0.8), fo.on(1.03, hi * 0.8)]); };
    const lower: Part = ({ fill: skinOf(i), skin: [elbow, ...fo.outline(-0.05, 1.05)], shade: [fo.shade(0.02, 1)],
      pens: [fo.pen([[0.1, 30], [0.34, 34], [0.62, 12]], IN * k), fo.pen([[0.12, 100], [0.34, 96], [0.6, 80]], IN * k), fo.pen([[0.14, -60], [0.36, -50], [0.6, -30]], IN * k), fo.pen([[0.14, 160], [0.4, 156], [0.64, 170]], IN * k), fo.pen([[0.74, 30], [0.96, 24]], IN * 0.8 * k)],
      blue: [...fo.blue("forearms", [[0.06, -40, 90], [0.3, -60, 120], [0.62, -20, 60]], 0.9)] });
    // On its own, over a weight that lies between the forearm and the upper arm.
    if (half === "fore") { lay({ ...lower, open: ball(fo.a, 8.5) }); return; }
    // The sleeve of the T-shirt.
    const s = i ? -1 : 1, raised = raisedOf(up), sleeve: Part = { fill: i === near ? dress.top : dim(dress.top, 0.97), shadeTone: ["#0a0e1c", 0.17], skin: up.outline(-0.12, 0.5, 1.2), ...(i === near ? { open: ball(add(add(add(add(up.a, pose.chest.side, -5 * (1 - raised) * s), pose.chest.up, -1.5 * (1 - raised)), up.axis, 1.5 * raised), under({ s, up }), 0.4 * raised + 9 * raised * (1 - raised)), 6.6 + 0.4 * raised - 2.4 * raised * (1 - raised)) } : {}), shade: [up.shade(-0.06 + 0.2 * raised, 0.52)],
      pens: [up.cuff(0.455, IN * 0.9), up.pen([[0.02, 40], [0.16, 34], [0.28, 46]], IN), up.pen([[0.44, 60], [0.32, 70], [0.2, 64]], IN), up.pen([[0.42, -20], [0.3, -10]], IN), up.pen([[0.04, 140], [0.2, 134], [0.32, 144]], IN)],
      blue: upper.blue ?? [] };
    const U: Bone = { part: upper, cloth: sleeve, ...(dot(up.axis, us) > 0 ? { tip: ((t) => [up.ring(t), ...up.outline(t, 1.04)])(0.53 - 0.03 * clamp(dot(up.axis, us) * 4)) } : {}), edges: up.edges(0.98, 0.3) }, F: Bone = { part: lower, edges: fo.edges(0.02, 0.9) }, clip = half === "elbow" ? [ball(fo.a, 6.6), ...up.outline(0.24, 1.05, 3.4), ...fo.outline(-0.3, 1.05, 2.6)] : half === "upper" ? up.outline(-0.12, 0.85, 1.4) : half ? fo.outline(0.02, 1.05, 1.4) : undefined;
    const gap = nearHand && i === near ? wrist() : undefined;
    // Hands at the shoulders: the forearm lies on the upper arm all the way.
    if (dot(sub(W, up.a), us) > 0 || (load.kind === "cable" && load.round)) limb(U, F, elbow, [], clip, gap); else limb(F, U, elbow, [], clip, gap);
  };
  /** Which way what the hand holds points. */
  const along: V = "along" in load && load.kind !== "single" ? unit(load.along) : load.kind === "cable" && load.end !== "bar" ? [0, load.end === "rope" ? 1 : 0.9, 0.3] : [1, 0, 0];
  const fist = ({ i, W, G }: (typeof arms)[number]) => {
    const g = flat(G), a = flat(add(G, along)), b2: P = [a[0] - g[0], a[1] - g[1]], b = unit2(b2), wide2 = lerp(3.4, 4.7, clamp(Math.hypot(...b2))), w = flat(W), to = unit2([w[0] - g[0], w[1] - g[1]]);
    // Down from the bar to the wrist, square to the bar.
    let n: P = [-b[1], b[0]]; if (n[0] * to[0] + n[1] * to[1] < 0) n = [-n[0], -n[1]];
    const M = (x: number, d: number): P => [g[0] + b[0] * x * wide2 / 4.7 + n[0] * d, g[1] + b[1] * x * wide2 / 4.7 + n[1] * d], c: P = [-to[1], to[0]], sw = c[0] * b[0] + c[1] * b[1] > 0 ? 1 : -1, wr = (x: number, d: number): P => [w[0] + c[0] * sw * x - to[0] * d, w[1] + c[1] * sw * x - to[1] * d];
    const thumb = (i ? 1 : -1) * (b2[0] > 0 ? 1 : -1);
    // A hand in front of its own forearm keeps its outline beside the wrist.
    const open = farArm === "across" && i === far ? 2.4 : 5;
    lay({ fill: skinOf(i), open: shape([wr(-open, -3), wr(open, -3), wr(open, 0.6), wr(-open, 0.6)]),
      skin: [shape([wr(-2.8, -1), wr(-3, 1), M(-4.6, 2.4), M(-4.8, -1.4), M(-3.7, -3.7), M(-2.4, -3.2), M(-1.3, -4.1), M(0, -3.5), M(1.2, -4.1), M(2.4, -3.2), M(3.6, -3.6), M(4.8, -1.4), M(4.6, 2.4), wr(3, 1), wr(2.8, -1)])],
      shade: [shape([M(-5, 1.4), M(5, 1.4), M(4.4, 4.4), M(-4.4, 4.4)])],
      pens: [...[-2.4, 0, 2.4].map((x): Pen => ({ p: [M(x, -3.4), M(x * 1.02, -0.6), M(x * 0.96, 1.7)], w: IN, start: 1 })), { p: [M(4.2 * thumb, 2.6), M(1.6 * thumb, 2.7), M(-1.4 * thumb, 2.1)], w: IN }, { p: [M(-3.8, 1.9), M(0, 2.1), M(3.8, 1.9)], w: IN * 0.6 }] });
  };

  /** A hand that holds nothing, fingers together and a little bent. */
  const palm = ({ i, s, W, G }: (typeof arms)[number]) => {
    const d3 = unit(sub(G, W)), w = flat(W), g = flat(add(W, d3)), d: P = [g[0] - w[0], g[1] - w[1]], long = Math.max(0.35, Math.hypot(...d)), u = unit2(d), n: P = [-u[1], u[0]], th = (n[0] * flat(add(W, pose.chest.side, -s))[0] - n[0] * w[0] + n[1] * flat(add(W, pose.chest.side, -s))[1] - n[1] * w[1]) > 0 ? 1 : -1, M = (y2: number, x: number): P => [w[0] + u[0] * y2 * long + n[0] * x * th, w[1] + u[1] * y2 * long + n[1] * x * th];
    lay({ fill: skinOf(i), open: shape([M(-3, -5), M(-3, 5), M(0.8, 5), M(0.8, -5)]), skin: [shape([M(-1.4, 2.7), M(2, 3.4), M(6, 3.9), M(10, 3.6), M(14, 2.9), M(17, 1.5), M(17.8, 0), M(17, -1.4), M(14, -2.8), M(10, -3.6), M(6, -3.8), M(2, -3.2), M(-1.4, -2.7)]), shape([M(2, 2.4), M(5, 5), M(8.4, 6), M(10.2, 5.2), M(8.6, 3.6), M(5, 1.4)])],
      shade: [shape([M(0, -4.5), M(16, -4), M(14, -1.2), M(4, -1.4)])], pens: [[-1.7, 14.6], [0, 16.6], [1.7, 15]].map(([x, y2]): Pen => ({ p: [M(y2!, x!), M(12, x! * 1.05), M(8.8, x! * 1.05)], w: IN * 0.9, start: 0.9 })) });
  };

  // ---- Weights
  const line = (a: V, b: V, r: number, fill: string, open = false) => { const p1 = flat(a), p2 = flat(b); for (const [c, w] of [[COLOURS.ink, 2 * r + 1.8], [fill, 2 * r]] as const) { ctx.strokeStyle = c; ctx.lineWidth = w; ctx.lineCap = "butt"; const d = unit2([p2[0] - p1[0], p2[1] - p1[1]]), x = c === COLOURS.ink && !open ? 0.8 : 0; ctx.beginPath(); ctx.moveTo(p1[0] - d[0] * x, p1[1] - d[1] * x); ctx.lineTo(p2[0] + d[0] * x, p2[1] + d[1] * x); ctx.stroke(); } };
  /** A round slice from a to b, with its face towards us. */
  const disc = (a: V, b: V, r: number, face: string, rim: string, rings: [number, string][] = []) => {
    const ax = unit(sub(b, a)), front = dot(ax, us) > 0 ? b : a, back = front === b ? a : b, e1 = unit(cross(ax, Math.abs(ax[1]) > 0.8 ? [0, 0, 1] : [0, 1, 0])), e2 = cross(ax, e1);
    const circle = (c: V, q: number) => Array.from({ length: 48 }, (_, k) => flat(add(add(c, e1, q * Math.cos(k * Math.PI / 24)), e2, q * Math.sin(k * Math.PI / 24))));
    const poly = (pts: P[]) => { ctx.beginPath(); pts.forEach((q, k) => (k ? ctx.lineTo(...q) : ctx.moveTo(...q))); ctx.closePath(); };
    const F = circle(front, r), B = circle(back, r); ctx.lineJoin = "round";
    // Side of the slice: every strip between the two circles.
    for (const [c, w] of [[COLOURS.ink, 1.9], [rim, 0]] as const) { ctx.fillStyle = ctx.strokeStyle = c; for (let k = 0; k < 48; k++) { poly([F[k]!, F[(k + 1) % 48]!, B[(k + 1) % 48]!, B[k]!]); ctx.fill(); ctx.lineWidth = w || 0.25; ctx.stroke(); } poly(B); ctx.fill(); if (w) { ctx.lineWidth = w; ctx.stroke(); } }
    poly(F); ctx.fillStyle = face; ctx.fill(); ctx.strokeStyle = COLOURS.ink; ctx.lineWidth = 0.9; ctx.stroke();
    for (const [q, tone] of rings) { poly(circle(front, q)); ctx.fillStyle = tone; ctx.fill(); ctx.lineWidth = 0.6; ctx.stroke(); }
  };
  const metal = COLOURS.metal;
  const plate = (s: number, at: V) => {
    const x = (v: number): V => [s * v, at[1], at[2]], outer = dot([s, 0, 0], us) > 0;
    const sleeve = () => { line(x(PLATE_AT + 5), x(SLEEVE), 2.3, metal); if (outer) disc(x(SLEEVE - 0.5), x(SLEEVE), 2.3, "#d7dbe2", metal); };
    if (!outer) sleeve();
    disc(x(PLATE_AT), x(PLATE_AT + 5), PLATE, dim(dress.plate, 0.94), dim(dress.plate, 0.72), [[17.4, dress.plate], [8, dim(dress.plate, 0.88)], [3.6, metal]]);
    if (outer) sleeve(); else disc(x(PLATE_AT - 2.4), x(PLATE_AT), 3.6, "#d7dbe2", metal);
  };
  const farS = far ? -1 : 1;
  const shaft = () => { if (load.kind === "bar") line([-PLATE_AT, load.at[1], load.at[2]], [PLATE_AT, load.at[1], load.at[2]], 1.5, metal); };
  /** A kettlebell: the ball under its handle. */
  const kettle = (G: V, hang: V) => {
    const h = unit(hang), c = add(G, h, 14.5), o = flat(c), r2 = 8.6, on = (deg: number, q: number): P => [o[0] + q * Math.cos(deg * RAD), o[1] + q * Math.sin(deg * RAD)];
    const horn = (x: number) => { const p1 = flat(add(G, along, 5.2 * x)), p2 = flat(add(add(G, along, 6 * x), h, 7)); ctx.lineCap = "round"; for (const [q, w] of [[COLOURS.ink, 4.6], ["#5a6373", 2.8]] as const) { ctx.strokeStyle = q; ctx.lineWidth = w; ctx.beginPath(); ctx.moveTo(...flat(add(G, along, 0))); ctx.lineTo(...p1); ctx.lineTo(...p2); ctx.stroke(); } };
    return () => { horn(1); horn(-1); lay({ fill: "#5a6373", shadeTone: ["#0a0e1c", 0.26], skin: [shape(Array.from({ length: 16 }, (_, k) => on(k * 22.5, r2)))], shade: [shape([on(20, 9.4), on(60, 9.6), on(100, 9.6), on(140, 9.6), on(180, 9.4), on(130, 4.4), on(70, 3.6)])], light: [shape([on(-70, 6.4), on(-50, 6.6), on(-30, 6), on(-50, 4.4)])], pens: [] }); };
  };
  const bell = (G: V) => { const d = along, x = (v: number) => add(G, d, v), towards = dot(d, us) > 0 ? 1 : -1; return { back: () => { disc(x(-towards * 13), x(-towards * 6), 6.6, "#5a6373", "#3c4351", [[4.4, "#666f80"]]); line(x(-6), x(6), 1.6, metal); }, front: () => disc(x(towards * 6), x(towards * 13), 6.6, "#5a6373", "#3c4351", [[4.4, "#666f80"]]) }; };
  /** One half of a rope that goes round behind the head, down to just below the hand. */
  const wrap = (a: (typeof arms)[number]) => {
    if (load.kind !== "cable" || !load.round) return;
    const pass = load.round(a.s as 1 | -1), d = unit(sub(a.G, pass[pass.length - 1]!)), end = add(a.G, d, 5.5), p = [load.at, ...pass, end].map(flat);
    ctx.lineCap = "round"; ctx.lineJoin = "round";
    for (const [c, w] of [[COLOURS.ink, 4.8], ["#4a5262", 3]] as const) { ctx.strokeStyle = c; ctx.lineWidth = w; ctx.beginPath(); ctx.moveTo(...p[0]!); // Pulled tight: straight between the places it passes, with a short bend at each.
      for (let n = 1; n < p.length - 1; n++) { const [o, q, r] = [p[n - 1]!, p[n]!, p[n + 1]!], near2 = (v: P): P => { const l = Math.hypot(v[0] - q[0], v[1] - q[1]), k = Math.min(6, l / 2) / (l || 1); return [q[0] + (v[0] - q[0]) * k, q[1] + (v[1] - q[1]) * k]; }; ctx.lineTo(...near2(o)); ctx.quadraticCurveTo(...q, ...near2(r)); }
      ctx.lineTo(...p[p.length - 1]!); ctx.stroke(); }
    disc(add(a.G, d, 4.6), add(a.G, d, 8), 2.7, "#3c4351", "#2f3542");
  };
  /** What the cable pulls: the bar goes under the hands. */
  const pulled = () => { if (load.kind === "cable" && load.end === "bar") line(add(load.at, [1, 0, 0], -30), add(load.at, [1, 0, 0], 30), 1.4, metal); };
  /** The cable runs between the arms: in front of the far one, behind the near one. */
  const cable = () => { if (load.kind !== "cable") return; line(load.pulley, load.at, 0.55, "#aab2bf"); const c = flat(load.at); ctx.fillStyle = "#4a5262"; ctx.strokeStyle = COLOURS.ink; ctx.lineWidth = 0.9; ctx.beginPath(); ctx.arc(c[0], c[1], 1.9, 0, 7); ctx.fill(); ctx.stroke(); };
  /** The end of the rope, or the side of the grip, that this hand holds. */
  const strap = (a: (typeof arms)[number]) => { if (load.kind !== "cable" || load.end === "bar" || load.round) return; const d = unit(sub(a.G, load.at)); if (load.end === "rope") { line(load.at, add(a.G, d, 5.5), 1.5, "#4a5262"); disc(add(a.G, d, 4.6), add(a.G, d, 8), 2.7, "#3c4351", "#2f3542"); } else { line(load.at, a.G, 0.9, metal); line(add(a.G, along, -6), add(a.G, along, 6), 1.6, "#4a5262"); } };
  const hold = (a: (typeof arms)[number], before?: () => void) => { if (pose.arms[a.i].kind === "open") { palm(a); return; } if (load.kind === "cable") { strap(a); fist(a); return; } if (load.kind === "kettlebells") { if (a.i === near) arm(a); kettle(a.G, [load.hang[0] * a.s, load.hang[1], load.hang[2]])(); arm(a, "fore"); fist(a); return; } if (load.kind === "dumbbells" && load.only !== undefined && load.only !== a.i) { fist(a); return; } if (load.kind === "dumbbells") { const b = bell(a.G); b.back(); before?.(); fist(a); b.front(); } else { before?.(); fist(a); } };

  // ---- From far to near.
  const [FA, NA, FL, NL] = [arms[far]!, arms[near]!, legs[far]!, legs[near]!];
  if (load.kind === "bar") plate(farS, load.at);
  if (load.kind === "bar" && load.behind) { shaft(); arm(FA); fist(FA); }
  // On the bench the chest hides the neck.
  const body = () => { if (nearHand === "behind") palm(arms[near]!); if (headLast) { if (load.kind === "cable" && load.round) { wrap(arms[far]!); fist(arms[far]!); } neck(); trunk(); wrap(arms[near]!); head(); } else if (dot(pose.chest.up, us) < (chestOver ?? -0.3)) { neck(); head(); trunk(); } else { trunk(); neck(); head(); } };
  const pound = () => { if (load.kind !== "single") return; const c = load.at, d = unit(load.along), sgn = dot(d, us) > 0 ? 1 : -1; disc(add(c, d, -sgn * 11), add(c, d, -sgn * 5), 7, "#5a6373", "#3c4351", [[4.6, "#666f80"]]); line(add(c, d, -5), add(c, d, 5), 1.7, metal); disc(add(c, d, sgn * 5), add(c, d, sgn * 11), 7, "#5a6373", "#3c4351", [[4.6, "#666f80"]]); };
  if (overhead) { leg(FL); leg(NL); pound(); arm(FA); arm(NA); fist(FA); fist(NA); body(); arm(NA, "upper"); return; }
  // Standing, the shirt hangs over the shorts. In a squat and on the bench the thighs are nearer than the belly.
  const armDone = load.kind === "bar" && load.behind;
  if (legsFirst) { if (farArm === "beside") { arm(FA); hold(FA); } leg(FL); leg(NL); if (farArm !== "beside" && !armDone) arm(FA); if (load.kind === "bar" && load.under) { shaft(); fist(FA); } body(); lap(FL); lap(NL); if (!farArm && !armDone) arm(FA, true); }
  else { if (!armDone) { arm(FA); if (farArm === "behind") hold(FA); } body(); if (load.kind === "bar" && load.lap) { shaft(); fist(FA); } if (farArm === "across") arm(FA, "elbow"); leg(FL); leg(NL); if (load.kind === "bar" && load.lap) line([-farS * PLATE_AT, load.at[1], load.at[2]], [-farS * 15, load.at[1], load.at[2]], 1.5, metal, true); }
  pulled();
  if (load.kind !== "bar" && (!farArm || farArm === "across" || farArm === "hand")) hold(FA);
  cable();
  if (nearHand === "beside") palm(NA);
  if (load.kind !== "kettlebells") arm(NA);
  if (nearHand) return;
  // The hands hold the bar in front of the arms, so it crosses both of them.
  if (load.kind === "bar" && load.under) line([-farS * PLATE_AT, load.at[1], load.at[2]], [farS * 4, load.at[1], load.at[2]], 1.5, metal, true);
  else if (load.kind === "bar" && !load.behind && !load.lap) { shaft(); fist(FA); }
  if (load.kind === "bar") { fist(NA); plate(-farS, load.at); } else {
    hold(NA);
  }
}
