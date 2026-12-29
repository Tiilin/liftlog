import { WOODS, type Wood } from "@liftlog/shared";
import { memo, useId } from "react";
import { ringWidth, type TreeRing } from "../data/tree-rings";

/** What a ring needs to be drawn. */
export type RingLook = Pick<TreeRing, "workouts" | "woods">;

const SIZE = 200;
const C = SIZE / 2;
/** Where the wood of a whole year ends. Outside it come this week's ring and the bark. */
export const WOOD = 82;

/** Every tree has a shape of its own, the same each time. */
export function shapeOf(seed: string) {
  let h = 2166136261;
  for (const c of seed) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  const part = (n: number) => (((h >>> n) & 255) / 255) * Math.PI * 2;
  const [a, b, c] = [part(0), part(8), part(16)];
  return (angle: number, at: number) => 1 + at * (0.018 * Math.sin(2 * angle + a) + 0.014 * Math.sin(3 * angle + b) + 0.006 * Math.sin(7 * angle + c + at * 2));
}
type Shape = ReturnType<typeof shapeOf>;

/** The heart sits off centre, as in most trees, so the rings are wider on one side. */
export const OFF = { x: -7, y: 6 };

const point = (shape: Shape, r: number, angle: number, bump = 0) => {
  const at = Math.min(1, r / WOOD);
  const d = r * shape(angle, at) + bump;
  return [C + OFF.x * (1 - at) + d * Math.sin(angle), C + OFF.y * (1 - at) - d * Math.cos(angle)] as const;
};

/** The edge a kind of training gives its ring, -1 to 1 round the trunk. The others are smooth. */
const EDGE: Partial<Record<Wood, { steps: number; at: (angle: number) => number }>> = {
  swimming: { steps: 200, at: (a) => Math.sin(20 * a) },
  crossfit: { steps: 144, at: (a) => (Math.round((a / (Math.PI * 2)) * 144) % 2 ? 1 : -1) },
  calisthenics: { steps: 240, at: (a) => 1 - 2 * Math.abs(Math.cos(12 * a)) },
  yoga: { steps: 120, at: (a) => Math.sin(5 * a) },
};

/** From the top and clockwise, `part` of the way round. */
function line(shape: Shape, r: number, part = 1, edge?: Wood, bump = 0) {
  const form = edge && EDGE[edge];
  const steps = form ? form.steps : Math.max(2, Math.round(110 * part));
  return `M${Array.from({ length: steps + 1 }, (_, i) => {
    const angle = (i / steps) * part * Math.PI * 2;
    return point(shape, r, angle, form ? form.at(angle) * bump : 0).map((n) => n.toFixed(2)).join(" ");
  }).join("L")}${part === 1 ? "Z" : ""}`;
}

/** Marks in the wood: dashes along the ring, as a share of the band's thickness. */
const GRAIN: Partial<Record<Wood, { dash: string; width: number; round?: boolean }>> = {
  heavy: { dash: "0.35 0.8", width: 0.9 },
  running: { dash: "1.8 2.4", width: 0.4, round: true },
  cycling: { dash: "0.4 2.2", width: 0.95 },
  yoga: { dash: "0 4", width: 0.5, round: true },
  skiing: { dash: "none", width: 0.22 },
  swimming: { dash: "none", width: 0.25 },
};

/** The kind most of the week was, which gives the ring its edge. */
export const mainWood = (r: RingLook) => WOODS.reduce<Wood | undefined>((best, w) => ((r.woods[w] ?? 0) > ((best && r.woods[best]) ?? 0) ? w : best), undefined);

/**
 * Outer edge of every ring. The tree has its whole size when all `weeks` are there: a young one is
 * a thin trunk, with room for the weeks to come guessed from the ones so far. `next` is that guess for one week.
 */
export function ringEdges(rings: readonly RingLook[], weeks: number, hollow = 4) {
  const widths = rings.map((r) => ringWidth(r.workouts));
  const sum = widths.reduce((a, b) => a + b, 0);
  const usual = (sum + 4 * ringWidth(3)) / (widths.length + 4);
  const scale = (WOOD - hollow) / (sum + Math.max(0, weeks - rings.length) * usual || 1);
  let r = hollow;
  return { heart: hollow, edges: widths.map((w) => (r += w * scale)), next: usual * scale };
}

/**
 * A year seen from above, sawn through: a ring per week, the first in the middle. `rings` are the
 * weeks that are over. This week grows as a green line just inside the bark, a part per workout.
 */
