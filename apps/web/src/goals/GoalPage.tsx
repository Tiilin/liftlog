import { formatElapsed, type RaceGoal, type TrainingProfile } from "@liftlog/shared";
import { useLiveQuery } from "dexie-react-hooks";
import { useState, type ReactNode } from "react";
import { BadgeMedal, type BadgeArtKey } from "../badge-art";
import { db } from "../data/db";
import { currentGoal, dayKey, daysBetween, goalPlan, isRace, footing, mondayOf, weekOf, weeksLeft, withGoal } from "../data/goal-plan";
import { goalDistance, goalName, goalPace, km } from "../data/goal-week";
import { evidenceFor } from "../data/plan-evidence";
import { workoutFacts, type WorkoutFacts } from "../data/profile-stats";
import { requestSync } from "../data/sync";
import { useToday } from "../data/today";
import { saveTrainingProfile, sportOf, useTrainingProfile } from "../data/training-profile";
import { confirmDialog } from "../dialog";
import { CheckIcon, ChevronRight } from "../icons";
import { PageHeader } from "../profile/PageHeader";
import { navigate } from "../router";
import { Sheet } from "../sheet";
import { PlanEvidence } from "../training/PlanEvidence";
import { SPORT_TEXT } from "../training/text";
import { Button } from "../ui";
import { GoalSetup } from "./GoalSetup";
import { dayText, GoalWay, longDay, PHASE_TEXT, phaseText, Phases } from "./GoalWay";
import { liftPlanNow } from "../data/block-plan";
import { meetName } from "./LiftWay";
import { MeetPages } from "./MeetPage";
import { secondsOf, TimeFields, typed } from "./TimeFields";

const ART: Record<RaceGoal["sport"], BadgeArtKey> = { running: "shoe", cycling: "bike", swimming: "goggles", skiing: "trophy" };

export const saveGoalList = async (userId: string, profile: TrainingProfile, goals: RaceGoal[]) => {
  await saveTrainingProfile(db, userId, { ...profile, goals });
  requestSync();
};
const put = (userId: string, profile: TrainingProfile, goal: RaceGoal) => saveGoalList(userId, profile, (profile.goals ?? []).map((g) => (g.id === goal.id ? goal : g)));

/** "20 weeks left", "4 days left", "Today" */
export function leftText(goal: Pick<RaceGoal, "date">, today: string): string {
  const days = daysBetween(today, goal.date);
  if (days < 0) return dayText(goal.date);
  if (days === 0) return "Today";
  if (days === 1) return "Tomorrow";
  return days < 14 ? `${days} days left` : `${weeksLeft(goal, today)} weeks left`;
}

/** /goals/new/<step>, /goals/<id> and /goals/<id>/edit/<step> */
export function GoalsPage({ userId, path }: { userId: string; path: string }) {
  const profile = useTrainingProfile(userId);
  const [, , id, step, edit] = path.split("/");
  if (profile === undefined) return null;
  if (id === "meet") return <MeetPages userId={userId} profile={profile} path={path} />;
  if (id === "new") return <GoalSetup key={path} userId={userId} profile={profile} step={(step ?? "sport") as "sport"} editing={null} />;
  const goal = profile?.goals?.find((g) => g.id === id);
  if (!profile || !goal) return <main className="mx-auto flex max-w-md flex-col gap-4 px-4 pb-28 pt-4"><PageHeader title="Goal" /><p className="text-muted">This goal isn't here any more.</p></main>;
  if (step === "edit") return <GoalSetup key={path} userId={userId} profile={profile} step={(edit ?? "way") as "way"} editing={goal} />;
  return <GoalView userId={userId} profile={profile} goal={goal} />;
}

