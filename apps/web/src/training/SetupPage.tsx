import { useState, type ReactNode } from "react";
import { AIMS, FOCUSES, LEVELS, SPORTS, YOGA_AIMS, type RaceGoal, type Sport, type TrainingProfile } from "@liftlog/shared";
import { isEndurance, saveTrainingProfile, seasonOf } from "../data/training-profile";
import { LONGEST_SEASON, partOf, seasonMonths } from "../data/season";
import { dayChoices } from "../data/training-week";
import { BuildingIcon, CalendarIcon, CheckIcon, ChevronDown, ChevronLeft, HouseIcon, TargetIcon, UserIcon } from "../icons";
import { navigate } from "../router";
import { db } from "../data/db";
import { requestSync } from "../data/sync";
import { newPlace, NO_EQUIPMENT, savePlace, usePlaces, type Place } from "../data/places";
import { useWeeklyGoal } from "../data/settings";
import { updateSettings } from "../data/social";
import { gearText } from "../places/gear";
import { PlaceEditor } from "../places/PlaceEditor";
import { PlaceIcon } from "../places/PlacesPage";
import { SheetSelect } from "../sheet";
import { Button, SWITCH } from "../ui";
import { Segments } from "../wod/parts";
import { AIM_TEXT, FOCUS_TEXT, LEVEL_TEXT, MONTH_NAMES, SPORT_TEXT, YOGA_TEXT } from "./text";
import { YearStrip } from "./YearCard";

export type StepId = "sports" | "main" | "focus" | "aim" | "yoga" | "season" | "level" | "where" | "days" | "year";
type Draft = Omit<TrainingProfile, "days"> & { days: number | null };
const EMPTY: Draft = { sports: [], focus: null, aim: null, yogaAim: null, season: null, levels: {}, days: null, routines: {} };

/** The sports whose sessions depend on what there is to train with. */
const NEEDS_PLACE: ReadonlySet<Sport> = new Set(["strength", "crossfit", "calisthenics", "skiing"]);

/** Only the questions that change something for what was picked. */
export const stepsFor = (sports: readonly Sport[]): StepId[] => [
  "sports",
  ...(sports.length > 1 ? (["main"] as const) : []),
  ...(sports.includes("strength") ? (["focus"] as const) : []),
  ...(sports.some(isEndurance) ? (["aim"] as const) : []),
  ...(sports.includes("yoga") ? (["yoga"] as const) : []),
  ...(sports.includes("skiing") ? (["season"] as const) : []),
  "level",
  ...(sports.some((s) => NEEDS_PLACE.has(s)) ? (["where"] as const) : []),
  "days",
];

/** Kept outside the page until it is saved, since each question has a path of its own and the back swipe goes one back. */
let unsaved: Draft | null = null;
const keep = (d: Draft | null) => {
  unsaved = d;
};

/** A goal can be set in the middle of the questions, or before them by someone without a plan. */
let goalAsked = false;
const askGoal = (on: boolean) => {
  goalAsked = on;
};
export const goalForSetup = {
  waiting: () => goalAsked && unsaved !== null,
  done(goal: RaceGoal) {
    const d = goalAsked && unsaved ? unsaved : { ...EMPTY, sports: [goal.sport] };
    const sports = d.sports.includes(goal.sport) ? d.sports : [...d.sports, goal.sport];
    keep({ ...d, sports, aim: "further", goals: [goal] });
    const steps = stepsFor(sports);
    navigate(`/training/setup/${goalAsked ? steps[steps.indexOf("aim") + 1] : "sports"}`);
    goalAsked = false;
  },
};

/** What comes first in each month, to start from: skiing while there is snow. */
const yearFrom = (d: Draft): Sport[] => {
  const rest = d.sports.find((s) => s !== "skiing") ?? d.sports[0]!;
  return MONTH_NAMES.map((_, m) => (d.sports.includes("skiing") && partOf(seasonOf(d), m) === "season" ? "skiing" : d.sports[0] === "skiing" ? rest : d.sports[0]!));
};

