import { useState } from "react";
import { clearTrainingProfile, isEndurance, seasonOf, useTrainingProfile } from "../data/training-profile";
import { db } from "../data/db";
import { requestSync } from "../data/sync";
import { sessionLine } from "../data/training-week";
import { trainedMuscles } from "../data/muscles";
import { confirmDialog } from "../dialog";
import { BodyFigures } from "../MuscleMap";
import { PageHeader } from "../profile/PageHeader";
import { navigate } from "../router";
import { Button } from "../ui";
import { contentOf, saveSessions, SessionSheet } from "./SessionSheet";
import { SetupPage, stepsFor, type StepId } from "./SetupPage";
import { AIM_TEXT, FOCUS_TEXT, LEVEL_TEXT, profileTitle, seasonText, SPORT_TEXT, yearText, YOGA_TEXT } from "./text";
import { BlockPage } from "../goals/BlockPage";
import { BlockCard } from "../goals/LiftWay";
import { MeetRow } from "../goals/MeetPage";
import { GoalRow } from "../goals/GoalPage";
import { weekEvidenceFor } from "../data/plan-evidence";
import { PlanEvidence } from "./PlanEvidence";
import { phaseText } from "../goals/GoalWay";
import { useToday } from "../data/today";
import { ChevronRight, TargetIcon } from "../icons";
import { YearCard } from "./YearCard";
import { sessionTitle, useMyWeek } from "./useWeek";
import { PlanOffer, SessionIcon } from "./WeekCards";

const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

/** /training: the week and the answers behind it, /training/new just after the questions. /training/setup/… asks all the questions, /training/edit/… one of them. */
export function TrainingPage({ userId, path }: { userId: string; path: string }) {
  const profile = useTrainingProfile(userId);
  const [, , mode, step] = path.split("/");
  const asking = mode === "setup" || mode === "edit";
  if (profile === undefined) return null;
  if (asking) return <SetupPage key={path} userId={userId} profile={profile} step={(step ?? "sports") as StepId} only={mode === "edit"} />;
  if (!profile)
    return (
      <main className="mx-auto flex max-w-md flex-col gap-4 px-4 pb-28 pt-4">
        <PageHeader title="Your plan" />
        <PlanOffer userId={userId} />
      </main>
    );
  if (mode === "block") return <BlockPage userId={userId} profile={profile} />;
  return <Overview userId={userId} fresh={mode === "new"} />;
}

