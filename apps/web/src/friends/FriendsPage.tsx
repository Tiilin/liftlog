import { useEffect, useState, type FormEvent } from "react";
import { apiErrorText } from "../data/api";
import { BellIcon, HandshakeIcon } from "../icons";
import { navigate } from "../router";
import { Sheet } from "../sheet";
import { Button } from "../ui";
import { FriendsFeed } from "./FriendsFeed";
import { loadFriends, sendFriendRequest, useFriendsState } from "./store";
import { WeekTogether } from "./WeekTogether";

/** Friends tab: everyone's week, what friends have been up to, and adding someone. Things to answer are behind the bell. */
export function FriendsPage({ userId }: { userId: string }) {
  const { data, stale, badge: news } = useFriendsState(userId);

  useEffect(() => {
    void loadFriends(userId);
  }, [userId]);

  const [adding, setAdding] = useState(false);

  return (
    <main className="mx-auto flex max-w-md flex-col gap-5 px-4 pb-28 pt-4">
      <header className="flex items-center justify-between">
        <h1 className="text-3xl font-bold">Friends</h1>
        <button onClick={() => navigate("/friends/notifications")} aria-label={news > 0 ? `Notifications, ${news} new` : "Notifications"} className="relative -mr-1 rounded-full bg-surface p-2.5 active:bg-surface-2">
          <BellIcon />
          {news > 0 && (
            <span aria-hidden="true" className="absolute -right-1 -top-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-danger px-1 text-xs font-bold tabular-nums text-white ring-2 ring-bg">{news}</span>
          )}
        </button>
      </header>
      {stale && data && <p className="-mt-3 text-xs text-muted">Showing the last saved list – couldn't reach the server, retrying.</p>}

      {data && (
        <section aria-label="Your friends" className="flex flex-col gap-2">
          {data.friends.length === 0 ? (
            <div className="rounded-2xl bg-surface p-6 text-center">
              <span className="mx-auto block w-fit text-muted"><HandshakeIcon /></span>
              <p className="mt-2 font-semibold">Train together</p>
              <p className="mt-1 text-sm text-muted">Add friends to see each other's streaks and personal records, and send a high-five when someone's on a roll.</p>
            </div>
          ) : (
            <WeekTogether userId={userId} friends={data.friends} onAdd={() => setAdding(true)} />
          )}
        </section>
      )}

      {data && data.friends.length > 0 && <FriendsFeed userId={userId} friends={data.friends} items={data.feed ?? []} />}

      {data?.friends.length === 0 && <AddFriend userId={userId} />}
      {adding && (
        <Sheet label="Add a friend" onClose={() => setAdding(false)}>
          <AddFriend userId={userId} />
        </Sheet>
      )}
    </main>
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
      <button type="button" onClick={() => navigate("/settings/friends")} className="self-start text-sm font-semibold text-accent">
        Not on Liftlog yet? Invite them
      </button>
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
