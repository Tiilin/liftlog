import type { AllInvitesResponse } from "@liftlog/shared";
import { useCallback, useEffect, useState } from "react";
import { fetchAllInvites, fetchMe, removeInvite, setFriendsCanInvite } from "./data/admin";
import { confirmDialog } from "./dialog";
import { Card, SWITCH } from "./ui";

const day = (iso: string) => new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "short" });

/** Admin-only: who invited whom, and the switch that lets everyone invite. Not cached; it needs the server anyway. */
export function AllInvites() {
  const [all, setAll] = useState<AllInvitesResponse | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      if ((await fetchMe()).isAdmin) setAll(await fetchAllInvites());
    } catch {
      /* server asleep or offline: the card shows next time */
    }
  }, []);

  useEffect(() => {
    // Fetch-on-mount; setState happens after the request resolves.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  if (!all) return null;

  async function allow(on: boolean) {
    setError(null);
    setAll((a) => a && { ...a, friendsCanInvite: on });
    try {
      await setFriendsCanInvite(on);
    } catch {
      setAll((a) => a && { ...a, friendsCanInvite: !on });
      setError("Couldn't save that. Try again when you're online.");
    }
  }

  async function remove(id: string, email: string) {
    if (!(await confirmDialog({ title: `Remove the invite for ${email}?`, confirmLabel: "Remove invite", destructive: true }))) return;
    setError(null);
    await removeInvite(id).catch(() => setError("Couldn't remove the invite. Try again when you're online."));
    await load();
  }

  return (
    <Card>
      <section aria-label="Everyone's invites" className="flex flex-col gap-4">
        <div className="flex items-center justify-between">
          <h2 className="font-semibold">Everyone's invites</h2>
          <span className="rounded-full bg-accent/20 px-2 py-0.5 text-xs font-semibold text-accent">Admin</span>
        </div>
        <div className="flex items-center justify-between gap-4">
          <label htmlFor="friends-can-invite" className="flex flex-col">
            <span className="font-medium">Everyone can invite</span>
            <span className="text-sm text-muted">Off: only you can. Invites already sent still work.</span>
          </label>
          <input id="friends-can-invite" type="checkbox" role="switch" checked={all.friendsCanInvite} onChange={(e) => void allow(e.target.checked)} className={SWITCH} />
        </div>
        {error && <p role="alert" className="text-sm text-danger">{error}</p>}
        <ul aria-label="Everyone's invites" className="flex flex-col gap-3">
          {all.invites.map((i) => (
            <li key={i.id} className="flex items-center justify-between gap-3 text-sm">
              <span className="min-w-0">
                <span className="block truncate">{i.email}</span>
                <span className="text-xs text-muted">
                  {i.joinedAt ? `Joined ${day(i.joinedAt)}` : `Invited ${day(i.createdAt)}`} · by {i.invitedBy ?? "a former member"}
                </span>
              </span>
              {!i.joinedAt && (
                <button onClick={() => void remove(i.id, i.email)} aria-label={`Remove the invite for ${i.email}`} className="shrink-0 text-sm font-semibold text-danger">
                  Remove
                </button>
              )}
            </li>
          ))}
        </ul>
      </section>
    </Card>
  );
}
