import { bodyAt, duration, moment } from "./animations";
import { add, bend, FORE, GRIP, hipOf, mix, type Pose3, project, SHIN, shoulderOf, SOLE, THIGH, UPPER, unit, type V } from "./body";
import { renderLift } from "./gym";
import { drawTube, YOGA_WEAR } from "./ink";
import { drawCalm } from "./ink-calm";
import { drawFront } from "./ink-front";
import { drawSide } from "./ink-side";
import { type Box, type Drawn, frame, hardest, isCalm, isLift, loop, type Move } from "./moves";
import type { Calm } from "./yoga-front";
import { yogaBox } from "./yoga-side";

export interface Muscles { primaryMuscles: string[]; secondaryMuscles: string[] }

/** The body as a few round pieces: enough to frame the picture and to cast a shadow. */
function pieces(p: Pose3): { a: V; ra: number; b: V; rb: number }[] {
  const up = unit(p.head ?? p.chest.up), skull = add(add(p.shoulders, unit(add(p.chest.up, up)), 10.5), up, 11);
  return [
    { a: p.hips, ra: 13, b: p.shoulders, rb: 13 }, { a: skull, ra: 9, b: skull, rb: 9 },
    ...([0, 1] as const).flatMap((i) => {
      const arm = p.arms[i], S = shoulderOf(p, i), held = arm.kind === "grip" ? FORE + GRIP : FORE, e = bend(S, arm.hand, UPPER, held, arm.elbow);
      const fingers = arm.kind === "flat" ? add(add(e.end, unit(arm.fingers ?? [0, 0, 1]), 14), [0, 1, 0], 3) : arm.kind === "open" ? add(e.end, unit(add(e.end, e.mid, -1)), 15) : e.end;
      const leg = p.legs[i], H = hipOf(p, i), k = bend(H, leg.ankle, THIGH, SHIN, leg.knee), heel = add(k.end, unit(leg.sole), SOLE - 2.5), toe = add(heel, unit(leg.toes), 17);
      return [
        { a: S, ra: 6.5, b: e.mid, rb: 4.5 }, { a: e.mid, ra: 4.5, b: e.end, rb: 3.5 }, { a: e.end, ra: 2, b: fingers, rb: 2 },
        { a: H, ra: 9, b: k.mid, rb: 6 }, { a: k.mid, ra: 6, b: k.end, rb: 3.5 }, { a: heel, ra: 3, b: toe, rb: 2.5 },
      ];
    }),
  ];
}

/** The part of the picture the figure needs, for a whole loop or only for the given moments. */
export function boundsOf(m: Drawn, pad = 8, times?: number[]): Box {
  // Yoga and strength pictures always hold the mat and what stands around it, also as a small still.
  if (isCalm(m) || isLift(m)) return m.box;
  if (m.yoga) return m.yoga.box ?? yogaBox(Array.from({ length: 24 }, (_, i) => frame(m, (i / 24) * loop(m)).pose), frame(m, hardest(m)).pose);
  const at = project(m.view);
  let x1 = Infinity, y1 = Infinity, x2 = -Infinity, y2 = -Infinity;
  const include = (v: V, r = 0) => { const [x, y] = at(v); x1 = Math.min(x1, x - r); x2 = Math.max(x2, x + r); y1 = Math.min(y1, y - r); y2 = Math.max(y2, y + r); };
  for (const t of times ?? Array.from({ length: 24 }, (_, i) => (i / 24) * loop(m))) for (const { a, ra, b, rb } of pieces(frame(m, t).pose)) { include(a, ra); include(b, rb); }
  if (!times) {
    if (m.prop === "bar") y1 = Math.min(y1, -38);
    if (m.prop === "pole") { x1 = Math.min(x1, -10); y1 = Math.min(y1, -204); }
    for (const { from, to } of m.scene?.boxes ?? []) { include(from); include(to); }
    if (m.prop === "floor" || m.prop === "pole") y2 = Math.max(y2, 3 + (m.sink ?? 0));
  }
  const zoom = times ? 1 : (m.zoom ?? 1), w = x2 - x1 + 2 * pad, h = y2 - y1 + 2 * pad;
  return { x: x1 - pad + (w * (1 - zoom)) / 2, y: y1 - pad, w: w * zoom, h: h * zoom };
}

