import type { ReactNode } from "react";
import { FlameIcon, LayersIcon, TrophyIcon, DumbbellIcon } from "../icons";
import { BodyFigures } from "../MuscleMap";
import { navigate } from "../router";
import { VariantBadge } from "../routines/VariantBadge";
import { ActivityIcon } from "../workout/ActivityIcon";
import type { Post } from "./post";
import { PlaceLine } from "./PlaceLine";
import { Stats } from "./Stats";
import { TrendBars } from "./TrendBars";

/** What kind of workout it is, as a round mark. */
export function KindMark({ kind }: { kind: Post["kind"] }) {
  return (
    <span aria-hidden="true" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-accent/15 text-accent">
      {kind === "strength" ? <DumbbellIcon /> : kind === "wod" ? <FlameIcon size={22} /> : kind === "session" ? <LayersIcon size={22} /> : <ActivityIcon activity={kind} size={22} />}
    </span>
  );
}

/** Exercises shown before "more". */
const SHORT = 4;

/**
 * A workout or activity as a card: when, what, the numbers, and a picture of it. The whole card opens
 * its page. `person` is the friend it belongs to, `footer` holds buttons of their own.
 */
export function PostCard({ post, person, footer }: { post: Post; person?: { avatar: ReactNode; name: string; onOpen?: () => void }; footer?: ReactNode }) {
  const { exercises, muscles, trend } = post;
  const shown = exercises.length > SHORT + 1 ? exercises.slice(0, SHORT) : exercises;
  return (
    <article aria-label={person ? `${person.name}: ${post.title}` : post.title} className="relative rounded-2xl bg-surface p-4 has-[[data-open]:active]:bg-surface-2">
      <div className="flex items-center gap-3">
        {person ? (
          <button onClick={person.onOpen} disabled={!person.onOpen} className="relative z-10 flex min-w-0 items-center gap-3 text-left">
            {person.avatar}
            <span className="min-w-0">
              <span className="block truncate font-semibold">{person.name}</span>
              <span className="block truncate text-sm text-muted">{post.when}</span>
            </span>
          </button>
        ) : (
          <>
            <KindMark kind={post.kind} />
            <span className="min-w-0 truncate text-sm text-muted">{post.when}</span>
          </>
        )}
      </div>
      <h3 className="mt-3 flex items-center gap-2 text-xl font-bold leading-tight">
        {/* Stretched over the card, so all of it can be tapped. */}
        <button data-open onClick={() => navigate(post.to)} className="min-w-0 text-left after:absolute after:inset-0 after:rounded-2xl">{post.title}</button>
        {post.variant && <VariantBadge variant={post.variant} className="shrink-0" />}
      </h3>
      {post.line && <p className="mt-0.5 text-sm text-muted">{post.line}</p>}
      {post.place && <PlaceLine place={post.place} className="mt-1" />}
      <Stats stats={post.stats} className="mt-2.5" />
      {(shown.length > 0 || muscles) && (
        <div className="mt-3 flex items-center gap-4 border-t border-border pt-3">
          <ul className="flex min-w-0 flex-1 flex-col gap-1.5 text-sm">
            {shown.map((e, i) => (
              <li key={i} className="flex gap-2">
                {e.sets !== undefined && <span className="w-6 shrink-0 text-right font-semibold tabular-nums">{e.sets} ×</span>}
                <span className="truncate text-muted">{e.name}</span>
              </li>
            ))}
            {shown.length < exercises.length && <li className={`text-muted ${exercises[0]!.sets === undefined ? "" : "pl-8"}`}>{exercises.length - shown.length} more</li>}
          </ul>
          {muscles && <BodyFigures muscles={muscles} small className="shrink-0" />}
        </div>
      )}
      {trend && <TrendBars trend={trend} className="mt-3 border-t border-border pt-3" />}
      {post.records > 0 && (
        <p className="mt-3 flex items-center gap-1.5 text-sm font-semibold">
          <span className="text-amber-500"><TrophyIcon strokeWidth={2.5} /></span>
          {post.records} new {post.records === 1 ? "record" : "records"}
        </p>
      )}
      {footer && <div className="relative z-10 mt-3 flex w-fit max-w-full items-center gap-3">{footer}</div>}
    </article>
  );
}
