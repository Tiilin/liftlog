import { useState, type ReactNode } from "react";
import { authClient } from "./auth-client";
import { signOut } from "./session";
import { ConnectedApps } from "./ConnectedApps";
import { InviteFriends } from "./InviteFriends";
import { NotificationSettings } from "./NotificationSettings";
import { ExportData } from "./export/ExportData";
import { db } from "./data/db";
import { getDefaultRest, REST_CHOICES, setDefaultRest } from "./data/rest";
import { offerStretch } from "./data/stretch-run";
import { setPlateCalculator, setRestWarning, setRewards, setShowRpe, usePlateCalculator, useRestWarning, useRewards, useShowRpe } from "./data/settings";
import { setProgression, useProgression } from "./data/progression";
import { PLATE_CHOICES_KG, setBarKg, setPlatesKg, usePlateSettings } from "./data/plates";
import { usePlaces } from "./data/places";
import { publishSummary, updateSettings, useSharingSettings } from "./data/social";
import { useThemeChoice, type ThemeChoice } from "./theme";
import { getSyncStatus, pendingCount, syncNow } from "./data/sync";
import { useLiveQuery } from "dexie-react-hooks";
import { formatDuration, formatKg, parseDecimal } from "./workout/format";
import { BellIcon, ChevronDown, ChevronLeft, ChevronRight, DatabaseIcon, DumbbellIcon, MoonIcon, SparklesIcon, UserIcon, UsersIcon } from "./icons";
import { navigate, usePath } from "./router";
import { InstallApp } from "./InstallApp";
import { ChangeEmail } from "./ChangeEmail";
import { DeleteAccount } from "./DeleteAccount";
import { SignedInDevices } from "./SignedInDevices";
import { AllInvites } from "./AllInvites";
import { PasskeySetup } from "./PasskeySetup";
import { capitalized, unlockName } from "./device";
import { choices, FIELD, SheetSelect } from "./sheet";
import { Button, Card, SWITCH } from "./ui";
import { confirmDialog } from "./dialog";
import { WhatsNewPage } from "./WhatsNew";
import { GarminPage } from "./garmin/GarminPage";

type Props = { email: string; userId: string };

/** The groups on the Settings menu, each its own page at /settings/<slug>. */
const SECTIONS = [
  { slug: "workouts", title: "Workouts", hint: "Goal, equipment, rest timer, RPE", icon: <DumbbellIcon /> },
  { slug: "friends", title: "Friends & privacy", hint: "What friends see, invites", icon: <UsersIcon /> },
  { slug: "notifications", title: "Notifications", hint: "Requests, reminders, summary", icon: <BellIcon /> },
  { slug: "appearance", title: "Appearance", hint: "Light or dark", icon: <MoonIcon /> },
  { slug: "data", title: "Data", hint: "Sync, import from Hevy, export", icon: <DatabaseIcon /> },
  { slug: "account", title: "Account", hint: "Email, sign-in, devices, connected apps", icon: <UserIcon /> },
  { slug: "whats-new", title: "What's new", hint: "The latest changes in Crosscut", icon: <SparklesIcon /> },
] as const;

type Slug = (typeof SECTIONS)[number]["slug"];

/** Account and app settings (the gear on the profile page): a menu of groups, each on its own page. */
export function Settings(props: Props) {
  const path = usePath();
  const section = SECTIONS.find((s) => path === `/settings/${s.slug}`);
  if (path === "/settings/account/delete") {
    return (
      <Page title="Delete account" back="/settings/account" backLabel="Back to account">
        <DeleteAccount email={props.email} userId={props.userId} />
      </Page>
    );
  }
  if (path === "/settings/account/email") {
    return (
      <Page title="Change email" back="/settings/account" backLabel="Back to account">
        <ChangeEmail email={props.email} />
      </Page>
    );
  }
  if (path === "/settings/garmin") {
    return (
      <Page title="Garmin" back="/settings/data" backLabel="Back to data">
        <GarminPage userId={props.userId} />
      </Page>
    );
  }
  if (!section) return <SettingsMenu />;
  return (
    <Page title={section.title} back="/settings" backLabel="Back to settings">
      <SectionBody slug={section.slug} {...props} />
    </Page>
  );
}