/** The questions, one per screen. With `only`, a single one of them is answered again. */
export function SetupPage({ userId, profile, step, only }: { userId: string; profile: TrainingProfile | null; step: StepId; only: boolean }) {
  const [draft, setDraft] = useState<Draft>(() => (only ? null : unsaved) ?? profile ?? EMPTY);
  const set = (patch: Partial<Draft>): Draft => {
    const d = { ...draft, ...patch };
    setDraft(d);
    keep(d);
    return d;
  };
  const goal = useWeeklyGoal();
  const places = usePlaces(userId);
  const [adding, setAdding] = useState<Place | null>(null);
  const [goalToo, setGoalToo] = useState(true);
  const steps = stepsFor(draft.sports);
  const at = Math.max(0, steps.indexOf(step === "year" ? "main" : step));
  const [paint, setPaint] = useState<Sport | null>(null);

  const next = (d = draft) => {
    const all = stepsFor(d.sports);
    // Changing what you train can bring questions that haven't been answered.
    const go = only ? all.find((s) => !answered(d, s)) : all[all.indexOf(step === "year" ? "main" : step) + 1];
    if (go) return navigate(`/training/setup/${go}`);
    const days = Math.min(d.days!, Math.max(...dayChoices(d.sports)));
    askGoal(false);
    void saveTrainingProfile(db, userId, { ...d, days }).then(() => {
      requestSync();
      if (step === "days" && goalToo && days !== goal) void updateSettings(db, { weeklyGoal: days });
      keep(null);
      if (only) history.back();
      else navigate("/training/new", { replace: true });
    });
  };
  const pick = (patch: Partial<Draft>) => next(set(patch));
  const frame = (title: string, hint: string | null, body: ReactNode, button = false, run = () => next()) => (
    <main className="mx-auto flex max-w-md flex-col gap-3 px-4 pb-44 pt-4">
      <header className="flex items-center gap-3">
        <button onClick={() => (history.length > 1 ? history.back() : navigate("/training"))} data-back className="-ml-2 flex items-center text-accent" aria-label="Back"><ChevronLeft /></button>
        {!only && (
          <div role="img" aria-label={`Question ${at + 1} of ${steps.length}`} className="flex flex-1 gap-1.5 pr-4">
            {steps.map((s, i) => <span key={s} className={`h-1.5 flex-1 rounded-full ${i <= at ? "bg-accent" : "bg-surface-2"}`} />)}
          </div>
        )}
      </header>
      <h1 className="mt-3 text-3xl font-bold leading-tight">{title}</h1>
      {hint && <p className="-mt-1 text-muted">{hint}</p>}
      <div className="mt-2 flex flex-col gap-2.5">{body}</div>
      {button && (
        <div className="fixed inset-x-0 z-20 mx-auto max-w-md px-4" style={{ bottom: "calc(var(--tab-bar-bottom) + 5rem)" }}>
          <Button className="shadow-lg shadow-black/30 disabled:bg-surface-2 disabled:text-muted disabled:opacity-100" disabled={!answered(draft, step)} onClick={run}>{only ? "Save" : "Next"}</Button>
        </div>
      )}
    </main>
  );
  const rows = <T extends string>(options: readonly T[], text: Record<T, { label: string; about: string; icon?: ReactNode }>, value: T | null | undefined, onPick: (v: T) => void) =>
    options.map((o) => <Row key={o} {...text[o]} on={o === value} onClick={() => onPick(o)} />);

  const save = (place: Place) => void savePlace(db, userId, place).then(() => pick({ placeId: place.id }));
  if (adding) return <PlaceEditor place={adding} isNew onCancel={() => setAdding(null)} onSave={save} />;

  if (step === "year" && draft.sports.length > 1) {
    const months = draft.mainByMonth?.map((s) => (draft.sports.includes(s) ? s : draft.sports[0]!)) ?? yearFrom(draft);
    const brush = paint ?? draft.sports.find((s) => s !== months[0]) ?? draft.sports[0]!;
    return frame(
      "What comes first, month by month?",
      "Pick a sport, then tap the months where it matters most. The others keep a few days.",
      <>
        <div role="radiogroup" aria-label="Sport" className="flex flex-wrap gap-2">
          {draft.sports.map((s) => (
            <button key={s} role="radio" aria-checked={s === brush} onClick={() => setPaint(s)} className={`flex min-h-11 items-center gap-2 rounded-full px-4 font-semibold ${s === brush ? "bg-accent text-white" : "bg-surface active:bg-surface-2"}`}>{SPORT_TEXT[s].icon}{SPORT_TEXT[s].label}</button>
          ))}
        </div>
        <div className="mt-2 grid grid-cols-3 gap-2">
          {MONTH_NAMES.map((name, m) => {
            const s = months[m]!;
            return (
              <button key={name} aria-label={`${name}: ${SPORT_TEXT[s].label}`} onClick={() => set({ mainByMonth: months.map((x, i) => (i === m ? brush : x)) })} className={`flex h-20 flex-col items-center justify-center gap-1.5 rounded-2xl ${s === brush ? "bg-accent/15 text-accent ring-1 ring-inset ring-accent" : "bg-surface text-muted active:bg-surface-2"}`}>
                {SPORT_TEXT[s].icon}<span className="text-sm font-semibold text-fg">{name}</span>
              </button>
            );
          })}
        </div>
        <button onClick={() => pick({ mainByMonth: undefined })} className="mt-1 py-3 text-center font-semibold text-accent">The same all year</button>
      </>,
      true,
      () => pick({ mainByMonth: months }),
    );
  }

  switch (steps[at]) {
    case "main":
      return frame("Which matters most to you?", "It gets the most days, and comes first in the app.", <>
        {rows(draft.sports, SPORT_TEXT, only && !draft.mainByMonth ? draft.sports[0] : null, (main) => pick({ sports: [main, ...draft.sports.filter((s) => s !== main)], mainByMonth: undefined }))}
        {!only && <Row label="It changes over the year" about="Such as skiing in winter and cycling in summer" icon={<CalendarIcon />} on={!!draft.mainByMonth} onClick={() => { set({}); navigate("/training/setup/year"); }} />}
      </>);
    case "focus":
      return frame("What kind of strength training?", null, rows(FOCUSES, FOCUS_TEXT, draft.focus, (focus) => pick({ focus })));
    case "aim": {
      const of = draft.sports.filter(isEndurance).map((s) => SPORT_TEXT[s].label.toLowerCase());
      return frame(`What do you want from ${of.length > 1 ? "your cardio" : `your ${of[0]}`}?`, of.length > 1 ? `Counts for ${of.join(", ")}.` : null, <>
        {rows(AIMS, AIM_TEXT, draft.goals?.length && !only ? null : draft.aim, (aim) => { askGoal(false); pick({ aim, ...(only ? {} : { goals: undefined }) }); })}
        {!only && <Row label="Train for something" about="A race or a distance, on a day" icon={<TargetIcon />} on={!!draft.goals?.length} onClick={() => { set({}); askGoal(true); navigate("/goals/new/sport"); }} />}
      </>);
    }
    case "yoga":
      return frame("What do you want from yoga?", null, rows(YOGA_AIMS, YOGA_TEXT, draft.yogaAim, (yogaAim) => pick({ yogaAim })));
    case "season": {
      const s = seasonOf(draft);
      const month = (label: string, value: number, pick: (m: number) => void, allowed: (m: number) => boolean) => (
        <SheetSelect
          label={label}
          title={label}
          sections={[{ items: MONTH_NAMES.flatMap((name, m) => (allowed(m) ? [{ value: m, label: name, checked: m === value }] : [])) }]}
          onSelect={pick}
          className="flex w-full items-center justify-between rounded-2xl bg-surface px-4 py-4 text-left active:bg-surface-2"
        >
          <span className="font-semibold">{label}</span><span className="flex items-center gap-1 text-muted">{MONTH_NAMES[value]}<ChevronDown /></span>
        </SheetSelect>
      );
      const fits = (from: number, to: number) => seasonMonths({ from, to }) <= LONGEST_SEASON;
      return frame(
        "When do you ski on snow?",
        "The rest of the year you get roller skis, SkiErg, running and strength instead.",
        <>
          {month("First month", s.from, (from) => set({ season: { from, to: fits(from, s.to) ? s.to : (from + LONGEST_SEASON - 1) % 12 } }), () => true)}
          {month("Last month", s.to, (to) => set({ season: { from: s.from, to } }), (to) => fits(s.from, to))}
          <div className="mt-2 rounded-2xl bg-surface p-4"><YearStrip season={s} month={null} legend /></div>
        </>,
        true,
      );
    }
    case "level":
      return frame(
        "How used to it are you?",
        "You can be new to one thing and good at another.",
        draft.sports.map((s) => (
          <section key={s} className="rounded-2xl bg-surface p-4">
            <h2 className="mb-3 flex items-center gap-2.5 font-semibold"><span className="text-accent">{SPORT_TEXT[s].icon}</span>{SPORT_TEXT[s].label}</h2>
            <Segments label={SPORT_TEXT[s].label} options={LEVELS.map((l) => [l, LEVEL_TEXT[l]] as const)} value={draft.levels[s] ?? null} onPick={(l) => set({ levels: { ...draft.levels, [s]: l } })} />
          </section>
        )),
        true,
      );
    case "where": {
      if (!places) return null;
      const missing = (["gym", "home"] as const).filter((kind) => !places.some((p) => p.kind === kind));
      const add = (kind: Place["kind"], name: string) => void newPlace(kind, name).then(setAdding);
      return frame(
        "Where do you train?",
        "The exercises and weights follow what there is. A single day can be somewhere else, you choose that in the plan.",
        <>
          {places.map((p) => <Row key={p.id} label={p.name} about={gearText(p)} icon={<PlaceIcon kind={p.kind} />} on={p.id === draft.placeId} onClick={() => pick({ placeId: p.id })} />)}
          {/* A gym has everything until told otherwise. */}
          {missing.includes("gym") && <Row label="Gym" about="Barbells, dumbbells, cables and machines" icon={<BuildingIcon />} on={false} onClick={() => void newPlace("gym", "Gym").then(save)} />}
          {missing.includes("home") && <Row label="Home" about="Say what you have, down to the weights" icon={<HouseIcon />} on={false} onClick={() => add("home", "Home")} />}
          <Row label={NO_EQUIPMENT.name} about="Just the floor" icon={<UserIcon />} on={draft.placeId === NO_EQUIPMENT.id} onClick={() => pick({ placeId: NO_EQUIPMENT.id })} />
          <button onClick={() => add("gym", "")} className="py-3 text-center font-semibold text-accent">Add another place</button>
        </>,
      );
    }
    case "days":
      return frame(
        "How many days a week?",
        "All your training together. Pick what you can keep up most weeks.",
        <>
        <div role="radiogroup" aria-label="Days a week" className="grid grid-cols-5 gap-2">
          {dayChoices(draft.sports).map((n) => (
            <button key={n} role="radio" aria-checked={n === draft.days} aria-label={`${n} days`} onClick={() => set({ days: n })} className={`h-20 rounded-2xl text-3xl font-bold tabular-nums ${n === draft.days ? "bg-accent text-white" : "bg-surface active:bg-surface-2"}`}>{n}</button>
          ))}
        </div>
        {draft.days !== null && draft.days !== goal && (
          <label className="mt-2 flex items-center gap-3 rounded-2xl bg-surface p-4">
            <span className="min-w-0 flex-1">
              <span className="block font-semibold">Make it my weekly goal</span>
              <span className="block text-sm text-muted">{draft.days} workouts instead of {goal}</span>
            </span>
            <input type="checkbox" role="switch" checked={goalToo} onChange={(e) => setGoalToo(e.target.checked)} className={SWITCH} />
          </label>
        )}
        </>,
        true,
      );
    default:
      return frame(
        "What do you train?",
        "Pick one or several. Everything else stays in the app.",
        SPORTS.map((s) => {
          const on = draft.sports.includes(s);
          return <Row key={s} {...SPORT_TEXT[s]} on={on} multi onClick={() => set({ sports: on ? draft.sports.filter((x) => x !== s) : [...draft.sports, s] })} />;
        }),
        true,
      );
  }
}

