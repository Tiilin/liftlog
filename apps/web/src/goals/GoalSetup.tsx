import { GOAL_SPORTS, formatElapsed, type GoalSport, type RaceGoal, type TrainingProfile } from "@liftlog/shared";
import { useLiveQuery } from "dexie-react-hooks";
import { useState, type ReactNode } from "react";
import { db } from "../data/db";
import { addDays, daysBetween, DISTANCES, goalPlan, kinder, likelySeconds, footing, longestBefore, MAX_GOAL_KM, startFrom, weekOf, weeksLeft, withGoal } from "../data/goal-plan";
import { goalDistance, goalName, goalPace, km } from "../data/goal-week";
import { evidenceFor } from "../data/plan-evidence";
import { workoutFacts } from "../data/profile-stats";
import { currentMeet } from "../data/block-plan";
import { requestSync } from "../data/sync";
import { useToday } from "../data/today";
import { saveTrainingProfile, seasonOf } from "../data/training-profile";
import { partOf, SKI_SEASON } from "../data/season";
import { dayChoices, shareDays, sportsNow } from "../data/training-week";
import { ChevronLeft, DumbbellIcon } from "../icons";
import { navigate } from "../router";
import { goalForSetup, Row } from "../training/SetupPage";
import { PlanEvidence } from "../training/PlanEvidence";
import { SPORT_TEXT } from "../training/text";
import { Button } from "../ui";
import { Segments } from "../wod/parts";
import { parseDecimal } from "../workout/format";
import { dayText, GoalWay, longDay, Phases } from "./GoalWay";
import { meetName } from "./LiftWay";
import { secondsOf, TimeFields, typed } from "./TimeFields";

const STEPS = ["sport", "distance", "day", "time", "way"] as const;
type Step = (typeof STEPS)[number];
type Draft = Partial<Pick<RaceGoal, "sport" | "distanceM" | "date">> & { name: string; targetSeconds: number | null };

/** Kept between the questions, since each has a path of its own. */
let unsaved: { id: string | null; draft: Draft } | null = null;
const keep = (d: typeof unsaved) => {
  unsaved = d;
};

const FIELD = "w-full rounded-2xl bg-surface px-4 py-4 text-lg text-fg outline-none placeholder:text-muted focus:ring-2 focus:ring-accent";