function GoalView({ userId, profile, goal }: { userId: string; profile: TrainingProfile; goal: RaceGoal }) {
  const today = useToday();
  const facts = useLiveQuery(() => workoutFacts(db, userId), [userId]);
  if (!facts) return null;
  const plan = goalPlan(goal, today, footing(facts, goal.sport, mondayOf(today)));
  const week = weekOf(plan, today);
  const current = currentGoal(profile, today);
  // A meet that comes before the race has the plan until it is over.
  const meet = liftPlanNow(profile, today)?.meet ?? null;
  const waits = !goal.result && goal.date > today && (meet !== null || (current !== null && current.id !== goal.id));
  const seconds = goal.result?.seconds;
  const since = facts.filter((f) => sportOf(f) === goal.sport && dayKey(new Date(f.workout.startedAt)) >= goal.createdOn && dayKey(new Date(f.workout.startedAt)) <= goal.date);
  const total = since.reduce((n, f) => n + (f.logged?.set.distanceM ?? 0), 0);
  const rows: [string, string, string][] = [["distance", "Distance", goalDistance(goal)], ["day", "Day", dayText(goal.date, true)], ["time", "Goal", goal.targetSeconds ? `${formatElapsed(goal.targetSeconds * 1000)} (${goalPace(goal)})` : "Getting to the finish"]];
  return (
    <main className="mx-auto flex max-w-md flex-col gap-4 px-4 pb-28 pt-4">
      <PageHeader title={goalName(goal)} />
      <p className="-mt-3 text-muted">{goal.name.trim() ? `${goalDistance(goal)} · ` : ""}{longDay(goal.date)}</p>
      {goal.result ? (
        <section aria-label="Result" className="flex flex-col items-center rounded-2xl bg-surface p-6 text-center">
          <BadgeMedal art={ART[goal.sport]} tier="gold" className="h-28 w-28" />
          <h2 className="mt-3 text-2xl font-bold">You did it</h2>
          {seconds && <p className="mt-1 text-3xl font-bold tabular-nums">{formatElapsed(seconds * 1000)}</p>}
          {seconds && goal.targetSeconds && seconds <= goal.targetSeconds && <p className="mt-1 font-semibold text-good">{formatElapsed(goal.targetSeconds * 1000)} was the goal</p>}
          <p className="mt-2 text-muted">{since.length} {since.length === 1 ? "session" : "sessions"} and {km(total)} of {SPORT_TEXT[goal.sport].label.toLowerCase()} since you set the goal.</p>
          {week?.phase === "after" || week?.phase === "race" ? <p className="mt-3 text-muted">Your plan has easy weeks now. Then it goes back to your usual training{(profile.goals ?? []).some((g) => !g.result && g.date > today) ? ", or on to your next goal" : ""}.</p> : null}
        </section>
      ) : goal.date <= today ? (
        <HowDidItGo userId={userId} profile={profile} goal={goal} facts={facts} />
      ) : (
        <section aria-label="Countdown" className="rounded-2xl bg-surface p-4">
          <p className="text-3xl font-bold">{leftText(goal, today)}</p>
          <p className="mt-1 text-muted"><span className="font-semibold text-fg">{waits ? "Waiting for its turn" : week ? (week.easy ? "Easier week" : phaseText(plan, week.phase).label) : `The plan starts ${dayText(plan.startsOn, true)}`}.</span> {waits ? `Your plan is for ${meet ? meetName(meet) : goalName(current!)} now.${meet ? " This one is next, when that is done." : ""}` : week ? (week.easy ? "Less than last week, so your body can catch up." : phaseText(plan, week.phase).about) : PHASE_TEXT.wait.about}</p>
          {waits && !meet && <Button variant="secondary" className="mt-3" onClick={() => void saveGoalList(userId, profile, withGoal(profile.goals, goal, true))}>Train for this one instead</Button>}
        </section>
      )}
      {!plan.enough && !goal.result && goal.date > today && !waits && (
        <section aria-label="A kinder plan" className="rounded-2xl bg-surface p-4">
          <h2 className="font-semibold">Give yourself more room?</h2>
          <p className="mt-1 text-sm text-muted">From where you are now there are few weeks for {km(goal.distanceM)}. Life happens. A shorter distance or a later day is a goal just as good, and so is taking it slowly on the day.</p>
          <Button variant="secondary" className="mt-3" onClick={() => navigate(`/goals/${goal.id}/edit/way`)}>See what fits</Button>
        </section>
      )}
      <section aria-label="Week by week" className="rounded-2xl bg-surface p-4">
        <h2 className="mb-2 font-semibold">Longest session, week by week</h2>
        <GoalWay key={today} plan={plan} facts={facts} today={today} />
        {!goal.result && <p className="mt-3 text-sm text-muted">Missed a week or did more than planned? The rest is worked out again from where you are.</p>}
      </section>
      {!goal.result && <section aria-label="The parts" className="rounded-2xl bg-surface p-4"><Phases plan={plan} today={today} /></section>}
      {!goal.result && <PlanEvidence list={evidenceFor(goal.sport)} />}
      {!goal.result && goal.date > today && (
        <ul aria-label="Your answers" className="divide-y divide-border overflow-hidden rounded-2xl bg-surface">
          {rows.map(([step, label, value]) => (
            <li key={step}>
              <button onClick={() => navigate(`/goals/${goal.id}/edit/${step}`)} className="flex w-full items-center gap-3 px-4 py-3.5 text-left active:bg-surface-2">
                <span className="shrink-0 font-medium">{label}</span>
                <span className="min-w-0 flex-1 text-right text-sm text-muted">{value}</span>
                <span className="shrink-0 text-muted"><ChevronRight /></span>
              </button>
            </li>
          ))}
        </ul>
      )}
      <button
        onClick={() => void confirmDialog({ title: "Remove this goal?", message: "Your plan goes back to your usual training. Everything you have done stays.", confirmLabel: "Remove", destructive: true }).then(async (yes) => {
          if (!yes) return;
          await saveGoalList(userId, profile, (profile.goals ?? []).filter((g) => g.id !== goal.id));
          navigate("/training", { replace: true });
        })}
        className="w-full py-2 text-sm font-semibold text-danger"
      >
        Remove goal
      </button>
    </main>
  );
}

