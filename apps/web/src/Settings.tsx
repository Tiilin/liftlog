import { useState } from "react";
import { authClient } from "./auth-client";
import { signOut } from "./session";
import { ConnectedApps } from "./ConnectedApps";
import { InviteFriends } from "./InviteFriends";
import { NotificationSettings } from "./NotificationSettings";
import { ExportData } from "./export/ExportData";
import { db } from "./data/db";
import { getDefaultRest, REST_CHOICES, setDefaultRest } from "./data/rest";
import { setRestWarning, setRewards, setShowRpe, useRestWarning, useRewards, useShowRpe } from "./data/settings";
import { PLATE_CHOICES_KG, setBarKg, setPlatesKg, usePlateSettings } from "./data/plates";
import { publishSummary, updateSettings, useSharingSettings } from "./data/social";
import { useThemeChoice, type ThemeChoice } from "./theme";
import { getSyncStatus, pendingCount, syncNow } from "./data/sync";
import { useLiveQuery } from "dexie-react-hooks";
import { formatDuration, formatKg, parseDecimal } from "./workout/format";
import { ChevronLeft } from "./icons";
import { navigate } from "./router";
import { InstallApp } from "./InstallApp";
import { capitalized, deviceName, unlockName } from "./device";
import { Button, Card } from "./ui";

