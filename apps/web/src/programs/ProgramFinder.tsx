import { useState, type ReactNode } from "react";
import { db } from "../data/db";
import { DAYS, GOALS, type ProgramDays, type ProgramGoal } from "../data/programs";
import { goalOf, useTrainingProfile } from "../data/training-profile";
import { newPlace, NO_EQUIPMENT, savePlace, usePlaces, type Place } from "../data/places";
import { BarsIcon, BuildingIcon, CheckIcon, ChevronLeft, ChevronRight, HeartPulseIcon, HouseIcon, TrophyIcon, UserIcon } from "../icons";
import { gearText } from "../places/gear";
import { PlaceEditor } from "../places/PlaceEditor";
import { PlaceIcon } from "../places/PlacesPage";
import { navigate } from "../router";
import { updateDraft, useDraft } from "./answers";
import { ProgramResult } from "./ProgramResult";

export const GOAL_TEXT: Record<ProgramGoal, { label: string; about: string; icon: ReactNode }> = {
  strength: { label: "Get stronger", about: "Heavier weights, fewer reps, longer rest", icon: <TrophyIcon size={24} /> },
  muscle: { label: "Build muscle", about: "More sets and medium weights", icon: <span className="[&>svg]:h-6 [&>svg]:w-6"><BarsIcon /></span> },
  fitness: { label: "Stay in shape", about: "The essentials, in shorter workouts", icon: <HeartPulseIcon /> },
};
export const DAYS_TEXT: Record<ProgramDays, string> = {
  2: "Full body both times",
  3: "Full body, a new mix each time",
  4: "Upper body and legs, twice each",
  5: "Upper, lower, push, pull and legs",
};
/**
 * Three questions, one per screen, then a program. Every step has a path of its own, so the back
 * swipe goes one question back.
 */
export function ProgramFinder({ userId, path }: { userId: string; path: string }) {
  const { goal, days, placeId } = useDraft();
  /** Marked as the likely answers, still a tap to confirm. */
  const training = useTrainingProfile(userId);
  const places = usePlaces(userId);
  const [adding, setAdding] = useState<Place | null>(null);
  const step = path.split("/")[2];
  if (!places) return null;

  const pickPlace = (id: string, replace = false) => {
    updateDraft({ placeId: id, elsewhere: {}, swaps: {} });
    navigate("/programs/result", { replace });
  };
  const add = async (kind: Place["kind"], name: string) => {
    setAdding(await newPlace(kind, name));
    navigate("/programs/new-place");
  };

  // Opened in the middle, e.g. after a reload: start over.
  if (goal && days && placeId && (step === "result" || step === "added")) return <ProgramResult userId={userId} places={places} goal={goal} days={days} placeId={placeId} added={step === "added"} />;
  if (goal && days && adding && step === "new-place")
    return <PlaceEditor place={adding} isNew onCancel={() => history.back()} onSave={(p) => void savePlace(db, userId, p).then(() => pickPlace(p.id, true))} />;

  if (goal && days && step === "where") {
    const missing = (["gym", "home"] as const).filter((kind) => !places.some((p) => p.kind === kind));
    return (
      <Question
        n={3}
        title="Where do you train?"
        value={placeId}
        options={[
          ...places.map((p) => ({ value: p.id, label: p.name, about: gearText(p), icon: <PlaceIcon kind={p.kind} /> })),
          ...missing.map((kind) => (kind === "gym" ? { value: "new-gym", label: "Gym", about: "Barbells, dumbbells, cables and machines", icon: <BuildingIcon /> } : { value: "new-home", label: "Home", about: "Tell us what you have, down to the weights", icon: <HouseIcon /> })),
          { value: "none", label: NO_EQUIPMENT.name, about: "Just the floor", icon: <UserIcon /> },
        ]}
        onPick={(v) => {
          if (v === "new-home") void add("home", "Home");
          // A gym has everything until told otherwise.
          else if (v === "new-gym") void newPlace("gym", "Gym").then((p) => savePlace(db, userId, p).then(() => pickPlace(p.id)));
          else pickPlace(v);
        }}
        footer={
          <button onClick={() => (missing.length ? void add("gym", "") : navigate("/places"))} className="py-3 text-center font-semibold text-accent">
            {missing.length ? "Add another place" : "Add or change places"}
          </button>
        }
      />
    );
  }
  if (goal && step === "days")
    return (
      <Question
        n={2}
        title="How many days a week?"
        hint="Pick what you can keep up most weeks."
        value={days ?? DAYS.find((d) => d === training?.days)}
        options={DAYS.map((value) => ({ value, label: `${value} days`, about: DAYS_TEXT[value], icon: <span className="text-2xl font-bold tabular-nums">{value}</span> }))}
        onPick={(v) => {
          updateDraft({ days: v, elsewhere: {}, swaps: {} });
          navigate("/programs/where");
        }}
      />
    );
  return (
    <Question
      n={1}
      title="What do you want most?"
      value={goal ?? (training?.focus ? goalOf(training.focus) : undefined)}
      options={GOALS.map((value) => ({ value, ...GOAL_TEXT[value] }))}
      onPick={(v) => {
        updateDraft({ goal: v });
        navigate("/programs/days");
      }}
    />
  );
}

function Question<T extends string | number>({ n, title, hint, value, options, onPick, footer }: { footer?: ReactNode; n: number; title: string; hint?: string; value: T | undefined; options: { value: T; label: string; about: string; icon: ReactNode }[]; onPick: (v: T) => void }) {
  return (
    <main className="mx-auto flex max-w-md flex-col gap-3 px-4 pb-28 pt-4">
      <header className="flex items-center gap-3">
        <button onClick={() => (history.length > 1 ? history.back() : navigate("/routines"))} data-back className="-ml-2 flex items-center text-accent" aria-label="Back">
          <ChevronLeft />
        </button>
        <div role="img" aria-label={`Question ${n} of 3`} className="flex flex-1 gap-1.5 pr-4">
          {[1, 2, 3].map((i) => <span key={i} className={`h-1.5 flex-1 rounded-full ${i <= n ? "bg-accent" : "bg-surface-2"}`} />)}
        </div>
      </header>
      <h1 className="mt-4 text-3xl font-bold leading-tight">{title}</h1>
      {hint && <p className="-mt-1 text-muted">{hint}</p>}
      <div className="mt-3 flex flex-col gap-3">
        {options.map((o) => {
          const picked = o.value === value;
          return (
            <button
              key={o.value}
              onClick={() => onPick(o.value)}
              aria-pressed={picked}
              className={`flex min-h-22 items-center gap-4 rounded-2xl bg-surface px-4 py-4 text-left ring-inset active:bg-surface-2 ${picked ? "ring-2 ring-accent" : ""}`}
            >
              <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-accent/15 text-accent">{o.icon}</span>
              <span className="min-w-0 flex-1">
                <span className="block text-lg font-semibold">{o.label}</span>
                <span className="line-clamp-2 text-sm text-muted">{o.about}</span>
              </span>
              <span className={`shrink-0 ${picked ? "text-accent" : "text-muted"}`}>{picked ? <CheckIcon /> : <ChevronRight />}</span>
            </button>
          );
        })}
        {footer}
      </div>
    </main>
  );
}
