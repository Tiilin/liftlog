import { WOODS, type Wood } from "@liftlog/shared";
import { woodOf } from "../data/tree-rings";
import type { WorkoutFacts } from "../data/profile-stats";
import { cameraFor, DATES, datesOf, LAYER, middleAt, pointAt, smooth, weekAt, type Camera, type JourneyWeek, type JourneyYear, type Look, type View } from "./journey";

/** Same colours as the `wood-` classes in index.css. */
const WOOD_COLOR: Record<Wood | "rest", string> = { rest: "#dcbf90", heavy: "#6b3f22", light: "#e3c28f", running: "#cf7f45", cycling: "#8f9a56", swimming: "#6f93a3", skiing: "#f0e6d3", yoga: "#8d5a78", crossfit: "#a5382f", calisthenics: "#dba53f" };
const DARK = new Set<Wood | "rest">(["heavy", "yoga", "crossfit"]);

/** The edge a kind of training gives its week, close up: how long each wave is, and its form. */
const EDGE: Partial<Record<Wood, { every: number; high: number; at: (turn: number) => number }>> = {
  swimming: { every: 58, high: 4.5, at: (t) => Math.sin(t * Math.PI * 2) },
  crossfit: { every: 26, high: 4, at: (t) => 4 * Math.abs(t - Math.floor(t + 0.5)) - 1 },
  calisthenics: { every: 46, high: 4, at: (t) => 1 - 2 * Math.abs(Math.cos(t * Math.PI)) },
  yoga: { every: 150, high: 4, at: (t) => Math.sin(t * Math.PI * 2) },
};
/** Marks in the wood close up. */
const MARKS: Partial<Record<Wood, { dash: number[]; width: number; color: string; at: number[]; round?: boolean }>> = {
  heavy: { dash: [16, 11], width: 1.6, color: "#3d210ecc", at: [0.2, 0.5, 0.8] },
  running: { dash: [7, 15], width: 4, color: "#8f4a1eaa", at: [0.36, 0.64], round: true },
  cycling: { dash: [2, 13], width: 9, color: "#5f6a30aa", at: [0.5] },
  yoga: { dash: [0, 13], width: 4.5, color: "#c9a0b8aa", at: [0.5], round: true },
  skiing: { dash: [], width: 2, color: "#b9a888", at: [0.42, 0.58] },
  swimming: { dash: [], width: 1.6, color: "#b9d3dcaa", at: [0.3, 0.6] },
};

export interface Knot { x: number; y: number; facts: WorkoutFacts }
export type Icons = (f: WorkoutFacts) => CanvasImageSource | null;
export interface Scene { years: JourneyYear[]; view: View; goal: number; bg: string; icons: Icons; trophy: CanvasImageSource | null; today: string }

const FONT = '-apple-system, BlinkMacSystemFont, "SF Pro Text", Inter, system-ui, sans-serif';
const clamp = (x: number) => Math.min(1, Math.max(0, x));

/** Draws what is seen, and says where the workouts are. */
export function paint(g: CanvasRenderingContext2D, scene: Scene, look: Look): Knot[] {
  const { years, view } = scene;
  g.clearRect(0, 0, view.w, view.h);
  const knots: Knot[] = [];
  const y = years[look.year]!;
  const cam = cameraFor(y, look, view);
  const newer = years[look.year - 1];
  if (newer) {
    // This tree stands in the heart of the year after.
    const s = cam.s / y.far;
    const [hx, hy] = middleAt(newer, 0);
    drawYear(g, scene, look.year - 1, { s, x: cam.x - hx * s, y: cam.y - hy * s }, null, look.close, knots);
  }
  drawYear(g, scene, look.year, cam, look.close >= 0.5 ? weekAt(y, look.r) : null, 0, knots);
  return knots;
}

