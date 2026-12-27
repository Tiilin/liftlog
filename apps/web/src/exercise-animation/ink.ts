/**
 * The pen: smooth shapes, strokes that grow thin at the ends, and parts with flat colours and one ink line around them.
 * Parts melt into one figure when they are laid on the picture together.
 */
import { lerp } from "./body";

export type P = [number, number];
export const add = (a: P, b: P, k = 1): P => [a[0] + b[0] * k, a[1] + b[1] * k];
export const mix = (a: P, b: P, t: number): P => [lerp(a[0], b[0], t), lerp(a[1], b[1], t)];
export const unit = (a: P): P => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l]; };
export const clamp = (x: number) => Math.max(0, Math.min(1, x));

/** A smooth line through all points. */
function curve(c: CanvasRenderingContext2D | Path2D, p: P[], closed: boolean) {
  const n = p.length, at = (i: number) => (closed ? p[(i + n) % n]! : p[Math.max(0, Math.min(n - 1, i))]!);
  c.moveTo(...p[0]!);
  for (let i = 0; i < (closed ? n : n - 1); i++) {
    const [a, b, d, e] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
    // Handles as long as the neighbouring pieces allow, so uneven spacing makes no loops.
    const l = Math.hypot(d[0] - b[0], d[1] - b[1]);
    const h = (u: P, v: P, w: P): P => { const t: P = [w[0] - u[0], w[1] - u[1]], m = Math.hypot(...t) || 1, near = Math.min(l, 1.6 * Math.hypot(v[0] - (u === a ? u : w)[0], v[1] - (u === a ? u : w)[1]) + 0.01); return [t[0] / m * near * 0.36, t[1] / m * near * 0.36]; };
    const h1 = h(a, b, d), h2 = h(b, d, e);
    c.bezierCurveTo(b[0] + h1[0], b[1] + h1[1], d[0] - h2[0], d[1] - h2[1], d[0], d[1]);
  }
  if (closed) c.closePath();
}
export const shape = (p: P[]) => { const s = new Path2D(); curve(s, p, true); return s; };

/** One stroke of the pen through a few points. `start`/`end`: how thick it begins and ends, 0 is a fine point. */
export interface Pen { p: P[]; w: number; start?: number; end?: number; /** Hidden behind this part. */ behind?: Path2D; /** Only on this part. */ on?: Path2D }
export const outside = (part: Path2D) => { const o = new Path2D(); o.rect(-1e4, -1e4, 2e4, 2e4); o.addPath(part); return o; };
export function stroke(c: CanvasRenderingContext2D, { p, w, start = 0, end = 0, behind, on }: Pen) {
  if (w < 0.06) return;
  if (behind || on) { c.save(); if (behind) c.clip(outside(behind), "evenodd"); if (on) c.clip(on); stroke(c, { p, w, start, end }); c.restore(); return; }
  const n = p.length, pts: P[] = [];
  const at = (i: number) => p[Math.max(0, Math.min(n - 1, i))]!;
  for (let i = 0; i < n - 1; i++) for (let k = 0; k < 10; k++) {
    const t = k / 10, [a, b, d, e] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
    pts.push([0, 1].map((j) => 0.5 * (2 * b[j]! + (d[j]! - a[j]!) * t + (2 * a[j]! - 5 * b[j]! + 4 * d[j]! - e[j]!) * t * t + (3 * b[j]! - a[j]! - 3 * d[j]! + e[j]!) * t ** 3)) as P);
  }
  pts.push(p[n - 1]!);
  const m = pts.length - 1, left: P[] = [], right: P[] = [];
  pts.forEach((q, i) => {
    const t = i / m, d = unit(add(pts[Math.min(m, i + 1)]!, pts[Math.max(0, i - 1)]!, -1));
    const r = (w / 2) * Math.min(lerp(start, 1, clamp(t / 0.3) ** 0.7), lerp(end, 1, clamp((1 - t) / 0.45) ** 0.7));
    left.push([q[0] - d[1] * r, q[1] + d[0] * r]); right.unshift([q[0] + d[1] * r, q[1] - d[0] * r]);
  });
  c.beginPath(); [...left, ...right].forEach((q, i) => (i ? c.lineTo(...q) : c.moveTo(...q))); c.fill();
}

export interface Colours { ink: string; skin: string; cloth: string; metal: string; main: string; also: string }
export const COLOURS: Colours = { ink: "#14161d", skin: "#cdd5e0", cloth: "#4a5262", metal: "#f7f8fa", main: "46,120,250", also: "104,164,255" };

/** What the body wears, and how it is built under it. */
export interface Wear { top: string; legs: string; /** How broad arms, legs and trunk are, 1 for the bare body. */ arm: number; leg: number; trunk: number; /** How much of the muscle lines shows. */ lines: number }
export const YOGA_WEAR: Wear = { top: "#a7bfb0", legs: "#5d7a76", arm: 0.82, leg: 0.88, trunk: 0.86, lines: 0.42 };
/** The same colour, darker. */
export const dim = (hex: string, k = 0.86) => "#" + [1, 3, 5].map((i) => Math.round(parseInt(hex.slice(i, i + 2), 16) * k).toString(16).padStart(2, "0")).join("");

