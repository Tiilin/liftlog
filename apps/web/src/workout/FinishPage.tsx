import { useLiveQuery } from "dexie-react-hooks";
import type { ReactNode } from "react";
import { achievementLook } from "../data/achievements";
import { markAchievementsSeen } from "../data/achievements-seen";
import { db } from "../data/db";
import { comparisonLine, finishHeadline, finishSubtitle, formatDuration, weekRing } from "../data/finish-page";
import { dismissFinishSummary, getFinishSummary, type FinishSummary } from "../data/rewards";
import { formatKg, workoutVolumeTier } from "../data/workout-badges";
import { BadgeArt, BadgeMedal } from "../badge-art";
import { CircleCheckIcon, TrophyIcon } from "../icons";
import { MuscleMap } from "../MuscleMap";
import { VariantBadge } from "../routines/VariantBadge";
import { Button } from "../ui";
import { PartIcon } from "../session/parts";
import { DayBoard } from "../wod/DayBoard";
import { PartnerSession } from "./PartnerSession";

/** Full-screen "workout complete" page, shown once right after Finish (Rewards on) until Done. */
export function FinishPage({ userId }: { userId: string }) {
  const summary = useLiveQuery(() => getFinishSummary(db), []);
  if (!summary || summary.ready === false) return null;
  return <FinishPageView summary={summary} onDone={() => void done(summary)} partner={<>
    {summary.wod?.day && <div className="mt-3"><DayBoard userId={userId} day={summary.wod.day} /></div>}
    <PartnerSession workoutId={summary.workoutId} userId={userId} className="mt-3" onLeave={() => done(summary)} />
  </>} />;
}

async function done(summary: FinishSummary) {
  // The page showed these, so the achievement popup must not show them again.
  await markAchievementsSeen((summary.achievements ?? []).map((a) => a.id)).catch(() => {});
  await dismissFinishSummary(db);
}

