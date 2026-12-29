import type { FeedItem, Friend } from "@liftlog/shared";
import { dayLabel } from "../activity/post";
import { BadgeMedal } from "../badge-art";
import { achievementLook } from "../data/achievements";
import { formatKg } from "../data/body-weight";
import { TrophyIcon } from "../icons";
import { navigate } from "../router";
import { FriendPost } from "./FriendPost";

/** What friends have been up to, newest first: workouts, new achievements and records. */
export function FriendsFeed({ userId, friends, items }: { userId: string; friends: Friend[]; items: FeedItem[] }) {
  const byId = new Map(friends.map((f) => [f.userId, f]));
  const shown = items.filter((i) => byId.has(i.userId));
  if (!shown.length) return <p className="rounded-2xl bg-surface p-6 text-center text-muted">When your friends train, you'll see it here.</p>;
  return (
    <section aria-label="Latest" className="flex flex-col gap-3">
      <h2 className="text-lg font-bold">Latest</h2>
      {shown.map((i) => {
        const f = byId.get(i.userId)!;
        return i.kind === "workout" ? <FriendPost key={i.id} f={f} workout={i} userId={userId} /> : <NewsItem key={i.id} f={f} item={i} />;
      })}
    </section>
  );
}

function NewsItem({ f, item }: { f: Friend; item: Extract<FeedItem, { kind: "achievement" | "record" }> }) {
  const look = item.kind === "achievement" ? achievementLook(item.achievementId) : null;
  return (
    <button onClick={() => navigate(`/friends/${f.userId}`)} className="flex items-center gap-3 rounded-2xl bg-surface p-4 text-left active:bg-surface-2">
      {look ? (
        <BadgeMedal art={look.icon} tier={look.tier} mark={look.mark} className="h-11 w-11 shrink-0" />
      ) : (
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-amber-400 text-black"><TrophyIcon size={22} /></span>
      )}
      <span className="min-w-0">
        <span className="block">
          <strong className="font-semibold">{f.name}</strong> {item.kind === "achievement" ? "earned a badge" : "set a new record"}
        </span>
        <span className="block truncate text-sm text-muted">{dayLabel(item.day)} · {item.kind === "achievement" ? item.title : `${item.name} · ${formatKg(item.weightKg)} × ${item.reps}`}</span>
      </span>
    </button>
  );
}