function SettingsMenu() {
  return (
    <Page title="Settings" back="/profile" backLabel="Back to profile">
      <InstallApp />
      <nav aria-label="Settings" className="overflow-hidden rounded-2xl bg-surface">
        <ul className="divide-y divide-border">
          {SECTIONS.map((s) => (
            <li key={s.slug}>
              <button onClick={() => navigate(`/settings/${s.slug}`)} className="flex w-full items-center gap-4 px-5 py-4 text-left active:bg-surface-2">
                <span className="shrink-0 text-accent">{s.icon}</span>
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="font-semibold">{s.title}</span>
                  <span className="truncate text-sm text-muted">{s.hint}</span>
                </span>
                <span className="shrink-0 text-muted"><ChevronRight /></span>
              </button>
            </li>
          ))}
        </ul>
      </nav>
    </Page>
  );
}

function Page({ title, back, backLabel, children }: { title: string; back: string; backLabel: string; children: ReactNode }) {
  return (
    <main className="mx-auto flex max-w-md flex-col gap-4 px-4 pb-28 pt-4">
      <header className="flex items-center gap-1">
        <button onClick={() => (history.length > 1 ? history.back() : navigate(back))} data-back className="-ml-2 flex items-center text-accent" aria-label={backLabel}>
          <ChevronLeft />
        </button>
        <h1 className="text-2xl font-bold">{title}</h1>
      </header>
      {children}
    </main>
  );
}

function GarminLink() {
  return (
    <button onClick={() => navigate("/settings/garmin")} className="flex items-center gap-4 rounded-2xl bg-surface p-5 text-left active:bg-surface-2">
      <span className="min-w-0 flex-1">
        <span className="block font-semibold">Garmin</span>
        <span className="block text-sm text-muted">Get runs, rides, swims, skiing and more from your watch.</span>
      </span>
      <span className="shrink-0 text-muted"><ChevronRight /></span>
    </button>
  );
}

function SectionBody({ slug, email, userId }: Props & { slug: Slug }) {
  switch (slug) {
    case "workouts":
      return <WorkoutSettings userId={userId} />;
    case "friends":
      return (
        <>
          <SharingSettings userId={userId} />
          <InviteFriends userId={userId} />
          <AllInvites />
        </>
      );
    case "notifications":
      return <NotificationSettings />;
    case "appearance":
      return <AppearanceSettings />;
    case "data":
      return (
        <>
          <SyncCard userId={userId} />
          <GarminLink />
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
        </>
      );
    case "whats-new":
      return <WhatsNewPage />;
    case "account":
      return (
        <>
          <Card className="flex items-center justify-between gap-4">
            <div className="min-w-0">
              <p className="text-sm text-muted">Signed in as</p>
              <p className="truncate font-medium">{email}</p>
            </div>
            <button onClick={() => navigate("/settings/account/email")} aria-label="Change email" className="shrink-0 rounded-lg bg-surface-2 px-3 py-2 text-sm font-semibold text-accent active:bg-border">
              Change
            </button>
          </Card>
          <Passkeys email={email} />
          <SignedInDevices />
          <ConnectedApps />
          <Button variant="secondary" onClick={() => void signOut()}>Sign out</Button>
          <button onClick={() => navigate("/settings/account/delete")} className="py-2 text-sm font-semibold text-danger">Delete account</button>
        </>
      );
  }
}

/** Account settings change what friends see, so republish the summary after each change. */
async function changeSettings(userId: string, patch: Parameters<typeof updateSettings>[1]) {
  await updateSettings(db, patch);
  await publishSummary(db, userId).catch(() => undefined);
}

