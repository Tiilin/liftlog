/** The gym around a strength exercise: a mat on the floor, benches, boxes and cable machines, all in the same perspective as the body. */
import { bodyAt, duration, moment } from "./animations";
import { mirror, project, type V } from "./body";
import { COLOURS, type P, type Worked } from "./ink";
import { type Dress, drawTurned } from "./ink-turned";
import { BENCH, HOP, type Lift, type Station, travel } from "./strength";

const WEAR: Dress = { top: "#8e99ab", legs: "#3f4757", shoe: "#e9ecf1", plate: "#c4584c" };
/** Fills a flat piece with an ink line around it. */
type Poly = (corners: V[], fill: string, line?: number) => void;

/** What the exercise is done on. `front` is what stands nearer than the body. */
function station(poly: Poly, light: boolean, scene: Station) {
  const [pad, side, front, iron, dark] = light ? ["#6b7587", "#4a5262", "#596273", "#aeb6c2", "#8f98a6"] : ["#5a6475", "#3a414e", "#48505f", "#7b8494", "#5b6474"];
  /** A box from corner to corner, with the colours of its top, side and front. */
  const box = (x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, a: string, b: string, c: string) => {
    poly([[x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]], b);
    poly([[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]], c);
    poly([[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]], a);
  };
  const metal = (x0: number, x1: number, y0: number, y1: number, z0: number, z1: number) => box(x0, x1, y0, y1, z0, z1, iron, dark, iron);
  /** The back of an incline bench: a pad along the back, `w` wide and `h` thick. */
  const slope = (z: number, y: number, long: number, deg: number, w: number, h: number) => {
    const s = Math.sin((deg * Math.PI) / 180), c = Math.cos((deg * Math.PI) / 180), q = (x: number, u: number, n: number): V => [x, y - c * u + s * n, z - s * u - c * n];
    poly([q(-w, 0, 0), q(-w, long, 0), q(-w, long, h), q(-w, 0, h)], side);
    poly([q(-w, 0, 0), q(w, 0, 0), q(w, long, 0), q(-w, long, 0)], pad);
  };
  /** A tall pole with an arm that carries the pulley. */
  const tower = (z: number) => { metal(-20, 20, -5, 0, z - 4, z + 10); metal(-4, 4, -214, -5, z, z + 8); metal(-3, 3, -214, -207, 76, z + 8); };
  return {
    behind: () => {
      if (scene === "bench") {
        for (const z of [-44, 14]) { metal(-18, 18, -4, 0, z, z + 5); metal(-3, 3, BENCH + 7, -4, z, z + 5); }
        box(-14, 14, BENCH, BENCH + 7.5, -56, 32, pad, side, front);
      }
      if (scene === "incline") {
        metal(-18, 18, -4, 0, -44, -39); metal(-3, 3, -58, -4, -38, -33); metal(-18, 18, -4, 0, 22, 27); metal(-3, 3, BENCH + 7, -4, 20, 25); metal(-3, 3, -8, -4, -39, 22);
        box(-14, 14, BENCH, BENCH + 7.5, 4, 32, pad, side, front); slope(5.4, BENCH - 3.6, 66, 48, 14, 7.5);
      }
      if (scene === "side bench") { for (const x of [-36, 30]) metal(x, x + 6, BENCH + 7, 0, -48, -26); box(-46, 46, BENCH, BENCH + 8, -52, -22, pad, side, front); }
      if (scene === "boom") tower(130);
      if (scene === "tower") tower(92);
      if (scene === "row") { for (const z of [-40, -8]) metal(-3, 3, -26, 0, z, z + 5); metal(-3, 3, -6, 0, -40, 114); box(-15, 15, -33, -26, -44, 4, pad, side, front); }
      if (scene === "box") box(-30, 30, -40, 0, 14, 72, light ? "#d9b98f" : "#a98a63", light ? "#b8966b" : "#7f6646", light ? "#c9a77c" : "#94784f");
    },
    front: () => {
      if (scene === "row") { metal(-4, 4, -16, -6, 75, 79); metal(-21, 21, -55, -16, 74.5, 78); metal(-14, 14, -5, 0, 110, 122); metal(-4, 4, -80, -5, 114, 121); }
    },
  };
}

/** One moment of a strength exercise, drawn on an empty picture. */
export function renderLift(ctx: CanvasRenderingContext2D, m: Lift, ms: number, scale: number, origin: P, light: boolean, worked: Worked) {
  const one = duration(m), t = ms % one, { k } = moment(m, t), at = project(m.view), [half, z0, z1] = m.mat;
  const trace = (corners: V[]) => { ctx.beginPath(); for (const q of corners) ctx.lineTo(...at(q)); ctx.closePath(); };
  const poly: Poly = (corners, fill, line = 1.1) => {
    trace(corners); ctx.fillStyle = fill; ctx.fill();
    if (line) { ctx.strokeStyle = COLOURS.ink; ctx.lineWidth = line; ctx.lineJoin = "round"; ctx.stroke(); }
  };
  const drawn = m.pose(bodyAt(m, t), t), pose = m.alternate && ms % (2 * one) >= one ? mirror(drawn.pose) : drawn.pose;

  // The floor is a mat in the same perspective, so that everything stands on something.
  const floor: V[] = [[-half, 0, z0], [half, 0, z0], [half, 0, z1], [-half, 0, z1]];
  poly([[-half, 0, z0], [-half, 0, z1], [-half, 3, z1], [-half, 3, z0]], light ? "#b4bbc6" : "#2c313b");
  poly([[-half, 0, z1], [half, 0, z1], [half, 3, z1], [-half, 3, z1]], light ? "#c3c9d3" : "#343a45");
  poly(floor, light ? "#dde1e8" : "#414855", 1);
  if (m.scene === "track") {
    // Lines across the track show how far a hop goes.
    for (let z = z1 - 10 - travel(t) * HOP; z > z0; z -= HOP / 2) poly([[-half, 0, z], [half, 0, z], [half, 0, z - 5], [-half, 0, z - 5]], light ? "#c3c9d3" : "#525b69", 0);
    // It goes on out of the picture, so it fades away at both ends.
    const fade = ctx.createLinearGradient(...at([0, 0, z0]), ...at([0, 0, z1]));
    for (const [stop, gone] of [[0, 1], [0.15, 1], [0.32, 0], [0.68, 0], [0.83, 1], [1, 1]] as const) fade.addColorStop(stop, `rgba(0,0,0,${gone})`);
    ctx.save(); ctx.globalCompositeOperation = "destination-out"; ctx.fillStyle = fade; ctx.fillRect(-400, -60, 800, 200); ctx.restore();
  }
  // Soft shadows where the feet meet the mat, fainter the higher they are.
  ctx.save(); trace(floor); ctx.clip();
  for (const { ankle, toes } of pose.legs) {
    const [x, y] = at([ankle[0] + toes[0] * 6, 0, ankle[2] + toes[2] * 6]);
    ctx.fillStyle = `rgba(10,14,28,${0.16 * Math.max(0, 1 - Math.max(0, -ankle[1] - 20) / 45)})`; ctx.beginPath(); ctx.ellipse(x, y, 13, 4.4, 0, 0, 7); ctx.fill();
  }
  ctx.restore();

  const around = m.scene && station(poly, light, m.scene);
  around?.behind();
  drawTurned(ctx, pose, m.view, 0.25 + 0.75 * k, scale, origin, { ...m, ...worked, load: drawn.load, dress: WEAR });
  around?.front();
}