function drawYear(g: CanvasRenderingContext2D, scene: Scene, index: number, cam: Camera, focus: number | null, fade: number, knots: Knot[]) {
  const { years, view } = scene;
  const y = years[index]!;
  const { s } = cam;
  const detail = smooth((s - 0.3) / 0.5);
  const words = smooth((s - 0.72) / 0.28) * (s > 1.6 ? 0 : 1);

  /** Unevenness of the edge outside week `i`, close up only. */
  const uneven = (i: number, r: number, a: number) => {
    if (detail === 0 || i < 0) return 0;
    const waves = Math.max(3, Math.round(r / 62));
    const edge = y.weeks[i]?.main && EDGE[y.weeks[i]!.main!];
    const soft = 2.4 * Math.sin(waves * a + i * 1.7) + 1.4 * Math.sin((waves * 2 + 3) * a + i * 2.9);
    const own = edge ? edge.high * edge.at((Math.max(4, Math.round((Math.PI * 2 * r) / edge.every)) * a) / (Math.PI * 2)) : 0;
    return (soft + own) * detail;
  };
  /** The angles on the screen for rings at this distance. */
  const span = (r: number): [number, number] => {
    const [mx, my] = middleAt(y, r);
    const [cx, cy] = [cam.x + mx * s, cam.y + my * s];
    if (cy < view.h + 40) return [-Math.PI, Math.PI];
    return [Math.atan2(-30 - cx, cy - view.h) - 0.05, Math.atan2(view.w + 30 - cx, cy - view.h) + 0.05];
  };
  const trace = (r: number, bump: (a: number) => number, close: boolean, step = detail ? 6 : 7) => {
    const [a0, a1] = span(r);
    const [mx, my] = middleAt(y, r);
    const at = Math.min(1, r / y.wood);
    const n = Math.max(24, Math.min(260, Math.ceil(((a1 - a0) * r * s) / step)));
    g.beginPath();
    for (let k = 0; k <= n; k++) {
      const a = a0 + ((a1 - a0) * k) / n;
      const d = r * y.shape(a, at) + bump(a);
      g.lineTo(cam.x + (mx + d * Math.sin(a)) * s, cam.y + (my - d * Math.cos(a)) * s);
    }
    if (close) {
      if (a1 - a0 < Math.PI * 2 - 0.01) g.lineTo(cam.x + mx * s, cam.y + my * s);
      g.closePath();
    }
    // Dashes stay where they are in the wood when the screen moves.
    return a0 * r * s;
  };
  // Nearest and furthest place on the screen, seen from the middle.
  const nx = Math.max(0, -cam.x, cam.x - view.w);
  const ny = Math.max(0, -cam.y, cam.y - view.h);
  const slack = 0.05 * y.wood;
  const nearest = Math.max(0, Math.hypot(nx, ny) / s - slack - (0.12 * y.wood));
  const furthest = Math.hypot(Math.max(Math.abs(cam.x), Math.abs(view.w - cam.x)), Math.max(Math.abs(cam.y), Math.abs(view.h - cam.y))) / s + slack + 0.12 * y.wood;
  const none = () => 0;
  /** Whether a ring is wholly past the top of the screen, or below it, when only the top of the tree is seen. */
  const past = (r: number, side: "above" | "below") => {
    const [a0, a1] = span(r);
    if (a1 - a0 > 6) return false;
    return [0, 0.25, 0.5, 0.75, 1].every((f) => { const z = cam.y + pointAt(y, r, a0 + (a1 - a0) * f)[1] * s; return side === "above" ? z < -30 : z > view.h + 30; });
  };

  if (y.wood < furthest && s > 0.012) {
    const barkPx = 8 + 34 * detail;
    const nowPx = y.tree.current ? 5 + 5 * detail : 0;
    const rough = (a: number) => (detail ? ((5 * Math.sin(Math.round(y.wood / 17) * a) + 4 * Math.sin(Math.round(y.wood / 41) * a + 1)) * detail) / s : 0);
    const at = (px: number) => y.wood + px / s;
    g.save();
    g.shadowColor = "#0009"; g.shadowBlur = 22; g.shadowOffsetY = 8;
    trace(at(nowPx + barkPx), rough, true); g.fillStyle = "#4a3222"; g.fill();
    g.restore();
    g.strokeStyle = "#2f1f15"; g.lineWidth = 1.5; g.stroke();
    if (detail) {
      g.lineWidth = 3; g.strokeStyle = "#2f1f15"; g.globalAlpha = detail;
      for (const [k, px] of [14, 23, 32].entries()) { g.setLineDash([26 + k * 9, 9 + k * 4]); g.lineDashOffset = trace(at(nowPx + px), (a) => rough(a) * 0.7, false); g.stroke(); }
      g.setLineDash([]); g.globalAlpha = 1;
    }
    trace(at(nowPx + 2.5 + 5 * detail), none, true); g.fillStyle = "#7a5535"; g.fill();
    if (nowPx) {
      const done = y.weeks.at(-1)!.ring.workouts;
      const part = clamp(done / scene.goal);
      const r = at(nowPx / 2);
      g.lineWidth = nowPx * 0.8; g.strokeStyle = "#5d3f28"; trace(r, none, true); g.stroke();
      if (part > 0) {
        // Close up only the top of the ring is seen, so there the week itself is green from Monday on.
        g.strokeStyle = "#5fd08a"; g.lineCap = "round";
        if (detail) trace(r, none, false);
        else {
          const [mx, my] = middleAt(y, r);
          g.beginPath();
          const n = Math.max(2, Math.round(120 * part));
          for (let k = 0; k <= n; k++) { const a = (k / n) * part * Math.PI * 2; const d = r * y.shape(a, 1); g.lineTo(cam.x + (mx + d * Math.sin(a)) * s, cam.y + (my - d * Math.cos(a)) * s); }
        }
        g.stroke(); g.lineCap = "butt";
      }
    }
  }

  const seen: { i: number; w: JourneyWeek }[] = [];
  for (let i = y.weeks.length - 1; i >= 0; i--) {
    const w = y.weeks[i]!;
    if (w.inner > furthest && i > 0) continue;
    if (w.outer < nearest || past(w.outer, "below")) break;
    if (i > 0 && past(w.inner, "above")) continue;
    if (s > 0.5) seen.push({ i, w });
    const width = w.outer - w.inner;
    const lerped = (r: number) => { const f = (r - w.inner) / width; return (a: number) => uneven(i - 1, w.inner, a) * (1 - f) + uneven(i, w.outer, a) * f; };
    for (const b of bandsOf(w).reverse()) {
      const outer = b.to === w.outer;
      trace(b.to, lerped(b.to), true);
      g.fillStyle = WOOD_COLOR[b.wood]; g.fill();
      g.strokeStyle = "#3b1f0b"; g.globalAlpha = outer ? 0.5 : 0.25; g.lineWidth = outer ? 0.6 + 1.2 * detail : 0.5; g.stroke(); g.globalAlpha = 1;
      if (!detail) continue;
      const thick = b.to - b.from;
      // Growth lines, closer together towards the end of the week as in real wood.
      const lines = Math.floor(thick / 7);
      g.strokeStyle = DARK.has(b.wood) ? "#1f0f05" : "#6b3f22";
      for (let k = 1; k <= lines; k++) {
        const f = Math.pow(k / (lines + 1), 0.8);
        const r = b.from + thick * f;
        g.globalAlpha = detail * (0.1 + 0.13 * (((k * 7 + i * 3) % 5) / 4)); g.lineWidth = 0.7 + ((k + i) % 3) * 0.35;
        const base = lerped(r);
        trace(r, (a) => base(a) + 1.3 * Math.sin(Math.round(r / 38) * a + k * 1.9), false, 11); g.stroke();
      }
      const marks = b.wood !== "rest" && MARKS[b.wood];
      if (marks && thick > 12) {
        g.strokeStyle = marks.color; g.lineWidth = marks.width; g.setLineDash(marks.dash); g.lineCap = marks.round ? "round" : "butt"; g.globalAlpha = detail * 0.5;
        marks.at.forEach((f, k) => { const r = b.from + thick * f; g.lineDashOffset = trace(r, lerped(r), false) + k * 9; g.stroke(); });
        g.setLineDash([]); g.lineCap = "butt";
      }
      g.globalAlpha = 1;
    }
    if (detail) {
      // Light along the edge, and a shade over the weeks that aren't in focus.
      g.globalAlpha = 0.22 * detail; g.strokeStyle = "#fff"; g.lineWidth = 1.2; trace(w.outer - 2.4, lerped(w.outer), false); g.stroke();
      if (focus !== null && i !== focus) { trace(w.outer, lerped(w.outer), true); g.globalAlpha = 0.24 * detail; g.fillStyle = "#1a0f07"; g.fill(); }
      g.globalAlpha = 1;
    }
  }

  // The heart: last year's tree, or where it all started.
  const [hx, hy] = middleAt(y, 0);
  if (nearest < y.heart) {
    trace(y.heart, none, true); g.fillStyle = "#c98f55"; g.fill();
    g.fillStyle = "#3b2415"; g.globalAlpha = 0.25 + 0.65 * detail; g.fill();
    if (fade) { g.fillStyle = scene.bg; g.globalAlpha = fade; g.fill(); }
    g.globalAlpha = 1;
    const older = years[index + 1];
    if (older && !fade && y.heart * s > 2.5) drawYear(g, scene, index + 1, { s: s * older.far, x: cam.x + hx * s, y: cam.y + hy * s }, null, 0, knots);
    if (!older && detail) {
      const start = y.weeks.flatMap((w) => w.days.flat())[0];
      g.save();
      g.globalAlpha = detail; g.textAlign = "center"; g.fillStyle = "#fdf8f0";
      const [x, z] = [cam.x + hx * s, cam.y + hy * s];
      for (let k = 4; k > 0; k--) { trace(y.heart * k * 0.2, none, false); g.strokeStyle = "#c98f55"; g.globalAlpha = 0.18 * detail; g.lineWidth = 2; g.stroke(); }
      g.globalAlpha = detail;
      g.font = `700 19px ${FONT}`; g.fillText("It all started here", x, z - 4);
      if (start) { g.font = `500 14px ${FONT}`; g.fillStyle = "#dcbf90"; g.fillText(new Date(start.workout.startedAt).toLocaleDateString(undefined, { day: "numeric", month: "long", year: "numeric" }), x, z + 19); }
      g.restore();
    }
  }

  // Rounded like a real slice when seen whole.
  if (detail < 1 && y.wood * s > 20) {
    const R = y.wood * s;
    const light = g.createRadialGradient(cam.x - R * 0.16, cam.y - R * 0.24, 0, cam.x, cam.y, R * 1.05);
    light.addColorStop(0, "#ffffff22"); light.addColorStop(0.6, "#ffffff00"); light.addColorStop(1, "#3b1f0b44");
    trace(y.wood, none, true); g.globalAlpha = (1 - detail) * (1 - fade); g.fillStyle = light; g.fill(); g.globalAlpha = 1;
  }

  if (!words) return;
  if (focus !== null) {
    const w = y.weeks[focus]!;
    g.strokeStyle = "#fff8ec"; g.globalAlpha = 0.85 * words; g.lineWidth = 2;
    // This week has its green line there.
    if (!y.tree.current || focus < y.weeks.length - 1) { trace(w.outer, (a) => uneven(focus, w.outer, a), false); g.stroke(); }
    if (focus) { trace(w.inner, (a) => uneven(focus - 1, w.inner, a), false); g.stroke(); }
    g.globalAlpha = 1;
  }
  for (const { i, w } of seen) labels(g, scene, y, cam, w, i === focus, words, knots);
}

