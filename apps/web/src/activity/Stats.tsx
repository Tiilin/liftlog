export type Stat = [label: string, value: string];

/** A row of numbers with their names above, without boxes: the same on a card and, larger, on the page it opens. */
export function Stats({ stats, large = false, className = "" }: { stats: Stat[]; large?: boolean; className?: string }) {
  return (
    <dl className={`flex flex-wrap gap-y-3 ${large ? "gap-x-7" : "gap-x-6"} ${className}`}>
      {stats.map(([label, value]) => (
        <div key={label}>
          <dt className={`text-muted ${large ? "text-sm" : "text-xs"}`}>{label}</dt>
          <dd className={`font-semibold tabular-nums ${large ? "text-[1.375rem] leading-snug" : "text-lg leading-snug"}`}>{value}</dd>
        </div>
      ))}
    </dl>
  );
}