/** /goals/new/<step>: one question per screen, then the way there. With a goal, one of them is answered again. */
export function GoalSetup({ userId, profile, step, editing }: { userId: string; profile: TrainingProfile | null; step: Step; editing: RaceGoal | null }) {
  const today = useToday();
  const facts = useLiveQuery(() => workoutFacts(db, userId), [userId]);
  const [draft, setDraft] = useState<Draft>(() => (unsaved && unsaved.id === (editing?.id ?? null) && step !== "sport" ? unsaved.draft : editing ?? { name: "", targetSeconds: null }));
  const set = (patch: Partial<Draft>) => {
    const d = { ...draft, ...patch };
    keep({ id: editing?.id ?? null, draft: d });
    setDraft(d);
  };
  const [own, setOwn] = useState("");
  const [timed, setTimed] = useState(draft.targetSeconds !== null);
  const [time, setTime] = useState(() => typed(draft.targetSeconds));
  const [first, setFirst] = useState(true);
  const [lately, setLately] = useState("");
  const [days, setDays] = useState<number | null>(null);
  if (!facts) return null;
  const at = STEPS.indexOf(step);
  const go = (s: Step) => navigate(editing ? `/goals/${editing.id}/edit/${s}` : `/goals/new/${s}`);
  /** When only one answer is changed, the new way there is all that comes after it. */
  const next = () => go(editing ? "way" : STEPS[at + 1]!);

  const frame = (title: string, hint: string | null, body: ReactNode, button?: { label: string; ok: boolean; run: () => void }) => (
    <main className="mx-auto flex max-w-md flex-col gap-3 px-4 pb-44 pt-4">
      <header className="flex items-center gap-3">
        <button onClick={() => (history.length > 1 ? history.back() : navigate("/profile"))} data-back className="-ml-2 flex items-center text-accent" aria-label="Back"><ChevronLeft /></button>
        {!editing && (
          <div role="img" aria-label={`Step ${at + 1} of ${STEPS.length}`} className="flex flex-1 gap-1.5 pr-4">
            {STEPS.map((s, i) => <span key={s} className={`h-1.5 flex-1 rounded-full ${i <= at ? "bg-accent" : "bg-surface-2"}`} />)}
          </div>
        )}
      </header>
      <h1 className="mt-3 text-3xl font-bold leading-tight">{title}</h1>
      {hint && <p className="-mt-1 text-muted">{hint}</p>}
      <div className="mt-2 flex flex-col gap-2.5">{body}</div>
      {button && (
        <div className="fixed inset-x-0 z-20 mx-auto max-w-md px-4" style={{ bottom: "calc(var(--tab-bar-bottom) + 5rem)" }}>
          <Button className="shadow-lg shadow-black/30 disabled:bg-surface-2 disabled:text-muted disabled:opacity-100" disabled={!button.ok} onClick={button.run}>{button.label}</Button>
        </div>
      )}
    </main>
  );

  // Opened in the middle, for example after a reload: start over.
  const { sport } = draft;
  const missing = (step !== "sport" && !sport) || (at > 1 && !draft.distanceM) || (at > 2 && !draft.date);
  if (step === "sport" || missing || !sport)
    return frame("What do you want to train for?", editing || goalForSetup.waiting() ? "A race, or a distance of your own on a day you choose." : "A race, a meet, or a distance of your own on a day you choose.", GOAL_SPORTS.map((s) => (
      <Row key={s} label={SPORT_TEXT[s].label} about={{ running: "From 5 km to a marathon", cycling: "A long ride or a race", swimming: "In the pool or open water", skiing: "Classic, skating or double poling" }[s]} icon={SPORT_TEXT[s].icon} on={sport === s} onClick={() => { set({ sport: s, ...(s === sport ? {} : { distanceM: undefined, name: "" }) }); go("distance"); }} />
    )).concat(editing || goalForSetup.waiting() ? [] : [<Row key="meet" label="Powerlifting meet" about="Squat, bench press and deadlift, or only the bench" icon={<DumbbellIcon />} on={false} onClick={() => navigate("/goals/meet/new/lifts")} />]));

  if (step === "distance") {
    const typedKm = parseDecimal(own);
    const ok = typedKm !== null && typedKm >= 0.1 && typedKm <= MAX_GOAL_KM[sport];
    return frame("How far?", null, (
      <>
        {DISTANCES[sport].map((d) => <Row key={d.m} label={d.label} about={d.about} on={draft.distanceM === d.m} onClick={() => { set({ distanceM: d.m }); next(); }} />)}
        <label className="mt-2 block text-sm font-semibold text-muted">
          Another distance (km)
          <input inputMode="decimal" autoComplete="off" value={own} placeholder={draft.distanceM && !DISTANCES[sport].some((d) => d.m === draft.distanceM) ? String(draft.distanceM / 1000) : "e.g. 16"} onChange={(e) => setOwn(e.target.value)} className={`${FIELD} mt-1.5 font-semibold`} />
        </label>
        {own && !ok && <p role="alert" className="px-1 text-sm text-danger">Enter a distance up to {MAX_GOAL_KM[sport]} km.</p>}
      </>
    ), own ? { label: "Next", ok, run: () => { set({ distanceM: Math.round(typedKm! * 1000) }); next(); } } : undefined);
  }

  if (step === "day") {
    const ok = !!draft.date && draft.date >= today && daysBetween(today, draft.date) <= 730;
    return frame("When is it?", "Not signed up for anything? Pick a day that suits you.", (
      <>
        <label className="block text-sm font-semibold text-muted">
          Date
          <input type="date" value={draft.date ?? ""} min={today} max={addDays(today, 730)} onChange={(e) => set({ date: e.target.value || undefined })} className={`${FIELD} mt-1.5 min-h-15 appearance-none`} />
        </label>
        {ok && <p aria-live="polite" className="px-1 text-muted">{longDay(draft.date!)}, {weeksText(weeksLeft({ date: draft.date! } as RaceGoal, today))}</p>}
        {draft.date && !ok && <p role="alert" className="px-1 text-sm text-danger">Pick a day within the next two years.</p>}
        <label className="mt-2 block text-sm font-semibold text-muted">
          What is it called? (optional)
          <input value={draft.name} maxLength={60} placeholder={goalDistance(draft as RaceGoal)} onChange={(e) => set({ name: e.target.value })} className={`${FIELD} mt-1.5`} />
        </label>
      </>
    ), { label: editing ? "See the new plan" : "Next", ok, run: next });
  }

  const base = { sport, distanceM: draft.distanceM!, name: draft.name, date: draft.date! };
  if (step === "time") {
    const likely = likelySeconds(facts, base, today);
    const seconds = secondsOf(time);
    const pace = timed && seconds ? goalPace({ ...base, targetSeconds: seconds }) : null;
    return frame("What is a good day?", "Getting to the finish is a goal as good as any.", (
      <>
        <Row label="Getting to the finish" about="No clock, enjoy the day" on={!timed} onClick={() => setTimed(false)} />
        <Row label="A time" about="Some sessions get the pace you need" on={timed} onClick={() => { setTimed(true); if (!seconds && likely) setTime(typed(likely)); }} />
        {timed && (
          <div className="mt-1 rounded-2xl bg-surface p-4">
            <TimeFields value={time} onChange={setTime} />
            {pace && <p aria-live="polite" className="mt-3 text-center text-lg font-semibold tabular-nums">{pace}</p>}
            {likely && <p className="mt-2 text-sm text-muted">Your best run lately points to about {formatElapsed(likely * 1000)} today. It is a rough guess, and training makes it better.</p>}
          </div>
        )}
      </>
    ), { label: editing ? "See the new plan" : "Next", ok: !timed || seconds > 0, run: () => { set({ targetSeconds: timed ? seconds : null }); next(); } });
  }

  // The way there.
  const level = profile?.levels[sport] ?? "beginner";
  const recent = longestBefore(facts, sport, addDays(today, 1));
  const logged = footing(facts, sport, addDays(today, 1));
  const told = parseDecimal(lately);
  const toldOk = told !== null && told > 0 && told <= MAX_GOAL_KM[sport];
  const goal: RaceGoal = { ...base, targetSeconds: draft.targetSeconds, id: editing?.id ?? "00000000-0000-4000-8000-000000000000", createdOn: today, startM: startFrom(sport, Math.max(logged, toldOk ? told * 1000 : 0)) };
  const plan = goalPlan(goal, today, logged);
  const snow = (date: string) => sport !== "skiing" || partOf(profile ? seasonOf(profile) : SKI_SEASON, Number(date.slice(5, 7)) - 1) === "season";
  const better = plan.enough ? null : kinder(goal, today, snow);
  const soonest = currentMeet(profile, today);
  const meet = soonest && soonest.date < goal.date ? soonest : null;
  const other = profile && (profile.goals ?? []).find((g) => g.id !== goal.id && !g.result && g.date >= today);
  const inSetup = goalForSetup.waiting();
  const useDays = Math.max(days ?? profile?.days ?? 4, 2);
  const nowWeek = weekOf(plan, today);
  const sports = profile ? sportsNow(profile, Number(today.slice(5, 7)) - 1, { goal, week: nowWeek ?? plan.weeks[0]! }) : [sport];
  const share = shareDays(sports, useDays);
  const others = [...share.keys()].filter((s) => s !== sport);
  const noSnow = !snow(goal.date);

  const of: GoalSport = sport;
  async function save() {
    const kept: RaceGoal = { ...goal, id: editing?.id ?? crypto.randomUUID(), name: goal.name.trim() };
    keep(null);
    if (inSetup || !profile) return goalForSetup.done(kept);
    const goals = withGoal(profile.goals, kept, first || !other);
    await saveTrainingProfile(db, userId, { ...profile, days: useDays, sports: profile.sports.includes(of) ? profile.sports : [...profile.sports, of], levels: { ...profile.levels, [of]: level }, aim: profile.aim ?? "further", goals });
    requestSync();
    navigate(`/goals/${kept.id}`, { replace: true });
  }

  return frame(goalName(goal), `${goal.name.trim() ? `${goalDistance(goal)} · ` : ""}${longDay(goal.date)}`, (
    <>
      {better && (
        <section aria-label="A kinder plan" className="rounded-2xl bg-surface p-4">
          <h2 className="text-lg font-bold">That is soon for this distance</h2>
          <p className="mt-1 text-muted">Going from {km(goal.startM)} now, your longest would be about {km(plan.peakM)} by then. These would give you more time to get there:</p>
          <div className="mt-3 flex flex-col gap-2">
            {better.shorter && <Button variant="secondary" onClick={() => set({ distanceM: better.shorter!.m, targetSeconds: null })}>{better.shorter.label} on the same day</Button>}
            {better.later && <Button variant="secondary" onClick={() => set({ date: better.later! })}>{goalDistance(goal)} on {dayText(better.later, true)} or later</Button>}
          </div>
          <p className="mt-3 text-sm text-muted">You can keep it as it is, too. Then take it slowly on the day, with breaks when you need them.</p>
        </section>
      )}
      <section aria-label="Week by week" className="rounded-2xl bg-surface p-4">
        <h2 className="text-lg font-bold">Your way there</h2>
        <p className="mb-3 text-sm text-muted">{recent || toldOk ? `Starts from your longest in the last month, ${km(goal.startM)}.` : `Starts gently, since there is no ${SPORT_TEXT[sport].label.toLowerCase()} here from the last month.`}{plan.startsOn > today ? ` The plan starts on ${dayText(plan.startsOn, true)}, until then you train as usual.` : ""}</p>
        {!recent && (
          <label className="mb-4 block text-sm font-semibold text-muted">
            Longest in the last month, if it isn't logged here (km)
            <input inputMode="decimal" autoComplete="off" value={lately} placeholder="e.g. 8" onChange={(e) => setLately(e.target.value)} className="mt-1.5 w-full rounded-xl bg-surface-2 px-4 py-3 text-base font-semibold text-fg outline-none placeholder:text-muted focus:ring-2 focus:ring-accent" />
            {lately && !toldOk && <span role="alert" className="mt-1 block text-danger">Enter a distance up to {MAX_GOAL_KM[sport]} km.</span>}
          </label>
        )}
        <GoalWay key={`${goal.date}/${goal.distanceM}/${goal.startM}`} plan={plan} facts={[]} today={today} />
      </section>
      <section aria-label="The parts" className="rounded-2xl bg-surface p-4"><Phases plan={plan} today={today} /></section>
      <PlanEvidence list={evidenceFor(sport)} />
      {profile && !inSetup && (
        <section aria-label="Your week" className="rounded-2xl bg-surface p-4">
          <h2 className="mb-3 font-semibold">Days a week</h2>
          <Segments label="Days a week" options={dayChoices(sports).map((n) => [String(n), String(n)] as const)} value={String(useDays)} onPick={(n) => setDays(Number(n))} />
          <p className="mt-3 text-sm text-muted">{SPORT_TEXT[sport].label} comes first on the way there, {share.get(sport)} of {useDays} days.{others.length > 0 && ` The rest is ${others.map((s) => SPORT_TEXT[s].label.toLowerCase()).join(" and ")}, with fewer sets close to the day.`}</p>
        </section>
      )}
      {other && (
        <section aria-label="Which goal first" className="rounded-2xl bg-surface p-4">
          <h2 className="mb-1 font-semibold">Which one is your plan for?</h2>
          <p className="mb-3 text-sm text-muted">One at a time, so the training has a direction. The other one waits for its turn.</p>
          <Segments label="Which goal first" options={[["new", goalName(goal)], ["old", goalName(other)]]} value={first ? "new" : "old"} onPick={(v) => setFirst(v === "new")} />
        </section>
      )}
      {meet && !inSetup && <p role="note" className="px-1 text-sm text-muted">One day at a time: your plan is for {meetName(meet)} first, since it comes first.</p>}
      {noSnow && <p role="note" className="rounded-2xl bg-warn/15 px-4 py-3 text-sm text-warn">That day is outside your ski season, so the sessions are on roller skis.</p>}
    </>
  ), { label: inSetup || !profile ? "Next, the rest of your training" : editing ? "Save" : "Train for this", ok: true, run: () => void save() });
}

export const weeksText = (n: number) => (n === 0 ? "this week" : n === 1 ? "next week" : `${n} weeks away`);
