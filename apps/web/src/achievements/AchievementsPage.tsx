import { GROUP_LABEL, formatProgress, type AchievementGroup, type AchievementState } from "../data/achievements";
import { PageHeader } from "../profile/PageHeader";
import { Badge } from "./Badge";
import { useAchievements } from "./useAchievements";

export function AchievementsPage({ userId }: { userId: string }) {
  const all = useAchievements(userId);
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
            {all.filter((a) => a.group === g).map((a) => <Row key={a.id} a={a} />)}
          </ul>
        </section>
      ))}
    </main>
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