/** On the day and after it, until there is an answer. */
export function HowDidItGo({ userId, profile, goal, facts }: { userId: string; profile: TrainingProfile; goal: RaceGoal; facts: readonly WorkoutFacts[] }) {
  const today = useToday();
  const logged = facts.find((f) => isRace(goal, f))?.logged?.set.durationSeconds ?? null;
  const [open, setOpen] = useState<"done" | "not" | null>(null);
  const [time, setTime] = useState(() => typed(null));
  const shown = time.h || time.min || time.s ? time : typed(logged);
  const isToday = goal.date === today;
  const finish = async () => {
    await put(userId, profile, { ...goal, result: { seconds: secondsOf(shown) || null } });
    setOpen(null);
    navigate(`/goals/${goal.id}`);
  };
  return (
    <section aria-label="How did it go" className="rounded-2xl bg-surface p-4">
      <h2 className="text-xl font-bold">{isToday && !logged ? "Today is the day" : "How did it go?"}</h2>
      <p className="mt-1 text-muted">{isToday && !logged ? `${goalName(goal)}. You have done the work, now enjoy it. Come back here afterwards.` : logged ? `${goalName(goal)}, ${formatElapsed(logged * 1000)}. Well done!` : `${goalName(goal)} was ${daysBetween(goal.date, today) === 1 ? "yesterday" : `on ${dayText(goal.date)}`}.`}</p>
      <div className="mt-4 grid grid-cols-2 gap-2.5">
        <Button variant="secondary" onClick={() => setOpen("not")}>It didn't happen</Button>
        <Button onClick={() => setOpen("done")}>I did it</Button>
      </div>
      {open === "done" && (
        <Sheet label="You did it" title="You did it!" onClose={() => setOpen(null)}>
          <p className="mb-3 px-1 text-muted">Your time, if you have one.</p>
          <TimeFields value={shown} onChange={setTime} />
          <Button className="mt-4" onClick={() => void finish()}>Save</Button>
        </Sheet>
      )}
      {open === "not" && (
        <Sheet label="It didn't happen" title="That happens to everyone" onClose={() => setOpen(null)}>
          <p className="mb-4 px-1 text-muted">What you trained is still yours. Pick a new day when you feel like it, and the plan starts from where you are.</p>
          <div className="flex flex-col gap-2">
            <Button onClick={() => navigate(`/goals/${goal.id}/edit/day`)}>Pick a new day</Button>
            <Button variant="secondary" onClick={() => void saveGoalList(userId, profile, (profile.goals ?? []).filter((g) => g.id !== goal.id)).then(() => { setOpen(null); navigate("/", { replace: true }); })}>Let this one go</Button>
          </div>
        </Sheet>
      )}
    </section>
  );
}

/** One goal in a list or a card: what, when, and how far on the way. */
export function GoalRow({ goal, today, note, className = "" }: { goal: RaceGoal; today: string; note?: ReactNode; className?: string }) {
  const whole = Math.max(1, daysBetween(goal.createdOn, goal.date));
  const gone = goal.result ? 1 : Math.min(1, Math.max(0, daysBetween(goal.createdOn, today) / whole));
  return (
    <button onClick={() => navigate(`/goals/${goal.id}`)} aria-label={`Goal: ${goalName(goal)}`} className={`flex w-full items-center gap-3 px-4 py-3.5 text-left active:bg-surface-2 ${className}`}>
      <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${goal.result ? "bg-good/15 text-good" : "bg-accent/15 text-accent"}`}>{goal.result ? <CheckIcon /> : SPORT_TEXT[goal.sport].icon}</span>
      <span className="min-w-0 flex-1">
        <span className="flex items-baseline justify-between gap-2">
          <span className="truncate font-semibold">{goalName(goal)}</span>
          <span className="shrink-0 text-sm text-muted">{goal.result ? (goal.result.seconds ? formatElapsed(goal.result.seconds * 1000) : dayText(goal.date)) : leftText(goal, today)}</span>
        </span>
        {note && <span className="block text-sm text-muted">{note}</span>}
        {!goal.result && <span aria-hidden="true" className="mt-2 block h-1.5 overflow-hidden rounded-full bg-surface-2"><span className="block h-full rounded-full bg-accent" style={{ width: `${Math.max(3, gone * 100)}%` }} /></span>}
      </span>
      <span className="shrink-0 text-muted"><ChevronRight /></span>
    </button>
  );
}
