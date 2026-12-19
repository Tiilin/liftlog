import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";

export interface ChartPoint {
  date: string; // ISO
  value: number;
}

const H = 180;
const PAD = { top: 12, right: 12, bottom: 24, left: 44 };

/** Round axis bounds to "nice" steps so ticks read cleanly. */
function niceScale(min: number, max: number, ticks = 3) {
  if (min === max) {
    const d = Math.abs(min) * 0.1 || 1;
    min -= d;
    max += d;
  }
  const raw = (max - min) / ticks;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw) ?? raw;
  const lo = Math.floor(min / step) * step;
  const hi = Math.ceil(max / step) * step;
  const out: number[] = [];
  for (let v = lo; v <= hi + step / 2; v += step) out.push(Math.round(v * 1000) / 1000);
  return { lo, hi, ticks: out };
}

/**
 * Single-series progress line. Thin 2px line, 8px markers with a surface ring,
 * recessive grid, crosshair that snaps to the nearest session (tap or drag),
 * arrow keys when focused. Values are also listed below the chart (table view).
 */
export function ProgressChart({
  points,
  format,
  label,
  noun = ["session", "sessions"],
  axisFormat = format,
}: {
  points: ChartPoint[];
  format: (v: number) => string;
  label: string;
  /** What one point is, singular and plural ("session", "day", "week"). */
  noun?: readonly [string, string];
  /** Y-axis tick labels, when `format` is too wide for the axis (e.g. "82.4 kg"). */
  axisFormat?: (v: number) => string;
}) {
  const wrap = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(320);
  const [active, setActive] = useState<number | null>(null);
  const titleId = useId();

  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => e && setWidth(Math.max(200, e.contentRect.width)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const geo = useMemo(() => {
    const xs = points.map((p) => Date.parse(p.date));
    const x0 = Math.min(...xs);
    const x1 = Math.max(...xs);
    const { lo, hi, ticks } = niceScale(Math.min(...points.map((p) => p.value)), Math.max(...points.map((p) => p.value)));
    const iw = width - PAD.left - PAD.right;
    const ih = H - PAD.top - PAD.bottom;
    const sx = (t: number) => PAD.left + (x1 === x0 ? iw / 2 : ((t - x0) / (x1 - x0)) * iw);
    const sy = (v: number) => PAD.top + ih - ((v - lo) / (hi - lo)) * ih;
    const pts = points.map((p, i) => ({ x: sx(xs[i]!), y: sy(p.value), p }));
    return { pts, ticks, sy };
  }, [points, width]);

  if (points.length === 0) return null;

  const nearest = (clientX: number) => {
    const rect = wrap.current!.querySelector("svg")!.getBoundingClientRect();
    const x = clientX - rect.left;
    let best = 0;
    geo.pts.forEach((p, i) => {
      if (Math.abs(p.x - x) < Math.abs(geo.pts[best]!.x - x)) best = i;
    });
    return best;
  };
  const onPointer = (e: PointerEvent) => setActive(nearest(e.clientX));
  const onKey = (e: KeyboardEvent) => {
    if (e.key === "ArrowLeft") setActive((a) => Math.max(0, (a ?? points.length) - 1));
    else if (e.key === "ArrowRight") setActive((a) => Math.min(points.length - 1, (a ?? -1) + 1));
    else if (e.key === "Escape") setActive(null);
    else return;
    e.preventDefault();
  };

  const sel = active !== null ? geo.pts[active] : undefined;
  const fmtDate = (iso: string) => new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "short" });
  const path = geo.pts.map((p, i) => `${i ? "L" : "M"}${p.x.toFixed(1)},${p.y.toFixed(1)}`).join("");

  return (
    <div ref={wrap} className="relative select-none pt-12" style={{ touchAction: "pan-y" }}>
      <svg
        width={width}
        height={H}
        role="img"
        aria-labelledby={titleId}
        tabIndex={0}
        onKeyDown={onKey}
        onBlur={() => setActive(null)}
        className="block outline-none focus-visible:ring-2 focus-visible:ring-accent rounded-lg"
      >
        <title id={titleId}>{`${label} over ${points.length} ${points.length === 1 ? noun[0] : noun[1]}`}</title>
        {geo.ticks.map((t) => (
          <g key={t}>
            <line x1={PAD.left} x2={width - PAD.right} y1={geo.sy(t)} y2={geo.sy(t)} stroke="var(--color-border)" strokeWidth={1} />
            <text x={PAD.left - 8} y={geo.sy(t)} dy="0.32em" textAnchor="end" fontSize={11} fill="var(--color-muted)">
              {axisFormat(t)}
            </text>
          </g>
        ))}
        <text x={PAD.left} y={H - 6} fontSize={11} fill="var(--color-muted)">{fmtDate(points[0]!.date)}</text>
        {points.length > 1 && (
          <text x={width - PAD.right} y={H - 6} textAnchor="end" fontSize={11} fill="var(--color-muted)">
            {fmtDate(points[points.length - 1]!.date)}
          </text>
        )}
        {sel && <line x1={sel.x} x2={sel.x} y1={PAD.top} y2={H - PAD.bottom} stroke="var(--color-muted)" strokeWidth={1} />}
        <path d={path} fill="none" stroke="var(--color-accent)" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
        {geo.pts.map((p, i) => (
          <circle
            key={p.p.date}
            cx={p.x}
            cy={p.y}
            r={i === active ? 6 : 4}
            fill="var(--color-accent)"
            stroke="var(--color-surface)"
            strokeWidth={2}
          />
        ))}
        {/* Hit layer: the whole plot area, so a tap anywhere snaps to the nearest session. */}
        <rect
          x={0}
          y={0}
          width={width}
          height={H}
          fill="transparent"
          onPointerDown={onPointer}
          onPointerMove={(e) => (e.pointerType === "mouse" || e.buttons) && onPointer(e)}
          onPointerLeave={(e) => e.pointerType === "mouse" && setActive(null)}
        />
      </svg>
      {!sel && <p className="pointer-events-none absolute left-2 top-3 text-xs text-muted">Tap the chart to see a {noun[0]}</p>}
      {sel && (
        <div
          role="status"
          className="pointer-events-none absolute top-0 rounded-lg bg-surface-2 px-2.5 py-1 text-center"
          style={{ left: Math.min(Math.max(sel.x - 56, 0), width - 112), width: 112 }}
        >
          <p className="text-base font-bold tabular-nums">{format(sel.p.value)}</p>
          <p className="text-xs text-muted">{fmtDate(sel.p.date)}</p>
        </div>
      )}
    </div>
  );
}