function Overview({ userId, fresh }: { userId: string; fresh: boolean }) {
  const week = useMyWeek(userId);
  const today = useToday();
  const [open, setOpen] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  if (!week) return null;
  const { goal, lift, main, profile: p, sessions, leftOut, part, month, place, noBack } = week;
  const suggested = sessions.filter((s) => !s.own && s.plan.kind === "routine");
  const toKeep = [...new Map(suggested.map((s) => [contentOf(s), s.name])).values()];
  const lifts = suggested.flatMap((s) => (s.plan.kind === "routine" && s.sport !== "yoga" ? s.plan.entries : []));
  const muscles = trainedMuscles(lifts.map((e) => ({ exercise: e.exercise, sets: e.list.map((x) => ({ ...x, completedAt: "planned" })) })));
  const shown = sessions.find((s) => s.key === open);
  const answers: [StepId, string, string][] = [
    ["sports", "You train", p.sports.map((s) => SPORT_TEXT[s].label).join(", ")],
    ...(p.sports.length > 1 ? [["main", "Matters most", p.mainByMonth ? `${SPORT_TEXT[main].label} now` : SPORT_TEXT[p.sports[0]!].label] as [StepId, string, string], ["year", "Through the year", p.mainByMonth ? yearText(p.mainByMonth) : "The same all year"] as [StepId, string, string]] : []),
    ...(p.sports.includes("strength") && p.focus ? [["focus", "Strength", FOCUS_TEXT[p.focus].label] as [StepId, string, string]] : []),
    ...(p.sports.some(isEndurance) && p.aim ? [["aim", p.sports.filter(isEndurance).length > 1 ? "Cardio" : SPORT_TEXT[p.sports.find(isEndurance)!].label, AIM_TEXT[p.aim].label] as [StepId, string, string]] : []),
    ...(p.sports.includes("yoga") && p.yogaAim ? [["yoga", "Yoga", YOGA_TEXT[p.yogaAim].label] as [StepId, string, string]] : []),
    ...(part ? [["season", "Ski season", seasonText(seasonOf(p))] as [StepId, string, string]] : []),
    ["level", "Experience", p.sports.map((s) => `${SPORT_TEXT[s].label}: ${LEVEL_TEXT[p.levels[s] ?? "beginner"].toLowerCase()}`).join(", ")],
    ...(stepsFor(p.sports).includes("where") ? [["where", "Where you train", place.name] as [StepId, string, string]] : []),
    ["days", "Days a week", String(p.days)],
  ];
  return (
    <main className={`mx-auto flex max-w-md flex-col gap-4 px-4 pt-4 ${fresh ? "pb-44" : "pb-28"}`}>
      <PageHeader title={fresh ? "Your plan is ready" : "Your plan"} />
      <p className="-mt-2 text-lg text-muted">{profileTitle(p)}, {p.days} days a week</p>
      {goal ? (
        <section aria-label="Your goal" className="overflow-hidden rounded-2xl bg-surface">
          <GoalRow goal={goal.plan.goal} today={today} note={goal.week ? (goal.week.easy ? "Easier week" : phaseText(goal.plan, goal.week.phase).label) : "The plan starts later"} />
        </section>
      ) : lift?.meet ? (
        <section aria-label="Your goal" className="overflow-hidden rounded-2xl bg-surface"><MeetRow meet={lift.meet} today={today} plan={lift} /></section>
      ) : (
        <button onClick={() => navigate("/goals/new/sport")} className="flex items-center gap-3 rounded-2xl bg-accent/15 px-4 py-4 text-left active:bg-accent/25">
          <span className="flex shrink-0 text-accent"><TargetIcon /></span>
          <span className="min-w-0 flex-1"><span className="block font-semibold">Train for something</span><span className="block text-sm text-muted">A race, a distance or a powerlifting meet, and the plan builds up to the day</span></span>
          <span className="shrink-0 text-muted"><ChevronRight /></span>
        </button>
      )}
      {part && !goal?.week && (!p.mainByMonth || main === "skiing") && <YearCard season={seasonOf(p)} month={month} part={part} />}
      {!lift?.meet && p.focus === "powerlifting" && p.sports.includes("strength") && <BlockCard profile={p} plan={lift} today={today} />}
      <section aria-label="Your week">
        <ul className="flex flex-col divide-y divide-border overflow-hidden rounded-2xl bg-surface">
          {sessions.map((s) => (
            <li key={s.key}>
              <button onClick={() => (s.plan.kind === "meet" ? navigate(`/goals/meet/${s.plan.meet.id}`) : setOpen(s.key))} aria-label={`${sessionTitle(s)}${s.done ? ", done" : ""}`} className="flex w-full items-center gap-3 px-4 py-3.5 text-left active:bg-surface-2">
                <SessionIcon session={s} />
                <span className="min-w-0 flex-1">
                  <span className="flex items-baseline justify-between gap-2">
                    <span className="font-semibold">{sessionTitle(s)}</span>
                    <span className="shrink-0 text-sm text-muted">{DAYS[s.weekday]}{!s.own && s.minutes ? ` · ${s.minutes} min` : ""}</span>
                  </span>
                  <span className="mt-0.5 line-clamp-1 text-sm text-muted">{s.own ? s.own.preview : sessionLine(s)}</span>
                </span>
              </button>
            </li>
          ))}
        </ul>
        <p className="mt-2 px-1 text-sm text-muted">The days are only a suggestion, do them when it suits you. Tap one to see it{suggested.some((s) => s.plan.kind === "routine" && s.plan.entries.some((e) => e.swap)) ? ", swap exercises, train it somewhere else" : ""} or do one of your own routines instead.</p>
        {suggested.length > 0 && (
          <div className="mt-3 rounded-2xl bg-surface p-4">
            <h2 className="font-semibold">{toKeep.length === 1 ? "Keep it as a routine" : "Keep them as routines"}</h2>
            <p className="mt-0.5 text-sm text-muted">{toKeep.join(", ")}: {toKeep.length === 1 ? "yours" : "all yours"} to change, and still in the plan.</p>
            <Button className="mt-3" variant="secondary" disabled={saving} onClick={() => { setSaving(true); void saveSessions(userId, week, suggested).finally(() => setSaving(false)); }}>Save {toKeep.length === 1 ? "as a routine" : `${toKeep.length} routines`}</Button>
          </div>
        )}
        {noBack && <p role="note" className="mt-3 rounded-2xl bg-warn/15 px-4 py-3 text-sm text-warn">Nothing here trains your back. A pull-up bar, a pair of dumbbells or a kettlebell would fill that gap.</p>}
        {leftOut.length > 0 && <p role="note" className="mt-3 rounded-2xl bg-warn/15 px-4 py-3 text-sm text-warn">{leftOut.map((s) => SPORT_TEXT[s].label).join(", ")} didn't fit in {p.days} days. Add a day to make room.</p>}
      </section>
      {lifts.length > 0 && (
        <section aria-label="Muscles trained" className="rounded-2xl bg-surface p-4">
          <h2 className="font-semibold">Muscles over the week</h2>
          <BodyFigures muscles={muscles} className="mt-3" />
          <p className="sr-only">{[...muscles.primary, ...muscles.secondary].join(", ")}</p>
        </section>
      )}
      <PlanEvidence list={weekEvidenceFor(p)} />
      <section aria-label="Your answers">
        <h2 className="mb-1.5 px-1 text-sm font-semibold text-muted">Your answers</h2>
        <ul className="divide-y divide-border overflow-hidden rounded-2xl bg-surface">
          {answers.map(([step, label, value]) => (
            <li key={step}>
              <button onClick={() => navigate(`/training/edit/${step}`)} className="flex w-full items-center gap-3 px-4 py-3.5 text-left active:bg-surface-2">
                <span className="shrink-0 font-medium">{label}</span>
                <span className="min-w-0 flex-1 text-right text-sm text-muted">{value}</span>
                <span className="shrink-0 text-muted"><ChevronRight /></span>
              </button>
            </li>
          ))}
        </ul>
        <button
          onClick={() => void confirmDialog({ title: "Remove your plan?", message: "The app goes back to how it looks for everyone. Your workouts and routines stay.", confirmLabel: "Remove", destructive: true }).then(async (yes) => {
              if (!yes) return;
              await clearTrainingProfile(db, userId);
              requestSync();
              navigate("/", { replace: true });
            })}
          className="mt-2 w-full py-3 text-sm font-semibold text-danger"
        >
          Remove plan
        </button>
      </section>
      {fresh && (
        <div className="fixed inset-x-0 z-20 mx-auto max-w-md px-4" style={{ bottom: "calc(var(--tab-bar-bottom) + 5rem)" }}>
          <Button className="shadow-lg shadow-black/30" onClick={() => navigate("/")}>Use this plan</Button>
        </div>
      )}
      {shown && <SessionSheet session={shown} week={week} userId={userId} onClose={() => setOpen(null)} />}
    </main>
  );
}
