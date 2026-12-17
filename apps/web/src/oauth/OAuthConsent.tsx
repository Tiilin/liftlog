import { useEffect, useState } from "react";
import { authClient } from "../auth-client";
import { Button, Card } from "../ui";
import { followRedirect, SCOPE_TEXT } from "./flow";

/** consentPage for OAuth: show who is asking for what, then allow or deny. */
export function OAuthConsent() {
  const { data: session, isPending } = authClient.useSession();
  const params = new URLSearchParams(window.location.search);
  const clientId = params.get("client_id") ?? "";
  const scopes = (params.get("scope") ?? "").split(" ").filter(Boolean);
  const [clientName, setClientName] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!clientId) return;
    fetch(`/api/auth/oauth2/public-client?client_id=${encodeURIComponent(clientId)}`, { credentials: "same-origin" })
      .then((r) => (r.ok ? r.json() : null))
      .then((c: { client_name?: string } | null) => setClientName(c?.client_name ?? null))
      .catch(() => setClientName(null));
  }, [clientId]);

  async function answer(accept: boolean) {
    setBusy(true);
    setError(null);
    const res = await fetch("/api/auth/oauth2/consent", {
      method: "POST",
      credentials: "same-origin",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ accept, oauth_query: window.location.search.slice(1) }),
    });
    const body: unknown = await res.json().catch(() => null);
    if (!res.ok || !followRedirect(body)) {
      setError("Something went wrong. Go back to Claude and try connecting again.");
      setBusy(false);
    }
  }

  if (isPending) return null;
  const name = clientName ?? "An app";
  const writes = scopes.includes("liftlog:write");

  return (
    <main className="mx-auto flex min-h-full max-w-md flex-col justify-center gap-5 px-5 py-10">
      <header className="text-center">
        <img src="/favicon.svg" alt="" className="mx-auto mb-4 h-14 w-14" />
        <h1 className="text-2xl font-bold">Connect {name} to Liftlog?</h1>
        {session && <p className="mt-1 text-sm text-muted">Signed in as {session.user.email}</p>}
      </header>
      <Card>
        <p className="mb-3 text-sm font-semibold">{name} will be able to:</p>
        <ul className="flex flex-col gap-2 text-sm">
          {scopes
            .filter((s) => SCOPE_TEXT[s] && s !== "openid")
            .map((s) => (
              <li key={s} className="flex gap-2">
                <span aria-hidden="true" className={s === "liftlog:write" ? "text-amber-400" : "text-emerald-400"}>●</span>
                {SCOPE_TEXT[s]}
              </li>
            ))}
        </ul>
        {writes && <p className="mt-3 text-xs text-muted">It can't delete workouts. You can disconnect it at any time.</p>}
      </Card>
      {error && <p role="alert" className="text-center text-sm text-red-400">{error}</p>}
      <Button disabled={busy} onClick={() => answer(true)}>Allow</Button>
      <Button variant="secondary" disabled={busy} onClick={() => answer(false)}>Deny</Button>
    </main>
  );
}