export function FinishPageView({ summary, onDone, partner }: { summary: FinishSummary; onDone: () => void; partner?: ReactNode }) {
  const volume = summary.volumeKg ?? 0;
  const tier = workoutVolumeTier(volume);
  const compare = summary.wod?.compare ?? comparisonLine(summary);
  const ring = weekRing(summary);
  const subtitle = finishSubtitle(summary);
  const achievements = summary.achievements ?? [];
  const stats: [string, string][] = [];
  if (summary.session) stats.push(["Duration", formatDuration(summary.durationMin ?? 0)]);
  else if (summary.wod) stats.push(...summary.wod.stats);
  else if (summary.activity) {
    const a = summary.activity;
    if (a.distance) stats.push(["Distance", a.distance]);
    stats.push(["Time", a.time]);
    if (a.rate) stats.push([a.rateLabel, a.rate]);
  } else if (summary.durationMin != null) stats.push(["Duration", formatDuration(summary.durationMin)]);
  if (volume > 0) stats.push(["Total lifted", formatKg(volume)]);
  if (summary.sets != null && !summary.activity && !summary.wod) stats.push(["Sets", String(summary.sets)]);

  return (
    <div role="dialog" aria-modal="true" aria-label="Workout complete" className="fixed inset-0 z-50 overflow-y-auto bg-bg">
      <div className="celebrate-card mx-auto flex min-h-full max-w-md flex-col px-5 pb-[calc(env(safe-area-inset-bottom)+1.5rem)] pt-[calc(env(safe-area-inset-top)+2rem)]">
        <div className="relative isolate flex flex-col items-center text-center">
          <div aria-hidden="true" className="celebrate-rays pointer-events-none absolute left-1/2 top-[4.5rem] -z-10 h-80 w-80" />
          <div aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10">
            {Array.from({ length: 14 }, (_, i) => (
              <span key={i} className="celebrate-spark finish-spark" style={{ ["--i" as string]: i }} />
            ))}
          </div>
          <div className="celebrate-badge flex h-36 w-36 items-center justify-center">
            {tier ? <BadgeArt art={tier.icon} className="h-36 w-36 drop-shadow-lg" /> : <span className="text-accent"><CircleCheckIcon size={112} strokeWidth={1.25} /></span>}
          </div>
          <h2 className="mt-5 text-3xl font-bold">{finishHeadline(summary)}</h2>
          {(subtitle || summary.variant) && (
            <p className="mt-1 flex items-center gap-2 text-muted">
              {subtitle && <span>{subtitle}</span>}
              {summary.variant && <VariantBadge variant={summary.variant} />}
            </p>
          )}
        </div>

        {stats.length > 0 && (
          <dl className="mt-6 grid gap-2 rounded-2xl bg-surface p-4 text-center" style={{ gridTemplateColumns: `repeat(${stats.length}, minmax(0, 1fr))` }}>
            {stats.map(([label, value]) => (
              <div key={label}>
                <dt className="text-xs text-muted">{label}</dt>
                <dd className={`${summary.wod && stats.length > 2 ? "text-base" : "text-lg"} font-semibold tabular-nums`}>{value}</dd>
              </div>
            ))}
          </dl>
        )}

        {(tier || compare || ring) && (
          <div className="mt-3 flex items-center gap-4 rounded-2xl bg-surface p-4">
            {ring && <GoalRing before={ring.before} after={ring.after} />}
            <div className="flex min-w-0 flex-col gap-1 text-sm">
              {tier && <p>That's about <span className="font-semibold">{tier.object}</span></p>}
              {compare && (
                <p aria-label="Compared with last time" className="font-semibold text-good">
                  <span aria-hidden="true">↑ </span>{compare}
                </p>
              )}
              {ring && <p aria-label="Weekly goal" className="text-muted">{ring.label}</p>}
            </div>
          </div>
        )}

        {summary.session && summary.session.parts.length > 0 && (
          <section aria-label="What you did" className="mt-3 rounded-2xl bg-surface px-4 py-2">
            <ul className="divide-y divide-border">
              {summary.session.parts.map((p, i) => (
                <li key={i} className="flex items-center gap-3 py-2.5">
                  <PartIcon kind={p.kind} />
                  <span className="min-w-0 flex-1 font-semibold">{p.name}</span>
                  <span className="shrink-0 tabular-nums text-muted">{p.result}</span>
                </li>
              ))}
            </ul>
          </section>
        )}

        {partner}

        {(summary.prs.length > 0 || summary.beat.length > 0) && (
          <section aria-label="Records and progress" className="mt-3 rounded-2xl bg-surface p-4">
            <ul className="flex flex-col gap-1.5 text-sm">
              {summary.prs.map((r, i) => (
                <li key={`pr${i}`} className="flex gap-2">
                  <span className="mt-0.5 shrink-0 text-amber-500"><TrophyIcon /></span>
                  <span><span className="font-semibold">{r.exercise}</span> <span className="text-muted">· PR {r.label}</span></span>
                </li>
              ))}
              {summary.beat.map((r, i) => (
                <li key={`b${i}`} className="flex gap-2">
                  <span aria-hidden="true" className="text-good">↑</span>
                  <span><span className="font-semibold">{r.exercise}</span> <span className="text-muted">· {r.label}</span></span>
                </li>
              ))}
            </ul>
          </section>
        )}

        {!!summary.next?.length && (
          <section aria-label="Next time" className="mt-3 rounded-2xl bg-surface p-4">
            <h3 className="text-sm font-semibold uppercase tracking-wider text-accent">{summary.variant ? `Next ${summary.variant} day` : "Next time"}</h3>
            <ul className="mt-2 flex flex-col gap-2.5">
              {summary.next.map((n, i) => (
                <li key={i} className="flex items-center gap-3">
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm text-muted">{n.exercise}</span>
                    <span className="block font-semibold tabular-nums">{n.goal}</span>
                  </span>
                  {n.change && <span className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-semibold tabular-nums ${n.up ? "bg-good/20 text-good" : "bg-surface-2 text-fg"}`}>{n.change}</span>}
                </li>
              ))}
            </ul>
          </section>
        )}

        {summary.muscles && <MuscleMap muscles={summary.muscles} heading="h3" className="mt-3" />}

        {achievements.length > 0 && (
          <section aria-label="Achievements unlocked" className="mt-3 rounded-2xl bg-surface p-4">
            <h3 className="text-sm font-semibold uppercase tracking-wider text-accent">{achievements.length === 1 ? "Achievement unlocked" : `${achievements.length} achievements unlocked`}</h3>
            <ul className="mt-2 flex flex-col gap-3">
              {achievements.map((a) => {
                const look = achievementLook(a.id);
                return (
                  <li key={a.id} className="flex items-center gap-3">
                    <BadgeMedal art={look.icon} tier={look.tier} mark={look.mark} className="h-12 w-12 shrink-0 drop-shadow-md" />
                    <span className="min-w-0">
                      <span className="block font-semibold">{a.title}</span>
                      <span className="block text-sm text-muted">{a.description}</span>
                    </span>
                  </li>
                );
              })}
            </ul>
          </section>
        )}

        <div className="mt-auto pt-6">
          <Button className="w-full" onClick={onDone}>Done</Button>
        </div>
      </div>
    </div>
  );
}

/** Weekly goal ring that fills from where it was before this workout to where it is now. */
function GoalRing({ before, after }: { before: number; after: number }) {
  const r = 22;
  const c = 2 * Math.PI * r;
  return (
    <svg width="56" height="56" viewBox="0 0 56 56" aria-hidden="true" className="shrink-0 -rotate-90">
      <circle cx="28" cy="28" r={r} fill="none" strokeWidth="6" className="stroke-surface-2" />
      <circle
        cx="28"
        cy="28"
        r={r}
        fill="none"
        strokeWidth="6"
        strokeLinecap="round"
        strokeDasharray={c}
        className="finish-ring stroke-good"
        style={{ ["--ring-from" as string]: c * (1 - before), ["--ring-to" as string]: c * (1 - after), strokeDashoffset: c * (1 - after) }}
      />
    </svg>
  );
}
