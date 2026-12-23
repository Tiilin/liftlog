import type { FeedItem, Friend } from "@liftlog/shared";
import { useLiveQuery } from "dexie-react-hooks";
import { useState } from "react";
import { Avatar } from "../Avatar";
import { BadgeMedal } from "../badge-art";
import { achievementLook } from "../data/achievements";
import { formatKg } from "../data/body-weight";
import { db } from "../data/db";
import { HandFistIcon, TrophyIcon } from "../icons";
import { ExerciseThumb } from "../library/ExerciseImage";
import { navigate } from "../router";
import { relativeDay } from "./format";
import { friendsAction } from "./store";

/** What friends have been up to, newest first and grouped by day: workouts, new achievements and records. */
export function FriendsFeed({ userId, friends, items }: { userId: string; friends: Friend[]; items: FeedItem[] }) {
  const byId = new Map(friends.map((f) => [f.userId, f]));
  const shown = items.filter((i) => byId.has(i.userId));
  const days = [...new Set(shown.map((i) => i.day))];
  if (!days.length) return <p className="rounded-2xl bg-surface p-6 text-center text-muted">When your friends train, you'll see it here.</p>;
  return days.map((day) => (
    <section key={day} aria-label={relativeDay(day)} className="flex flex-col gap-2">
      <h2 className="text-lg font-bold first-letter:uppercase">{relativeDay(day)}</h2>
      {shown
        .filter((i) => i.day === day)
        .map((i) => {
          const f = byId.get(i.userId)!;
          return i.kind === "workout" ? <WorkoutItem key={i.id} f={f} item={i} userId={userId} /> : <NewsItem key={i.id} f={f} item={i} />;
        })}
    </section>
  ));
}

/** Exercises shown before "more". */
const SHORT = 3;

function WorkoutItem({ f, item, userId }: { f: Friend; item: Extract<FeedItem, { kind: "workout" }>; userId: string }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const known = useLiveQuery(() => db.exercises.bulkGet(item.exercises.map((e) => e.exerciseId)), [item.id]);
  const sent = f.givenHighFives.some((g) => g.kind === "workout" && g.ref === item.id);
  const n = item.exercises.length;
  const rows = open || n <= SHORT + 1 ? item.exercises : item.exercises.slice(0, SHORT);
  async function five() {
    setBusy(true);
    await friendsAction(userId, `/${f.userId}/high-fives`, "POST", { kind: "workout", ref: item.id });
    setBusy(false);
  }
  return (
    <article aria-label={`${f.name}: ${item.label}`} className="flex flex-col gap-3 rounded-2xl bg-surface p-4">
      <button onClick={() => navigate(`/friends/${f.userId}`)} className="flex items-center gap-3 text-left">
        <Avatar name={f.name} userId={f.userId} hash={f.avatarHash} />
        <span className="min-w-0">
          <span className="block truncate">
            <strong className="font-semibold">{f.name}</strong>
            {item.trainedWith && <span className="text-muted"> with {item.trainedWith}</span>}
          </span>
          <span className="block truncate text-sm text-muted">
            {item.minutes} min · {n} {n === 1 ? "exercise" : "exercises"}
          </span>
        </span>
      </button>
      <h3 className="text-lg font-bold leading-tight">{item.label}</h3>
      <ul className="flex flex-col gap-2">
        {rows.map((e, i) => (
          <li key={i} className="flex items-center gap-2.5 text-sm">
            <ExerciseThumb path={known?.[i]?.imagePaths[0]} name={e.name} className="h-8 w-8" />
            <span className="min-w-0 truncate">{e.name}</span>
          </li>
        ))}
      </ul>
      <div className="flex items-center justify-between gap-3">
        {rows.length < n ? (
          <button onClick={() => setOpen(true)} className="py-1 text-sm font-semibold text-accent">
            {n - rows.length} more
          </button>
        ) : (
          <span />
        )}
        <button
          onClick={() => void five()}
          disabled={sent || busy}
          aria-label={`High-five ${f.name}'s workout${sent ? " – sent" : ""}`}
          className={`flex items-center gap-1.5 rounded-full px-3.5 py-2 text-sm font-semibold ${sent ? "bg-surface-2 text-muted" : "bg-accent/15 text-accent active:bg-accent/30"}`}
        >
          <HandFistIcon size={18} />
          {sent ? "Sent" : "High-five"}
        </button>
      </div>
    </article>
  );
}

function NewsItem({ f, item }: { f: Friend; item: Extract<FeedItem, { kind: "achievement" | "record" }> }) {
  const look = item.kind === "achievement" ? achievementLook(item.achievementId) : null;
  return (
    <button onClick={() => navigate(`/friends/${f.userId}`)} className="flex items-center gap-3 rounded-2xl bg-surface p-4 text-left active:bg-surface-2">
      {look ? (
        <BadgeMedal art={look.icon} tier={look.tier} className="h-11 w-11 shrink-0" />
      ) : (
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-amber-400 text-black"><TrophyIcon size={22} /></span>
      )}
      <span className="min-w-0">
        <span className="block">
          <strong className="font-semibold">{f.name}</strong> {item.kind === "achievement" ? "earned a badge" : "set a new record"}
        </span>
        <span className="block truncate text-sm text-muted">{item.kind === "achievement" ? item.title : `${item.name} · ${formatKg(item.weightKg)} × ${item.reps}`}</span>
      </span>
    </button>
  );
}
