import { CHEER_REPLIES, CHEERS, formatNames, repliesTo, type CheerReplyId, type FriendsResponse, type NewFriend, type PartnerInvite, type ReceivedCheer, type ReceivedReply, type RoutineShare } from "@liftlog/shared";
import { useLiveQuery } from "dexie-react-hooks";
import { useEffect, useState, type ReactNode } from "react";
import { ownPost } from "../activity/post";
import { Avatar } from "../Avatar";
import { apiErrorText } from "../data/api";
import { db } from "../data/db";
import { answerPartnerInvite } from "../data/partners";
import { workoutFacts } from "../data/profile-stats";
import { acceptShare, declineShare, routineNameFor } from "../data/routine-shares";
import { requestSync } from "../data/sync";
import { confirmDialog } from "../dialog";
import { BellIcon, ChevronRight, HandIcon, MegaphoneIcon } from "../icons";
import { PageHeader } from "../profile/PageHeader";
import { navigate } from "../router";
import { Button } from "../ui";
import { Confirmed, useAccepted } from "./Confirmed";
import { formatAmount } from "./format";
import { RoutinePreview } from "./RoutinePreview";
import { answerCheer, friendsAction, loadFriends, markHighFivesSeen, useFriendsState } from "./store";

/** Behind the bell on the Friends page: what waits for an answer first, then high-fives and requests you sent. */
export function FriendsNotifications({ userId }: { userId: string }) {
  const { data, received: fives, receivedCheers: cheers, receivedReplies: replies, newFriends } = useFriendsState(userId);

  useEffect(() => {
    void loadFriends(userId);
  }, [userId]);
  useEffect(() => {
    markHighFivesSeen();
  }, [fives, cheers, replies, newFriends]);

  const requests = useAccepted(data?.incoming ?? []);
  const routines = useAccepted(data?.routineInvites ?? []);
  const empty = data && !fives.length && !cheers.length && !replies.length && !newFriends.length && !requests.shown.length && !data.outgoing.length && !data.workoutInvites?.length && !routines.shown.length;

  return (
    <main className="mx-auto flex max-w-md flex-col gap-5 px-4 pb-28 pt-4">
      <PageHeader title="Notifications" parent="/friends" />
      {data && (data.workoutInvites?.length ?? 0) > 0 && <WorkoutInvites userId={userId} invites={data.workoutInvites!} />}

      <FriendRequests userId={userId} answers={requests} />

      <NewFriends people={newFriends} />

      <RoutineInvites userId={userId} answers={routines} />

      <Cheers cheers={cheers} replies={replies} />

      <ReceivedHighFives userId={userId} fives={fives} />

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

      {empty && (
        <div className="rounded-2xl bg-surface p-6 text-center">
          <span className="mx-auto block w-fit text-muted"><BellIcon size={40} strokeWidth={1.5} /></span>
          <p className="mt-2 font-semibold">You're all caught up</p>
          <p className="mt-1 text-sm text-muted">Friend requests, shared routines, workouts to add, cheers and high-fives show up here.</p>
        </div>
      )}
    </main>
  );
}

/** Who said yes to a friend request from the user. A tap opens their profile. */
function NewFriends({ people }: { people: NewFriend[] }) {
  if (!people.length) return null;
  return (
    <section aria-label="New friends" className="flex flex-col gap-2">
      <h2 className="text-lg font-bold">New friends</h2>
      {people.map((p) => (
        <CardLink key={p.id} to={`/friends/${encodeURIComponent(p.userId)}`}>
          <Avatar name={p.name} userId={p.userId} hash={p.avatarHash} />
          <span className="min-w-0 flex-1">
            <span className="block truncate font-semibold">{p.name}</span>
            <span className="block text-sm text-muted">Accepted your friend request</span>
          </span>
        </CardLink>
      ))}
    </section>
  );
}

function CardLink({ to, children }: { to: string; children: ReactNode }) {
  return (
    <button onClick={() => navigate(to)} className="flex items-center gap-3 rounded-2xl bg-surface p-4 text-left active:bg-surface-2">
      {children}
      <span className="shrink-0 text-muted"><ChevronRight /></span>
    </button>
  );
}