const EDGE = "#12141c";
/** Behind a yoga pose: a calm disc that swells with the breath, and the mat. `breath` (0 to 1) when a guided session sets the pace. */
function mat(ctx: CanvasRenderingContext2D, box: Box, k: number, light: boolean, breath?: number) {
  const x = box.x + box.w / 2, y = box.y + box.h * 0.47, r = box.h * 0.37 * (breath === undefined ? 1.05 - 0.09 * k : 0.86 + 0.2 * breath);
  for (const [size, colour] of [[1.13, light ? "#f6ebe0" : "#2b2a30"], [1, light ? "#f1dfcf" : "#35323a"]] as const) { ctx.fillStyle = colour; ctx.beginPath(); ctx.arc(x, y, r * size, 0, 7); ctx.fill(); }
  ctx.fillStyle = light ? "#c9a99a" : "#8d7168"; ctx.strokeStyle = EDGE; ctx.lineWidth = 0.9;
  ctx.beginPath(); ctx.roundRect(x - box.w * 0.47, 0, box.w * 0.94, 3.6, 1.8); ctx.fill(); ctx.stroke();
}
/** One moment of a yoga pose. */
function renderYoga(ctx: CanvasRenderingContext2D, m: Move | Calm, ms: number, box: Box, scale: number, origin: [number, number], light: boolean, { primaryMuscles: main, secondaryMuscles: also }: Muscles) {
  const one = duration(m), t = ms % one, { k } = moment(m, t);
  mat(ctx, box, k, light, m.breathe && (m.breathe(ms) + 1) / 2);
  if (isCalm(m)) { drawCalm(ctx, m.pose(bodyAt(m, t)), 0.2 + 0.8 * k, scale, origin, { main, also }, YOGA_WEAR, !!m.alternate && ms % (2 * one) >= one); return; }
  const wall = m.scene?.wall;
  if (wall !== undefined) { ctx.fillStyle = light ? "#e3d5c9" : "#4a4650"; ctx.strokeStyle = EDGE; ctx.lineWidth = 0.9; ctx.beginPath(); ctx.rect(wall, -205, 7, 205); ctx.fill(); ctx.stroke(); }
  const { pose, effort } = frame(m, ms);
  drawSide(ctx, pose, m.view, effort, scale, origin, { main, also, floor: true, wear: YOGA_WEAR, armUnder: m.yoga?.armUnder });
}

