import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { apiErrorText } from "../data/api";
import { db } from "../data/db";
import { garmin, useGarmin, useGarminWaiting, type Found } from "../data/garmin";
import { confirmDialog } from "../dialog";
import { CircleCheckIcon, WatchIcon } from "../icons";
import { Button, Card, SWITCH } from "../ui";
import { FoundList, useChoice } from "./FoundList";

const KEY_URL = "https://connect.garmin.com/app/settings/personalApiToken";
const count = (n: number) => `${n} ${n === 1 ? "activity" : "activities"}`;
const NO_ANSWER = "Couldn't reach Garmin right now. Try again in a moment.";

/** Settings → Garmin: connect with a key of your own, choose what to bring over, and look after the connection. */
export function GarminPage({ userId }: { userId: string }) {
  const state = useGarmin(userId);
  const waiting = useGarminWaiting(userId);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    let gone = false;
    garmin.check(db, userId, true).catch((e: unknown) => !gone && setError(apiErrorText(e, NO_ANSWER, NO_ANSWER)));
    return () => void (gone = true);
  }, [userId]);

  async function disconnect() {
    if (!(await confirmDialog({ title: "Disconnect Garmin?", message: "Liftlog forgets your key. Activities you already have stay.", confirmLabel: "Disconnect", destructive: true }))) return;
    setError(null);
    await garmin.disconnect(db).then(() => setMessage(null), () => setError("Couldn't disconnect. Try again."));
  }

  if (!state) return <p role="status" className="text-sm text-muted">{error ?? "Loading…"}</p>;
  if (state.status === "unavailable") return <p className="text-sm text-muted">Garmin isn't available for your account yet.</p>;
  if (state.status !== "on") return <Connect userId={userId} renew={state.status === "expired"} />;
  return (
    <>
      {waiting.length > 0 ? (
        <Choose userId={userId} found={waiting} onDone={(added) => setMessage(added ? `${count(added)} in Liftlog` : null)} />
      ) : (
        <Card className="flex items-center gap-4">
          <span className="shrink-0 text-emerald-500"><CircleCheckIcon size={36} strokeWidth={2} /></span>
          <div role="status">
            <p className="font-semibold">{message ?? "Garmin is connected"}</p>
            <p className="text-sm text-muted">New runs, rides, walks and swims come in when you open Liftlog.</p>
          </div>
        </Card>
      )}
      <Card className="flex items-center justify-between gap-4">
        <label htmlFor="garmin-auto" className="flex flex-col">
          <span className="font-semibold">Add new activities automatically</span>
          <span className="text-sm text-muted">Turn off to be asked first.</span>
        </label>
        <input
          id="garmin-auto"
          type="checkbox"
          role="switch"
          checked={state.auto}
          onChange={(e) => { setError(null); garmin.setAuto(db, userId, e.target.checked).catch(() => setError("Couldn't save that. Try again.")); }}
          className={SWITCH}
        />
      </Card>
      <Card className="flex flex-col gap-1">
        <p className="font-semibold">Your key</p>
        <p className="text-sm text-muted">Garmin emails you about a week before it runs out. Liftlog tells you when it's time for a new one.</p>
      </Card>
      {error && <p role="alert" className="text-sm text-danger">{error}</p>}
      <button onClick={() => void disconnect()} className="py-2 text-sm font-semibold text-danger">Disconnect Garmin</button>
    </>
  );
}

function Choose({ userId, found, onDone }: { userId: string; found: Found[]; onDone: (added: number) => void }) {
  const { off, chosen, saving, error, toggle, answer } = useChoice(userId, found);
  return (
    <Card>
      <h2 className="text-lg font-semibold">From the last 30 days</h2>
      <p className="text-sm text-muted">They count towards your weekly goal and streak, like any workout.</p>
      <div className="my-1"><FoundList found={found} off={off} onToggle={toggle} /></div>
      {error && <p role="alert" className="mb-2 text-sm text-danger">{error}</p>}
      <Button disabled={saving} onClick={() => void answer(chosen).then((ok) => ok && onDone(chosen.length))}>{chosen.length ? `Add ${count(chosen.length)}` : "Skip these"}</Button>
    </Card>
  );
}

function Connect({ userId, renew }: { userId: string; renew: boolean }) {
  const [key, setKey] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function connect(e: FormEvent) {
    e.preventDefault();
    if (!key.trim()) return setError("Paste your key first.");
    setBusy(true);
    try {
      await garmin.connect(db, userId, key.trim());
      window.scrollTo(0, 0);
    } catch (err) {
      setError(apiErrorText(err, "Garmin didn't accept the key. Copy it again and try once more.", NO_ANSWER));
      setBusy(false);
    }
  }

  return (
    <>
      <Card className="flex items-center gap-4">
        <span className="shrink-0 text-accent"><WatchIcon size={36} /></span>
        <div>
          <p className="font-semibold">{renew ? "Time for a new key" : "Runs, rides, walks and swims from your watch"}</p>
          <p className="text-sm text-muted">{renew ? "Garmin keys last a year at most. Make a new one the same way and paste it here." : "Distance, time, heart rate and climb come in by themselves. Strength workouts you keep logging here."}</p>
        </div>
      </Card>
      <Card>
        <ol className="flex flex-col gap-5">
          <Step n={1} title="Sign in to Garmin Connect">
            The button takes you straight to the page for keys.
            <a href={KEY_URL} target="_blank" rel="noreferrer" className="mt-2 block rounded-xl bg-surface-2 px-4 py-3 text-center font-semibold text-accent active:bg-border">Open the key page</a>
          </Step>
          <Step n={2} title="Create a key">
            Tap Create Key, accept the terms and choose one year. Copy the key before you go on: Garmin shows it only once.
          </Step>
          <Step n={3} title="Paste it here">
            <form onSubmit={connect} className="mt-2 flex flex-col gap-2">
              <input
                aria-label="Garmin key"
                value={key}
                onChange={(e) => { setKey(e.target.value); setError(null); }}
                placeholder="Your key"
                autoComplete="off"
                autoCapitalize="off"
                spellCheck={false}
                className="w-full rounded-xl bg-surface-2 px-3 py-3 text-base text-fg outline-none placeholder:text-muted focus:ring-2 focus:ring-accent"
              />
              {error && <p role="alert" className="text-sm text-danger">{error}</p>}
              <Button type="submit" disabled={busy}>{busy ? "Checking…" : "Connect"}</Button>
            </form>
          </Step>
        </ol>
      </Card>
      <p className="px-1 text-sm text-muted">The key can only read your Garmin data. It is kept safe on the server, never shown to friends, and you can disconnect any time.</p>
    </>
  );
}

function Step({ n, title, children }: { n: number; title: string; children: ReactNode }) {
  return (
    <li className="flex gap-3">
      <span aria-hidden="true" className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-surface-2 text-sm font-bold">{n}</span>
      <div className="min-w-0 flex-1">
        <h2 className="font-semibold">{title}</h2>
        <div className="text-sm text-muted">{children}</div>
      </div>
    </li>
  );
}
