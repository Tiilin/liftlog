import { ARM, ARM_MUSCLES, BODY, FINGERS, FOOT, HANDS, HEAD, HEAD_SHADE, LEG_MUSCLES, LENGTH as L, TORSO_MUSCLES } from "./figure";
import { joints, type Point, type Pose, spine } from "./poses";

/** One path of the drawing. The list has the same order for every pose, so an animation only updates `d` and `at`. */
export interface Shape { look: "far" | "body" | "shade" | "light" | "edge" | "muscle" | "behind-hands"; d: string; muscle?: string; at?: string }

const RAD = Math.PI / 180;
/** Outlines that stay open where the part meets the limb. */
const open = (d: string) => d.replace(/C[^C]*Z$|Z$/, "");
const HEAD_LINE = open(HEAD);
const FOOT_LINE = FOOT.slice(0, -1);
const HAND_LINES = { grip: open(HANDS.grip), flat: HANDS.flat.slice(0, -1), open: open(HANDS.open) };
/** A bone from a joint in the direction `turn` (0 = down). `centre` and `turnAt` let the back curve. */
interface Bone { from: Point; length: number; turn: number; centre?: (t: number) => Point; turnAt?: (t: number) => number }
/** Bones end to end; place 1.5 is halfway along the bone that starts at place 1. */
interface Chain { first: number; bones: Bone[]; /** How far from a joint the skin starts to turn, in cm. */ soft: number; skin: [number, number, number][] }

const smooth = (t: number) => { const c = Math.max(0, Math.min(1, t)); return c * c * (3 - 2 * c); };
const half = (degrees: number) => ((((degrees + 180) % 360) + 360) % 360) - 180;

function width(skin: Chain["skin"], s: number, side: 1 | -1) {
  let i = 1;
  while (i < skin.length - 1 && skin[i]![0] < s) i++;
  const [a, b] = [skin[i - 1]!, skin[i]!];
  const t = Math.max(0, Math.min(1, (s - a[0]) / (b[0] - a[0])));
  const n = side > 0 ? 1 : 2;
  return a[n] + (b[n] - a[n]) * t;
}

/** The point at a place, from 1 (skin on the front) to -1 (skin on the back), on skin that bends softly at the joints. */
function on(c: Chain, s: number, q: number, swell: number): Point {
  const side = q < 0 ? -1 : 1;
  const out = q * width(c.skin, s, side) * swell;
  const i = Math.max(0, Math.min(c.bones.length - 1, Math.floor(s - c.first)));
  const bone = c.bones[i]!;
  const t = s - c.first - i;
  const own = bone.turnAt?.(t) ?? bone.turn;
  let turn = own;
  // The nearest joint, and how much it bends.
  const next = t > 0.5;
  const other = c.bones[next ? i + 1 : i - 1];
  let centre = bone.centre?.(t) ?? { x: bone.from.x - Math.sin(own * RAD) * bone.length * t, y: bone.from.y + Math.cos(own * RAD) * bone.length * t };
  if (other) {
    const away = Math.abs(next ? 1 - t : t) * bone.length;
    const mine = next ? (bone.turnAt?.(1) ?? bone.turn) : (bone.turnAt?.(0) ?? bone.turn);
    const theirs = next ? (other.turnAt?.(0) ?? other.turn) : (other.turnAt?.(1) ?? other.turn);
    const bend = half(theirs - mine);
    const soft = Math.min(c.soft, bone.length * 0.45, other.length * 0.45);
    // On the inside of a bend the skin meets in a crease, on the outside it goes around the joint.
    const inside = side === Math.sign(-bend) * (next ? 1 : -1);
    if (inside && Math.abs(bend) > 1) {
      const fold = Math.min(Math.abs(bend), 165) * 0.5 * RAD;
      // One thickness for the whole crease: the joint's own, and in deep bends that of the limbs that meet.
      const place = c.first + i + (next ? 1 : 0);
      const near = Math.min(8, bone.length * 0.4, other.length * 0.4);
      const sides = (Math.abs(q) * (width(c.skin, place - near / (next ? bone : other).length, side) + width(c.skin, place + near / (next ? other : bone).length, side))) / 2;
      const deep = smooth(Math.abs(bend) / 80);
      const thick = Math.abs(q) * width(c.skin, place, side) * (1 - deep) + sides * deep;
      const cut = Math.min(thick * Math.tan(fold), bone.length * 0.6);
      if (away < cut) {
        const joint = next ? (other.centre?.(0) ?? other.from) : (bone.centre?.(0) ?? bone.from);
        const middle = (mine + bend / 2) * RAD;
        const far = Math.min(thick / Math.cos(fold), Math.hypot(cut, thick)) * side;
        return { x: joint.x + Math.cos(middle) * far, y: joint.y + Math.sin(middle) * far };
      }
    } else if (!inside && away < soft) {
      // Close to the joint the skin follows an arc around it, before and after that it runs along the bone.
      const arc = soft * 0.45 * Math.min(1, Math.abs(bend) / 50);
      const joint = next ? (other.centre?.(0) ?? other.from) : (bone.centre?.(0) ?? bone.from);
      if (away < arc) { centre = joint; turn = mine + (bend / 2) * (1 - away / arc); }
      else { const k = (away - arc) / (soft - arc); centre = { x: joint.x + (centre.x - joint.x) * k, y: joint.y + (centre.y - joint.y) * k }; }
    }
  }
  return { x: centre.x + Math.cos(turn * RAD) * out, y: centre.y + Math.sin(turn * RAD) * out };
}

