import type { Exercise, SessionPart, YogaAim, YogaFocus, YogaStyle } from "@liftlog/shared";
import { useMemo, useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { createPortal } from "react-dom";
import { activityExercises } from "../data/activities";
import { areasOf, crossfitClass, newPart, warmupItems } from "../data/class-plan";
import { dailyWod } from "../data/daily-wod";
import { db } from "../data/db";
import { isHeavyPlan } from "../data/heavy-plan";
import type { PlannedExercise } from "../data/training-week";
import { NO_EQUIPMENT } from "../data/places";
import { dayDraft, freeName, moreFor } from "../data/programs";
import { getRoutineFull, saveRoutine, type RoutineFull } from "../data/routines";
import { classMinutes, startSession } from "../data/sessions";
import { requestSync } from "../data/sync";
import { useToday } from "../data/today";
import { describeSets, effectiveTracking } from "../data/tracking";
import { saveTrainingProfile } from "../data/training-profile";
import { wodAt, wodLevel } from "../data/wod-levels";
import { ChevronDown, SwapIcon } from "../icons";
import { ExerciseDetail } from "../library/ExerciseDetail";
import { ExerciseSummary } from "../library/ExerciseSummary";
import { navigate } from "../router";
import { useKit } from "../session/parts";
import { changeFirst } from "../session/SessionBuilder";
import { nearestMinutes, YogaSession } from "../session/YogaSession";
import { SessionStart } from "../session/SessionStart";
import { StartRoutineSheet } from "../routines/StartRoutineSheet";
import { choices, Sheet, SheetSelect } from "../sheet";
import { Button } from "../ui";
import { Segments } from "../wod/parts";
import { ReadySheet } from "../workout/StartActivity";
import type { MyWeek, PlannedSession } from "./useWeek";
import { LIFT_PHASE, weekLine } from "../goals/LiftWay";

const WAYS_TO_SKI = [["Cross_Country_Skiing", "Snow"], ["Roller_Skiing", "Roller skis"], ["SkiErg", "SkiErg"]] as const;
const WAY_NAME: Record<string, string> = { Cross_Country_Skiing: "Skiing on snow", Roller_Skiing: "Roller ski session", SkiErg: "SkiErg session" };

/** The same for days that hold the same, such as a yoga flow done twice a week: they share a routine. */
export const contentOf = ({ plan, name }: PlannedSession) => (plan.kind === "routine" ? [name, plan.place.id, ...plan.entries.map((e) => e.exercise.id)].join("/") : name);

/** The guided session for a day of the plan. */
const yogaFor = (aim: YogaAim | null, name: string): { style: YogaStyle; focus: YogaFocus } =>
  aim === "strength" ? { style: "flow", focus: "strength" }
  : aim === "calm" ? (name === "Slow morning" ? { style: "hatha", focus: "whole" } : { style: "yin", focus: "whole" })
  : { style: "hatha", focus: name === "Back and shoulders" ? "back" : "hips" };

/** One part, or for powerlifting a warm-up, a part for each lift with a heavy set, and the rest. */
function liftParts(name: string, entries: PlannedExercise[]): { parts: SessionPart[]; partOf: string[] } {
  const isHeavy = entries.map((e) => isHeavyPlan(e.list));
  if (!isHeavy.includes(true)) {
    const part = newPart("strength", name);
    return { parts: [part], partOf: entries.map(() => part.id) };
  }
  const lifts = entries.filter((_, i) => isHeavy[i]).map((e) => e.exercise);
  const support = newPart("strength", "Supporting exercises");
  const heavy = new Map(lifts.map((e) => [e.id, newPart("strength", e.name.replace(/^Barbell | - .*$/g, ""))]));
  return {
    parts: [newPart("warmup", "Warm-up", { minutes: 6, items: warmupItems(areasOf(lifts), true).slice(0, -1) }), ...heavy.values(), ...(isHeavy.includes(false) ? [support] : [])],
    partOf: entries.map((e) => (heavy.get(e.exercise.id) ?? support).id),
  };
}

/** Keep sessions as ordinary routines, that the plan then uses for those days. */
export async function saveSessions(userId: string, week: MyWeek, sessions: PlannedSession[]): Promise<RoutineFull[]> {
  const made: RoutineFull[] = [];
  const routines = { ...week.profile.routines };
  const ids = new Map<string, string>();
  for (const session of sessions) {
    const { plan, name, key } = session;
    if (plan.kind !== "routine") continue;
    const same = ids.get(contentOf(session));
    if (same) {
      routines[key] = same;
      continue;
    }
    const draft = dayDraft(freeName(name, [...week.routines.map((r) => r.full), ...made]), plan.place, plan.entries);
    const id = await saveRoutine(db, userId, { ...draft, placeId: plan.place.id === "any" ? null : draft.placeId });
    routines[key] = id;
    ids.set(contentOf(session), id);
    made.push((await getRoutineFull(db, id))!);
  }
  await saveTrainingProfile(db, userId, { ...week.profile, routines });
  requestSync();
  return made;
}

/** One session of the week: what it holds, where, other exercises or one of your own routines instead, and Start. */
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
  // A routine of one's own is never changed by the block, so say what the week is about.
  const block = week.lift?.week && plan.kind === "routine" && plan.entries.some((e) => isHeavyPlan(e.list)) && (
    <p className="mt-3 text-sm text-muted"><span className="font-semibold text-fg">{LIFT_PHASE[week.lift.week.phase].label} this week.</span> {weekLine(week.lift.week, week.profile.levels.strength ?? "beginner")}. Your routine keeps its own reps, so change them if you like, or pick the suggested day.</p>
  );
  const own = made ?? session.own?.full;
  if (own)
    return <StartRoutineSheet full={own} suggested={session.own?.suggested ?? "heavy"} userId={userId} onClose={onClose} onStarted={started} onEdit={() => edit(own.routine.id)} extra={<>{!made && swap}{block}</>} />;

  if (plan.kind === "meet") return null;

  if (plan.kind === "wod")
    return kit && suggested ? (
      <SessionStart draft={suggested} kit={kit} userId={userId} onClose={onClose} onStarted={started} timed editLabel="Change" onEdit={() => { onClose(); changeFirst(suggested); }} extra={swap} />
    ) : null;

  if (session.sport === "yoga")
    return kit ? <YogaSession kit={kit} userId={userId} preset={{ ...yogaFor(week.profile.yogaAim, session.name), minutes: nearestMinutes(session.minutes ?? 20) }} title={session.name} extra={swap} onClose={onClose} onStarted={started} /> : null;

  /** As one strength part, so it needs no routine. */
  const start = () => {
    const { parts, partOf } = liftParts(session.name, plan.entries);
    const draft = dayDraft(session.name, plan.place, plan.entries);
    return startSession(db, userId, { ...draft, placeId: plan.place.id === "any" ? null : draft.placeId, parts, exercises: draft.exercises.map((e, i) => ({ ...e, partId: partOf[i]! })) }).then(started);
  };
  const { profile, places } = week;
  const taken = new Set(plan.entries.map((e) => e.exercise.id));
  const patch = (change: Partial<MyWeek["profile"]>) => void saveTrainingProfile(db, userId, { ...profile, ...change }).then(() => requestSync());
  /** What a row can be swapped for, without what the day already has. */
  const swaps = (e: (typeof plan.entries)[number]) => {
    if (!e.swap) return null;
    const { key, options, move } = e.swap;
    const free = (title: string, list: Exercise[]) => ({ title, items: choices(list.filter((o) => o.id === e.exercise.id || !taken.has(o.id)).map((o) => o.slug), e.exercise.slug, (s) => list.find((o) => o.slug === s)!.name) });
    const sections = [free("Suggested", options.flatMap((s) => week.library.find((x) => x.slug === s) ?? [])), free("More for the same muscles", move ? moreFor({ move, options }, plan.place, week.library) : [])].filter((x) => x.items.length);
    const count = sections.reduce((n, x) => n + x.items.length, 0);
    return count > 1 ? (
      <SheetSelect label={`Swap ${e.exercise.name}`} title="Swap for" sections={sections} search={count > 10 ? "Search exercise" : undefined} onSelect={(slug) => patch({ swaps: { ...profile.swaps, [key]: slug } })} className="flex w-14 shrink-0 items-center justify-center text-accent active:bg-border">
        <SwapIcon />
      </SheetSelect>
    ) : null;
  };
  const all = [...places, NO_EQUIPMENT];
  const where = plan.entries.some((e) => e.swap) && (
    <SheetSelect
      label="Train this day at"
      title="Train this day at"
      sections={[{ items: choices(all.map((p) => p.id), plan.place.id, (id) => all.find((p) => p.id === id)!.name) }]}
      onSelect={(id) => patch({ elsewhere: Object.fromEntries([...Object.entries(profile.elsewhere ?? {}).filter(([key]) => key !== session.key), ...(id === week.place.id ? [] : [[session.key, id]])]) as Record<string, string> })}
      className="mt-3 inline-flex items-center gap-1 rounded-full bg-surface-2 px-3 py-2 text-sm font-semibold active:bg-border"
    >
      At: {plan.place.name}<ChevronDown />
    </SheetSelect>
  );
  return (
    <Sheet label={session.name} onClose={onClose}>
      <div className="px-1">
        <h2 className="text-2xl font-bold">{session.name}</h2>
        <p className="mt-0.5 text-sm text-muted">{plan.entries.length} exercises · about {session.minutes} min</p>
        <div className="flex flex-wrap gap-x-2">{where}{swap}</div>
        <ul aria-label="Exercises" className="mt-4 flex flex-col divide-y divide-border overflow-hidden rounded-2xl bg-surface-2">
          {plan.entries.map((e) => (
            <li key={e.exercise.id} className="flex items-stretch">
              <button onClick={() => setInfo(e.exercise.id)} className="flex min-w-0 flex-1 items-center gap-3 px-3 py-3 text-left active:bg-border">
                <ExerciseSummary exercise={e.exercise} parts={describeSets(e.list, effectiveTracking(e.exercise, undefined))} note={e.note && <span className="mt-0.5 block text-sm text-note">{e.note}</span>} />
              </button>
              {swaps(e)}
            </li>
          ))}
        </ul>
        <div className="sticky bottom-0 -mx-1 mt-4 bg-surface px-1 pt-3">
          <Button onClick={() => void start()}>Start workout</Button>
          <Button variant="ghost" className="mt-1" onClick={() => void saveSessions(userId, week, [session]).then(([full]) => setMade(full!))}>Save as routine</Button>
        </div>
      </div>
      {info && createPortal(<div className="fixed inset-0 z-50 overflow-y-auto bg-bg" style={{ paddingTop: "env(safe-area-inset-top)" }} onClick={(e) => e.stopPropagation()}><ExerciseDetail id={info} userId={userId} onBack={() => setInfo(null)} /></div>, document.body)}
    </Sheet>
  );
}
