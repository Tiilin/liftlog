import { summaryAsOf, type Friend } from "@liftlog/shared";
import { useLiveQuery } from "dexie-react-hooks";
import { Avatar } from "../Avatar";
import { BadgeArt } from "../badge-art";
import { useOwnAvatarHash } from "../data/avatar";
import { db } from "../data/db";
import { weekStreak, weeklyBuckets, workoutFacts } from "../data/profile-stats";
import { useWeeklyGoal } from "../data/settings";
import { navigate } from "../router";
import { currentWeekKey } from "./format";

/** You and your friends side by side, each on the way to their own weekly goal. In name order: it's not a ranking. */
export function WeekTogether({ userId, friends, onAdd }: { userId: string; friends: Friend[]; onAdd: () => void }) {
  const facts = useLiveQuery(() => workoutFacts(db, userId), [userId]) ?? [];
  const goal = useWeeklyGoal();
  const hash = useOwnAvatarHash(userId);
  const now = new Date();
  const week = currentWeekKey(now);
  return (
    <div>
      <h2 className="mb-2 text-lg font-bold">This week</h2>
      <ul data-no-swipe className="flex gap-1 overflow-x-auto rounded-2xl bg-surface px-2 py-4">
        <Person label="You" name="You" userId={userId} hash={hash} done={weeklyBuckets(facts, now, 1)[0]?.workouts ?? 0} goal={goal} streak={weekStreak(facts, now, goal)} onClick={() => navigate("/week")} />
        {[...friends]
          .sort((a, b) => a.name.localeCompare(b.name))
          .map((f) => {
            const s = f.summary && summaryAsOf(f.summary, week);
            return (
              <Person key={f.userId} label={f.name} name={f.name} userId={f.userId} hash={f.avatarHash} done={s?.thisWeek} goal={f.summary?.weeklyGoal} streak={s?.streak ?? 0} onClick={() => navigate(`/friends/${f.userId}`)} />
            );
          })}
        <li className="shrink-0">
          <button onClick={onAdd} className="flex w-20 flex-col items-center gap-1.5 text-sm font-medium text-accent">
            <span aria-hidden="true" className="flex h-16 w-16 items-center justify-center">
              <span className="flex h-13 w-13 items-center justify-center rounded-full border-2 border-dashed border-border text-2xl font-normal">+</span>
            </span>
            Add friend
          </button>
        </li>
      </ul>
    </div>
  );
}

const R = 30;
const LENGTH = 2 * Math.PI * R;

function Person({ label, name, userId, hash, done, goal, streak, onClick }: { label: string; name: string; userId: string; hash?: string | null; done?: number; goal?: number; streak: number; onClick: () => void }) {
  const sharing = done !== undefined && goal !== undefined;
  const part = sharing ? Math.min(1, done / goal) : 0;
  return (
    <li className="shrink-0">
      <button onClick={onClick} aria-label={sharing ? `${label}: ${done} of ${goal} workouts this week, ${streak} week streak` : label} className="flex w-20 flex-col items-center gap-1.5">
        <span className="relative flex h-16 w-16 items-center justify-center">
          <svg viewBox="0 0 64 64" aria-hidden="true" className="absolute inset-0 -rotate-90">
            <circle cx="32" cy="32" r={R} fill="none" strokeWidth="3.5" className="stroke-surface-2" />
            {part > 0 && <circle cx="32" cy="32" r={R} fill="none" strokeWidth="3.5" strokeLinecap="round" strokeDasharray={`${part * LENGTH} ${LENGTH}`} className={part === 1 ? "stroke-good" : "stroke-accent"} />}
          </svg>
          <Avatar name={name} userId={userId} hash={hash} size="ring" />
        </span>
        <span className="max-w-full truncate text-sm font-medium">{label}</span>
        <span className="-mt-1 flex items-center gap-1.5 text-xs tabular-nums text-muted">
          {sharing ? `${done}/${goal}` : "Not sharing"}
          {streak > 0 && (
            <span className="flex items-center gap-0.5">
              <BadgeArt art="flame" className="h-3.5 w-3.5" />
              {streak}
            </span>
          )}
        </span>
      </button>
    </li>
  );
}
