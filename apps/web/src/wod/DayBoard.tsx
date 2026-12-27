import { dayStreak, dayWodResponseSchema, formatWodResult, type DayWodResult } from "@liftlog/shared";
import { useLiveQuery } from "dexie-react-hooks";
import { useEffect, useState } from "react";
import { Avatar } from "../Avatar";
import { BadgeArt } from "../badge-art";
import { api } from "../data/api";
import { useOwnAvatarHash } from "../data/avatar";
import { db } from "../data/db";
import { compareWods, wodAttempts } from "../data/wods";
import { versionLine } from "../data/wod-levels";

/** Everyone gets the same WOD each day, so friends can compare. Only those who have done it are shown. */
export function DayBoard({ userId, day }: { userId: string; day: string }) {
  const [answer, setAnswer] = useState<{ day: string; friends: DayWodResult[] } | null>(null);
  const hash = useOwnAvatarHash(userId);
  const attempts = useLiveQuery(() => wodAttempts(db, userId), [userId]);
  useEffect(() => {
    let left = false;
    api.get(`/api/wods/days/${day}`, dayWodResponseSchema).then((r) => !left && setAnswer({ day, friends: r.friends })).catch(() => undefined); // offline: only your own
    return () => { left = true; };
  }, [day]);
  if (!attempts) return null;
  const mine = attempts.find((a) => a.wod.day === day);
  const me = mine && { userId, name: "You", avatarHash: hash, wod: { ...mine.wod, result: mine.result }, streak: dayStreak(attempts.map((a) => a.wod.day), day) };
  const rows = [...(me ? [me] : []), ...(answer?.day === day ? answer.friends : [])].sort((a, b) => compareWods(a.wod, b.wod));
  return (
    <section aria-label="You and your friends today" className="rounded-2xl bg-surface p-4">
      <h2 className="font-semibold">You and your friends today</h2>
      {rows.length === 0 && <p className="mt-1 text-sm text-muted">Everyone gets the same WOD. Be the first of your friends to do it.</p>}
      <ul className="mt-1 divide-y divide-border">
        {rows.map((r) => (
          <li key={r.userId} className="flex items-center gap-3 py-2.5 last:pb-0">
            <Avatar name={r.name} userId={r.userId} hash={r.avatarHash} />
            <span className="min-w-0 flex-1">
              <span className="flex items-center gap-1.5">
                <span className="truncate font-semibold">{r.name}</span>
                {r.streak > 1 && <span aria-label={`${r.streak} WODs in a row`} className="flex shrink-0 items-center gap-0.5 text-sm tabular-nums text-muted"><BadgeArt art="flame" className="h-3.5 w-3.5" />{r.streak}</span>}
              </span>
              <span className="block truncate text-sm text-muted">{versionLine(r.wod) ?? "As written"}</span>
            </span>
            <span className="shrink-0 font-bold tabular-nums">{formatWodResult(r.wod, r.wod.result)}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}
