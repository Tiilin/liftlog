import { useState } from "react";
import { GROUP_LABEL, SERIES, formatProgress, type AchievementGroup, type AchievementState, type SeriesId } from "../data/achievements";
import { Sheet } from "../sheet";
import { PageHeader } from "../profile/PageHeader";
import { BadgeMedal } from "../badge-art";
import { Badge } from "./Badge";
import { useAchievements } from "./useAchievements";

export function AchievementsPage({ userId }: { userId: string }) {
  const all = useAchievements(userId);
  const [open, setOpen] = useState<SeriesId | null>(null);
  if (!all) return null;
  const unlocked = all.filter((a) => a.unlockedAt).length;
  const groups = Object.keys(GROUP_LABEL) as AchievementGroup[];

  return (
    <main className="mx-auto flex max-w-md flex-col gap-5 px-4 pb-28 pt-4">
      <PageHeader title="Achievements" />
      <section aria-label="Progress" className="rounded-2xl bg-surface p-4">
        <p className="text-sm text-muted">Unlocked</p>
        <p className="text-2xl font-bold tabular-nums">
          {unlocked} <span className="text-base font-medium text-muted">of {all.length}</span>
        </p>
        <div className="mt-3 h-2 rounded-full bg-surface-2">
          <div className="h-2 rounded-full bg-accent" style={{ width: `${(unlocked / all.length) * 100}%` }} />
        </div>
      </section>

      {groups.map((g) => (
        <section key={g} aria-label={GROUP_LABEL[g]} className="flex flex-col gap-2">
          <h2 className="text-lg font-bold">{GROUP_LABEL[g]}</h2>
          <ul className="flex flex-col gap-2">
            {(Object.keys(SERIES) as SeriesId[]).map((id) => {
              const steps = all.filter((a) => a.series === id && a.group === g);
              return steps.length > 0 && <SeriesRow key={id} id={id} steps={steps} onOpen={() => setOpen(id)} />;
            })}
            {all.filter((a) => a.group === g && !a.series).map((a) => <Row key={a.id} a={a} />)}
          </ul>
        </section>
      ))}
      {open && (
        <Sheet label={SERIES[open].title} title={SERIES[open].title} onClose={() => setOpen(null)}>
          <ul className="flex flex-col gap-1 pb-2">
            {all.filter((a) => a.series === open).map((a) => <Row key={a.id} a={a} />)}
          </ul>
        </Sheet>
      )}
    </main>
  );
}

/** The steps of a series side by side, with progress to the next one. A tap shows each step. */
function SeriesRow({ id, steps, onOpen }: { id: SeriesId; steps: AchievementState[]; onOpen: () => void }) {
  const next = steps.find((a) => !a.unlockedAt);
  const got = steps.filter((a) => a.unlockedAt).length;
  return (
    <li>
      <button onClick={onOpen} aria-label={`${SERIES[id].title}, ${got} of ${steps.length} unlocked`} className="w-full rounded-2xl bg-surface p-4 text-left active:bg-surface-2">
        <span className="flex items-baseline justify-between gap-3">
          <span className="font-semibold">{SERIES[id].title}</span>
          <span className="shrink-0 text-sm tabular-nums text-muted">{got} of {steps.length}</span>
        </span>
        <span className="block text-sm text-muted">{SERIES[id].about}</span>
        <span className="mt-3 grid gap-1" style={{ gridTemplateColumns: `repeat(${Math.max(5, steps.length)}, minmax(0, 1fr))` }}>
          {steps.map((a) => (
            <span key={a.id} className="flex flex-col items-center gap-1">
              <BadgeMedal art={a.icon} tier={a.tier} locked={!a.unlockedAt} className={`w-full max-w-12 ${a.unlockedAt ? "drop-shadow-md" : ""}`} />
              <span className={`whitespace-nowrap text-xs tabular-nums ${a.unlockedAt ? "font-semibold" : "text-muted"}`}>{a.mark}</span>
            </span>
          ))}
        </span>
        {next ? (
          <span className="mt-3 flex items-center gap-2">
            <span className="h-1.5 flex-1 rounded-full bg-surface-2">
              <span className="block h-1.5 rounded-full bg-accent" style={{ width: `${(next.value / next.target!) * 100}%` }} />
            </span>
            <span className="shrink-0 text-xs tabular-nums text-muted">{formatProgress(next)}</span>
          </span>
        ) : (
          <span className="mt-3 block text-xs font-medium text-good">All unlocked</span>
        )}
      </button>
    </li>
  );
}

function Row({ a }: { a: AchievementState }) {
  const on = a.unlockedAt !== null;
  return (
    <li aria-label={`${a.title}${on ? ", unlocked" : ", locked"}`} className="flex items-center gap-4 rounded-2xl bg-surface p-3">
      <Badge a={a} />
      <div className="min-w-0 flex-1">
        <p className={`font-semibold ${on ? "" : "text-muted"}`}>{a.title}</p>
        <p className="text-sm text-muted">{a.description}</p>
        {on ? (
          <p className="mt-1 text-xs font-medium text-good">
            Unlocked {new Date(a.unlockedAt!).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" })}
          </p>
        ) : (
          a.target && (
            <div className="mt-2 flex items-center gap-2">
              <div className="h-1.5 flex-1 rounded-full bg-surface-2">
                <div className="h-1.5 rounded-full bg-accent" style={{ width: `${(a.value / a.target) * 100}%` }} />
              </div>
              <span className="shrink-0 text-xs tabular-nums text-muted">{formatProgress(a)}</span>
            </div>
          )
        )}
      </div>
    </li>
  );
}
