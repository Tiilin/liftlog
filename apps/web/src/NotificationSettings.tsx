import type { NotificationSettings as Prefs, NotificationType } from "@liftlog/shared";
import { useEffect, useState } from "react";
import {
  currentSubscription,
  deviceTimeZone,
  disablePush,
  enablePush,
  fetchNotificationSettings,
  fetchPushConfig,
  pushSupport,
  saveNotificationSettings,
} from "./data/notifications";
import { Button, Card } from "./ui";

const SWITCH =
  "h-6 w-11 shrink-0 cursor-pointer appearance-none rounded-full bg-surface-2 transition before:block before:h-5 before:w-5 before:translate-x-0.5 before:rounded-full before:bg-white before:shadow before:transition checked:bg-emerald-500 checked:before:translate-x-[1.375rem] disabled:opacity-40";

const TYPES: { type: NotificationType; title: string; text: string }[] = [
  { type: "friends", title: "Friend requests", text: "When someone wants to be friends, or says yes to you." },
  { type: "nudges", title: "Streak reminders", text: "Wednesday or Saturday evening, only when your weekly goal or streak needs a workout." },
  { type: "summary", title: "Friday summary", text: "Your week's highlights on Friday afternoon." },
];

type State =
  | { kind: "loading" }
  | { kind: "offline" }
  | { kind: "needs-install" }
  | { kind: "unsupported" }
  | { kind: "not-configured" }
  | { kind: "ready"; publicKey: string; prefs: Prefs; enabledHere: boolean };

/** Settings → Notifications: enable push on this device (from a tap) and choose the types. */
export function NotificationSettings() {
  const [state, setState] = useState<State>({ kind: "loading" });
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const support = pushSupport();
      if (support !== "supported") return setState({ kind: support });
      try {
        const [publicKey, prefs, sub] = await Promise.all([fetchPushConfig(), fetchNotificationSettings(), currentSubscription().catch(() => null)]);
        if (cancelled) return;
        if (!publicKey) return setState({ kind: "not-configured" });
        // Keep the account's time zone in step with the device, so scheduled pushes land at local times.
        let current = prefs;
        if (sub && prefs.timeZone !== deviceTimeZone()) current = await saveNotificationSettings({ timeZone: deviceTimeZone() }).catch(() => prefs);
        if (!cancelled) setState({ kind: "ready", publicKey, prefs: current, enabledHere: !!sub });
      } catch {
        if (!cancelled) setState({ kind: "offline" });
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  async function enable(publicKey: string, prefs: Prefs) {
    setBusy(true);
    setMessage(null);
    try {
      const permission = await enablePush(publicKey);
      if (permission !== "granted") {
        setMessage(permission === "denied" ? "Notifications are blocked. Allow them for Liftlog in your phone's Settings → Notifications." : "Notifications weren't turned on.");
        return;
      }
      // First time on: turn every type on; the toggles below can turn them off again.
      const firstTime = !prefs.friends && !prefs.nudges && !prefs.summary;
      const next = await saveNotificationSettings({ ...(firstTime && { friends: true, nudges: true, summary: true }), timeZone: deviceTimeZone() });
      setState({ kind: "ready", publicKey, prefs: next, enabledHere: true });
    } catch {
      setMessage("Couldn't turn on notifications. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  async function disable(publicKey: string, prefs: Prefs) {
    setBusy(true);
    await disablePush().catch(() => undefined);
    setState({ kind: "ready", publicKey, prefs, enabledHere: false });
    setBusy(false);
  }

  async function toggle(type: NotificationType, on: boolean) {
    if (state.kind !== "ready") return;
    setState({ ...state, prefs: { ...state.prefs, [type]: on } });
    try {
      const prefs = await saveNotificationSettings({ [type]: on });
      setState((s) => (s.kind === "ready" ? { ...s, prefs } : s));
    } catch {
      setState((s) => (s.kind === "ready" ? { ...s, prefs: { ...s.prefs, [type]: !on } } : s));
      setMessage("Couldn't save. Check your connection and try again.");
    }
  }

  return (
    <Card className="flex flex-col gap-3">
      <h2 id="notifications" className="font-semibold">Notifications</h2>
      {state.kind === "loading" && <p className="text-sm text-muted">Loading…</p>}
      {state.kind === "offline" && <p className="text-sm text-muted">Connect to the internet to change notifications.</p>}
      {state.kind === "unsupported" && <p className="text-sm text-muted">This browser can't show notifications.</p>}
      {state.kind === "not-configured" && <p className="text-sm text-muted">Notifications aren't set up on the server yet.</p>}
      {state.kind === "needs-install" && (
        <p className="text-sm text-muted">
          To get notifications on iPhone, add Liftlog to your Home Screen first: tap Share, then <strong>Add to Home Screen</strong>, and open Liftlog from there.
        </p>
      )}
      {state.kind === "ready" && !state.enabledHere && (
        <>
          <p className="text-sm text-muted">Friend requests, a nudge when your streak needs a workout, and a feel-good summary on Fridays.</p>
          <Button disabled={busy} onClick={() => void enable(state.publicKey, state.prefs)}>
            {busy ? "Turning on…" : "Enable notifications"}
          </Button>
        </>
      )}
      {state.kind === "ready" && state.enabledHere && (
        <>
          <div role="group" aria-labelledby="notifications" className="flex flex-col gap-4">
            {TYPES.map((t) => (
              <div key={t.type} className="flex items-center justify-between gap-4">
                <label htmlFor={`notify-${t.type}`} className="flex flex-col">
                  <span className="font-medium">{t.title}</span>
                  <span className="text-sm text-muted">{t.text}</span>
                </label>
                <input id={`notify-${t.type}`} type="checkbox" role="switch" checked={state.prefs[t.type]} onChange={(e) => void toggle(t.type, e.target.checked)} className={SWITCH} />
              </div>
            ))}
          </div>
          <button disabled={busy} onClick={() => void disable(state.publicKey, state.prefs)} className="self-start text-sm font-semibold text-muted">
            Turn off on this device
          </button>
        </>
      )}
      {message && <p role="status" className="text-sm text-muted">{message}</p>}
    </Card>
  );
}
