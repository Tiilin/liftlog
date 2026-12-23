import { summaryAsOf, type Friend, type HighFiveKind } from "@liftlog/shared";
import { useEffect, useState } from "react";
import { PageHeader } from "../profile/PageHeader";
import { navigate } from "../router";
import { formatKg } from "../workout/format";
import { Avatar } from "../Avatar";
import { GoalDots } from "./FriendsPage";
import { currentWeekKey, PARTNER_SHARING, relativeDay } from "./format";
import { friendsAction, loadFriends, useFriendsState } from "./store";
import { BadgeArt, BadgeMedal } from "../badge-art";
import { achievementLook } from "../data/achievements";
import { MoonIcon, HandFistIcon, HandshakeIcon } from "../icons";
import { alertDialog, confirmDialog } from "../dialog";
import { Button, SWITCH } from "../ui";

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

      <TrainTogether userId={userId} f={f} />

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
                <p className="text-sm text-muted first-letter:uppercase">{relativeDay(s.lastWorkout.day)}</p>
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

/** Training partners (issue #82): ask, answer, or stop. */
function TrainTogether({ userId, f }: { userId: string; f: Friend }) {
  const [busy, setBusy] = useState(false);
  const state = f.partner ?? "none";
  async function send(method: "POST" | "DELETE", path = "partner") {
    setBusy(true);
    if (!(await friendsAction(userId, `/${f.userId}/${path}`, method))) {
      void alertDialog({ title: "Couldn't reach the server", message: "Check your connection and try again." });
    }
    setBusy(false);
  }
  async function stop() {
    if (await confirmDialog({ title: `Stop training with ${f.name}?`, message: "You'll both stop seeing each other's sets. Your own workouts stay as they are.", confirmLabel: "Stop", destructive: true })) await send("DELETE");
  }
  const together = f.workoutsTogether ?? 0;
  return (
    <section aria-label="Train together" className="flex flex-col gap-3 rounded-2xl bg-surface p-4">
      <div className="flex items-center gap-3">
        <span className="shrink-0 text-accent"><HandshakeIcon size={28} strokeWidth={1.75} /></span>
        <div className="min-w-0 flex-1">
          <p className="font-semibold">{state === "partners" ? "Training partners" : "Train together"}</p>
          {state === "partners" && (
            <p className="text-sm text-muted">{together > 0 ? `${together} ${together === 1 ? "workout" : "workouts"} together` : `Pick ${f.name} on your next workout together.`}</p>
          )}
          {state === "sent" && <p className="text-sm text-muted">Waiting for {f.name} to answer</p>}
          {state === "received" && <p className="text-sm text-muted">{f.name} wants to be training partners</p>}
        </div>
        {state === "sent" && <button disabled={busy} onClick={() => void send("DELETE")} className="shrink-0 text-sm font-semibold text-muted">Cancel</button>}
        {state === "partners" && <button disabled={busy} onClick={() => void stop()} className="shrink-0 text-sm font-semibold text-muted">Stop</button>}
      </div>
      {state === "partners" && f.mayLogForMe !== undefined && (
        <div className="flex flex-col gap-3 border-t border-border pt-3">
          <div className="flex items-center justify-between gap-3">
            <label htmlFor="partner-logging" className="min-w-0">
              <span className="block font-medium">Let {f.name} log workouts for me</span>
              <span className="block text-sm text-muted">{f.name} can enter both your sets on one phone. The workout is added to your history, and you can change or delete it.</span>
            </label>
            <input id="partner-logging" type="checkbox" role="switch" disabled={busy} checked={f.mayLogForMe} onChange={(e) => void send(e.target.checked ? "POST" : "DELETE", "partner/logging")} className={SWITCH} />
          </div>
          <p className="text-sm text-muted">
            {f.mayLogForThem
              ? `You can log workouts for ${f.name}: pick ${f.name} on a workout and turn on “Log ${f.name}'s sets too”.`
              : `To log ${f.name}'s sets on your phone, ask ${f.name} to turn this on for you.`}
          </p>
        </div>
      )}
      {(state === "none" || state === "received") && (
        <>
          <p className="text-sm text-muted">{PARTNER_SHARING}</p>
          <div className="flex gap-2">
            <Button disabled={busy} onClick={() => void send("POST")} className="!py-2.5">{state === "none" ? `Ask ${f.name}` : "Accept"}</Button>
            {state === "received" && <Button disabled={busy} variant="secondary" onClick={() => void send("DELETE")} className="!py-2.5">Decline</Button>}
          </div>
        </>
      )}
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
