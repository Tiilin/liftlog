import { formatDistance } from "../data/activities";
import { noun, type Trend } from "./post";

/** This activity's distance next to the ones before it, this one in the strong colour. */
export function TrendBars({ trend: { activity, distances }, large = false, className = "" }: { trend: Trend; large?: boolean; className?: string }) {
  const now = distances.at(-1)!;
  const top = Math.max(...distances);
  const longest = distances.filter((d) => d >= now).length === 1;
  return (
    <div className={className}>
      <p className="flex items-baseline justify-between gap-3 text-sm">
        <span className="text-muted">Your last {distances.length} {noun(activity)}s</span>
        {longest && <span className="font-semibold text-good">Longest of them</span>}
      </p>
      <div aria-hidden="true" className={`mt-2 flex items-end gap-1.5 ${large ? "h-28" : "h-14"}`}>
        {distances.map((d, i) => (
          <div key={i} className="flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-1">
            {large && <span className="text-xs tabular-nums text-muted">{formatDistance(activity, d).replace(/ .*/, "")}</span>}
            <span className={`w-full rounded-md ${i === distances.length - 1 ? "bg-accent" : "bg-accent/35"}`} style={{ height: `${Math.max(8, (d / top) * (large ? 80 : 100))}%` }} />
          </div>
        ))}
      </div>
    </div>
  );
}
