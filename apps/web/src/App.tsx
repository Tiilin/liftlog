import { useEffect, useState } from "react";
import { useSystemThemeFollow } from "./theme";
import { db } from "./data/db";
import { checkForUpdate } from "./data/app-update";
import { syncExercises } from "./data/sync-exercises";
import { garmin } from "./data/garmin";
import { afterSync } from "./data/social";
import { setSyncRequester, syncNow } from "./data/sync";
import { HistoryTab } from "./history/HistoryTab";
import { MyExercises } from "./profile/MyExercises";
import { WorkoutDetail } from "./history/WorkoutDetail";
import { ExerciseDetail } from "./library/ExerciseDetail";
import { Library } from "./library/Library";
import { Join, Joined } from "./Join";
import { Login } from "./Login";
import { PasskeyOffer } from "./PasskeyOffer";
import { passkeyOffered } from "./data/account";
import { useAppSession } from "./session";
import { OAuthConsent } from "./oauth/OAuthConsent";
import { OAuthLogin } from "./oauth/OAuthLogin";
import { AchievementsPage } from "./achievements/AchievementsPage";
import { Celebration } from "./achievements/Celebration";
import { ImportHevy } from "./import/ImportHevy";
import { FriendActivity } from "./friends/FriendActivity";
import { FriendProfile } from "./friends/FriendProfile";
import { FriendTreePage } from "./friends/FriendTree";
import { FriendsNotifications } from "./friends/FriendsNotifications";
import { FriendsPage } from "./friends/FriendsPage";
import { ReviewWorkout } from "./friends/ReviewWorkout";
import { BodyWeightPage } from "./profile/BodyWeightPage";
import { Profile } from "./profile/Profile";
import { Statistics } from "./profile/Statistics";
import { WeekPage } from "./profile/WeekPage";
import { RingMark } from "./tree/Rings";
import { RingJourney } from "./tree/RingJourney";
import { Settings } from "./Settings";
import { RoutineEditor } from "./routines/RoutineEditor";
import { RoutinesPage } from "./routines/RoutinesPage";
import { PlacesPage } from "./places/PlacesPage";
import { usePath } from "./router";
import { GoalsPage } from "./goals/GoalPage";
import { TrainingPage } from "./training/TrainingPage";
import { SessionsPage } from "./session/SessionBuilder";
import { TabBar } from "./TabBar";
import { UpdateScreen, useMustUpdate } from "./WhatsNew";
import { WodsPage } from "./wod/WodsPage";
import { Workout } from "./Workout";
import { RestTimerBar } from "./workout/RestTimerBar";

export function App() {
  useSystemThemeFollow();
  // OAuth pages for MCP clients (Claude) render outside the normal app shell.
  if (window.location.pathname === "/oauth/login") return <OAuthLogin />;
  if (window.location.pathname === "/oauth/consent") return <OAuthConsent />;
  return <MainApp />;
}

function MainApp() {
  const session = useAppSession();
  const invitation = usePath().match(/^\/join\/([\w.-]+)$/)?.[1];
  const [, rerender] = useState(0);
  if (session.status === "pending") return <div role="status" aria-label="Loading" className="flex h-full items-center justify-center text-accent"><RingMark growing className="h-16 w-16" /></div>;
  if (session.status === "signedOut") return invitation ? <Join token={invitation} /> : <Login unreachable={session.unreachable} />;
  const { user, offline } = session;
  if (passkeyOffered()) return <PasskeyOffer onDone={() => rerender((n) => n + 1)} />;
  if (invitation) return <Joined />;
  return (
    <>
      {offline && (
        <p role="status" className="bg-surface-2 px-4 pt-[max(env(safe-area-inset-top),0.5rem)] pb-2 text-center text-sm text-muted">
          Can't reach Crosscut right now. Your workouts are saved on this phone and sync later.
        </p>
      )}
      <SignedIn userId={user.id} email={user.email} name={user.name} />
    </>
  );
}

