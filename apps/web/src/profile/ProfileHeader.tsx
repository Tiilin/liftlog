import type { ReactNode } from "react";

/** Picture, name and three numbers, on one's own profile and a friend's. */
export function ProfileHeader({ avatar, name, line, stats, action }: { avatar: ReactNode; name: string; line?: string; stats: [label: string, value: string | number][]; action?: ReactNode }) {
  return (
    <section aria-label="Overview" className="flex flex-col gap-4">
      <div className="flex items-center gap-4">
        {avatar}
        <div className="min-w-0 flex-1">
          <h1 className="truncate text-3xl font-bold leading-tight">{name}</h1>
          {line && <p className="truncate text-sm text-muted">{line}</p>}
        </div>
        {action}
      </div>
      <dl className="grid grid-cols-3">
        {stats.map(([label, value]) => (
          <div key={label}>
            <dt className="text-xs text-muted">{label}</dt>
            <dd className="text-xl font-semibold tabular-nums">{value}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
