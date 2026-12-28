import type { ReactNode } from "react";
import type { Workout } from "@liftlog/shared";
import { VariantBadge } from "../routines/VariantBadge";
import type { Post } from "./post";
import { KindMark } from "./PostCard";
import { PlaceLine } from "./PlaceLine";
import { Stats, type Stat } from "./Stats";

/** The top of a workout's or activity's page: the card it was opened from, larger. */
export function PostHeader({ kind, avatar, name, when, title, variant, line, place, stats }: { kind: Post["kind"]; avatar?: ReactNode; name?: string; when: string; title: string; variant?: Workout["variant"]; line?: string; place?: Post["place"]; stats: Stat[] }) {
  return (
    <header className="mt-3">
      <div className="flex items-center gap-3">
        {avatar ?? <KindMark kind={kind} />}
        <div className="min-w-0">
          {name && <p className="truncate font-semibold">{name}</p>}
          <p className="text-sm text-muted">{when}</p>
        </div>
      </div>
      <h1 className="mt-4 flex items-center gap-2 text-3xl font-bold leading-tight">
        {title}
        {variant && <VariantBadge variant={variant} />}
      </h1>
      {line && <p className="mt-1 text-muted">{line}</p>}
      {place && <PlaceLine place={place} className="mt-1.5" />}
      <Stats stats={stats} large className="mt-4" />
    </header>
  );
}