const f = (n: number) => Math.round(n * 20) / 20;
/** A smooth line through the points. */
function line(p: Point[], closed: boolean): string {
  const n = p.length;
  const at = (i: number) => (closed ? p[(i + n) % n]! : p[Math.max(0, Math.min(n - 1, i))]!);
  let d = `M${f(p[0]!.x)} ${f(p[0]!.y)}`;
  for (let i = 0; i < (closed ? n : n - 1); i++) {
    const [a, b, c, e] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
    // Short pieces next to long ones get short handles, so the line never loops.
    const len = Math.hypot(c.x - b.x, c.y - b.y);
    const h1 = Math.min(1 / 6, len / 3 / (Math.hypot(c.x - a.x, c.y - a.y) || 1));
    const h2 = Math.min(1 / 6, len / 3 / (Math.hypot(e.x - b.x, e.y - b.y) || 1));
    d += `C${f(b.x + (c.x - a.x) * h1)} ${f(b.y + (c.y - a.y) * h1)} ${f(c.x - (e.x - b.x) * h2)} ${f(c.y - (e.y - b.y) * h2)} ${f(c.x)} ${f(c.y)}`;
  }
  return closed ? `${d}Z` : d;
}

/** Places to draw between two ends: every point of the skin table, and closer together around the joints. */
const known = new Map<string, number[]>();
function places(skin: Chain["skin"], from: number, to: number): number[] {
  const key = `${skin.length} ${from} ${to}`;
  const before = known.get(key);
  if (before) return before;
  const joint = [-0.2, -0.14, -0.09, -0.06, -0.03, 0.03, 0.06, 0.09, 0.14, 0.2];
  const all = [from, to, ...skin.map((k) => k[0])];
  for (let j = Math.ceil(skin[0]![0]); j < skin.at(-1)![0]; j++) if (j > skin[0]![0]) for (const o of joint) all.push(j + o);
  const list = [...new Set(all)].filter((s) => s >= from && s <= to).sort((a, b) => a - b).filter((s, i, l) => i === 0 || s - l[i - 1]! > 0.015);
  known.set(key, list);
  return list;
}

function drawing(c: Chain, bulge: (s: number, side: 1 | -1) => number = () => 1) {
  const skin = (s: number, q: number) => on(c, s, q, bulge(s, q < 0 ? -1 : 1));
  return {
    outline: (from: number, to: number) => {
      // The ends lie under other parts: pulled in a little, so they never stick out.
      const list = places(c.skin, from, to);
      const q = (s: number) => (s === from || s === to ? 0.8 : 1);
      return line([...list.map((s) => skin(s, q(s))), ...list.toReversed().map((s) => skin(s, -q(s)))], true);
    },
    /** A strip along the limb that thins out towards both ends. */
    strip: (from: number, to: number, a: number, b: number) => {
      const list = places(c.skin, from, to);
      const middle = a === -1 ? -1 : (a + b) / 2;
      const fade = (s: number) => smooth(Math.min(s - from, to - s) / Math.min(0.35, (to - from) / 3));
      return line([...list.map((s) => skin(s, middle + (b - middle) * fade(s))), ...list.toReversed().map((s) => skin(s, middle + (a - middle) * fade(s)))], true);
    },
    edge: (from: number, to: number, side: 1 | -1) => line(places(c.skin, from, to).map((s) => skin(s, side)), false),
    muscle: (shape: [number, number, number][]) => {
      // More points between the given ones, so long muscles follow the bend.
      const fine = shape.flatMap((p, i) => { const n = shape[i + 1]; return n ? [p, p.map((v, j) => (v + n[j]!) / 2) as [number, number, number]] : [p]; });
      const tip = (end: [number, number, number], from: [number, number, number]) => skin(end[0] + (end[0] - from[0]) * 0.45, (end[1] + end[2]) / 2);
      return line([tip(fine[0]!, fine[1]!), ...fine.map(([s, , b]) => skin(s, b)), tip(fine.at(-1)!, fine.at(-2)!), ...fine.toReversed().map(([s, a]) => skin(s, a))], true);
    },
  };
}