/** Account and app settings (the gear on the profile page). */
export function Settings({ email, userId }: { email: string; userId: string }) {
  const passkeys = authClient.useListPasskeys();
  const unlock = unlockName();
  const [message, setMessage] = useState<string | null>(null);
  const showRpe = useShowRpe();
  const rewards = useRewards();
  const restWarning = useRestWarning();
  const [theme, setTheme] = useThemeChoice();
  const sharing = useSharingSettings(db);
  const weeklyGoal = sharing.weeklyGoal;
  const changeSharing = async (patch: Parameters<typeof updateSettings>[1]) => {
    await updateSettings(db, patch);
    await publishSummary(db, userId).catch(() => undefined);
  };
  const defaultRest = useLiveQuery(() => getDefaultRest(db), []);
  const plates = usePlateSettings(db);
  const sync = useLiveQuery(async () => ({ ...(await getSyncStatus(db)), pending: await pendingCount(db, userId) }), [userId]);
  const [syncing, setSyncing] = useState(false);

  async function addPasskey() {
    // Passkeys are bound to the domain, so name them after it to tell old ones apart.
    const res = await authClient.passkey.addPasskey({ name: `${deviceName()} · ${location.hostname}` });
    if (res?.error) setMessage(res.error.message ?? `Could not add ${unlock}`);
    else {
      setMessage(`${capitalized(unlock)} sign-in is set up on this device.`);
      await passkeys.refetch();
    }
  }

  async function removePasskey(id: string, name: string) {
    if (!confirm(`Remove the passkey "${name}"? You can't sign in with it afterwards.`)) return;
    const res = await authClient.passkey.deletePasskey({ id });
    if (res?.error) setMessage(res.error.message ?? "Could not remove the passkey");
    else {
      setMessage("Passkey removed.");
      await passkeys.refetch();
    }
  }

  return (
    <main className="mx-auto flex max-w-md flex-col gap-4 px-4 pb-28 pt-4">
      <header className="flex items-center gap-1">
        <button onClick={() => (history.length > 1 ? history.back() : navigate("/profile"))} className="-ml-2 flex items-center text-accent" aria-label="Back to profile">
          <ChevronLeft />
        </button>
        <h1 className="text-2xl font-bold">Settings</h1>
      </header>
      <Card>
        <p className="text-sm text-muted">Signed in as</p>
        <p className="font-medium">{email}</p>
      </Card>
      <InstallApp />
      {!passkeys.isPending && (
        <Card className="flex flex-col gap-3">
          <h2 className="text-lg font-semibold">{capitalized(unlock)}</h2>
          {passkeys.data?.length ? (
            <ul aria-label="Passkeys" className="flex flex-col gap-2">
              {passkeys.data.map((p) => {
                const name = p.name || "Passkey";
                return (
                  <li key={p.id} className="flex items-center justify-between gap-3 text-sm">
                    <span className="min-w-0">
                      <span className="block truncate font-medium">{name}</span>
                      {p.createdAt && <span className="text-xs text-muted">Added {new Date(p.createdAt).toLocaleDateString()}</span>}
                    </span>
                    <button onClick={() => removePasskey(p.id, name)} aria-label={`Remove ${name}`} className="shrink-0 text-sm font-semibold text-danger">
                      Remove
                    </button>
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="text-sm text-muted">Skip the email link and sign in with a passkey.</p>
          )}
          <p className="text-xs text-muted">{capitalized(unlock)} doesn't work here? Passkeys belong to one web address – set one up again for this one.</p>
          <Button variant={passkeys.data?.length ? "secondary" : "primary"} onClick={addPasskey}>Set up {unlock} on this device</Button>
          {message && <p role="status" className="text-sm text-muted">{message}</p>}
        </Card>
      )}
      <Card className="flex items-center justify-between gap-4">
        <div className="flex min-w-0 flex-col" role="status" aria-label="Sync status">
          <span className="font-semibold">Sync</span>
          <span className="text-sm text-muted">
            {sync?.lastError
              ? `Not synced: ${sync.lastError}`
              : sync?.pending
                ? `${sync.pending} ${sync.pending === 1 ? "change" : "changes"} waiting to sync`
                : sync?.lastSyncedAt
                  ? `Up to date · ${new Date(sync.lastSyncedAt).toLocaleString(undefined, { dateStyle: "short", timeStyle: "short" })}`
                  : "Not synced yet"}
          </span>
        </div>
        <button
          disabled={syncing}
          onClick={async () => {
            setSyncing(true);
            await syncNow(db, userId);
            setSyncing(false);
          }}
          className="shrink-0 rounded-lg bg-surface-2 px-3 py-2 text-sm font-semibold disabled:opacity-50"
        >
          {syncing ? "Syncing…" : "Sync now"}
        </button>
      </Card>
      <Card className="flex items-center justify-between gap-4">
        <label htmlFor="weekly-goal" className="flex flex-col">
          <span className="font-semibold">Weekly goal</span>
          <span className="text-sm text-muted">Workouts per week that keep your week streak going.</span>
        </label>
        <select
          id="weekly-goal"
          value={weeklyGoal}
          onChange={(e) => void changeSharing({ weeklyGoal: Number(e.target.value) })}
          className="rounded-lg bg-surface-2 px-3 py-2 text-base"
        >
          {[1, 2, 3, 4, 5, 6, 7].map((n) => (
            <option key={n} value={n}>{n} / week</option>
          ))}
        </select>
      </Card>
      <Card className="flex flex-col gap-4">
        <div className="flex items-center justify-between gap-4">
          <label htmlFor="share-profile" className="flex flex-col">
            <span className="font-semibold">Share with friends</span>
            <span className="text-sm text-muted">Streak, weekly goal, workout count, badges and your last workout's day and name. Never sets, notes or times.</span>
          </label>
          <input id="share-profile" type="checkbox" role="switch" checked={sharing.shareProfile} onChange={(e) => void changeSharing({ shareProfile: e.target.checked })} className="h-6 w-11 shrink-0 cursor-pointer appearance-none rounded-full bg-surface-2 transition before:block before:h-5 before:w-5 before:translate-x-0.5 before:rounded-full before:bg-white before:shadow before:transition checked:bg-emerald-500 checked:before:translate-x-[1.375rem] disabled:opacity-40" />
        </div>
        <div className="flex items-center justify-between gap-4">
          <label htmlFor="share-records" className="flex flex-col">
            <span className="font-semibold">Include personal records</span>
            <span className="text-sm text-muted">Your heaviest set on the three lifts you train most.</span>
          </label>
          <input id="share-records" type="checkbox" role="switch" disabled={!sharing.shareProfile} checked={sharing.shareProfile && sharing.shareRecords} onChange={(e) => void changeSharing({ shareRecords: e.target.checked })} className="h-6 w-11 shrink-0 cursor-pointer appearance-none rounded-full bg-surface-2 transition before:block before:h-5 before:w-5 before:translate-x-0.5 before:rounded-full before:bg-white before:shadow before:transition checked:bg-emerald-500 checked:before:translate-x-[1.375rem] disabled:opacity-40" />
        </div>
      </Card>
      <NotificationSettings />
      <Card className="flex flex-col gap-3">
        <span id="appearance" className="font-semibold">Appearance</span>
        <div role="radiogroup" aria-labelledby="appearance" className="grid grid-cols-3 gap-1 rounded-xl bg-surface-2 p-1">
          {(["system", "light", "dark"] as ThemeChoice[]).map((c) => (
            <button
              key={c}
              role="radio"
              aria-checked={theme === c}
              onClick={() => setTheme(c)}
              className={`rounded-lg py-2 text-sm font-semibold ${theme === c ? "bg-surface text-fg shadow-sm" : "text-muted"}`}
            >
              {{ system: "System", light: "Light", dark: "Dark" }[c]}
            </button>
          ))}
        </div>
      </Card>
      <Card className="flex items-center justify-between gap-4">
        <label htmlFor="rpe" className="flex flex-col">
          <span className="font-semibold">Track RPE</span>
          <span className="text-sm text-muted">Rate how hard each set felt (1–10). Optional.</span>
        </label>
        <input
          id="rpe"
          type="checkbox"
          role="switch"
          checked={showRpe}
          onChange={(e) => setShowRpe(e.target.checked)}
          className="h-6 w-11 shrink-0 cursor-pointer appearance-none rounded-full bg-surface-2 transition before:block before:h-5 before:w-5 before:translate-x-0.5 before:rounded-full before:bg-white before:shadow before:transition checked:bg-emerald-500 checked:before:translate-x-[1.375rem]"
        />
      </Card>
      <Card className="flex items-center justify-between gap-4">
        <label htmlFor="rewards" className="flex flex-col">
          <span className="font-semibold">Rewards</span>
          <span className="text-sm text-muted">Celebrate sets that beat last time and new personal records, with a sound.</span>
        </label>
        <input
          id="rewards"
          type="checkbox"
          role="switch"
          checked={rewards}
          onChange={(e) => setRewards(e.target.checked)}
          className="h-6 w-11 shrink-0 cursor-pointer appearance-none rounded-full bg-surface-2 transition before:block before:h-5 before:w-5 before:translate-x-0.5 before:rounded-full before:bg-white before:shadow before:transition checked:bg-emerald-500 checked:before:translate-x-[1.375rem]"
        />
      </Card>
      <Card className="flex items-center justify-between gap-4">
        <label htmlFor="default-rest" className="flex flex-col">
          <span className="font-semibold">Default rest timer</span>
          <span className="text-sm text-muted">Starts when you complete a set. Change per exercise under ⋯.</span>
        </label>
        <select
          id="default-rest"
          value={defaultRest ?? ""}
          onChange={(e) => setDefaultRest(db, Number(e.target.value))}
          className="rounded-lg bg-surface-2 px-3 py-2 text-base"
        >
          {REST_CHOICES.map((sec) => (
            <option key={sec} value={sec}>{sec === 0 ? "Off" : formatDuration(sec)}</option>
          ))}
        </select>
      </Card>
      <Card className="flex items-center justify-between gap-4">
        <label htmlFor="rest-warning" className="flex flex-col">
          <span className="font-semibold">10-second warning</span>
          <span className="text-sm text-muted">A short beep when 10 seconds of rest are left.</span>
        </label>
        <input
          id="rest-warning"
          type="checkbox"
          role="switch"
          checked={restWarning}
          onChange={(e) => setRestWarning(e.target.checked)}
          className="h-6 w-11 shrink-0 cursor-pointer appearance-none rounded-full bg-surface-2 transition before:block before:h-5 before:w-5 before:translate-x-0.5 before:rounded-full before:bg-white before:shadow before:transition checked:bg-emerald-500 checked:before:translate-x-[1.375rem]"
        />
      </Card>
      {plates && (
        <Card className="flex flex-col gap-3">
          <div className="flex items-center justify-between gap-4">
            <label htmlFor="bar-weight" className="flex flex-col">
              <span className="font-semibold">Plate calculator</span>
              <span className="text-sm text-muted">Bar weight in kg. Tap the plate icon on a barbell set to see what to load.</span>
            </label>
            <input
              id="bar-weight"
              aria-label="Bar weight in kg"
              inputMode="decimal"
              key={plates.barKg}
              defaultValue={formatKg(plates.barKg)}
              onBlur={(e) => {
                const kg = parseDecimal(e.target.value);
                if (kg != null && kg !== plates.barKg) void setBarKg(db, kg);
                else e.target.value = formatKg(plates.barKg);
              }}
              onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
              className="w-20 shrink-0 rounded-lg bg-surface-2 px-3 py-2 text-center text-base font-semibold"
            />
          </div>
          <span id="available-plates" className="text-sm text-muted">Available plates (kg)</span>
          <div role="group" aria-labelledby="available-plates" className="flex flex-wrap gap-2">
            {PLATE_CHOICES_KG.map((p) => {
              const on = plates.platesKg.includes(p);
              return (
                <button
                  key={p}
                  aria-pressed={on}
                  aria-label={`${formatKg(p)} kg plate`}
                  onClick={() => void setPlatesKg(db, on ? plates.platesKg.filter((x) => x !== p) : [...plates.platesKg, p])}
                  className={`min-w-12 rounded-lg px-3 py-2 text-sm font-semibold tabular-nums ${on ? "bg-emerald-500 text-white" : "bg-surface-2 text-muted"}`}
                >
                  {formatKg(p)}
                </button>
              );
            })}
          </div>
        </Card>
      )}
      <Card className="flex items-center justify-between gap-4">
        <div className="flex flex-col">
          <span className="font-semibold">Import from Hevy</span>
          <span className="text-sm text-muted">Bring your workout history over from a Hevy export.</span>
        </div>
        <button onClick={() => navigate("/import")} className="shrink-0 rounded-lg bg-surface-2 px-3 py-2 font-semibold text-accent active:bg-border">
          Import
        </button>
      </Card>
      <ExportData userId={userId} />
      <InviteFriends userId={userId} />
      <ConnectedApps />
      <Button variant="secondary" onClick={() => void signOut()}>Sign out</Button>
    </main>
  );
}
