import { summaryAsOf, type Friend, type HighFiveKind } from "@liftlog/shared";
import { useEffect, useState } from "react";
import { PageHeader } from "../profile/PageHeader";
import { navigate } from "../router";
import { formatKg } from "../workout/format";
import { Avatar } from "../Avatar";
import { GoalDots } from "./FriendsPage";
import { HighFiveButton } from "./HighFiveButton";
import { currentWeekKey, relativeDay } from "./format";
import { friendsAction, loadFriends, useFriendsState } from "./store";
import { BadgeArt, BadgeMedal } from "../badge-art";
import { achievementLook } from "../data/achievements";
import { MoonIcon, HandshakeIcon, ChevronLeft, MoreIcon } from "../icons";
import { MenuSheet } from "../sheet";
import { ProfileHeader } from "../profile/ProfileHeader";
import { ProfileTabs, type ProfileTab } from "../profile/ProfileTabs";
import { WeeklyChart } from "../profile/WeeklyChart";
import { ExerciseThumb } from "../library/ExerciseImage";
import { useLiveQuery } from "dexie-react-hooks";
import { db } from "../data/db";
import type { WeekBucket } from "../data/profile-stats";
import { dayLabel, type SharedWorkout } from "../activity/post";
import { FriendPost } from "./FriendPost";
import { confirmDialog } from "../dialog";