const turned = (p: Point, turn: number) => `translate(${p.x.toFixed(2)} ${p.y.toFixed(2)}) rotate(${turn.toFixed(2)})`;

/** The whole body in a pose, back to front, and the points that decide how big the picture must be. */
export function draw(pose: Pose): { shapes: Shape[]; reach: Point[] } {
  const j = joints(pose);
  const curl = pose.curl ?? 0;
  const add = (p: Point, q: Point) => ({ x: p.x + q.x, y: p.y + q.y });
  const hip = add(j.hip, j.move);
  const chest = pose.torso + curl / 2;
  const [cos, sin] = [Math.cos(pose.torso * RAD), Math.sin(pose.torso * RAD)];
  const back = (t: number): Point => {
    const q = spine(0, -L.neck * (1 - t), curl);
    return { x: hip.x + q.x * cos - q.y * sin, y: hip.y + q.x * sin + q.y * cos };
  };
  const neckTurn = chest + 13 + (pose.head ?? 0) * 0.55;
  const headTurn = chest + 3 + (pose.head ?? 0);
  const collar = back(0);
  const skull = { x: collar.x + Math.sin(neckTurn * RAD) * L.throat, y: collar.y - Math.cos(neckTurn * RAD) * L.throat };
  // The far limbs peek out a little in front of the body.
  const peek = { x: 2.6 * cos, y: 2.6 * sin };

  const turnOf = (a: Point, b: Point) => Math.atan2(a.x - b.x, b.y - a.y) / RAD;
  const body = (l: typeof j.near, o: Point): Chain => ({
    first: -1, soft: 9, skin: BODY,
    bones: [
      { from: skull, length: L.throat, turn: neckTurn },
      { from: collar, length: L.neck, turn: pose.torso, centre: back, turnAt: (t) => pose.torso + curl * (Math.min(1, (1 - t) * (L.neck / L.torso)) - 0.5) },
      // The far leg starts in the same hip.
      { from: hip, length: Math.hypot(l.knee.x + o.x - j.hip.x, l.knee.y + o.y - j.hip.y), turn: l.thigh + half(turnOf(j.hip, add(l.knee, o)) - l.thigh) },
      { from: add(add(l.knee, j.move), o), length: L.shin, turn: l.shin },
    ],
  });
  const shoulder = add(j.shoulder, j.move);
  const elbow = add(j.elbow, j.move);
  const kind = pose.hand ?? "grip";
  const share = kind === "grip" ? L.fore / (L.fore + L.grip) : 1;
  const wrist = { x: elbow.x + pose.arm.hand.x * share, y: elbow.y + pose.arm.hand.y * share };
  const upper = turnOf(shoulder, elbow);
  const fore = upper + half(turnOf(elbow, wrist) - upper);
  const arm = (o: Point): Chain => ({
    first: 0, soft: 6, skin: ARM,
    bones: [
      { from: shoulder, length: Math.hypot(elbow.x + o.x - shoulder.x, elbow.y + o.y - shoulder.y), turn: upper + half(turnOf(shoulder, add(elbow, o)) - upper) },
      { from: add(elbow, o), length: Math.hypot(wrist.x - elbow.x, wrist.y - elbow.y), turn: fore },
    ],
  });
  const handTurn = kind === "flat" ? 0 : fore;

  const zero = { x: 0, y: 0 };
  const near = drawing(body(j.near, zero));
  const far = drawing(body(j.far, peek));
  // Biceps and triceps thicken as the elbow bends.
  const flex = Math.min(1, Math.abs(fore - upper) / 110);
  const swell = (s: number, side: 1 | -1) => (s > 0.3 && s < 0.95 ? 1 + flex * (side > 0 ? 0.2 : 0.06) * Math.sin(((s - 0.3) / 0.65) * Math.PI) : 1);
  const nearArm = drawing(arm(zero), swell);
  const farArm = drawing(arm(peek), swell);
  const ankle = add(j.near.ankle, j.move);
  const farAnkle = add(add(j.far.ankle, j.move), peek);
  const muscles = (d: typeof near, list: typeof ARM_MUSCLES): Shape[] => list.map(([muscle, shape]) => ({ look: "muscle", muscle, d: d.muscle(shape) }));
  // Soft light from the front: darker towards the back of each limb, with a lit stripe.
  const shading = (d: typeof near, from: number, to: number): Shape[] => [
    { look: "shade", d: d.strip(from, to, -1, -0.35) },
    { look: "shade", d: d.strip(from, to, -1, -0.68) },
    { look: "light", d: d.strip(from, to, 0.12, 0.8) },
    { look: "light", d: d.strip(from, to, 0.32, 0.64) },
  ];
  const head = turned(skull, headTurn);
  const shapes: Shape[] = [
    { look: "far", d: farArm.outline(-0.15, 2.02) },
    { look: "far", d: HANDS[kind], at: turned(add(wrist, peek), handTurn) },
    { look: "far", d: far.outline(0.85, 3.03) },
    { look: "far", d: FOOT, at: turned(farAnkle, j.far.foot) },
    { look: "body", d: near.outline(-1, 1.6) },
    ...shading(near, -0.9, 1.35),
    { look: "edge", d: near.edge(-0.45, 1.3, 1) },
    { look: "edge", d: near.edge(-0.45, 1.3, -1) },
    ...muscles(near, TORSO_MUSCLES),
    { look: "body", d: HEAD, at: head },
    { look: "edge", d: HEAD_LINE, at: head },
    { look: "shade", d: HEAD_SHADE, at: head },
    { look: "body", d: FOOT, at: turned(ankle, j.near.foot) },
    { look: "edge", d: FOOT_LINE, at: turned(ankle, j.near.foot) },
    { look: "body", d: near.outline(1.2, 3.03) },
    ...shading(near, 1.3, 2.98),
    { look: "edge", d: near.edge(1.25, 2.93, 1) },
    { look: "edge", d: near.edge(1.25, 2.93, -1) },
    ...muscles(near, LEG_MUSCLES),
    { look: "behind-hands", d: "" },
    { look: "body", d: HANDS[kind], at: turned(wrist, handTurn) },
    { look: "edge", d: HAND_LINES[kind], at: turned(wrist, handTurn) },
    { look: "edge", d: kind === "grip" ? FINGERS : "", at: turned(wrist, handTurn) },
    { look: "body", d: nearArm.outline(-0.19, 2.02) },
    ...shading(nearArm, 0.1, 1.98),
    { look: "edge", d: nearArm.edge(0.2, 1.95, 1) },
    { look: "edge", d: nearArm.edge(0.2, 1.95, -1) },
    ...muscles(nearArm, ARM_MUSCLES),
  ];
  const r = 8;
  const around = (p: Point, by: number) => [{ x: p.x - by, y: p.y - by }, { x: p.x + by, y: p.y + by }];
  const tip = (p: Point, turn: number): Point => ({ x: p.x + 19 * Math.cos(turn * RAD) - 5 * Math.sin(turn * RAD), y: p.y + 19 * Math.sin(turn * RAD) + 5 * Math.cos(turn * RAD) });
  const crown = { x: skull.x + 8 * Math.sin(headTurn * RAD), y: skull.y - 8 * Math.cos(headTurn * RAD) };
  return { shapes, reach: [...around(crown, 12), ...around(hip, 11), ...around(shoulder, r), ...around(elbow, 5), ...around(wrist, kind === "open" ? 14 : 5), ...around(add(j.hand, j.move), kind === "grip" ? 6 : 0), ...around(add(j.near.knee, j.move), 6),
    ...around(add(j.far.knee, j.move), 6), ...around(ankle, 6), ...around(farAnkle, 6), tip(ankle, j.near.foot), tip(farAnkle, j.far.foot)] };
}