export const TreeSlice = memo(function TreeSlice({ rings, weeks, left = 0, done, goal = 1, seed, picked, from, hollow, detail = false, drawingId, className }: { rings: readonly RingLook[]; /** Rings that fill the trunk, see `trunkOf()`. */ weeks: number; /** Of them, how many are still to come this year. */ left?: number; /** Workouts this week; leave out for a year that is over. */ done?: number; goal?: number; seed: string; /** Index of a week to point out. */ picked?: number | null; /** Workouts before the one just finished, to let the new part grow. */ from?: number; /** Space in the middle for a picture. */ hollow?: number; /** Marks in the wood, for a big picture. */ detail?: boolean; /** Id of the drawing, for a magnifying glass. */ drawingId?: string; className?: string }) {
  const id = useId();
  const shape = shapeOf(seed);
  const growing = done !== undefined;
  const { heart, edges, next } = ringEdges(rings, weeks, hollow);
  const end = edges.at(-1) ?? heart;
  const later = Math.min(WOOD, end + left * next);
  // A young trunk has thinner bark.
  const size = 0.45 + 0.55 * (end / WOOD);
  const now = end + 5 * size;
  const bark = growing ? end + 12 * size : end + 8 * size;
  const part = Math.min(1, (done ?? 0) / goal);
  const extra = Math.min(4, Math.max(0, (done ?? 0) - goal));
  const old = from === undefined ? part : Math.min(1, from / goal);
  const inner = (i: number) => (i ? edges[i - 1]! : heart);
  return (
    <svg viewBox={`0 0 ${SIZE} ${SIZE}`} aria-hidden="true" className={className}>
      <defs>
        <radialGradient id={id} cx="42%" cy="38%" r="70%">
          <stop offset="0" stopColor="#fff" stopOpacity=".14" />
          <stop offset=".6" stopColor="#fff" stopOpacity="0" />
          <stop offset="1" stopColor="#3b1f0b" stopOpacity=".22" />
        </radialGradient>
      </defs>
      <g id={drawingId}>
        {/* How big it will be when the year is over. */}
        {growing && later - end > WOOD * 0.06 && <path d={line(shape, later + 12)} className="tree-room" />}
        <path d={line(shape, bark)} className="tree-bark" />
        <path d={line(shape, growing ? now + 3.5 * size : end + 2.5 * size)} className="tree-inner-bark" />
        {rings.map((_, k) => {
          const i = rings.length - 1 - k;
          const ring = rings[i]!;
          const width = edges[i]! - inner(i);
          const main = mainWood(ring);
          const bump = Math.min(1.1, width * 0.28);
          const total = WOODS.reduce((n, w) => n + (ring.woods[w] ?? 0), 0);
          const bands: { wood: Wood | null; r: number; w: number }[] = [];
          let r = inner(i);
          for (const wood of WOODS) {
            const w = (width * (ring.woods[wood] ?? 0)) / (total || 1);
            if (w) bands.push({ wood, r: (r += w), w });
          }
          if (!bands.length) bands.push({ wood: null, r: edges[i]!, w: width });
          return (
            <g key={i}>
              {bands.reverse().map((b, j) => (
                <path key={b.wood ?? ""} d={line(shape, b.r, 1, main, bump)} className={`wood-${b.wood ?? "rest"}${j === 0 ? " tree-edge" : ""}`} />
              ))}
              {detail && bands.map((b) => {
                const grain = b.wood && GRAIN[b.wood];
                return grain && <path key={b.wood} d={line(shape, b.r - b.w / 2, 1, main, bump)} fill="none" strokeWidth={b.w * grain.width} strokeDasharray={grain.dash} strokeLinecap={grain.round ? "round" : "butt"} className={`grain-${b.wood}`} />;
              })}
            </g>
          );
        })}
        <path d={line(shape, heart)} className="tree-heart" />
        <circle cx={C + OFF.x} cy={C + OFF.y} r="1.3" className="tree-pith" />
        <path d={line(shape, end)} fill={`url(#${id})`} />
        {/* This week, still growing. */}
        {growing && <path d={line(shape, now)} fill="none" strokeWidth={4 * size} className="tree-now-track" />}
        {growing && part > 0 && <path d={line(shape, now, part)} fill="none" strokeWidth={(4 + extra * 0.9) * size} strokeLinecap="round" className="tree-now" pathLength={1} style={from === undefined ? undefined : { ["--from" as string]: 1 - old / part }} data-grow={from === undefined ? undefined : ""} />}
      </g>
      {picked != null && picked < rings.length && [inner(picked), edges[picked]!].map((r, i) => <path key={i} d={line(shape, r)} fill="none" className="tree-picked" />)}
    </svg>
  );
});

/** Which week is at this place in the picture, both 0 to 1. `rings.length` is this week, or outside a year that is over; null is outside the tree. */
export function ringAt(rings: readonly RingLook[], weeks: number, seed: string, x: number, y: number) {
  const shape = shapeOf(seed);
  const inside = (r: number) => {
    const at = Math.min(1, r / WOOD);
    const dx = x * SIZE - C - OFF.x * (1 - at);
    const dy = y * SIZE - C - OFF.y * (1 - at);
    return Math.hypot(dx, dy) <= r * shape(Math.atan2(dx, -dy), at);
  };
  const { heart, edges } = ringEdges(rings, weeks);
  if (!inside((edges.at(-1) ?? heart) + 14)) return null;
  const i = edges.findIndex(inside);
  return i < 0 ? rings.length : i;
}

/** The part of the picture a magnifying glass over a ring shows, up and to the right where the light falls. */
export function closeUp(rings: readonly RingLook[], weeks: number, seed: string, i: number) {
  const { heart, edges } = ringEdges(rings, weeks);
  const [r, w] = i < edges.length ? [(edges[i]! + (i ? edges[i - 1]! : heart)) / 2, edges[i]! - (i ? edges[i - 1]! : heart)] : [(edges.at(-1) ?? heart) + 4, 3];
  const [x, y] = point(shapeOf(seed), r, Math.PI / 4);
  const half = Math.max(5, w * 2.2);
  return `${(x - half).toFixed(2)} ${(y - half).toFixed(2)} ${half * 2} ${half * 2}`;
}
