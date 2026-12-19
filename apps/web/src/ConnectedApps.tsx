import { connectedAppsResponseSchema, type ConnectedApp } from "@liftlog/shared";
import { useCallback, useEffect, useState } from "react";
import { Card } from "./ui";
import { confirmDialog } from "./dialog";

/** Apps connected via OAuth (e.g. Claude through the MCP server), with disconnect. */
export function ConnectedApps() {
  const [apps, setApps] = useState<ConnectedApp[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const mcpUrl = `${window.location.origin}/api/mcp`;

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/connected-apps", { credentials: "same-origin" });
      if (!res.ok) throw new Error(String(res.status));
      setApps(connectedAppsResponseSchema.parse(await res.json()).apps);
      setError(null);
    } catch {
      setError("Couldn't load connected apps. Check your connection.");
    }
  }, []);

  useEffect(() => {
    // Fetch-on-mount; setState happens after the request resolves.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  async function disconnect(app: ConnectedApp) {
    if (!(await confirmDialog({ title: `Disconnect ${app.name}?`, message: "It will lose access to your Liftlog data right away.", confirmLabel: "Disconnect", destructive: true }))) return;
    const res = await fetch(`/api/connected-apps/${encodeURIComponent(app.clientId)}`, { method: "DELETE", credentials: "same-origin" });
    if (!res.ok) setError(`Couldn't disconnect ${app.name}. Try again.`);
    await load();
  }

  return (
    <Card className="flex flex-col gap-3">
      <section aria-label="Connected apps" className="flex flex-col gap-3">
        <h2 className="font-semibold">Connected apps</h2>
        {apps?.length === 0 && <p className="text-sm text-muted">No apps connected.</p>}
        {apps?.map((app) => (
          <div key={app.clientId} className="flex items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="truncate font-medium">{app.name}</p>
              <p className="text-xs text-muted">
                {app.scopes.includes("liftlog:write") ? "Reads your data and edits routines" : "Reads your data"} · since{" "}
                {new Date(app.connectedAt).toLocaleDateString(undefined, { day: "numeric", month: "short" })}
              </p>
            </div>
            <button onClick={() => disconnect(app)} className="shrink-0 rounded-lg bg-surface-2 px-3 py-2 text-sm font-semibold text-danger">
              Disconnect
            </button>
          </div>
        ))}
        {error && <p role="alert" className="text-sm text-danger">{error}</p>}
        <div className="rounded-xl bg-surface-2 p-3">
          <p className="text-xs text-muted">Connect Claude: add a custom connector with this URL</p>
          <div className="mt-1 flex items-center gap-2">
            <code className="min-w-0 flex-1 truncate text-sm">{mcpUrl}</code>
            <button
              onClick={async () => {
                await navigator.clipboard?.writeText(mcpUrl);
                setCopied(true);
              }}
              className="shrink-0 text-sm font-semibold text-accent"
            >
              {copied ? "Copied" : "Copy"}
            </button>
          </div>
        </div>
      </section>
    </Card>
  );
}
