import { recentlyUnlocked, type AchievementState } from "../data/achievements";
import { navigate } from "../router";
import { Badge } from "./Badge";

/** Profile teaser: latest unlocked badges, topped up with what's closest to unlocking. */
export function AchievementsStrip({ all }: { all: AchievementState[] }) {
  const unlocked = recentlyUnlocked(all);
  // Only the next step of each series.
  const next = all
    .filter((a, i) => !a.unlockedAt && a.target && !all.slice(0, i).some((b) => a.series && b.series === a.series && !b.unlockedAt))
    .sort((a, b) => b.value / b.target! - a.value / a.target!);
  const shown = [...unlocked.slice(0, 4), ...next].slice(0, 4);
  return (
    <section aria-label="Achievements">
      <div className="mb-3 flex items-baseline justify-between">
        <h2 className="text-xl font-bold">Achievements</h2>
        <button onClick={() => navigate("/achievements")} className="text-sm font-semibold text-accent">
          {unlocked.length} of {all.length} · See all
        </button>
      </div>
      <button onClick={() => navigate("/achievements")} className="grid w-full grid-cols-4 gap-2 rounded-2xl bg-surface p-4 active:bg-surface-2">
        {shown.map((a) => (
          <span key={a.id} className="flex flex-col items-center gap-1.5">
            <Badge a={a} size="sm" />
            <span className={`line-clamp-2 text-center text-xs leading-tight ${a.unlockedAt ? "" : "text-muted"}`}>{a.title}</span>
          </span>
        ))}
      </button>
      {!unlocked.length && <p className="mt-2 text-sm text-muted">Finish your first workout to unlock your first badge.</p>}
    </section>
  );
}
