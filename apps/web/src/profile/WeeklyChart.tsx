import { useEffect, useRef, useState } from "react";
import type { WeekBucket } from "../data/profile-stats";
import { BarsIcon } from "../icons";

export type WeeklyMetric = "duration" | "volume" | "reps" | "distance";

const VALUE: Record<WeeklyMetric, (b: WeekBucket) => number> = {
  duration: (b) => b.durationMin,
  volume: (b) => b.volumeKg,
  reps: (b) => b.reps,
  distance: (b) => b.distanceM / 1000,
};

export function formatWeekly(metric: WeeklyMetric, v: number): string {
  if (metric === "duration") {
    const h = Math.floor(v / 60);
    const m = Math.round(v % 60);
    return h ? `${h} h ${m} min` : `${m} min`;
  }
  if (metric === "distance") return `${v.toFixed(1)} km`;
  if (metric === "volume") return `${Math.round(v).toLocaleString()} kg`;
  return `${Math.round(v).toLocaleString()} reps`;
}

const H = 150;
const PAD_TOP = 8;
const PAD_BOTTOM = 22;

/** Weekly bars (oldest → this week). Tap a bar to read it; this week is selected by default. */
export function WeeklyChart({ buckets, metric }: { buckets: WeekBucket[]; metric: WeeklyMetric }) {
  const wrap = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(320);
  const [selected, setSelected] = useState(buckets.length - 1);

  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => e && setWidth(Math.max(200, e.contentRect.width)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const values = buckets.map(VALUE[metric]);
  const max = Math.max(...values);
  if (!buckets.some((b) => b.workouts > 0)) {
    return (
      <div className="flex flex-col items-center justify-center gap-3 py-10 text-muted">
        <BarsIcon />
        <p>No data yet</p>
      </div>
    );
  }

  const sel = Math.min(selected, buckets.length - 1);
  const slot = width / buckets.length;
  const barW = Math.max(6, Math.min(22, slot - 8));
  const ih = H - PAD_TOP - PAD_BOTTOM;
  const fmtDay = (d: Date) => d.toLocaleDateString(undefined, { day: "numeric", month: "short" });
  const end = new Date(buckets[sel]!.start);
  end.setDate(end.getDate() + 6);

  return (
    <div ref={wrap}>
      <div className="mb-2 flex items-baseline justify-between gap-2" role="status" aria-label="Selected week">
        <p className="text-2xl font-bold tabular-nums">{formatWeekly(metric, values[sel]!)}</p>
        <p className="text-sm text-muted">
          {sel === buckets.length - 1 ? "This week" : `${fmtDay(buckets[sel]!.start)} – ${fmtDay(end)}`}
        </p>
      </div>
      <svg width={width} height={H} role="img" aria-label={`${metric} per week, last ${buckets.length} weeks`} className="block">
        <line x1={0} x2={width} y1={H - PAD_BOTTOM} y2={H - PAD_BOTTOM} stroke="var(--color-border)" strokeWidth={1} />
        {buckets.map((b, i) => {
          const v = values[i]!;
          const h = max > 0 ? Math.max(v > 0 ? 3 : 0, (v / max) * ih) : 0;
          const x = i * slot + (slot - barW) / 2;
          const y = H - PAD_BOTTOM - h;
          const r = Math.min(4, h / 2);
          return (
            <g key={b.start.toISOString()} onClick={() => setSelected(i)} className="cursor-pointer">
              {/* Hit area is the whole column, not just the bar. */}
              <rect x={i * slot} y={0} width={slot} height={H} fill="transparent" />
              {h > 0 && (
                <path
                  d={`M${x},${y + h} V${y + r} Q${x},${y} ${x + r},${y} H${x + barW - r} Q${x + barW},${y} ${x + barW},${y + r} V${y + h} Z`}
                  fill={i === sel ? "var(--color-accent)" : "color-mix(in srgb, var(--color-accent) 45%, transparent)"}
                />
              )}
              {(i === 0 || i === buckets.length - 1 || i === Math.floor(buckets.length / 2)) && (
                <text
                  x={i === 0 ? x : i === buckets.length - 1 ? x + barW : i * slot + slot / 2}
                  y={H - 6}
                  textAnchor={i === 0 ? "start" : i === buckets.length - 1 ? "end" : "middle"}
                  fontSize={11} fill="var(--color-muted)">
                  {fmtDay(b.start)}
                </text>
              )}
            </g>
          );
        })}
      </svg>
    </div>
  );
}
