import type { SignedInDevice } from "@liftlog/shared";
import { useCallback, useEffect, useState } from "react";
import { fetchDevices, signOutDevice, signOutOtherDevices } from "./data/account-security";
import { apiErrorText } from "./data/api";
import { describeDevice } from "./device";
import { confirmDialog } from "./dialog";
import { Button, Card } from "./ui";

const OFFLINE = "Can't reach Crosscut right now. Try again in a minute.";

function lastActive(iso: string, now = new Date()): string {
  const at = new Date(iso);
  const days = Math.round((new Date(now).setHours(0, 0, 0, 0) - new Date(at).setHours(0, 0, 0, 0)) / 86_400_000);
  if (days <= 0) return "Active today";
  if (days === 1) return "Active yesterday";
  return `Active ${at.toLocaleDateString(undefined, { day: "numeric", month: "short" })}`;
}

/** Where the account is signed in, with a way to sign out a lost or old phone. */
export function SignedInDevices() {
  const [devices, setDevices] = useState<SignedInDevice[] | null>(null);
  const [message, setMessage] = useState<{ text: string; error?: boolean } | null>(null);

  const load = useCallback(async () => {
    try {
      setDevices(await fetchDevices());
    } catch (e) {
      setMessage({ text: apiErrorText(e, "Couldn't load your devices.", OFFLINE), error: true });
    }
  }, []);

  useEffect(() => {
    // Fetch-on-mount; setState happens after the request resolves.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  async function remove(ask: { title: string; confirmLabel: string }, act: () => Promise<void>, done: string) {
    if (!(await confirmDialog({ ...ask, message: "It happens the next time Crosscut is online there. Signing in again takes Face ID or a code from your email.", destructive: true }))) return;
    setMessage(null);
    try {
      await act();
    } catch (e) {
      return setMessage({ text: apiErrorText(e, "Couldn't sign it out. Try again.", OFFLINE), error: true });
    }
    await load();
    setMessage({ text: done });
  }

  const others = devices?.filter((d) => !d.current) ?? [];
  return (
    <Card>
      <section aria-label="Where you're signed in" className="flex flex-col gap-3">
        <h2 className="font-semibold">Where you're signed in</h2>
        {devices && (
          <ul aria-label="Devices" className="flex flex-col gap-3">
            {devices.map((d) => {
              const name = describeDevice(d.userAgent);
              return (
                <li key={d.id} className="flex min-h-9 items-center justify-between gap-3">
                  <span className="min-w-0">
                    <span className="block truncate font-medium">{name}</span>
                    <span className={`text-xs ${d.current ? "font-semibold text-accent" : "text-muted"}`}>{d.current ? "This device" : lastActive(d.lastActiveAt)}</span>
                  </span>
                  {!d.current && (
                    <button
                      onClick={() => void remove({ title: `Sign out ${name}?`, confirmLabel: "Sign out" }, () => signOutDevice(d.id), `${name} is signed out.`)}
                      aria-label={`Sign out ${name}`}
                      className="shrink-0 rounded-lg bg-surface-2 px-3 py-2 text-sm font-semibold text-danger active:bg-border"
                    >
                      Sign out
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
        )}
        {others.length > 1 && (
          <Button variant="secondary" onClick={() => void remove({ title: "Sign out all other devices?", confirmLabel: "Sign out all others" }, signOutOtherDevices, "Only this device is signed in now.")}>
            Sign out all other devices
          </Button>
        )}
        {message && <p role={message.error ? "alert" : "status"} className={`text-sm ${message.error ? "text-danger" : "text-muted"}`}>{message.text}</p>}
      </section>
    </Card>
  );
}
