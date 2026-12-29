import { useMemo, useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { createPortal } from "react-dom";
import { activityExercises } from "../data/activities";
import { crossfitClass } from "../data/class-plan";
import { dailyWod } from "../data/daily-wod";
import { db } from "../data/db";
import { dayDraft, freeName } from "../data/programs";
import { getRoutineFull, saveRoutine, type RoutineFull } from "../data/routines";
import { classMinutes } from "../data/sessions";
import { requestSync } from "../data/sync";
import { useToday } from "../data/today";
import { describeSets, effectiveTracking } from "../data/tracking";
import { saveTrainingProfile } from "../data/training-profile";
import { wodAt, wodLevel } from "../data/wod-levels";
import { ChevronDown } from "../icons";
import { ExerciseDetail } from "../library/ExerciseDetail";
import { ExerciseSummary } from "../library/ExerciseSummary";
import { navigate } from "../router";
import { useKit } from "../session/parts";
import { changeFirst } from "../session/SessionBuilder";
import { SessionStart } from "../session/SessionStart";
import { StartRoutineSheet } from "../routines/StartRoutineSheet";
import { Sheet, SheetSelect } from "../sheet";
import { Button } from "../ui";
import { Segments } from "../wod/parts";
import { ReadySheet } from "../workout/StartActivity";
import type { MyWeek, PlannedSession } from "./useWeek";

const WAYS_TO_SKI = [["Cross_Country_Skiing", "Snow"], ["Roller_Skiing", "Roller skis"], ["SkiErg", "SkiErg"]] as const;
const WAY_NAME: Record<string, string> = { Cross_Country_Skiing: "Skiing on snow", Roller_Skiing: "Roller ski session", SkiErg: "SkiErg session" };

/** One session of the week: what it holds, a way to do one of your own routines instead, and Start. */
export function SessionSheet({ session, week, userId, onClose }: { session: PlannedSession; week: MyWeek; userId: string; onClose: () => void }) {
  const { plan } = session;
  const [info, setInfo] = useState<string | null>(null);
  const [made, setMade] = useState<RoutineFull | null>(null);
  // The snow doesn't follow the plan, so a ski session can be done on roller skis or a SkiErg instead.
  const planned = plan.kind === "activity" ? plan.activity.slug : null;
  const [on, setOn] = useState<string | null>(null);
  const slug = on ?? planned;
  const activity = useLiveQuery(async () => (slug ? (await activityExercises(db)).find((a) => a.activity.slug === slug) : undefined), [slug]);
  const wod = wodAt(dailyWod(useToday()), wodLevel.use());
  const kit = useKit(userId);
  const minutes = classMinutes.use();
  const level = week.profile.levels.crossfit ?? "beginner";
  const index = plan.kind === "wod" ? plan.index : null;
  const ready = kit !== undefined;
  // Made once, so that a part left out stays out.
  const suggested = useMemo(
    () => (kit && index !== null ? crossfitClass({ minutes, wod, index, level: level === "advanced" ? "rx" : level, place: kit.place, bySlug: kit.bySlug, bests: kit.bests }) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the WOD is a new object every time, its id isn't
    [ready, minutes, index, level, wod.id],
  );
  const choose = (routineId: string | null) => {
    const rest = Object.fromEntries(Object.entries(week.profile.routines).filter(([key]) => key !== session.key));
    void saveTrainingProfile(db, userId, { ...week.profile, routines: routineId ? { ...rest, [session.key]: routineId } : rest });
  };
  const edit = (id: string) => {
    onClose();
    navigate(`/routines/${id}`);
  };
  const started = () => {
    onClose();
    navigate("/", { replace: true });
  };

  const skis = WAYS_TO_SKI.some(([s]) => s === planned) && (
    <div className="mt-4 w-full"><Segments label="Do it on" options={WAYS_TO_SKI} value={slug as (typeof WAYS_TO_SKI)[number][0]} onPick={setOn} /></div>
  );

  if (plan.kind === "activity")
    return activity ? <ReadySheet {...activity} userId={userId} onClose={onClose} onStarted={started} plan={{ name: on && on !== planned ? WAY_NAME[on]! : session.name, about: plan.about, steps: plan.steps }} extra={skis} /> : null;
  const swap = week.routines.length > 0 && (
    <SheetSelect
      label="Choose routine"
      title="Do this instead"
      sections={[{ items: [{ value: null as string | null, label: `Suggested: ${session.name}`, checked: !session.own }] }, { title: "Your routines", items: week.routines.map((r) => ({ value: r.full.routine.id as string | null, label: r.full.routine.name, checked: r === session.own })) }]}
      onSelect={choose}
      className="mt-3 inline-flex items-center gap-1 rounded-full bg-surface-2 px-3 py-2 text-sm font-semibold active:bg-border"
    >
      {session.own ? "Your routine" : "Suggested"}<ChevronDown />
    </SheetSelect>
  );
  const own = made ?? session.own?.full;
  if (own)
    return <StartRoutineSheet full={own} suggested={session.own?.suggested ?? "heavy"} userId={userId} onClose={onClose} onStarted={started} onEdit={() => edit(own.routine.id)} extra={!made && swap} />;

  if (plan.kind === "wod")
    return kit && suggested ? (
      <SessionStart draft={suggested} kit={kit} userId={userId} onClose={onClose} onStarted={started} timed editLabel="Change" onEdit={() => { onClose(); changeFirst(suggested); }} extra={swap} />
    ) : null;

  async function save() {
    if (plan.kind !== "routine") return;
    const draft = dayDraft(freeName(session.name, week.routines.map((r) => r.full)), plan.place, plan.entries);
    const id = await saveRoutine(db, userId, { ...draft, placeId: plan.place.id === "any" ? null : draft.placeId });
    requestSync();
    choose(id);
    setMade(await getRoutineFull(db, id));
  }
  return (
    <Sheet label={session.name} onClose={onClose}>
      <div className="px-1">
        <h2 className="text-2xl font-bold">{session.name}</h2>
        <p className="mt-0.5 text-sm text-muted">{plan.entries.length} {session.sport === "yoga" ? "poses" : "exercises"} · about {session.minutes} min{session.sport === "yoga" ? " · 2 sets is one per side" : ""}</p>
        {swap}
        <ul aria-label="Exercises" className="mt-4 flex flex-col divide-y divide-border overflow-hidden rounded-2xl bg-surface-2">
          {plan.entries.map((e) => (
            <li key={e.exercise.id}>
              <button onClick={() => setInfo(e.exercise.id)} className="flex w-full items-center gap-3 px-3 py-3 text-left active:bg-border">
                <ExerciseSummary exercise={e.exercise} parts={describeSets(e.list, effectiveTracking(e.exercise, undefined))} note={e.note && <span className="mt-0.5 block text-sm text-note">{e.note}</span>} />
              </button>
            </li>
          ))}
        </ul>
        <div className="sticky bottom-0 -mx-1 mt-4 bg-surface px-1 pt-3">
          <Button onClick={() => void save()}>Save as routine</Button>
          <p className="pt-2 text-center text-sm text-muted">Then start it, or change it first.</p>
        </div>
      </div>
      {info && createPortal(<div className="fixed inset-0 z-50 overflow-y-auto bg-bg" style={{ paddingTop: "env(safe-area-inset-top)" }} onClick={(e) => e.stopPropagation()}><ExerciseDetail id={info} userId={userId} onBack={() => setInfo(null)} /></div>, document.body)}
    </Sheet>
  );
}
