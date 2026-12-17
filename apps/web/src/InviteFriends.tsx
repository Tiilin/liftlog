import {
  createInviteResponseSchema,
  invitesResponseSchema,
  meResponseSchema,
  type CreateInviteResponse,
  type Invite,
} from "@liftlog/shared";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Button, Card } from "./ui";

/** Admin-only: invite friends by email. Hidden for everyone else. */
export function InviteFriends() {
  const [isAdmin, setIsAdmin] = useState(false);
  const [invites, setInvites] = useState<Invite[]>([]);
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<CreateInviteResponse | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const me = await fetch("/api/me", { credentials: "same-origin" })
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => meResponseSchema.safeParse(j))
      .catch(() => null);
    if (!me?.success || !me.data.isAdmin) return;
    setIsAdmin(true);
    const res = await fetch("/api/admin/invites", { credentials: "same-origin" });
    if (res.ok) setInvites(invitesResponseSchema.parse(await res.json()).invites);
  }, []);

  useEffect(() => {
    // Fetch-on-mount; state is set after the requests resolve.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  if (!isAdmin) return null;

  async function invite(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setResult(null);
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
    setBusy(false);
  }

  async function remove(i: Invite) {
    if (!confirm(`Remove the invite for ${i.email}?`)) return;
    await fetch(`/api/admin/invites/${i.id}`, { method: "DELETE", credentials: "same-origin" });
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
        {error && <p role="alert" className="text-sm text-red-400">{error}</p>}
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
                  <button onClick={() => remove(i)} className="shrink-0 text-sm font-semibold text-red-400">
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
