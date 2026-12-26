import { summaryAsOf, type Friend } from "@liftlog/shared";
import { useLiveQuery } from "dexie-react-hooks";
import { useState } from "react";
import { Avatar } from "../Avatar";
import { BadgeArt } from "../badge-art";
import { useOwnAvatarHash } from "../data/avatar";
import { db } from "../data/db";
import { weekStreak, weeklyBuckets, workoutFacts } from "../data/profile-stats";
import { useWeeklyGoal } from "../data/settings";
import { MegaphoneIcon } from "../icons";
import { navigate } from "../router";
import { cheerToday, CheerSheet } from "./CheerSheet";
import { currentWeekKey } from "./format";
import { useHold } from "./useHold";

/** You and your friends side by side, each on the way to their own weekly goal. In name order: it's not a ranking. Hold a friend to cheer them on. */
export function WeekTogether({ userId, friends, onAdd }: { userId: string; friends: Friend[]; onAdd: () => void }) {
  const facts = useLiveQuery(() => workoutFacts(db, userId), [userId]) ?? [];
  const goal = useWeeklyGoal();
  const hash = useOwnAvatarHash(userId);
  const now = new Date();
  const week = currentWeekKey(now);
  const [cheering, setCheering] = useState<string | null>(null);
  const cheered = friends.find((f) => f.userId === cheering);
  const goalReached = (f: Friend) => !!f.summary && summaryAsOf(f.summary, week).thisWeek >= f.summary.weeklyGoal;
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
              <Person key={f.userId} label={f.name} name={f.name} userId={f.userId} hash={f.avatarHash} done={s?.thisWeek} goal={f.summary?.weeklyGoal} streak={s?.streak ?? 0} onClick={() => navigate(`/friends/${f.userId}`)} onHold={() => setCheering(f.userId)} cheered={cheerToday(f, now) !== null && cheering !== f.userId} />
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
      {/* Until they have found it. */}
      {friends.length > 0 && !friends.some((f) => f.lastCheer) && (
        <p className="mt-2 flex items-center justify-center gap-1.5 text-xs text-muted">
          <MegaphoneIcon size={14} />
          Hold a friend to cheer them on
        </p>
      )}
      {cheered && <CheerSheet userId={userId} friend={cheered} goalReached={goalReached(cheered)} onClose={() => setCheering(null)} />}
    </div>
  );
}

const R = 30;
const LENGTH = 2 * Math.PI * R;

function Person({ label, name, userId, hash, done, goal, streak, onClick, onHold, cheered = false }: { label: string; name: string; userId: string; hash?: string | null; done?: number; goal?: number; streak: number; onClick: () => void; onHold?: () => void; cheered?: boolean }) {
  const sharing = done !== undefined && goal !== undefined;
  const hold = useHold(onHold);
  const part = sharing ? Math.min(1, done / goal) : 0;
  return (
    <li className="shrink-0">
      <button onClick={onClick} {...hold} aria-label={`${label}${sharing ? `: ${done} of ${goal} workouts this week, ${streak} week streak` : ""}${cheered ? ", cheered on today" : ""}`} aria-description={onHold && "Hold to cheer on"} className="hold flex w-20 flex-col items-center gap-1.5">
        <span className="hold-ring relative flex h-16 w-16 items-center justify-center">
          <svg viewBox="0 0 64 64" aria-hidden="true" className="absolute inset-0 -rotate-90">
            <circle cx="32" cy="32" r={R} fill="none" strokeWidth="3.5" className="stroke-surface-2" />
            {part > 0 && <circle cx="32" cy="32" r={R} fill="none" strokeWidth="3.5" strokeLinecap="round" strokeDasharray={`${part * LENGTH} ${LENGTH}`} className={part === 1 ? "stroke-good" : "stroke-accent"} />}
          </svg>
          <Avatar name={name} userId={userId} hash={hash} size="ring" />
          {cheered && (
            <span className="cheer-in absolute -bottom-0.5 -right-0.5 flex h-6 w-6 items-center justify-center rounded-full bg-accent text-white ring-3 ring-surface">
              <MegaphoneIcon size={13} strokeWidth={2.5} />
            </span>
          )}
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
