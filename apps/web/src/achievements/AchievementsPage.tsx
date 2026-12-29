import { GROUP_LABEL, SERIES, formatProgress, type AchievementGroup, type AchievementState, type SeriesId } from "../data/achievements";
import { ChevronRight } from "../icons";
import { PageHeader } from "../profile/PageHeader";
import { navigate } from "../router";
import { Badge } from "./Badge";
import { useAchievements } from "./useAchievements";

/** `/achievements` has a card per group with a few of its badges; `/achievements/<group>` lists them all. */
export function AchievementsPage({ userId, group }: { userId: string; group?: string }) {
  const all = useAchievements(userId);
  if (!all) return null;
  if (group && group in GROUP_LABEL) return <GroupPage group={group as AchievementGroup} all={all.filter((a) => a.group === group)} />;
  const groups = Object.keys(GROUP_LABEL) as AchievementGroup[];
  return (
    <main className="mx-auto flex max-w-md flex-col gap-3 px-4 pb-28 pt-4">
      <PageHeader title="Achievements" />
      <Summary all={all} />
      {groups.map((g) => <GroupCard key={g} group={g} all={all.filter((a) => a.group === g)} />)}
    </main>
  );
}

const count = (all: readonly AchievementState[]) => all.filter((a) => a.unlockedAt).length;
const nextSteps = (all: readonly AchievementState[]) => all.filter((a, i) => !a.unlockedAt && !all.slice(0, i).some((b) => a.series && b.series === a.series && !b.unlockedAt));
const share = (a: AchievementState) => (a.target ? a.value / a.target : 0);

function Bar({ share, className = "h-1.5" }: { share: number; className?: string }) {
  return (
    <span className={`block flex-1 rounded-full bg-surface-2 ${className}`}>
      <span className={`block rounded-full bg-accent ${className}`} style={{ width: `${share * 100}%` }} />
    </span>
  );
}

function Summary({ all }: { all: AchievementState[] }) {
  return (
    <section aria-label="Progress" className="rounded-2xl bg-surface p-4">
      <p className="text-sm text-muted">Unlocked</p>
      <p className="mb-3 text-2xl font-bold tabular-nums">
        {count(all)} <span className="text-base font-medium text-muted">of {all.length}</span>
      </p>
      <Bar share={count(all) / all.length} className="h-2" />
    </section>
  );
}

const SHOWN = 4;

/** The latest ones you have, then what is closest. */
function GroupCard({ group, all }: { group: AchievementGroup; all: AchievementState[] }) {
  const got = all.filter((a) => a.unlockedAt).sort((a, b) => b.unlockedAt!.localeCompare(a.unlockedAt!));
  const next = nextSteps(all).sort((a, b) => share(b) - share(a));
  const shown = [...got.slice(0, next.length ? SHOWN - 1 : SHOWN), ...next].slice(0, SHOWN);
  return (
    <button onClick={() => navigate(`/achievements/${group}`)} aria-label={`${GROUP_LABEL[group]}, ${count(all)} of ${all.length} unlocked`} className="w-full rounded-2xl bg-surface p-4 text-left active:bg-surface-2">
      <span className="flex items-center gap-1">
        <span className="flex-1 text-lg font-bold">{GROUP_LABEL[group]}</span>
        <span className="text-sm tabular-nums text-muted">{count(all)} of {all.length}</span>
        <span className="-mr-1 text-muted"><ChevronRight /></span>
      </span>
      <span className="mt-3 grid grid-cols-4 gap-2">
        {shown.map((a) => (
          <span key={a.id} className="flex flex-col items-center gap-1.5">
            <Badge a={a} />
            <span className={`line-clamp-2 text-center text-xs leading-tight ${a.unlockedAt ? "" : "text-muted"}`}>{a.title}</span>
          </span>
        ))}
      </span>
    </button>
  );
}

function GroupPage({ group, all }: { group: AchievementGroup; all: AchievementState[] }) {
  const single = all.filter((a) => !a.series);
  return (
    <main className="mx-auto flex max-w-md flex-col gap-5 px-4 pb-28 pt-4">
      <PageHeader title={GROUP_LABEL[group]} parent="/achievements" />
      <Summary all={all} />
      {(Object.keys(SERIES) as SeriesId[]).map((id) => {
        const steps = all.filter((a) => a.series === id);
        return steps.length > 0 && <List key={id} title={SERIES[id].title} about={SERIES[id].about} items={steps} />;
      })}
      {single.length > 0 && <List title={single.length === all.length ? undefined : "More"} items={single} />}
    </main>
  );
}

function List({ title, about, items }: { title?: string; about?: string; items: AchievementState[] }) {
  const next = nextSteps(items);
  return (
    <section aria-label={title}>
      {title && (
        <div className="mb-2 px-1">
          <div className="flex items-baseline justify-between gap-3">
            <h2 className="text-lg font-bold">{title}</h2>
            <span className="shrink-0 text-sm tabular-nums text-muted">{count(items)} of {items.length}</span>
          </div>
          {about && <p className="text-sm text-muted">{about}</p>}
        </div>
      )}
      <ul className="divide-y divide-border rounded-2xl bg-surface px-3">
        {items.map((a) => <Row key={a.id} a={a} progress={next.includes(a)} />)}
      </ul>
    </section>
  );
}

/** `progress`: only on the next step of a series, so the same number isn't repeated on every row. */
function Row({ a, progress }: { a: AchievementState; progress: boolean }) {
  const on = a.unlockedAt !== null;
  return (
    <li aria-label={`${a.title}${on ? ", unlocked" : ", locked"}`} className="flex items-center gap-4 py-3">
      <Badge a={a} />
      <div className="min-w-0 flex-1">
        <p className={`font-semibold ${on ? "" : "text-muted"}`}>{a.title}</p>
        <p className="text-sm text-muted">{a.description}</p>
        {on ? (
          <p className="mt-1 text-xs font-medium text-good">
            Unlocked {new Date(a.unlockedAt!).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" })}
          </p>
        ) : (
          progress && a.target && (
            <div className="mt-2 flex items-center gap-2">
              <Bar share={share(a)} />
              <span className="shrink-0 text-xs tabular-nums text-muted">{formatProgress(a)}</span>
            </div>
          )
        )}
      </div>
    </li>
  );
}