/** The kinds of a week as bands, from the inside and out. */
function bandsOf(w: JourneyWeek): { wood: Wood | "rest"; from: number; to: number }[] {
  if (!w.ring.workouts) return [{ wood: "rest", from: w.inner, to: w.outer }];
  let r = w.inner;
  const bands = WOODS.flatMap((wood) => {
    const n = w.ring.woods[wood];
    if (!n) return [];
    const from = r;
    r += LAYER * n;
    return [{ wood, from, to: r }];
  });
  // The dates are written in the outermost layer.
  bands.at(-1)!.to = w.outer;
  return bands;
}

/** Left and right of the seven days: room for the months on the right. */
export const dayX = (day: number, width: number) => 14 + ((width - 14 - 38) * (day + 0.5)) / 7;

/** The dates, and a knot in the wood for every workout. */
function labels(g: CanvasRenderingContext2D, scene: Scene, y: JourneyYear, cam: Camera, w: JourneyWeek, focused: boolean, alpha: number, knots: Knot[]) {
  const { view } = scene;
  const { s } = cam;
  const place = (r: number, x: number) => {
    const [mx, my] = middleAt(y, r);
    // As far along the ring as across the screen, so the days follow the curve near the heart.
    const a = (x - view.w / 2) / (r * s);
    const d = r * y.shape(a, Math.min(1, r / y.wood));
    const e = r * y.shape(a + 0.01, Math.min(1, r / y.wood));
    const p = [cam.x + (mx + d * Math.sin(a)) * s, cam.y + (my - d * Math.cos(a)) * s] as const;
    const q = [cam.x + (mx + e * Math.sin(a + 0.01)) * s, cam.y + (my - e * Math.cos(a + 0.01)) * s] as const;
    return { x: p[0], y: p[1], turn: Math.atan2(q[1] - p[1], q[0] - p[0]) };
  };
  const bands = bandsOf(w);
  const ink = (r: number) => (DARK.has((bands.find((b) => r <= b.to) ?? bands.at(-1)!).wood) ? "#fdf0dc" : "#2a1608");
  const write = (text: string, r: number, x: number, font: string, a: number) => {
    const p = place(r, x);
    g.save();
    g.translate(p.x, p.y); g.rotate(p.turn);
    g.globalAlpha = a * alpha; g.font = font; g.fillStyle = ink(r); g.textBaseline = "middle";
    g.fillText(text, 0, 0);
    g.restore();
  };
  const rest = w.ring.workouts === 0;
  g.textAlign = "left";
  write(`${datesOf(w)}${rest && !(y.tree.current && w === y.weeks.at(-1)) ? "  ·  rest" : ""}`, rest ? (w.inner + w.outer) / 2 : w.outer - 13, 14, `600 12px ${FONT}`, focused ? 1 : 0.8);
  if (rest) return;
  /** Middle of a layer, below the dates. */
  const middle = (b: { from: number; to: number }) => (b.from + (b.to === w.outer ? b.to - DATES : b.to)) / 2;
  const centre = (w.inner + w.outer - DATES) / 2;
  const mid = middle(bands.find((b) => centre <= b.to) ?? bands.at(-1)!);
  const size = 13.5;
  g.textAlign = "center";
  w.days.forEach((facts, d) => {
    const key = w.dates[d]!;
    if (!facts.length) {
      if (key.toLocaleDateString("sv-SE") <= scene.today) write(String(key.getDate()), mid, dayX(d, view.w), `500 12px ${FONT}`, focused ? 0.65 : 0.4);
      return;
    }
    facts.forEach((f) => {
      const wood = woodOf(f);
      // Several of a kind on the same day stand above each other in their layer, the first innermost.
      const same = facts.filter((o) => woodOf(o) === wood);
      const p = place(middle(bands.find((b) => b.wood === wood)!) + (same.indexOf(f) - (same.length - 1) / 2) * LAYER, dayX(d, view.w));
      g.save();
      g.translate(p.x, p.y); g.rotate(p.turn); g.globalAlpha = alpha * (focused ? 1 : 0.75);
      // The grain goes round the knot.
      for (const [grow, a] of [[7, 0.25], [4, 0.5]] as const) { g.beginPath(); g.ellipse(0, 0, size + grow * 1.5, size + grow * 0.7, 0, 0, Math.PI * 2); g.strokeStyle = `rgba(43,22,8,${a})`; g.lineWidth = 1.2; g.stroke(); }
      g.beginPath(); g.ellipse(0, 0, size + 2.5, size, 0, 0, Math.PI * 2);
      g.fillStyle = "#2b180b"; g.fill();
      g.strokeStyle = WOOD_COLOR[wood]; g.lineWidth = 2; g.stroke();
      g.rotate(-p.turn);
      const icon = scene.icons(f);
      if (icon) g.drawImage(icon, -size * 0.62, -size * 0.62, size * 1.24, size * 1.24);
      if (f.records.length && scene.trophy) {
        g.beginPath(); g.arc(size * 0.95, -size * 0.85, 7.5, 0, Math.PI * 2); g.fillStyle = "#f2b632"; g.fill(); g.strokeStyle = "#2b180b"; g.lineWidth = 1.5; g.stroke();
        g.drawImage(scene.trophy, size * 0.95 - 4.5, -size * 0.85 - 4.5, 9, 9);
      }
      g.restore();
      if (alpha > 0.5) knots.push({ x: p.x, y: p.y, facts: f });
    });
  });
}