/** A labelled row with a control on the right (switch, select, input). */
function Row({ id, title, text, children }: { id: string; title: string; text: string; children: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-4">
      <label htmlFor={id} className="flex flex-col">
        <span className="font-semibold">{title}</span>
        <span className="text-sm text-muted">{text}</span>
      </label>
      {children}
    </div>
  );
}

const WEEKLY_GOALS = [1, 2, 3, 4, 5, 6, 7];
const restLabel = (sec: number) => (sec === 0 ? "Off" : formatDuration(sec));

function WorkoutSettings({ userId }: { userId: string }) {
  const showRpe = useShowRpe();
  const rewards = useRewards();
  const stretch = offerStretch.use();
  const progression = useProgression();
  const restWarning = useRestWarning();
  const sharing = useSharingSettings(db);
  const defaultRest = useLiveQuery(() => getDefaultRest(db), []);
  const plates = usePlateSettings(db);
  const platesOn = usePlateCalculator();
  const places = usePlaces(userId);
  return (
    <>
      <Card>
        <Row id="weekly-goal" title="Weekly goal" text="Workouts per week that keep your week streak going.">
          <SheetSelect
            id="weekly-goal"
            label="Weekly goal"
            sections={[{ items: choices(WEEKLY_GOALS, sharing.weeklyGoal, (n) => `${n} / week`) }]}
            onSelect={(n) => void changeSettings(userId, { weeklyGoal: n })}
            className={FIELD}
          >
            <span>{sharing.weeklyGoal} / week</span>
            <ChevronDown />
          </SheetSelect>
        </Row>
      </Card>
      <button onClick={() => navigate("/places")} className="flex items-center gap-4 rounded-2xl bg-surface p-5 text-left active:bg-surface-2">
        <span className="min-w-0 flex-1">
          <span className="block font-semibold">Where you train</span>
          <span className="block text-sm text-muted">{places?.length ? places.map((p) => p.name).join(", ") : "Your equipment and weights, at home and at the gym."}</span>
        </span>
        <span className="shrink-0 text-muted"><ChevronRight /></span>
      </button>
      <Card className="flex flex-col gap-4">
        <Row id="default-rest" title="Default rest timer" text="Starts when you complete a set. Change it per exercise with the Rest chip.">
          <SheetSelect
            id="default-rest"
            label="Default rest timer"
            sections={[{ items: choices<number>(REST_CHOICES, defaultRest ?? -1, restLabel) }]}
            onSelect={(sec) => setDefaultRest(db, sec)}
            className={FIELD}
          >
            <span>{defaultRest == null ? "…" : restLabel(defaultRest)}</span>
            <ChevronDown />
          </SheetSelect>
        </Row>
        <Row id="rest-warning" title="10-second warning" text="A short beep when 10 seconds of rest are left.">
          <input id="rest-warning" type="checkbox" role="switch" checked={restWarning} onChange={(e) => setRestWarning(e.target.checked)} className={SWITCH} />
        </Row>
      </Card>
      <Card className="flex flex-col gap-4">
        <Row id="progression" title="Smart progression" text="Suggests weight and reps for your routines from how last time went.">
          <input id="progression" type="checkbox" role="switch" checked={progression} onChange={(e) => void setProgression(e.target.checked)} className={SWITCH} />
        </Row>
        <Row id="rpe" title="Track RPE" text="Rate how hard each set felt (1–10). Optional.">
          <input id="rpe" type="checkbox" role="switch" checked={showRpe} onChange={(e) => setShowRpe(e.target.checked)} className={SWITCH} />
        </Row>
        <Row id="rewards" title="Rewards" text="Celebrate sets that beat last time and new personal records, with a sound.">
          <input id="rewards" type="checkbox" role="switch" checked={rewards} onChange={(e) => setRewards(e.target.checked)} className={SWITCH} />
        </Row>
        {/* It is offered on the finish page, which comes with Rewards. */}
        {rewards && <Row id="stretch" title="Offer stretching" text="About five minutes for what you trained, when you finish a workout.">
          <input id="stretch" type="checkbox" role="switch" checked={stretch} onChange={(e) => void offerStretch.set(e.target.checked)} className={SWITCH} />
        </Row>}
      </Card>
      <Card className="flex flex-col gap-3">
        <Row id="plate-calculator" title="Plate calculator" text="Tap the plate icon on a barbell set to see what to load.">
          <input id="plate-calculator" type="checkbox" role="switch" checked={platesOn} onChange={(e) => void setPlateCalculator(e.target.checked)} className={SWITCH} />
        </Row>
        {platesOn && plates && !places?.some((p) => p.gear.includes("barbell")) && (
          <>
            <Row id="bar-weight" title="Bar weight" text="In kg, used by the plate calculator.">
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
            </Row>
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
          </>
        )}
      </Card>
    </>
  );
}

