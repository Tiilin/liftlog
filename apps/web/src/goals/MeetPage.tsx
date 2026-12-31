import { formatKg, type Meet, type TrainingProfile } from "@liftlog/shared";
import { useState, type ReactNode } from "react";
import { BadgeMedal } from "../badge-art";
import { attemptsFor, bestTry, liftPlanNow, liftsOf, liftWeekOf, meetTotal, meetWeeks, type LiftPlan } from "../data/block-plan";
import { db } from "../data/db";
import { addDays, currentGoal, daysBetween, weeksLeft } from "../data/goal-plan";
import { goalName } from "../data/goal-week";
import { meetEvidence } from "../data/plan-evidence";
import { LIFT_NAME } from "../data/powerlifting";
import { requestSync } from "../data/sync";
import { useToday } from "../data/today";
import { saveTrainingProfile } from "../data/training-profile";
import { confirmDialog } from "../dialog";
import { CheckIcon, ChevronLeft, ChevronRight, TrophyIcon } from "../icons";
import { PageHeader } from "../profile/PageHeader";
import { navigate } from "../router";
import { Sheet } from "../sheet";
import { PlanEvidence } from "../training/PlanEvidence";
import { Row } from "../training/SetupPage";
import { Button, SWITCH } from "../ui";
import { leftText } from "./GoalPage";
import { weeksText } from "./GoalSetup";
import { dayText, longDay } from "./GoalWay";
import { LIFT_PHASE, LiftPhases, LiftWay, meetName, useStrength, weekLine } from "./LiftWay";
import { Attempts, MeetDay, Tried } from "./MeetDay";

export const saveMeets = async (userId: string, profile: TrainingProfile, meets: Meet[]) => {
  await saveTrainingProfile(db, userId, { ...profile, meets });
  requestSync();
};
const put = (userId: string, profile: TrainingProfile, meet: Meet) => saveMeets(userId, profile, (profile.meets ?? []).map((m) => (m.id === meet.id ? meet : m)));

const STEPS = ["lifts", "day", "way"] as const;
type Step = (typeof STEPS)[number];
type Draft = Pick<Meet, "name" | "first"> & Partial<Pick<Meet, "lifts" | "date">>;
/** Kept between the questions, since each has a path of its own. */
let unsaved: { id: string | null; draft: Draft } | null = null;
const keep = (u: typeof unsaved) => { unsaved = u; };
const FIELD = "mt-1.5 w-full rounded-2xl bg-surface px-4 py-4 text-lg text-fg outline-none placeholder:text-muted focus:ring-2 focus:ring-accent";

/** /goals/meet/new/<step>, /goals/meet/<id> and /goals/meet/<id>/edit/<step> */
export function MeetPages({ userId, profile, path }: { userId: string; profile: TrainingProfile | null; path: string }) {
  const [, , , id, step, edit] = path.split("/");
  if (id === "new") return <MeetSetup key={path} userId={userId} profile={profile} step={(step ?? "lifts") as Step} editing={null} />;
  const meet = profile?.meets?.find((m) => m.id === id);
  if (!profile || !meet) return <main className="mx-auto flex max-w-md flex-col gap-4 px-4 pb-28 pt-4"><PageHeader title="Meet" /><p className="text-muted">This meet isn't here any more.</p></main>;
  if (step === "edit") return <MeetSetup key={path} userId={userId} profile={profile} step={(edit ?? "way") as Step} editing={meet} />;
  return <MeetView userId={userId} profile={profile} meet={meet} />;
}

