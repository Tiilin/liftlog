import type { CreateInviteResponse, InvitesResponse } from "@liftlog/shared";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Button, Card } from "./ui";
import { createInvite, fetchInvites, removeInvite } from "./data/admin";
import { apiErrorText } from "./data/api";
import { confirmDialog } from "./dialog";

const cacheKey = (userId: string) => `liftlog.invites.${userId}`;

function readCache(userId: string): InvitesResponse | null {
  try {
    const raw = localStorage.getItem(cacheKey(userId));
    return raw ? (JSON.parse(raw) as InvitesResponse) : null;
  } catch {
    return null;
  }
}

function writeCache(userId: string, r: InvitesResponse) {
  try {
    localStorage.setItem(cacheKey(userId), JSON.stringify(r));
  } catch {
    /* storage full or private mode: the card still works, just without the head start */
  }
}

/** Waits between retries after a failed load (the free API can take a minute to wake up). */
const RETRY_MS = [3_000, 10_000, 30_000, 60_000];

/**
 * Invite friends by email, a few unanswered ones at a time. Hidden while an admin has turned invites off.
 * The last known state is cached per user so the card shows straight away, even while the
 * API is asleep or the phone is offline. Only a real "no" from the server hides it; network
 * errors keep the cached card and retry a few times, and again when the app comes back
 * online or to the foreground.
 */
export function InviteFriends({ userId }: { userId: string }) {
  const [mine, setMine] = useState(() => readCache(userId));
  const [stale, setStale] = useState(false);
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<CreateInviteResponse | null>(null);
  const [error, setError] = useState<string | null>(null);

  /** Resolves true when the server gave a definite answer, false on network/server trouble. */
  const load = useCallback(async (): Promise<boolean> => {
    try {
      const res = await fetchInvites();
      setMine(res);
      setStale(false);
      writeCache(userId, res);
      return true;
    } catch {
      return false;
    }
  }, [userId]);

  useEffect(() => {
    let attempt = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let cancelled = false;
    const run = async () => {
      clearTimeout(timer);
      const ok = await load();
      if (cancelled) return;
      setStale(!ok);
      if (!ok && attempt < RETRY_MS.length) timer = setTimeout(run, RETRY_MS[attempt++]);
    };
    const again = () => {
      if (document.visibilityState === "hidden") return;
      attempt = 0;
      void run();
    };
    void run();
    window.addEventListener("online", again);
    document.addEventListener("visibilitychange", again);
    return () => {
      cancelled = true;
      clearTimeout(timer);
      window.removeEventListener("online", again);
      document.removeEventListener("visibilitychange", again);
    };
  }, [load]);

  if (!mine?.canInvite) return null;
  const { invites, maxPending } = mine;
  const pending = invites.filter((i) => !i.joinedAt).length;
  const full = maxPending !== null && pending >= maxPending;

  async function invite(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setResult(null);
    try {
      setResult(await createInvite(email));
      setEmail("");
      await load();
    } catch (e) {
      setError(apiErrorText(e, "Couldn't send the invite.", "Couldn't reach the server. Check your connection and try again."));
    } finally {
      setBusy(false);
    }
  }

  async function remove(i: InvitesResponse["invites"][number]) {
    if (!(await confirmDialog({ title: `Remove the invite for ${i.email}?`, confirmLabel: "Remove invite", destructive: true }))) return;
    await removeInvite(i.id).catch(() => setError("Couldn't remove the invite. Try again when you're online."));
    await load();
  }

  const shareText = result
    ? `You're invited to Crosscut! Open ${result.appUrl} on your phone, tap "I have an invitation", then "I can't find my invitation", and enter ${result.invite.email}.`
    : "";

  return (
    <Card className="flex flex-col gap-3">
      <section aria-label="Invite friends" className="flex flex-col gap-3">
        <div className="flex items-center justify-between">
          <h2 className="font-semibold">Invite friends</h2>
          {maxPending !== null && pending > 0 && <span className="text-sm text-muted">{pending} of {maxPending} waiting</span>}
        </div>
        <p className="text-sm text-muted">
          {full
            ? `You have ${maxPending} invites waiting. You can send another when someone joins, or when you remove one.`
            : "Crosscut is by invitation only. We email your friend how to get started."}
        </p>
        {!full && <form onSubmit={invite} className="flex gap-2">
          <label htmlFor="invite-email" className="sr-only">Friend's email</label>
          <input
            id="invite-email"
            type="email"
            required
            placeholder="friend@example.com"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="min-w-0 flex-1 rounded-xl border border-border bg-surface-2 px-3 py-2.5 text-base outline-none focus:border-accent"
          />
          <Button type="submit" disabled={busy} className="!w-auto shrink-0 !py-2.5">
            Invite
          </Button>
        </form>}
        {stale && <p className="text-xs text-muted">Showing the last saved list – couldn't reach the server, retrying.</p>}
        {error && <p role="alert" className="text-sm text-danger">{error}</p>}
        {result && (
          <div role="status" className="rounded-xl bg-surface-2 p-3 text-sm">
            {result.emailed ? (
              <p>Invitation emailed to <strong>{result.invite.email}</strong>. When they have joined, add them under Friends.</p>
            ) : (
              <>
                <p><strong>{result.invite.email}</strong> can now sign up. Email isn't set up, so send them this:</p>
                <p className="mt-2 text-muted">{shareText}</p>
                <button
                  onClick={async () => {
                    if (navigator.share) await navigator.share({ text: shareText }).catch(() => undefined);
                    else await navigator.clipboard?.writeText(shareText);
                  }}
                  className="mt-2 font-semibold text-accent"
                >
                  Share
                </button>
              </>
            )}
          </div>
        )}
        {invites.length > 0 && (
          <ul aria-label="Invites" className="flex flex-col gap-2">
            {invites.map((i) => (
              <li key={i.id} className="flex items-center justify-between gap-3 text-sm">
                <span className="min-w-0">
                  <span className="block truncate">{i.email}</span>
                  <span className="text-xs text-muted">
                    {i.joinedAt ? "Joined" : `Invited ${new Date(i.createdAt).toLocaleDateString(undefined, { day: "numeric", month: "short" })}`}
                  </span>
                </span>
                {!i.joinedAt && (
                  <button onClick={() => remove(i)} className="shrink-0 text-sm font-semibold text-danger">
                    Remove
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>
    </Card>
  );
}
