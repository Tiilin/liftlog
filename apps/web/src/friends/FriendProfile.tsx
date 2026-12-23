import { summaryAsOf, type Friend, type HighFiveKind } from "@liftlog/shared";
import { useEffect, useState } from "react";
import { PageHeader } from "../profile/PageHeader";
import { navigate } from "../router";
import { formatKg } from "../workout/format";
import { Avatar } from "../Avatar";
import { GoalDots } from "./FriendsPage";
import { currentWeekKey, relativeDay } from "./format";
import { friendsAction, loadFriends, useFriendsState } from "./store";
import { BadgeArt, BadgeMedal } from "../badge-art";
import { achievementLook } from "../data/achievements";
import { MoonIcon, HandFistIcon, HandshakeIcon } from "../icons";
import { confirmDialog } from "../dialog";

/** A friend's shared profile, with high-fives for their streak and latest workout. */
export function FriendProfile({ userId, friendId }: { userId: string; friendId: string }) {
  const { data } = useFriendsState(userId);
  const [busy, setBusy] = useState<string | null>(null);
  useEffect(() => {
    if (!data) void loadFriends(userId);
  }, [data, userId]);

  const f = data?.friends.find((x) => x.userId === friendId);
  if (!data) return null;
  if (!f) {
    return (
      <main className="mx-auto flex max-w-md flex-col gap-4 px-4 pb-28 pt-4">
        <PageHeader title="Friend" />
        <p className="text-muted">This person isn't on your friends list.</p>
      </main>
    );
  }

  const s = f.summary;
  const week = currentWeekKey();
  const now = s ? summaryAsOf(s, week) : null;
  const sent = (kind: HighFiveKind, ref: string) => f.givenHighFives.some((g) => g.kind === kind && g.ref === ref);
  async function five(kind: HighFiveKind, ref: string) {
    setBusy(kind);
    await friendsAction(userId, `/${f!.userId}/high-fives`, "POST", { kind, ref });
    setBusy(null);
  }
  async function remove() {
    if (!(await confirmDialog({ title: `Remove ${f!.name} from your friends?`, message: "You'll both stop seeing each other's progress.", confirmLabel: "Remove friend", destructive: true }))) return;
    if (await friendsAction(userId, `/${f!.userId}`, "DELETE")) navigate("/friends");
  }

  return (
    <main className="mx-auto flex max-w-md flex-col gap-5 px-4 pb-28 pt-4">
      <PageHeader title="" />
      <header className="-mt-4 flex items-center gap-4">
        <Avatar name={f.name} userId={f.userId} hash={f.avatarHash} size="lg" />
        <div className="min-w-0">
          <h1 className="truncate text-3xl font-bold">{f.name}</h1>
          {f.updatedAt && <p className="text-sm text-muted">Updated {relativeDay(f.updatedAt.slice(0, 10))}</p>}
        </div>
      </header>

      <TrainTogether f={f} />

      {!s || !now ? (
        <p className="rounded-2xl bg-surface p-6 text-center text-muted">{f.name} isn't sharing their progress right now.</p>
      ) : (
        <>
          <section aria-label="Streak" className="flex items-center gap-4 rounded-2xl bg-surface p-4">
            {now.streak > 0 ? <BadgeArt art="flame" className="h-12 w-12 shrink-0" /> : <span className="flex h-12 w-12 shrink-0 items-center justify-center text-muted"><MoonIcon size={32} strokeWidth={1.75} /></span>}
            <div className="min-w-0 flex-1">
              <p className="text-2xl font-bold tabular-nums">
                {now.streak} {now.streak === 1 ? "week" : "weeks"}
              </p>
              <p className="flex items-center gap-2 text-sm text-muted">
                {now.thisWeek}/{s.weeklyGoal} this week <GoalDots done={now.thisWeek} goal={s.weeklyGoal} />
              </p>
            </div>
            {now.streak > 0 && (
              <HighFiveButton sent={sent("streak", week)} busy={busy === "streak"} onClick={() => five("streak", week)} label={`High-five ${f.name}'s streak`} />
            )}
          </section>

          <dl aria-label="Workouts" className="grid grid-cols-2 gap-3">
            <div className="rounded-2xl bg-surface p-4">
              <dt className="text-sm text-muted">This month</dt>
              <dd className="text-xl font-semibold tabular-nums">{s.workoutsThisMonth}</dd>
            </div>
            <div className="rounded-2xl bg-surface p-4">
              <dt className="text-sm text-muted">All time</dt>
              <dd className="text-xl font-semibold tabular-nums">{s.totalWorkouts}</dd>
            </div>
          </dl>

          {s.lastWorkout && (
            <section aria-label="Latest workout" className="flex items-center gap-4 rounded-2xl bg-surface p-4">
              <div className="min-w-0 flex-1">
                <p className="text-sm text-muted">Latest workout</p>
                <p className="truncate font-semibold">{s.lastWorkout.label}</p>
                <p className="text-sm text-muted first-letter:uppercase">{[relativeDay(s.lastWorkout.day), f.lastWorkoutWith && `with ${f.lastWorkoutWith}`].filter(Boolean).join(" · ")}</p>
              </div>
              <HighFiveButton
                sent={sent("workout", s.lastWorkout.id)}
                busy={busy === "workout"}
                onClick={() => five("workout", s.lastWorkout!.id)}
                label={`High-five ${f.name}'s workout`}
              />
            </section>
          )}

          {s.records && s.records.length > 0 && (
            <section aria-label="Personal records" className="flex flex-col gap-2">
              <h2 className="text-lg font-bold">Personal records</h2>
              <ul className="flex flex-col divide-y divide-border rounded-2xl bg-surface">
                {s.records.map((r) => (
                  <li key={r.exerciseId} className="flex items-center justify-between gap-3 px-4 py-3">
                    <span className="min-w-0">
                      <span className="block truncate font-medium">{r.name}</span>
                      <span className="text-xs text-muted">{relativeDay(r.day)}</span>
                    </span>
                    <span className="shrink-0 font-semibold tabular-nums">
                      {formatKg(r.weightKg)} kg × {r.reps}
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          )}

          <section aria-label="Achievements" className="flex flex-col gap-2">
            <div className="flex items-baseline justify-between">
              <h2 className="text-lg font-bold">Achievements</h2>
              <span className="text-sm text-muted">
                {s.achievements.unlocked} of {s.achievements.total}
              </span>
            </div>
            {s.achievements.recent.length === 0 ? (
              <p className="text-sm text-muted">None yet.</p>
            ) : (
              <div className="grid grid-cols-4 gap-2 rounded-2xl bg-surface p-4">
                {s.achievements.recent.map((a) => (
                  <span key={a.id} className="flex flex-col items-center gap-1.5">
                    <BadgeMedal art={achievementLook(a.id).icon} tier={achievementLook(a.id).tier} className="h-12 w-12 drop-shadow-md" />
                    <span className="line-clamp-2 text-center text-xs leading-tight">{a.title}</span>
                  </span>
                ))}
              </div>
            )}
          </section>
        </>
      )}

      <button onClick={remove} className="mt-4 py-2 text-sm font-semibold text-danger">
        Remove friend
      </button>
    </main>
  );
}

/** Workouts done with this friend, or how to log the first one (issue #116). */
function TrainTogether({ f }: { f: Friend }) {
  const n = f.workoutsTogether ?? 0;
  return (
    <section aria-label="Train together" className="flex items-center gap-3 rounded-2xl bg-surface p-4">
      <span className="shrink-0 text-accent"><HandshakeIcon size={28} strokeWidth={1.75} /></span>
      <div className="min-w-0 flex-1">
        <p className="font-semibold">{n > 0 ? `${n} ${n === 1 ? "workout" : "workouts"} together` : "Train together"}</p>
        <p className="text-sm text-muted">
          {n > 0 ? "You see each other's sets from these, and only these." : `Pick ${f.name} under “With…” on a workout, and ${f.name} can add it too.`}
        </p>
      </div>
    </section>
  );
}

function HighFiveButton({ sent, busy, onClick, label }: { sent: boolean; busy: boolean; onClick: () => void; label: string }) {
  return (
    <button
      onClick={onClick}
      disabled={sent || busy}
      aria-label={sent ? `${label} – sent` : label}
      className={`flex shrink-0 flex-col items-center rounded-2xl px-3 py-2 text-xs font-semibold ${sent ? "bg-surface-2 text-muted" : "bg-accent text-white active:bg-accent-strong"}`}
    >
      <span className={sent ? "" : "transition active:scale-125"}><HandFistIcon /></span>
      {sent ? "Sent" : "High-five"}
    </button>
  );
}
