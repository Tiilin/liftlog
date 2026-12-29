import { routineShareState } from "@liftlog/shared";
import { useLiveQuery } from "dexie-react-hooks";
import { useEffect, useState } from "react";
import { Avatar } from "../Avatar";
import { db } from "../data/db";
import { endShare, shareRoutine, sharesOf } from "../data/routine-shares";
import { loadFriends, useFriendsState } from "../friends/store";
import { ShareIcon } from "../icons";
import { navigate } from "../router";
import { Sheet } from "../sheet";

export const ShareButton = ({ onClick }: { onClick: () => void }) => (
  <button onClick={onClick} aria-label="Share with friends" className="flex size-9 items-center justify-center rounded-full bg-surface-2 text-accent active:bg-border">
    <ShareIcon />
  </button>
);

/**
 * Share a routine or a session with friends (issue #81). Each friend gets an invite; once they accept, the routine
 * shows up in their app and follows your edits. Revoke any time. Needs a connection.
 */
export function ShareRoutineSheet({ routineId, routineName, what = "routine", userId, onClose }: { routineId: string; routineName: string; what?: "routine" | "session"; userId: string; onClose: () => void }) {
  const { data } = useFriendsState(userId);
  const shares = useLiveQuery(() => sharesOf(db, routineId, userId), [routineId, userId]);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void loadFriends(userId);
  }, [userId]);

  async function run(friendId: string, action: () => Promise<unknown>) {
    setBusy(friendId);
    setError(null);
    try {
      await action();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(null);
    }
  }

  const friends = data?.friends ?? [];
  return (
    <Sheet label={`Share ${routineName}`} title={`Share ${what}`} onClose={onClose}>
      <div className="flex flex-col gap-3 px-1 pb-1">
        <p className="text-sm text-muted">
          Friends you share <strong className="text-fg">{routineName}</strong> with get it in their {what === "session" ? "sessions, with the routines in it" : "routines, with your targets"}. They see your changes, can't edit it, and can save their own copy.
        </p>
        {data && friends.length === 0 && (
          <div className="rounded-xl bg-surface-2 p-4 text-center text-sm">
            <p>Add a friend first to share {what}s.</p>
            <button onClick={() => navigate("/friends")} className="mt-2 font-semibold text-accent">Go to Friends</button>
          </div>
        )}
        <ul aria-label="Friends" className="flex flex-col gap-1">
          {friends.map((f) => {
            const share = shares?.find((s) => s.friendId === f.userId);
            const state = share ? routineShareState(share) : null;
            return (
              <li key={f.userId} className="flex items-center gap-3 rounded-xl px-1 py-2">
                <Avatar name={f.name} userId={f.userId} hash={f.avatarHash} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-semibold">{f.name}</span>
                  {state && <span className="block text-xs text-muted">{state === "accepted" ? `Following this ${what}` : "Invited, waiting for an answer"}</span>}
                </span>
                {share ? (
                  <button
                    disabled={busy !== null}
                    onClick={() => void run(f.userId, () => endShare(db, userId, share.id))}
                    aria-label={`Stop sharing with ${f.name}`}
                    className="rounded-lg bg-surface-2 px-3 py-2 text-sm font-semibold text-danger disabled:opacity-50"
                  >
                    {busy === f.userId ? "…" : state === "accepted" ? "Remove" : "Cancel"}
                  </button>
                ) : (
                  <button
                    disabled={busy !== null}
                    onClick={() => void run(f.userId, () => shareRoutine(db, userId, routineId, [f.userId]))}
                    aria-label={`Share with ${f.name}`}
                    className="rounded-lg bg-accent px-3 py-2 text-sm font-semibold text-white disabled:opacity-50"
                  >
                    {busy === f.userId ? "…" : "Share"}
                  </button>
                )}
              </li>
            );
          })}
        </ul>
        {error && <p role="alert" className="text-sm text-danger">{error}</p>}
      </div>
    </Sheet>
  );
}