function SignedIn({ userId, email, name }: { userId: string; email: string; name: string | null }) {
  const path = usePath();
  const [syncing, setSyncing] = useState(true);
  const [syncError, setSyncError] = useState<string | null>(null);
  const mustUpdate = useMustUpdate(userId);

  useEffect(() => {
    let cancelled = false;
    let lastSync = 0;
    const syncData = () => {
      lastSync = Date.now();
      void syncNow(db, userId)
        .catch(() => undefined)
        .then(() => afterSync(db, userId))
        .then(() => garmin.check(db, userId))
        .catch(() => undefined); // Garmin or the API asleep: asked again next time
    };
    const run = () => {
      setSyncing(true);
      syncExercises(db)
        .then(() => !cancelled && setSyncError(null))
        .catch((e: unknown) => !cancelled && setSyncError(e instanceof Error ? e.message : String(e)))
        .finally(() => !cancelled && setSyncing(false));
      syncData();
    };
    // Resuming the app counts as "app start", at most every 5 minutes. No polling.
    const onVisible = () => {
      if (document.visibilityState !== "visible" || Date.now() - lastSync <= 5 * 60_000) return;
      run(); // the library too, in case its last check failed; it is skipped when fresh
      checkForUpdate();
    };
    let debounce: ReturnType<typeof setTimeout> | undefined;
    setSyncRequester(() => {
      clearTimeout(debounce);
      debounce = setTimeout(syncData, 1500);
    });
    run();
    window.addEventListener("online", run);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      cancelled = true;
      clearTimeout(debounce);
      setSyncRequester(null);
      window.removeEventListener("online", run);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [userId]);

  const detail = path.match(/^\/exercises\/([0-9a-f-]{36})$/)?.[1];
  const workoutId = path.match(/^\/workouts\/([0-9a-f-]{36})$/)?.[1];
  const reviewId = path.match(/^\/friends\/workouts\/([0-9a-f-]{36})$/)?.[1];
  const friendTree = decodeURIComponent(path).match(/^\/friends\/([^/]+)\/tree(?:\/(\d{4}))?$/);
  const friendPath = decodeURIComponent(path).match(/^\/friends\/([^/]+)(?:\/activities(?:\/([0-9a-f-]{36}))?)?$/);
  const routineMatch = path.match(/^\/routines\/(new|[0-9a-f-]{36})$/)?.[1];

  /** The session builder, once the kind is chosen. */
  const building = /^\/sessions\/new\/(crossfit|draft|mix|wod|warmup|skill|cooldown|circuit\/.)/.test(path);
  const editingPlace = /^\/(places\/.|programs\/new-place)/.test(path);

  // Pages that hold changes not saved yet are left alone; the update waits until you go on.
  if (mustUpdate && !routineMatch && !reviewId && !editingPlace && !building && !path.startsWith("/import")) return <UpdateScreen />;

  return (
    <>
      {detail ? (
        <ExerciseDetail id={detail} userId={userId} syncing={syncing} />
      ) : routineMatch ? (
        <RoutineEditor
          // A new page per URL: going from a friend's routine to "Save as my own copy" must not reuse its loaded state.
          key={path + location.search}
          id={routineMatch === "new" ? null : routineMatch}
          userId={userId}
          fromWorkoutId={routineMatch === "new" ? new URLSearchParams(location.search).get("from") : null}
          copyFromId={routineMatch === "new" ? new URLSearchParams(location.search).get("copy") : null}
        />
      ) : path.startsWith("/places") ? (
        <PlacesPage userId={userId} />
      ) : path.startsWith("/wods") ? (
        <WodsPage userId={userId} path={path} />
      ) : path.startsWith("/sessions/new") ? (
        <SessionsPage userId={userId} path={path} />
      ) : path.startsWith("/sessions") ? (
        <RoutinesPage key="session" userId={userId} of="session" />
      ) : path.startsWith("/goals/") ? (
        <GoalsPage userId={userId} path={path} />
      ) : path.startsWith("/training") ? (
        <TrainingPage userId={userId} path={path} />
      ) : path.startsWith("/routines") ? (
        <RoutinesPage key="routine" userId={userId} of="routine" />
      ) : workoutId ? (
        <WorkoutDetail id={workoutId} userId={userId} />
      ) : path.startsWith("/history") ? (
        <HistoryTab userId={userId} />
      ) : path.startsWith("/my-exercises") ? (
        <MyExercises userId={userId} />
      ) : path.startsWith("/exercises") ? (
        <Library syncing={syncing} syncError={syncError} userId={userId} />
      ) : path.startsWith("/settings") ? (
        <Settings email={email} userId={userId} />
      ) : path === "/tree" ? (
        <RingJourney userId={userId} />
      ) : path.startsWith("/week") ? (
        <WeekPage userId={userId} />
      ) : path.startsWith("/statistics") ? (
        <Statistics userId={userId} />
      ) : reviewId ? (
        <ReviewWorkout key={path + location.search} userId={userId} workoutId={reviewId} keepBoth={new URLSearchParams(location.search).get("keep") === "both"} />
      ) : friendTree ? (
        <FriendTreePage userId={userId} friendId={friendTree[1]!} year={friendTree[2] ? Number(friendTree[2]) : null} />
      ) : path === "/friends/notifications" ? (
        <FriendsNotifications userId={userId} />
      ) : friendPath?.[2] ? (
        <FriendActivity userId={userId} friendId={friendPath[1]!} workoutId={friendPath[2]} />
      ) : friendPath ? (
        <FriendProfile userId={userId} friendId={friendPath[1]!} tab={path.endsWith("/activities") ? "activities" : "overview"} />
      ) : path.startsWith("/friends") ? (
        <FriendsPage userId={userId} />
      ) : path.startsWith("/import") ? (
        <ImportHevy userId={userId} />
      ) : path.startsWith("/achievements") ? (
        <AchievementsPage userId={userId} group={path.split("/")[2]} />
      ) : path.startsWith("/body-weight") ? (
        <BodyWeightPage userId={userId} />
      ) : path.startsWith("/calendar") ? (
        <RingJourney userId={userId} close />
      ) : path.startsWith("/profile") ? (
        <Profile email={email} userId={userId} name={name} tab={path === "/profile/activities" ? "activities" : "overview"} />
      ) : (
        <Workout userId={userId} email={email} />
      )}
      <RestTimerBar />
      <Celebration userId={userId} />
      {/* The editors have unsaved changes, and Cancel and Save of their own. */}
      {!routineMatch && !editingPlace && !building && <TabBar path={path} userId={userId} />}
    </>
  );
}