/** What friends said, and what they answered. Each cheer can be answered right here. */
function Cheers({ cheers, replies }: { cheers: ReceivedCheer[]; replies: ReceivedReply[] }) {
  const { shown, accept, remove, isBusy, isDone, allDone } = useAccepted(cheers);
  const [answers, setAnswers] = useState<Record<string, CheerReplyId>>({});
  const [error, setError] = useState(false);
  if (!shown.length && !replies.length) return null;
  async function answer(c: ReceivedCheer, reply: CheerReplyId) {
    setError(false);
    setAnswers((all) => ({ ...all, [c.id]: reply }));
    setError(!(await accept(c, () => answerCheer(c.id, reply))));
  }
  return (
    <Section title="Cheers" label="Cheers" folding={allDone && !replies.length}>
      {replies.map((r) => (
        <Said key={r.id} name={r.fromName} text={CHEER_REPLIES[r.reply]} detail={`You said: ${CHEERS[r.cheer]}`} />
      ))}
      {shown.map((c) =>
        isDone(c.id) ? (
          <Confirmed key={c.id} id={c.id} title={`You said: ${CHEER_REPLIES[answers[c.id]!]}`} detail={`${c.fromName} gets your answer`} onGone={remove} />
        ) : (
          <Said key={c.id} name={c.fromName} text={CHEERS[c.cheer]}>
            <div role="group" aria-label={`Answer ${c.fromName}`} className="mt-3 flex gap-2">
              {repliesTo(c.cheer).map((id) => (
                <Button key={id} variant={id === "yes" ? "primary" : "secondary"} disabled={isBusy(c.id)} onClick={() => void answer(c, id)} className="!py-2.5">{CHEER_REPLIES[id]}</Button>
              ))}
            </div>
          </Said>
        ),
      )}
      {error && <p role="alert" className="text-sm text-danger">Couldn't reach the server. Try again in a moment.</p>}
    </Section>
  );
}

function Said({ name, text, detail, children }: { name: string; text: string; detail?: string; children?: ReactNode }) {
  return (
    <div className="rounded-2xl bg-surface p-4">
      <div className="flex items-center gap-3">
        <span className="text-accent"><MegaphoneIcon /></span>
        <div className="min-w-0">
          <p className="truncate text-sm text-muted">{name}</p>
          <p className="font-semibold">{text}</p>
          {detail && <p className="text-sm text-muted">{detail}</p>}
        </div>
      </div>
      {children}
    </div>
  );
}

/** Who gave a high-five. One for a workout says which and opens it, one for a streak opens the week. */
function ReceivedHighFives({ userId, fives }: { userId: string; fives: FriendsResponse["highFives"] }) {
  const ids = fives.flatMap((h) => (h.kind === "workout" && h.ref ? [h.ref] : [])).join();
  const workouts = useLiveQuery(async () => {
    if (!ids) return new Map<string, string>();
    const facts = await workoutFacts(db, userId);
    const mine = facts.filter((f) => ids.includes(f.workout.id));
    return new Map(
      await Promise.all(
        mine.map(async (f) => {
          const post = ownPost(f, facts, await routineNameFor(db, f.workout.routineId ?? null), null);
          return [f.workout.id, `${post.title} · ${post.when}`] as const;
        }),
      ),
    );
  }, [ids, userId]);
  if (!fives.length) return null;
  return (
    <section aria-label="High-fives" className="flex flex-col gap-2">
      <h2 className="text-lg font-bold">High-fives</h2>
      {fives.map((h) => {
        const which = h.ref && workouts?.get(h.ref);
        const to = h.kind === "streak" ? "/week" : which ? `/workouts/${h.ref}` : null;
        const content = (
          <>
            <span className="text-accent"><HandIcon /></span>
            <span className="min-w-0 flex-1">
              <span className="block"><strong>{h.fromName}</strong> high-fived your {h.kind === "streak" ? "streak" : "workout"}</span>
              {which && <span className="block truncate text-sm text-muted">{which}</span>}
            </span>
          </>
        );
        return to ? (
          <CardLink key={h.id} to={to}>{content}</CardLink>
        ) : (
          <div key={h.id} className="flex items-center gap-3 rounded-2xl bg-surface p-4">{content}</div>
        );
      })}
    </section>
  );
}

/** People who want to be friends. */
function FriendRequests({ userId, answers }: { userId: string; answers: ReturnType<typeof useAccepted<FriendsResponse["incoming"][number]>> }) {
  const { shown, accept, remove, isBusy, isDone, allDone } = answers;
  const [error, setError] = useState(false);
  if (!shown.length) return null;
  const answer = async (action: Promise<boolean>) => {
    setError(false);
    const ok = await action;
    setError(!ok);
    return ok;
  };
  return (
    <Section title="Requests" label="Friend requests" folding={allDone}>
      {shown.map((r) =>
        isDone(r.id) ? (
          <Confirmed key={r.id} id={r.id} title={`You and ${r.name} are friends`} detail={`${r.name} is on your Friends page now`} onGone={remove} />
        ) : (
          <div key={r.id} className="flex items-center gap-3 rounded-2xl bg-surface p-4">
            <Avatar name={r.name} />
            <div className="min-w-0 flex-1">
              <p className="truncate font-semibold">{r.name}</p>
              <p className="truncate text-sm text-muted">{r.email}</p>
            </div>
            <button disabled={isBusy(r.id)} onClick={() => void accept(r, () => answer(friendsAction(userId, `/requests/${r.id}/accept`, "POST")))} aria-label={`Accept ${r.name}`} className="rounded-lg bg-accent px-3 py-2 text-sm font-semibold text-white disabled:opacity-50">
              Accept
            </button>
            <button disabled={isBusy(r.id)} onClick={() => void answer(friendsAction(userId, `/requests/${r.id}`, "DELETE"))} aria-label={`Decline ${r.name}`} className="px-1 text-sm font-semibold text-muted disabled:opacity-50">
              Decline
            </button>
          </div>
        ),
      )}
      {error && <p role="alert" className="text-sm text-danger">Couldn't reach the server. Try again in a moment.</p>}
    </Section>
  );
}

/** A titled list. It folds away together with its last confirmation. */
function Section({ title, label, folding, children }: { title: string; label: string; folding: boolean; children: ReactNode }) {
  return (
    <section aria-label={label} className={folding ? "confirmed-fold confirmed-section" : undefined}>
      <div className="flex min-h-0 flex-col gap-2 overflow-hidden">
        <h2 className="text-lg font-bold">{title}</h2>
        {children}
      </div>
    </section>
  );
}

/** Routines friends want to share (issue #81). Accepting adds it to your routines on the next sync. */
function RoutineInvites({ userId, answers }: { userId: string; answers: ReturnType<typeof useAccepted<RoutineShare>> }) {
  const { shown, accept, remove, isDone, allDone } = answers;
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState<RoutineShare | null>(null);
  async function answer(id: string, yes: boolean): Promise<boolean> {
    setBusy(id);
    setError(null);
    try {
      await (yes ? acceptShare : declineShare)(db, userId, id);
      if (yes) requestSync();
      await loadFriends(userId);
      return true;
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      return false;
    } finally {
      setBusy(null);
    }
  }
  if (!shown.length) return null;
  return (
    <Section title="Shared routines" label="Shared routines" folding={allDone}>
      {shown.map((r) =>
        isDone(r.id) ? (
          <Confirmed key={r.id} id={r.id} title={`${r.routineName} is added`} detail="You'll find it under Start workout" onGone={remove} />
        ) : (
          <div key={r.id} className="flex items-center gap-3 rounded-2xl bg-surface p-4">
            <button onClick={() => setOpen(r)} aria-label={`Look at ${r.routineName} from ${r.ownerName}`} className="-my-2 flex min-w-0 flex-1 items-center gap-3 py-2 text-left">
              <Avatar name={r.ownerName} userId={r.ownerId} />
              <span className="min-w-0 flex-1">
                <span className="block truncate font-semibold">{r.routineName}</span>
                <span className="block truncate text-sm text-muted">From {r.ownerName}</span>
                <span className="block text-sm font-semibold text-accent">See exercises</span>
              </span>
            </button>
            <button disabled={busy !== null} onClick={() => void accept(r, () => answer(r.id, true))} aria-label={`Accept ${r.routineName}`} className="rounded-lg bg-accent px-3 py-2 text-sm font-semibold text-white disabled:opacity-50">
              Accept
            </button>
            <button disabled={busy !== null} onClick={() => void answer(r.id, false)} aria-label={`Decline ${r.routineName}`} className="px-1 text-sm font-semibold text-muted disabled:opacity-50">
              Decline
            </button>
          </div>
        ),
      )}
      {error && <p role="alert" className="text-sm text-danger">{error}</p>}
      {open && (
        <RoutinePreview
          userId={userId}
          share={open}
          onClose={() => setOpen(null)}
          onAnswer={(yes) => {
            setOpen(null);
            void (yes ? accept(open, () => answer(open.id, true)) : answer(open.id, false));
          }}
        />
      )}
    </Section>
  );
}

/** Workouts friends tagged the user on (issue #116). The user decides; the app never does. */
function WorkoutInvites({ userId, invites }: { userId: string; invites: PartnerInvite[] }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function keepMine(c: PartnerInvite) {
    if (!c.mine && !(await confirmDialog({ title: "Skip this workout?", message: `It won't be added to your history. ${c.fromName}'s own workout stays as it is.`, confirmLabel: "Skip" }))) return;
    setBusy(true);
    setError(null);
    try {
      await answerPartnerInvite(c.id, "mine");
      requestSync();
    } catch (e) {
      setError(apiErrorText(e, "Couldn't save your choice.", "Couldn't reach the server. Try again in a moment."));
    }
    await loadFriends(userId);
    setBusy(false);
  }
  const review = (c: PartnerInvite, keep?: "both") => navigate(`/friends/workouts/${c.id}${keep ? `?keep=${keep}` : ""}`);
  return (
    <section aria-label="Workouts together" className="flex flex-col gap-2">
      <h2 className="text-lg font-bold">Workouts together</h2>
      {invites.map((c) => (
        <div key={c.id} className="flex flex-col gap-3 rounded-2xl bg-surface p-4">
          <div>
            <p className="font-semibold">{c.fromName} logged your workout together</p>
            <p className="text-sm text-muted">
              {new Date(c.startedAt).toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long" })}
              {c.mine ? ". You also have one of your own from that time. Which do you want to keep?" : ` · ${formatAmount(c.theirs)}`}
              {!!c.others?.length && <span className="block">Also with {formatNames(c.others.map((p) => p.name))}</span>}
            </p>
          </div>
          {c.mine && (
            <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-sm">
              <dt className="font-medium">Yours</dt>
              <dd className="text-muted">{formatAmount(c.mine)}</dd>
              <dt className="font-medium">{c.fromName}'s</dt>
              <dd className="text-muted">{formatAmount(c.theirs)}</dd>
            </dl>
          )}
          {c.mine ? (
            <div className="flex flex-col gap-2">
              <Button variant="secondary" disabled={busy} onClick={() => void keepMine(c)} className="!py-2.5">Keep mine</Button>
              <Button variant="secondary" disabled={busy} onClick={() => review(c)} className="!py-2.5">Use {c.fromName}'s</Button>
              <Button variant="secondary" disabled={busy} onClick={() => review(c, "both")} className="!py-2.5">Keep both</Button>
            </div>
          ) : (
            <div className="flex gap-2">
              <Button disabled={busy} onClick={() => review(c)} className="!py-2.5">Check and add</Button>
              <Button variant="secondary" disabled={busy} onClick={() => void keepMine(c)} className="!py-2.5">No thanks</Button>
            </div>
          )}
        </div>
      ))}
      {error && <p role="alert" className="text-sm text-danger">{error}</p>}
    </section>
  );
}