/** A friend's shared profile, laid out like one's own: how training is going, and what they did in the last two weeks. */
export function FriendProfile({ userId, friendId, tab }: { userId: string; friendId: string; tab: ProfileTab }) {
  const { data } = useFriendsState(userId);
  const [menu, setMenu] = useState(false);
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
  const five = (kind: HighFiveKind, ref: string) => friendsAction(userId, `/${f.userId}/high-fives`, "POST", { kind, ref });
  const workouts = (data.feed ?? []).filter((x): x is SharedWorkout => x.kind === "workout" && x.userId === f.userId);
  async function remove() {
    if (!(await confirmDialog({ title: `Remove ${f!.name} from your friends?`, message: "You'll both stop seeing each other's progress.", confirmLabel: "Remove friend", destructive: true }))) return;
    if (await friendsAction(userId, `/${f!.userId}`, "DELETE")) navigate("/friends");
  }

  return (
    <main className="mx-auto flex max-w-md flex-col gap-5 px-4 pb-28 pt-4">
      <div className="-mb-2 flex items-center justify-between">
        <button onClick={() => (history.length > 1 ? history.back() : navigate("/friends"))} aria-label="Back" className="-ml-2 flex items-center text-accent"><ChevronLeft /></button>
        <button onClick={() => setMenu(true)} aria-label="More" aria-haspopup="dialog" className="rounded-full bg-surface p-2 active:bg-surface-2"><MoreIcon /></button>
      </div>
      <ProfileHeader
        avatar={<Avatar name={f.name} userId={f.userId} hash={f.avatarHash} size="lg" />}
        name={f.name}
        line={f.updatedAt ? `Updated ${relativeDay(f.updatedAt.slice(0, 10))}` : undefined}
        stats={s && now ? [["Workouts", s.totalWorkouts], ["This month", s.workoutsThisMonth], ["Together", f.workoutsTogether ?? 0]] : []}
      />

      {!s || !now ? (
        <>
          <p className="rounded-2xl bg-surface p-6 text-center text-muted">{f.name} isn't sharing their progress right now.</p>
          <TrainTogether f={f} />
        </>
      ) : (
        <>
          <ProfileTabs tab={tab} base={`/friends/${f.userId}`} />
          {tab === "activities" ? (
            <>
              {workouts.map((w) => <FriendPost key={w.id} userId={userId} f={f} workout={w} onProfile />)}
              <p className="px-6 text-center text-sm text-muted">{workouts.length ? "Friends see each other's last two weeks." : `Nothing from ${f.name} in the last two weeks.`}</p>
            </>
          ) : (<>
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
              <HighFiveButton stacked sent={sent("streak", week)} onSend={() => five("streak", week)} label={`High-five ${f.name}'s streak`} />
            )}
          </section>

          {s.weekMinutes?.some((m) => m > 0) && (
            <section aria-label="Weekly progress" className="rounded-2xl bg-surface p-4">
              <WeeklyChart buckets={bucketsOf(s, week)} metric="duration" />
            </section>
          )}

          {!workouts[0] && s.lastWorkout && (
            // Longer ago than the feed goes, or from an app that doesn't publish more than this.
            <section aria-label="Latest activity" className="flex flex-col gap-3">
              <h2 className="text-xl font-bold">Latest activity</h2>
              <div className="flex items-center gap-3 rounded-2xl bg-surface p-4">
                <div className="min-w-0 flex-1">
                  <p className="truncate font-semibold">{s.lastWorkout.label}</p>
                  <p className="text-sm text-muted">{[dayLabel(s.lastWorkout.day), f.lastWorkoutWith && `with ${f.lastWorkoutWith}`].filter(Boolean).join(" · ")}</p>
                </div>
                <HighFiveButton sent={sent("workout", s.lastWorkout.id)} onSend={() => five("workout", s.lastWorkout!.id)} label={`High-five ${f.name}'s ${s.lastWorkout.label}`} />
              </div>
            </section>
          )}

          {workouts[0] && (
            <section aria-label="Latest activity" className="flex flex-col gap-3">
              <div className="flex items-baseline justify-between">
                <h2 className="text-xl font-bold">Latest activity</h2>
                <button onClick={() => navigate(`/friends/${f.userId}/activities`, { replace: true })} className="text-sm font-semibold text-accent">See all</button>
              </div>
              <FriendPost userId={userId} f={f} workout={workouts[0]} onProfile />
            </section>
          )}

          {s.records && s.records.length > 0 && (
            <section aria-label="Personal records" className="flex flex-col gap-3">
              <h2 className="text-xl font-bold">Personal records</h2>
              <ul className="flex flex-col divide-y divide-border rounded-2xl bg-surface">
                {s.records.map((r) => (
                  <li key={r.exerciseId} className="flex items-center gap-3 px-3 py-3">
                    <RecordThumb id={r.exerciseId} name={r.name} />
                    <span className="min-w-0 flex-1">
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

          <section aria-label="Achievements" className="flex flex-col gap-3">
            <div className="flex items-baseline justify-between">
              <h2 className="text-xl font-bold">Achievements</h2>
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

          <TrainTogether f={f} />
          </>)}
        </>
      )}

      {menu && (
        <MenuSheet
          label={f.name}
          sections={[{ items: [{ value: "remove", label: "Remove friend", destructive: true }] }]}
          onSelect={() => { setMenu(false); void remove(); }}
          onClose={() => setMenu(false)}
        />
      )}
    </main>
  );
}

function RecordThumb({ id, name }: { id: string; name: string }) {
  const exercise = useLiveQuery(() => db.exercises.get(id), [id]);
  return <ExerciseThumb exercise={exercise} name={name} className="h-11 w-11" />;
}

/** Their weeks as bars, up to the viewer's current week: nothing published since then counts as nothing yet. */
function bucketsOf(s: { weekStart: string; weekMinutes?: number[] }, week: string): WeekBucket[] {
  const minutes = s.weekMinutes ?? [];
  const last = new Date(`${s.weekStart}T00:00:00`);
  const behind = Math.max(0, Math.round((Date.parse(week) - Date.parse(s.weekStart)) / (7 * 86_400_000)));
  return [...minutes, ...Array.from({ length: behind }, () => 0)].slice(-12).map((durationMin, i, all) => {
    const start = new Date(last);
    start.setDate(start.getDate() - 7 * (all.length - 1 - behind - i));
    return { start, durationMin, workouts: durationMin > 0 ? 1 : 0, volumeKg: 0, reps: 0 };
  });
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