function MeetSetup({ userId, profile, step, editing }: { userId: string; profile: TrainingProfile | null; step: Step; editing: Meet | null }) {
  const today = useToday();
  const [draft, setDraft] = useState<Draft>(() => (unsaved && unsaved.id === (editing?.id ?? null) && step !== "lifts" ? unsaved.draft : editing ?? { name: "", first: false }));
  const set = (patch: Partial<Draft>) => {
    const d = { ...draft, ...patch };
    keep({ id: editing?.id ?? null, draft: d });
    setDraft(d);
  };
  const go = (s: Step) => navigate(editing ? `/goals/meet/${editing.id}/edit/${s}` : `/goals/meet/new/${s}`);
  const at = STEPS.indexOf(step);
  const frame = (title: string, hint: string | null, body: ReactNode, button?: { label: string; ok: boolean; run: () => void }) => (
    <main className="mx-auto flex max-w-md flex-col gap-3 px-4 pb-44 pt-4">
      <header className="flex items-center gap-3">
        <button onClick={() => (history.length > 1 ? history.back() : navigate("/profile"))} data-back className="-ml-2 flex items-center text-accent" aria-label="Back"><ChevronLeft /></button>
        {!editing && <div role="img" aria-label={`Step ${at + 2} of 4`} className="flex flex-1 gap-1.5 pr-4">{[0, 1, 2, 3].map((i) => <span key={i} className={`h-1.5 flex-1 rounded-full ${i <= at + 1 ? "bg-accent" : "bg-surface-2"}`} />)}</div>}
      </header>
      <h1 className="mt-3 text-3xl font-bold leading-tight">{title}</h1>
      {hint && <p className="-mt-1 text-muted">{hint}</p>}
      <div className="mt-2 flex flex-col gap-2.5">{body}</div>
      {button && <div className="fixed inset-x-0 z-20 mx-auto max-w-md px-4" style={{ bottom: "calc(var(--tab-bar-bottom) + 5rem)" }}><Button className="shadow-lg shadow-black/30 disabled:bg-surface-2 disabled:text-muted disabled:opacity-100" disabled={!button.ok} onClick={button.run}>{button.label}</Button></div>}
    </main>
  );

  if (step === "lifts" || !draft.lifts || (step === "way" && !draft.date))
    return frame("Which lifts?", null, ([["all", "Squat, bench press and deadlift", "Three attempts in each, and the best ones make your total"], ["bench", "Only the bench press", "Three attempts"]] as const).map(([v, label, about]) => (
      <Row key={v} label={label} about={about} on={draft.lifts === v} onClick={() => { set({ lifts: v }); go(editing ? "way" : "day"); }} />
    )));

  if (step === "day") {
    const ok = !!draft.date && draft.date >= today && daysBetween(today, draft.date) <= 730;
    return frame("When is the meet?", "No meet in mind? Pick a day and test your lifts at the gym instead.", (
      <>
        <label className="block text-sm font-semibold text-muted">Date<input type="date" value={draft.date ?? ""} min={today} max={addDays(today, 730)} onChange={(e) => set({ date: e.target.value || undefined })} className={`${FIELD} min-h-15 appearance-none`} /></label>
        {ok && <p aria-live="polite" className="px-1 text-muted">{longDay(draft.date!)}, {weeksText(weeksLeft({ date: draft.date! }, today))}</p>}
        {draft.date && !ok && <p role="alert" className="px-1 text-sm text-danger">Pick a day within the next two years.</p>}
        <label className="mt-2 block text-sm font-semibold text-muted">What is it called? (optional)<input value={draft.name} maxLength={60} placeholder={meetName({ name: "", lifts: draft.lifts })} onChange={(e) => set({ name: e.target.value })} className={FIELD} /></label>
        <label className="mt-2 flex items-center gap-3 rounded-2xl bg-surface px-4 py-4">
          <span className="min-w-0 flex-1"><span className="block font-semibold">It is my first meet</span><span className="block text-sm text-muted">Lighter first attempts, so you get a good start</span></span>
          <input type="checkbox" role="switch" checked={draft.first} onChange={(e) => set({ first: e.target.checked })} className={SWITCH} />
        </label>
      </>
    ), { label: editing ? "See the new plan" : "Next", ok, run: () => go("way") });
  }

  const meet: Meet = { ...(editing ?? {}), id: editing?.id ?? "00000000-0000-4000-8000-000000000000", createdOn: editing?.date === draft.date && editing ? editing.createdOn : today, name: draft.name, first: draft.first, lifts: draft.lifts, date: draft.date! };
  const level = profile?.levels.strength ?? "intermediate";
  const weeks = meetWeeks(meet, level);
  const heavy = weeks.filter((w) => ["fives", "threes", "singles"].includes(w.phase)).length;
  const race = currentGoal(profile, today);
  async function save() {
    const kept: Meet = { ...meet, id: editing?.id ?? crypto.randomUUID(), name: meet.name.trim() };
    keep(null);
    const p: TrainingProfile = profile ?? { sports: ["strength"], focus: "powerlifting", aim: null, yogaAim: null, levels: { strength: level }, season: null, days: 4, routines: {} };
    await saveMeets(userId, { ...p, sports: p.sports.includes("strength") ? p.sports : [...p.sports, "strength"], focus: p.focus ?? "powerlifting", levels: { ...p.levels, strength: level } }, [...(p.meets ?? []).filter((m) => m.id !== kept.id), kept]);
    navigate(`/goals/meet/${kept.id}`, { replace: true });
  }
  return frame(meetName(meet), longDay(meet.date), (
    <>
      {heavy < 4 && <p role="note" className="rounded-2xl bg-surface p-4 text-muted"><span className="font-semibold text-fg">That is soon.</span> There isn't time to get much stronger, but enough to practise heavy lifts and arrive rested. Your attempts start from what you can lift now.</p>}
      <section aria-label="Week by week" className="rounded-2xl bg-surface p-4">
        <h2 className="text-lg font-bold">Your way there</h2>
        <p className="mb-3 text-sm text-muted">{weeks[0]!.monday > today ? `The plan starts on ${dayText(weeks[0]!.monday, true)}. Until then you train as usual.` : "The reps go down and the weight goes up, and then you rest up."}</p>
        <Way meet={meet} weeks={weeks} level={level} userId={userId} today={today} />
      </section>
      <section aria-label="The parts" className="rounded-2xl bg-surface p-4"><LiftPhases weeks={weeks} today={today} date={meet.date} /></section>
      <PlanEvidence list={meetEvidence()} />
      {race && <p role="note" className="px-1 text-sm text-muted">One day at a time: your plan is for {race.date <= meet.date ? goalName(race) : meetName(meet)} first, since it comes first.</p>}
    </>
  ), { label: editing ? "Save" : "Train for this", ok: true, run: () => void save() });
}

function Way({ meet, weeks, level, userId, today }: { meet: Meet; weeks: LiftPlan["weeks"]; level: Parameters<typeof weekLine>[1]; userId: string; today: string }) {
  const strength = useStrength(userId);
  const third = Object.fromEntries(liftsOf(meet).flatMap((l) => (strength?.[l].max ? [[l, attemptsFor(strength[l].max, meet.first, meet.openers?.[l])[2]]] : [])));
  return <LiftWay key={meet.lifts + meet.date} weeks={weeks} lifts={liftsOf(meet)} today={today} strength={strength} level={level} meet={{ date: meet.date, third }} />;
}

function MeetView({ userId, profile, meet }: { userId: string; profile: TrainingProfile; meet: Meet }) {
  const today = useToday();
  const level = profile.levels.strength ?? "beginner";
  const weeks = meetWeeks(meet, level);
  const week = liftWeekOf(weeks, today);
  const waits = !meet.done && liftPlanNow(profile, today)?.meet?.id !== meet.id && meet.date > today;
  const change = (m: Meet) => put(userId, profile, m);
  const isDay = !meet.done && meet.date <= today;
  const rows = [["lifts", "Lifts", meet.lifts === "bench" ? "Bench press" : "All three"], ["day", "Day", dayText(meet.date, true)], ["day", "First meet", meet.first ? "Yes" : "No"]] as const;
  return (
    <main className="mx-auto flex max-w-md flex-col gap-4 px-4 pb-28 pt-4">
      <PageHeader title={meetName(meet)} />
      <p className="-mt-3 text-muted">{longDay(meet.date)}</p>
      {meet.done ? <Result meet={meet} /> : isDay ? (
        <MeetDay meet={meet} userId={userId} today={today} onChange={change} />
      ) : (
        <>
          <section aria-label="Countdown" className="rounded-2xl bg-surface p-4">
            <p className="text-3xl font-bold">{leftText(meet, today)}</p>
            <p className="mt-1 text-muted"><span className="font-semibold text-fg">{waits ? "Waiting for its turn" : week ? LIFT_PHASE[week.phase].label : `The plan starts ${dayText(weeks[0]!.monday, true)}`}.</span> {waits ? "Another day comes first." : week ? `${weekLine(week, level)}${/\.$/.test(weekLine(week, level)) ? "" : "."}` : "You train as usual until then."}</p>
          </section>
          <Attempts meet={meet} userId={userId} onChange={change} />
          <section aria-label="Week by week" className="rounded-2xl bg-surface p-4">
            <h2 className="mb-3 font-semibold">The heavy set, week by week</h2>
            <Way meet={meet} weeks={weeks} level={level} userId={userId} today={today} />
          </section>
          <section aria-label="The parts" className="rounded-2xl bg-surface p-4"><LiftPhases weeks={weeks} today={today} date={meet.date} /></section>
          <PlanEvidence list={meetEvidence()} />
          <ul aria-label="Your answers" className="divide-y divide-border overflow-hidden rounded-2xl bg-surface">
            {rows.map(([step, label, value]) => (
              <li key={label}><button onClick={() => navigate(`/goals/meet/${meet.id}/edit/${step}`)} className="flex w-full items-center gap-3 px-4 py-3.5 text-left active:bg-surface-2"><span className="shrink-0 font-medium">{label}</span><span className="min-w-0 flex-1 text-right text-sm text-muted">{value}</span><span className="shrink-0 text-muted"><ChevronRight /></span></button></li>
            ))}
          </ul>
        </>
      )}
      <Gone meet={meet} userId={userId} profile={profile} asked={isDay} />
    </main>
  );
}

function Gone({ meet, userId, profile, asked }: { meet: Meet; userId: string; profile: TrainingProfile; asked: boolean }) {
  const [open, setOpen] = useState(false);
  const remove = () => saveMeets(userId, profile, (profile.meets ?? []).filter((m) => m.id !== meet.id)).then(() => navigate("/training", { replace: true }));
  if (asked && !Object.values(meet.tries ?? {}).some((t) => t.length))
    return (
      <>
        <Button variant="secondary" onClick={() => setOpen(true)}>It didn't happen</Button>
        {open && <Sheet label="It didn't happen" title="That happens to everyone" onClose={() => setOpen(false)}>
          <p className="mb-4 px-1 text-muted">You are as strong as you were. Pick a new day when you feel like it, and the plan starts from where you are.</p>
          <div className="flex flex-col gap-2"><Button onClick={() => navigate(`/goals/meet/${meet.id}/edit/day`)}>Pick a new day</Button><Button variant="secondary" onClick={() => void remove()}>Let this one go</Button></div>
        </Sheet>}
      </>
    );
  return <button onClick={() => void confirmDialog({ title: "Remove this meet?", message: "Your plan goes back to your usual training. Everything you have done stays.", confirmLabel: "Remove", destructive: true }).then((yes) => { if (yes) void remove(); })} className="w-full py-2 text-sm font-semibold text-danger">Remove meet</button>;
}

function Result({ meet }: { meet: Meet }) {
  const total = meetTotal(meet);
  const all = liftsOf(meet).flatMap((l) => meet.tries?.[l] ?? []);
  const good = all.filter((t) => t.good).length;
  return (
    <section aria-label="Result" className="flex flex-col items-center rounded-2xl bg-surface p-6 text-center">
      <BadgeMedal art="barbell" tier="gold" className="h-28 w-28" />
      <h2 className="mt-3 text-2xl font-bold">You did it</h2>
      {total !== null && <p className="mt-1 text-4xl font-bold tabular-nums">{formatKg(total)} kg</p>}
      {total !== null && meet.lifts === "all" && <p className="text-sm text-muted">Your total</p>}
      <p className="mt-2 text-muted">{good} good {good === 1 ? "lift" : "lifts"}. Be proud of every one.</p>
      <div className="mt-4 flex w-full flex-col gap-2">{liftsOf(meet).map((l) => <Tried key={l} name={LIFT_NAME[l]} tries={meet.tries?.[l] ?? []} best={bestTry(meet.tries?.[l])} />)}</div>
      <p className="mt-4 text-sm text-muted">Your good lifts are saved as a workout, so they count for your records. Take it easy for a week, then your usual training goes on.</p>
    </section>
  );
}

/** On the Workout page on the day, and until there is an answer. */
export function MeetToday({ meet }: { meet: Meet }) {
  const today = useToday();
  const begun = Object.values(meet.tries ?? {}).some((t) => t.length);
  return (
    <section aria-label="The meet" className="rounded-2xl bg-surface p-4">
      <h2 className="text-xl font-bold">{meet.date === today ? "Today is the day" : "How did it go?"}</h2>
      <p className="mt-1 text-muted">{meetName(meet)}. {meet.date === today ? "You have done the work. Your attempts are ready." : "Fill in your attempts to see your total."}</p>
      <Button className="mt-4" onClick={() => navigate(`/goals/meet/${meet.id}`)}>{begun ? "Go on" : "Open your attempts"}</Button>
    </section>
  );
}

/** One meet in a list or a card. */
export function MeetRow({ meet, today, plan }: { meet: Meet; today: string; plan: LiftPlan | null }) {
  const total = meet.done ? meetTotal(meet) : null;
  const whole = Math.max(1, daysBetween(meet.createdOn, meet.date));
  const gone = Math.min(1, Math.max(0, daysBetween(meet.createdOn, today) / whole));
  const week = plan && liftWeekOf(plan.weeks, today);
  return (
    <button onClick={() => navigate(`/goals/meet/${meet.id}`)} aria-label={`Goal: ${meetName(meet)}`} className="flex w-full items-center gap-3 px-4 py-3.5 text-left active:bg-surface-2">
      <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${meet.done ? "bg-good/15 text-good" : "bg-accent/15 text-accent"}`}>{meet.done ? <CheckIcon /> : <TrophyIcon size={24} />}</span>
      <span className="min-w-0 flex-1">
        <span className="flex items-baseline justify-between gap-2"><span className="truncate font-semibold">{meetName(meet)}</span><span className="shrink-0 text-sm text-muted">{meet.done ? (total ? `${formatKg(total)} kg` : dayText(meet.date)) : leftText(meet, today)}</span></span>
        {!meet.done && <span className="block text-sm text-muted">{plan ? `${week ? LIFT_PHASE[week.phase].label : "The plan starts later"} · ${dayText(meet.date)}` : `Waiting · ${dayText(meet.date)}`}</span>}
        {!meet.done && <span aria-hidden="true" className="mt-2 block h-1.5 overflow-hidden rounded-full bg-surface-2"><span className="block h-full rounded-full bg-accent" style={{ width: `${Math.max(3, gone * 100)}%` }} /></span>}
      </span>
      <span className="shrink-0 text-muted"><ChevronRight /></span>
    </button>
  );
}