function SharingSettings({ userId }: { userId: string }) {
  const sharing = useSharingSettings(db);
  const change = (patch: Parameters<typeof updateSettings>[1]) => changeSettings(userId, patch);
  return (
    <Card className="flex flex-col gap-4">
      <Row id="share-profile" title="Share with friends" text="Streak, weekly goal, badges, and your workouts: when, where if you say so, name, exercises, sets and how long. For runs, rides, walks and swims also the distance. On the WOD of the day also your result and the weights you used. Otherwise never weights, reps or notes.">
        <input id="share-profile" type="checkbox" role="switch" checked={sharing.shareProfile} onChange={(e) => void change({ shareProfile: e.target.checked })} className={SWITCH} />
      </Row>
      <Row id="share-records" title="Include personal records" text="Your heaviest set on the three lifts you train most.">
        <input
          id="share-records"
          type="checkbox"
          role="switch"
          disabled={!sharing.shareProfile}
          checked={sharing.shareProfile && sharing.shareRecords}
          onChange={(e) => void change({ shareRecords: e.target.checked })}
          className={SWITCH}
        />
      </Row>
    </Card>
  );
}

function AppearanceSettings() {
  const [theme, setTheme] = useThemeChoice();
  return (
    <Card className="flex flex-col gap-3">
      <span id="appearance" className="font-semibold">Theme</span>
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
  );
}

function SyncCard({ userId }: { userId: string }) {
  const sync = useLiveQuery(async () => ({ ...(await getSyncStatus(db)), pending: await pendingCount(db, userId) }), [userId]);
  const [syncing, setSyncing] = useState(false);
  return (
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
  );
}

function Passkeys({ email }: { email: string }) {
  const passkeys = authClient.useListPasskeys();
  const unlock = unlockName();
  const [message, setMessage] = useState<string | null>(null);

  async function removePasskey(id: string, name: string) {
    if (!(await confirmDialog({ title: `Remove the passkey "${name}"?`, message: "You can't sign in with it afterwards.", confirmLabel: "Remove passkey", destructive: true }))) return;
    const res = await authClient.passkey.deletePasskey({ id });
    if (res?.error) setMessage(res.error.message ?? "Could not remove the passkey");
    else {
      setMessage("Passkey removed.");
      await passkeys.refetch();
    }
  }

  if (passkeys.isPending) return null;
  return (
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
        <p className="text-sm text-muted">Skip the email code and sign in with a passkey.</p>
      )}
      <p className="text-xs text-muted">{capitalized(unlock)} doesn't work here? Passkeys belong to one web address – set one up again for this one.</p>
      <PasskeySetup email={email} label={`Set up ${unlock} on this device`} variant={passkeys.data?.length ? "secondary" : "primary"} onAdded={() => void passkeys.refetch()} />
      {message && <p role="status" className="text-sm text-muted">{message}</p>}
    </Card>
  );
}
