import {
  createInviteResponseSchema,
  invitesResponseSchema,
  meResponseSchema,
  type CreateInviteResponse,
  type Invite,
} from "@liftlog/shared";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Button, Card } from "./ui";
import { confirmDialog } from "./dialog";

interface Cached {
  isAdmin: boolean;
  invites: Invite[];
}

const cacheKey = (userId: string) => `liftlog.admin.${userId}`;

function readCache(userId: string): Cached | null {
  try {
    const raw = localStorage.getItem(cacheKey(userId));
    return raw ? (JSON.parse(raw) as Cached) : null;
  } catch {
    return null;
  }
}

function writeCache(userId: string, c: Cached) {
  try {
    localStorage.setItem(cacheKey(userId), JSON.stringify(c));
  } catch {
    /* storage full or private mode: the card still works, just without the head start */
  }
}

/** Waits between retries after a failed load (the free API can take a minute to wake up). */
const RETRY_MS = [3_000, 10_000, 30_000, 60_000];

/**
 * Admin-only: invite friends by email. Hidden for everyone else.
 * The last known state is cached per user so the card shows straight away, even while the
 * API is asleep or the phone is offline. Only a real "not an admin" answer hides it; network
 * errors keep the cached card and retry a few times, and again when the app comes back
 * online or to the foreground.
 */
export function InviteFriends({ userId }: { userId: string }) {
  const [cached] = useState(() => readCache(userId));
  const [isAdmin, setIsAdmin] = useState(cached?.isAdmin ?? false);
  const [invites, setInvites] = useState<Invite[]>(cached?.invites ?? []);
  const [stale, setStale] = useState(false);
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<CreateInviteResponse | null>(null);
  const [error, setError] = useState<string | null>(null);

  /** Resolves true when the server gave a definite answer, false on network/server trouble. */
  const load = useCallback(async (): Promise<boolean> => {
    try {
      const meRes = await fetch("/api/me", { credentials: "same-origin" });
      if (!meRes.ok) return false;
      const me = meResponseSchema.safeParse(await meRes.json());
      if (!me.success) return false;
      if (!me.data.isAdmin) {
        setIsAdmin(false);
        setInvites([]);
        writeCache(userId, { isAdmin: false, invites: [] });
        return true;
      }
      setIsAdmin(true);
      const res = await fetch("/api/admin/invites", { credentials: "same-origin" });
      if (!res.ok) return false;
      const list = invitesResponseSchema.parse(await res.json()).invites;
      setInvites(list);
      setStale(false);
      writeCache(userId, { isAdmin: true, invites: list });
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

  if (!isAdmin) return null;

  async function invite(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setResult(null);
    try {
      const res = await fetch("/api/admin/invites", {
        method: "POST",
        credentials: "same-origin",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email }),
      });
      const body: unknown = await res.json().catch(() => null);
      if (res.ok) {
        setResult(createInviteResponseSchema.parse(body));
        setEmail("");
        await load();
      } else {
        setError((body as { error?: string } | null)?.error ?? "Couldn't send the invite.");
      }
    } catch {
      setError("Couldn't reach the server. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  async function remove(i: Invite) {
    if (!(await confirmDialog({ title: `Remove the invite for ${i.email}?`, confirmLabel: "Remove invite", destructive: true }))) return;
    const ok = await fetch(`/api/admin/invites/${i.id}`, { method: "DELETE", credentials: "same-origin" })
      .then((r) => r.ok)
      .catch(() => false);
    if (!ok) setError("Couldn't remove the invite. Try again when you're online.");
    await load();
  }

  const shareText = result
    ? `You're invited to Liftlog! Open ${result.appUrl} on your phone, enter ${result.invite.email} and tap "Email me a sign-in link".`
    : "";

  return (
    <Card className="flex flex-col gap-3">
      <section aria-label="Invite friends" className="flex flex-col gap-3">
        <div className="flex items-center justify-between">
          <h2 className="font-semibold">Invite friends</h2>
          <span className="rounded-full bg-accent/20 px-2 py-0.5 text-xs font-semibold text-accent">Admin</span>
        </div>
        <form onSubmit={invite} className="flex gap-2">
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
        </form>
        {stale && <p className="text-xs text-muted">Showing the last saved list – couldn't reach the server, retrying.</p>}
        {error && <p role="alert" className="text-sm text-danger">{error}</p>}
        {result && (
          <div role="status" className="rounded-xl bg-surface-2 p-3 text-sm">
            {result.emailed ? (
              <p>Invitation emailed to <strong>{result.invite.email}</strong>.</p>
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