function answered(d: Draft, s: StepId): boolean {
  switch (s) {
    case "sports": return d.sports.length > 0;
    case "main": return true;
    case "focus": return !!d.focus;
    case "aim": return !!d.aim;
    case "yoga": return !!d.yogaAim;
    case "season": return true;
    case "level": return d.sports.every((x) => d.levels[x]);
    case "where": return !!d.placeId;
    case "days": return !!d.days;
    case "year": return true;
  }
}

export function Row({ label, about, icon, on, multi = false, onClick }: { label: string; about: string; icon?: ReactNode; on: boolean; multi?: boolean; onClick: () => void }) {
  return (
    <button onClick={onClick} role={multi ? "checkbox" : undefined} aria-checked={multi ? on : undefined} aria-pressed={multi ? undefined : on} className={`flex min-h-16 items-center gap-3.5 rounded-2xl bg-surface px-4 py-3 text-left ring-inset active:bg-surface-2 ${on ? "ring-2 ring-accent" : ""}`}>
      {icon && <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-accent/15 text-accent">{icon}</span>}
      <span className="min-w-0 flex-1">
        <span className="block font-semibold">{label}</span>
        <span className="block text-sm text-muted">{about}</span>
      </span>
      <span className={`flex h-6 w-6 shrink-0 items-center justify-center ${multi ? "rounded-md" : "rounded-full"} ${on ? "bg-accent text-white" : "bg-surface-2"}`}>{on && <CheckIcon />}</span>
    </button>
  );
}
