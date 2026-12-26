import { useState, type ReactNode } from "react";
import { DAYS, EQUIPMENT, GOALS, type Answers, type ProgramDays, type ProgramEquipment, type ProgramGoal } from "../data/programs";
import { BarsIcon, BuildingIcon, CheckIcon, ChevronLeft, ChevronRight, DumbbellIcon, HeartPulseIcon, HouseIcon, TrophyIcon, UserIcon } from "../icons";
import { navigate } from "../router";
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
export const EQUIPMENT_TEXT: Record<ProgramEquipment, { label: string; about: string; icon: ReactNode }> = {
  gym: { label: "Full gym", about: "Barbells, dumbbells, cables and machines", icon: <BuildingIcon /> },
  barbell: { label: "Barbell at home", about: "Bar, bench and a rack with a pull-up bar", icon: <HouseIcon /> },
  dumbbells: { label: "Dumbbells", about: "A pair of dumbbells and a bench", icon: <DumbbellIcon /> },
  none: { label: "Your own body", about: "The floor and a pull-up bar", icon: <UserIcon /> },
};

/**
 * Three questions, one per screen, then a program. Every step has a path of its own, so the back
 * swipe goes one question back; the answers live here, above the steps.
 */
export function ProgramFinder({ userId, path }: { userId: string; path: string }) {
  const [answers, setAnswers] = useState<Partial<Answers>>({});
  const { goal, days, equipment } = answers;
  const step = path.split("/")[2];
  // Opened in the middle, e.g. after a reload: start over.
  if (goal && days && equipment && (step === "result" || step === "added"))
    return <ProgramResult userId={userId} answers={{ goal, days, equipment }} onChange={(patch) => setAnswers({ ...answers, ...patch })} added={step === "added"} />;

  if (goal && days && step === "equipment")
    return (
      <Question
        n={3}
        title="What can you train with?"
        value={equipment}
        options={EQUIPMENT.map((value) => ({ value, ...EQUIPMENT_TEXT[value] }))}
        onPick={(v) => {
          setAnswers({ ...answers, equipment: v });
          navigate("/programs/result");
        }}
      />
    );
  if (goal && step === "days")
    return (
      <Question
        n={2}
        title="How many days a week?"
        hint="Pick what you can keep up most weeks."
        value={days}
        options={DAYS.map((value) => ({ value, label: `${value} days`, about: DAYS_TEXT[value], icon: <span className="text-2xl font-bold tabular-nums">{value}</span> }))}
        onPick={(v) => {
          setAnswers({ ...answers, days: v });
          navigate("/programs/equipment");
        }}
      />
    );
  return (
    <Question
      n={1}
      title="What do you want most?"
      value={goal}
      options={GOALS.map((value) => ({ value, ...GOAL_TEXT[value] }))}
      onPick={(v) => {
        setAnswers({ ...answers, goal: v });
        navigate("/programs/days");
      }}
    />
  );
}

function Question<T extends string | number>({ n, title, hint, value, options, onPick }: { n: number; title: string; hint?: string; value: T | undefined; options: { value: T; label: string; about: string; icon: ReactNode }[]; onPick: (v: T) => void }) {
  return (
    <main className="mx-auto flex max-w-md flex-col gap-3 px-4 pb-28 pt-4">
      <header className="flex items-center gap-3">
        <button onClick={() => (history.length > 1 ? history.back() : navigate("/routines"))} className="-ml-2 flex items-center text-accent" aria-label="Back">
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
                <span className="block text-sm text-muted">{o.about}</span>
              </span>
              <span className={`shrink-0 ${picked ? "text-accent" : "text-muted"}`}>{picked ? <CheckIcon /> : <ChevronRight />}</span>
            </button>
          );
        })}
      </div>
    </main>
  );
}
