import { summaryAsOf, type Friend, type RoutineShare } from "@liftlog/shared";
import { apiErrorText } from "../data/api";
import { db } from "../data/db";
import { acceptShare, declineShare } from "../data/routine-shares";
import { requestSync } from "../data/sync";
import { useEffect, useState, type FormEvent } from "react";
import { navigate } from "../router";
import { Avatar } from "../Avatar";
import { Button } from "../ui";
import { currentWeekKey, PARTNER_SHARING, relativeDay } from "./format";
import { friendsAction, loadFriends, sendFriendRequest, useFriendsState } from "./store";
import { BadgeArt } from "../badge-art";
import { HandFistIcon, HandshakeIcon } from "../icons";

/** Friends tab: high-fives you got, requests, your friends' streaks, and adding someone. */
export function FriendsPage({ userId }: { userId: string }) {
  const { data, stale, received: fives } = useFriendsState(userId);

  useEffect(() => {
    void loadFriends(userId);
  }, [userId]);

  const week = currentWeekKey();

  return (
    <main className="mx-auto flex max-w-md flex-col gap-5 px-4 pb-28 pt-4">
      <h1 className="text-3xl font-bold">Friends</h1>
      {stale && data && <p className="-mt-3 text-xs text-muted">Showing the last saved list – couldn't reach the server, retrying.</p>}

      {fives.length > 0 && (
        <section aria-label="High-fives" className="flex flex-col gap-2">
          {fives.map((h) => (
            <p key={h.id} className="flex items-center gap-3 rounded-2xl bg-accent/15 p-4">
              <span className="text-accent"><HandFistIcon /></span>
              <span>
                <strong>{h.fromName}</strong> high-fived your {h.kind === "streak" ? "streak" : "workout"}
              </span>
            </p>
          ))}
        </section>
      )}

      {data && data.incoming.length > 0 && (
        <section aria-label="Friend requests" className="flex flex-col gap-2">
          <h2 className="text-lg font-bold">Requests</h2>
          {data.incoming.map((r) => (
            <div key={r.id} className="flex items-center gap-3 rounded-2xl bg-surface p-4">
              <Avatar name={r.name} />
              <div className="min-w-0 flex-1">
                <p className="truncate font-semibold">{r.name}</p>
                <p className="truncate text-sm text-muted">{r.email}</p>
              </div>
              <button onClick={() => void friendsAction(userId, `/requests/${r.id}/accept`, "POST")} className="rounded-lg bg-accent px-3 py-2 text-sm font-semibold text-white">
                Accept
              </button>
              <button onClick={() => void friendsAction(userId, `/requests/${r.id}`, "DELETE")} aria-label={`Decline ${r.name}`} className="px-1 text-sm font-semibold text-muted">
                Decline
              </button>
            </div>
          ))}
        </section>
      )}

      {data && (data.routineInvites?.length ?? 0) > 0 && <RoutineInvites userId={userId} invites={data.routineInvites!} />}

      {data && data.friends.some((f) => f.partner === "received") && (
        <PartnerRequests userId={userId} friends={data.friends.filter((f) => f.partner === "received")} />
      )}

      {data && (
        <section aria-label="Your friends" className="flex flex-col gap-2">
          {data.friends.length === 0 ? (
            <div className="rounded-2xl bg-surface p-6 text-center">
              <span className="mx-auto block w-fit text-muted"><HandshakeIcon /></span>
              <p className="mt-2 font-semibold">Train together</p>
              <p className="mt-1 text-sm text-muted">Add friends to see each other's streaks and personal records, and send a high-five when someone's on a roll.</p>
            </div>
          ) : (
            data.friends.map((f) => <FriendRow key={f.userId} f={f} week={week} />)
          )}
        </section>
      )}

      {data && data.outgoing.length > 0 && (
        <section aria-label="Sent requests" className="flex flex-col gap-2">
          <h2 className="text-sm font-semibold text-muted">Waiting for an answer</h2>
          {data.outgoing.map((r) => (
            <div key={r.id} className="flex items-center justify-between gap-3 rounded-2xl bg-surface px-4 py-3 text-sm">
              <span className="truncate">{r.email}</span>
              <button onClick={() => void friendsAction(userId, `/requests/${r.id}`, "DELETE")} className="shrink-0 font-semibold text-muted">
                Cancel
              </button>
            </div>
          ))}
        </section>
      )}

      <AddFriend userId={userId} />
    </main>
  );
}

/** Routines friends want to share (issue #81). Accepting adds it to your routines on the next sync. */
function RoutineInvites({ userId, invites }: { userId: string; invites: RoutineShare[] }) {
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  async function answer(id: string, accept: boolean) {
    setBusy(id);
    setError(null);
    try {
      await (accept ? acceptShare : declineShare)(db, userId, id);
      if (accept) requestSync();
      await loadFriends(userId);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(null);
    }
  }
  return (
    <section aria-label="Shared routines" className="flex flex-col gap-2">
      <h2 className="text-lg font-bold">Shared routines</h2>
      {invites.map((r) => (
        <div key={r.id} className="flex items-center gap-3 rounded-2xl bg-surface p-4">
          <Avatar name={r.ownerName} userId={r.ownerId} />
          <div className="min-w-0 flex-1">
            <p className="truncate font-semibold">{r.routineName}</p>
            <p className="truncate text-sm text-muted">From {r.ownerName}</p>
          </div>
          <button disabled={busy !== null} onClick={() => void answer(r.id, true)} aria-label={`Accept ${r.routineName}`} className="rounded-lg bg-accent px-3 py-2 text-sm font-semibold text-white disabled:opacity-50">
            Accept
          </button>
          <button disabled={busy !== null} onClick={() => void answer(r.id, false)} aria-label={`Decline ${r.routineName}`} className="px-1 text-sm font-semibold text-muted disabled:opacity-50">
            Decline
          </button>
        </div>
      ))}
      {error && <p role="alert" className="text-sm text-danger">{error}</p>}
    </section>
  );
}

/** Friends who want to be training partners (issue #82). Says what gets shared before you accept. */
function PartnerRequests({ userId, friends }: { userId: string; friends: Friend[] }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  async function answer(friendId: string, accept: boolean) {
    setBusy(true);
    setError(!(await friendsAction(userId, `/${friendId}/partner`, accept ? "POST" : "DELETE")));
    setBusy(false);
  }
  return (
    <section aria-label="Training partner requests" className="flex flex-col gap-2">
      <h2 className="text-lg font-bold">Train together</h2>
      {friends.map((f) => (
        <div key={f.userId} className="flex flex-col gap-3 rounded-2xl bg-surface p-4">
          <div className="flex items-center gap-3">
            <Avatar name={f.name} userId={f.userId} hash={f.avatarHash} />
            <p className="min-w-0 flex-1 font-semibold">{f.name} wants to be training partners</p>
          </div>
          <p className="text-sm text-muted">{PARTNER_SHARING}</p>
          <div className="flex gap-2">
            <Button disabled={busy} onClick={() => void answer(f.userId, true)} aria-label={`Train together with ${f.name}`} className="!py-2.5">Accept</Button>
            <Button disabled={busy} variant="secondary" onClick={() => void answer(f.userId, false)} aria-label={`Decline training with ${f.name}`} className="!py-2.5">Decline</Button>
          </div>
        </div>
      ))}
      {error && <p role="alert" className="text-sm text-danger">Couldn't reach the server. Try again in a moment.</p>}
    </section>
  );
}

function FriendRow({ f, week }: { f: Friend; week: string }) {
  const s = f.summary;
  const now = s ? summaryAsOf(s, week) : null;
  return (
    <button onClick={() => navigate(`/friends/${f.userId}`)} className="flex items-center gap-3 rounded-2xl bg-surface p-4 text-left active:bg-surface-2">
      <Avatar name={f.name} userId={f.userId} hash={f.avatarHash} />
      <span className="min-w-0 flex-1">
        <span className="block truncate font-semibold">{f.name}</span>
        <span className="block truncate text-sm text-muted">
          {s?.lastWorkout ? `${s.lastWorkout.label} · ${relativeDay(s.lastWorkout.day)}` : s ? "No workouts yet" : "Not sharing"}
        </span>
      </span>
      {s && now && (
        <span className="flex shrink-0 flex-col items-end gap-1">
          <span className="flex items-center gap-1 text-lg font-bold tabular-nums" aria-label={`${now.streak} week streak`}>
            {now.streak > 0 && <BadgeArt art="flame" className="h-5 w-5" />}
            {now.streak}
          </span>
          <GoalDots done={now.thisWeek} goal={s.weeklyGoal} />
        </span>
      )}
    </button>
  );
}

function AddFriend({ userId }: { userId: string }) {
  const [email, setEmail] = useState("");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    try {
      await sendFriendRequest(email);
      setMsg({ ok: true, text: `Request sent. If ${email.trim()} uses Liftlog, they'll see it next time they open the app.` });
      setEmail("");
      await loadFriends(userId);
    } catch (e) {
      setMsg({ ok: false, text: apiErrorText(e, "Couldn't send the request.", "Couldn't reach the server. Try again in a moment.") });
    } finally {
      setBusy(false);
    }
  }

  return (
    <section aria-label="Add a friend" className="flex flex-col gap-3 rounded-2xl bg-surface p-4">
      <h2 className="font-semibold">Add a friend</h2>
      <form onSubmit={submit} className="flex gap-2">
        <label htmlFor="friend-email" className="sr-only">Friend's email</label>
        <input
          id="friend-email"
          type="email"
          required
          placeholder="friend@example.com"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          className="min-w-0 flex-1 rounded-xl border border-border bg-surface-2 px-3 py-2.5 text-base outline-none focus:border-accent"
        />
        <Button type="submit" disabled={busy} className="!w-auto shrink-0 !py-2.5">
          Add
        </Button>
      </form>
      {msg && (
        <p role={msg.ok ? "status" : "alert"} className={`text-sm ${msg.ok ? "text-muted" : "text-danger"}`}>
          {msg.text}
        </p>
      )}
      <p className="text-xs text-muted">They need to accept before either of you sees anything.</p>
    </section>
  );
}

export function GoalDots({ done, goal }: { done: number; goal: number }) {
  return (
    <span className="flex gap-1" aria-label={`${done} of ${goal} workouts this week`}>
      {Array.from({ length: goal }, (_, i) => (
        <span key={i} className={`h-2 w-2 rounded-full ${i < done ? "bg-accent" : "bg-surface-2 ring-1 ring-border"}`} />
      ))}
    </span>
  );
}