/** One moment of the exercise: floor, wall and shadows first, then the body and what it holds. Returns the phase it is in. */
export function render(canvas: HTMLCanvasElement, m: Drawn, ms: number, box: Box, muscles: Muscles): string {
  const { width: w, height: h } = canvas, ctx = canvas.getContext("2d")!;
  const root = document.documentElement, light = root.classList.contains("light"), theme = getComputedStyle(root), css = (name: string) => theme.getPropertyValue(name).trim();
  const scale = Math.min(w / box.w, h / box.h), origin: [number, number] = [w / 2 - (box.x + box.w / 2) * scale, h / 2 - (box.y + box.h / 2) * scale];
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, w, h);
  ctx.setTransform(scale, 0, 0, scale, ...origin);
  ctx.lineCap = ctx.lineJoin = "round";
  if (isLift(m)) { renderLift(ctx, m, ms, scale, origin, light, { main: muscles.primaryMuscles, also: muscles.secondaryMuscles }); return moment(m, ms % duration(m)).phase; }
  if (isCalm(m) || m.yoga) { renderYoga(ctx, m, ms, box, scale, origin, light, muscles); return moment(m, ms % duration(m)).phase; }

  const { pose, phase, effort } = frame(m, ms), at = project(m.view), above = m.view.pitch > 0, low = m.sink ?? 0;
  const line = (from: [number, number], to: [number, number], width: number, colour: string) => { ctx.strokeStyle = colour; ctx.lineWidth = width; ctx.beginPath(); ctx.moveTo(...from); ctx.lineTo(...to); ctx.stroke(); };
  const area = (points: V[], colour: string, edge = EDGE, width = 1.1) => { ctx.fillStyle = colour; ctx.strokeStyle = edge; ctx.lineWidth = width; ctx.beginPath(); for (const q of points) ctx.lineTo(...at(q)); ctx.closePath(); ctx.fill(); ctx.stroke(); };

  if (m.scene?.wall !== undefined) { const z = m.scene.wall, back = z + (z > 0 ? 9 : -9); area([[0, 0, z], [0, 0, back], [0, -400, back], [0, -400, z]], css("--color-surface-2")); }
  if (m.prop === "bar") for (const x of [-84, 84]) line([x, 0], [x, 900], 4, css("--color-surface-2"));
  if (m.prop === "floor" || m.prop === "pole") {
    // From above there is no floor line, so a mat shows where the floor is.
    if (above) { const mat = light ? "#dfe4ec" : "#2b303b"; area([[-66, 0, 40], [66, 0, 40], [82, 0, -158], [-82, 0, -158]], mat, mat, 8); }
    else line([-900, 1.6 + low], [900, 1.6 + low], 3, css("--color-border"));
    // Shadows on the floor: darker and smaller the closer a part is.
    const squash = Math.max(0.05, Math.sin((m.view.pitch * Math.PI) / 180));
    for (const { a, ra, b, rb } of pieces(pose)) {
      const c = mix(a, b, 0.5), height = Math.max(0, -c[1]), strength = (light ? 0.12 : 0.28) * Math.exp(-height / 28);
      if (strength < 0.004) continue;
      const r = (Math.max(ra, rb) + Math.hypot(a[0] - b[0], a[2] - b[2]) * 0.4) * 1.5 + height * 0.35, tone = ctx.createRadialGradient(0, 0, 0, 0, 0, r);
      tone.addColorStop(0, `rgba(10,16,28,${strength})`); tone.addColorStop(1, "rgba(10,16,28,0)");
      ctx.save(); ctx.translate(...at([c[0], low, c[2]])); ctx.scale(1, squash); ctx.fillStyle = tone; ctx.beginPath(); ctx.arc(0, 0, r, 0, 7); ctx.fill(); ctx.restore();
    }
  }
  for (const { from: [, top, z0], to: [, bottom, z1] } of m.scene?.boxes ?? []) {
    const side = light ? "#d2d7de" : "#3b4049";
    // A bench stands on two legs.
    if (bottom < -8) for (const z of [z0 + 14, z1 - 14]) area([[0, bottom, z - 2.5], [0, bottom, z + 2.5], [0, 0, z + 2.5], [0, 0, z - 2.5]], light ? "#c3c9d2" : "#30343c");
    area([[0, top, z0], [0, top, z1], [0, bottom, z1], [0, bottom, z0]], side);
  }
  if (m.prop === "bar") drawTube(ctx, -80, -1.9, 160, 3.8);
  if (m.prop === "pole") drawTube(ctx, -2.4, -400, 4.8, 401.6);

  const worked = { main: muscles.primaryMuscles, also: muscles.secondaryMuscles };
  if (m.seen === "side") drawSide(ctx, pose, m.view, effort, scale, origin, { ...worked, rods: m.scene?.rods, floor: m.prop === "floor" && !m.scene?.boxes.length });
  else drawFront(ctx, pose, m.view, effort, scale, origin, { ...worked, front: m.seen === "front", legs: m.legs, armsOver: m.armsOver, grip: m.prop === "pole" ? [-1, 0] : [0, -1] });
  return phase;
}
