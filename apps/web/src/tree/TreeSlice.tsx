import { memo, useId } from "react";
import { ringWidth, type TreeRing } from "../data/tree-rings";

/** What a ring needs to be drawn. */
export type RingLook = Pick<TreeRing, "workouts" | "heavy">;

const SIZE = 200;
const C = SIZE / 2;
/** Where the wood ends. Outside it come this week's ring and the bark. */
const WOOD = 78;
const NOW = 84.5;
const BARK = 93;

/** Every tree has a shape of its own, the same each time. */
function shapeOf(seed: string) {
  let h = 2166136261;
  for (const c of seed) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  const part = (n: number) => (((h >>> n) & 255) / 255) * Math.PI * 2;
  const [a, b, c] = [part(0), part(8), part(16)];
  return (angle: number, at: number) => 1 + at * (0.02 * Math.sin(2 * angle + a) + 0.016 * Math.sin(3 * angle + b) + 0.007 * Math.sin(7 * angle + c + at * 2));
}
type Shape = ReturnType<typeof shapeOf>;

/** The heart sits off centre, as in most trees, so the rings are wider on one side. */
const OFF = { x: -7, y: 6 };

const point = (shape: Shape, r: number, angle: number) => {
  const at = Math.min(1, r / WOOD);
  const d = r * shape(angle, at);
  return [C + OFF.x * (1 - at) + d * Math.sin(angle), C + OFF.y * (1 - at) - d * Math.cos(angle)] as const;
};
/** From the top and clockwise, `part` of the way round. */
function line(shape: Shape, r: number, part = 1) {
  const steps = Math.max(2, Math.round(150 * part));
  return `M${Array.from({ length: steps + 1 }, (_, i) => point(shape, r, (i / steps) * part * Math.PI * 2).map((n) => n.toFixed(2)).join(" ")).join("L")}${part === 1 ? "Z" : ""}`;
}

/** Outer edge of every ring, with the wood always filled out to the same size. */
export function ringEdges(rings: readonly RingLook[], hollow = 3) {
  const widths = rings.map((r) => ringWidth(r.workouts));
  // A young tree has a wide heart rather than a few huge rings.
  const heart = Math.max(hollow, WOOD - widths.reduce((a, b) => a + b, 0) * 7);
  const scale = (WOOD - heart) / (widths.reduce((a, b) => a + b, 0) || 1);
  let r = heart;
  return { heart, edges: widths.map((w) => (r += w * scale)) };
}

/**
 * The tree seen from above, sawn through: a ring per week, oldest in the middle. `rings` are the
 * weeks that are over. This week grows as a green line just inside the bark, a part per workout.
 */
export const TreeSlice = memo(function TreeSlice({ rings, done, goal, seed, picked, from, hollow, className }: { rings: readonly RingLook[]; done: number; goal: number; seed: string; /** Index of a week to point out; `rings.length` is this week. */ picked?: number | null; /** Workouts before the one just finished, to let the new part grow. */ from?: number; /** Space in the middle for a picture. */ hollow?: number; className?: string }) {
  const id = useId();
  const shape = shapeOf(seed);
  const { heart, edges } = ringEdges(rings, hollow);
  const part = Math.min(1, done / goal);
  const extra = Math.min(4, Math.max(0, done - goal));
  const old = from === undefined ? part : Math.min(1, from / goal);
  const inner = (i: number) => (i ? edges[i - 1]! : heart);
  return (
    <svg viewBox={`0 0 ${SIZE} ${SIZE}`} aria-hidden="true" className={className}>
      <defs>
        <radialGradient id={id} cx="42%" cy="38%" r="70%">
          <stop offset="0" stopColor="#fff" stopOpacity=".16" />
          <stop offset=".6" stopColor="#fff" stopOpacity="0" />
          <stop offset="1" stopColor="#3b1f0b" stopOpacity=".22" />
        </radialGradient>
      </defs>
      <path d={line(shape, BARK)} className="tree-bark" />
      <path d={line(shape, NOW + 4)} className="tree-inner-bark" />
      {rings.map((_, k) => {
        const i = rings.length - 1 - k;
        const ring = rings[i]!;
        const width = edges[i]! - inner(i);
        const heavy = ring.workouts ? ring.heavy / ring.workouts : 0;
        // The dark band is always there, or the rings would run together.
        const dark = width * (0.2 + 0.55 * heavy);
        return (
          <g key={i}>
            <path d={line(shape, edges[i]!)} className="tree-dark" fillOpacity={0.55 + 0.45 * heavy} />
            <path d={line(shape, edges[i]! - dark)} className="tree-light" />
          </g>
        );
      })}
      <path d={line(shape, heart)} className="tree-heart" />
      <circle cx={C + OFF.x} cy={C + OFF.y} r="1.5" className="tree-pith" />
      <path d={line(shape, rings.length ? WOOD : heart)} fill={`url(#${id})`} />
      {/* This week, still growing. */}
      <path d={line(shape, NOW)} fill="none" strokeWidth="4" className="tree-now-track" />
      {part > 0 && <path d={line(shape, NOW, part)} fill="none" strokeWidth={4 + extra * 0.9} strokeLinecap="round" className="tree-now" pathLength={1} style={from === undefined ? undefined : { ["--from" as string]: 1 - old / part }} data-grow={from === undefined ? undefined : ""} />}
      {picked != null && picked < rings.length && <path d={line(shape, (edges[picked]! + inner(picked)) / 2)} fill="none" strokeWidth={Math.max(2, edges[picked]! - inner(picked))} className="tree-picked" />}
    </svg>
  );
});

/** Which week is at this place in the picture, both 0 to 1. `rings.length` is this week; null is outside the tree. */
export function ringAt(rings: readonly RingLook[], seed: string, x: number, y: number) {
  const shape = shapeOf(seed);
  const inside = (r: number) => {
    const at = Math.min(1, r / WOOD);
    const dx = x * SIZE - C - OFF.x * (1 - at);
    const dy = y * SIZE - C - OFF.y * (1 - at);
    return Math.hypot(dx, dy) <= r * shape(Math.atan2(dx, -dy), at);
  };
  if (!inside(BARK)) return null;
  const i = ringEdges(rings).edges.findIndex(inside);
  return i < 0 ? rings.length : i;
}