export const OUT = 0.95, IN = 0.56;

/** Sheets to draw on before a part lands in the picture. All figures share them; each is emptied before it is used. */
const sheets: Partial<Record<"layer" | "soft" | "tone", CanvasRenderingContext2D>> = {};
export function sheet(name: keyof typeof sheets, width: number, height: number): CanvasRenderingContext2D {
  const c = (sheets[name] ??= document.createElement("canvas").getContext("2d")!);
  if (c.canvas.width !== width || c.canvas.height !== height) { c.canvas.width = width; c.canvas.height = height; }
  c.setTransform(1, 0, 0, 1, 0, 0); c.globalCompositeOperation = "source-over"; c.clearRect(0, 0, width, height);
  return c;
}

export interface Part { skin: Path2D[]; pens: Pen[]; shade?: Path2D[]; light?: Path2D[]; blue?: { path: Path2D; a: number; tone: string }[]; /** Where the part grows out of another one: no line around it here. */ open?: Path2D; fill?: string; shadeTone?: [string, number] }
/** One part of the body on an empty sheet: colour, tones, inner lines and the line around it. */
export function paintSkin(c: CanvasRenderingContext2D, { skin, pens, shade = [], light = [], blue = [], open, fill, shadeTone = ["#344878", 0.18] }: Part, scale: number, origin: P, colour: Colours) {
  const { width, height } = c.canvas;
  fill ??= colour.skin;
  // ---- Paint: skin, blue on the skin only, then the ink line behind it all.
  c.lineJoin = c.lineCap = "round";
  c.fillStyle = fill; for (const p of skin) c.fill(p);
  c.globalCompositeOperation = "source-atop";
  // The soft shape is made in black at half size and coloured afterwards; a faint blur in colour turns muddy.
  const [mw, mh] = [Math.ceil(width / 2), Math.ceil(height / 2)], half = scale / 2;
  for (const { path, a, tone } of blue) {
    if (a < 0.03) continue;
    const q = sheet("soft", mw, mh);
    // Only the shadow of the shape lands in the picture.
    q.setTransform(half, 0, 0, half, origin[0] / 2 - 4 * mw, origin[1] / 2);
    q.shadowColor = "#000"; q.shadowBlur = 4.6 * half; q.shadowOffsetX = 4 * mw; q.fillStyle = "#000"; q.fill(path);
    q.shadowColor = "transparent"; q.setTransform(1, 0, 0, 1, 0, 0); q.globalCompositeOperation = "source-in";
    q.fillStyle = `rgb(${tone.split(",").map((v, n) => Math.round(lerp([150, 194, 255][n]!, +v, clamp(a)))).join(",")})`; q.fillRect(0, 0, mw, mh);
    c.save(); c.setTransform(1, 0, 0, 1, 0, 0); c.globalAlpha = clamp(a * 2.4); c.drawImage(q.canvas, 0, 0, mw * 2, mh * 2); c.restore();
  }
  // One flat step of shadow and one of light, with sharp edges.
  // Each step is filled on its own sheet first, so shapes that overlap don't get darker.
  const step = (paths: Path2D[], tone: string, a: number) => {
    const f = sheet("tone", width, height); f.setTransform(scale, 0, 0, scale, ...origin); f.fillStyle = tone; for (const p of paths) f.fill(p);
    c.save(); c.setTransform(1, 0, 0, 1, 0, 0); c.globalAlpha = a; c.drawImage(f.canvas, 0, 0); c.restore();
  };
  c.globalCompositeOperation = "source-atop"; step(shade, ...shadeTone); step(light, "#fff", 0.36); c.globalCompositeOperation = "source-over";
  c.fillStyle = colour.ink; for (const p of pens) stroke(c, p);
  c.globalCompositeOperation = "destination-over";
  c.strokeStyle = colour.ink; c.lineWidth = OUT * 2; if (open) { c.save(); c.clip(outside(open), "evenodd"); }
  for (const p of skin) c.stroke(p);
  if (open) c.restore();
  c.globalCompositeOperation = "source-over";
}

/** The muscles an exercise works, by name. */
export interface Worked { main: string[]; also: string[] }
/** Draws a part on a sheet of its own and lays it on the picture. */
export function layPart(ctx: CanvasRenderingContext2D, part: Part, scale: number, origin: P, colour: Colours) {
  const c = sheet("layer", ctx.canvas.width, ctx.canvas.height);
  c.setTransform(scale, 0, 0, scale, ...origin);
  paintSkin(c, part, scale, origin, colour);
  ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.drawImage(c.canvas, 0, 0); ctx.restore();
}

/** A tube with an ink line around it. */
export function drawTube(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, colour = COLOURS) {
  ctx.beginPath(); ctx.roundRect(x, y, w, h, 0.8); ctx.fillStyle = colour.metal; ctx.strokeStyle = colour.ink; ctx.lineWidth = 1.1; ctx.fill(); ctx.stroke();
}
