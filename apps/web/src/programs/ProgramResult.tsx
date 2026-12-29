import type { Exercise } from "@liftlog/shared";
import { useLiveQuery } from "dexie-react-hooks";
import { useState } from "react";
import { db } from "../data/db";
import { inLibrary } from "../data/own-exercises";
import { NO_EQUIPMENT, type Place } from "../data/places";
import { buildProgram, dayDraft, DAYS, doseFor, freeName, GOALS, minutesFor, moreFor, recentBests, type ProgramDays, type ProgramGoal } from "../data/programs";
import { getRoutineFull, listRoutines, saveRoutine, type RoutineFull } from "../data/routines";
import { requestSync } from "../data/sync";
import { trainedMuscles } from "../data/muscles";
import { ChevronDown, ChevronLeft, ChevronRight, CircleCheckIcon } from "../icons";
import { BodyFigures } from "../MuscleMap";
import { navigate } from "../router";
import { StartRoutineSheet } from "../routines/StartRoutineSheet";
import { choices, SheetSelect } from "../sheet";
import { Button } from "../ui";
import { updateDraft, useDraft } from "./answers";
import { DaySheet, type DayEntry } from "./DaySheet";
import { GOAL_TEXT } from "./ProgramFinder";

const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const CHIP = "inline-flex items-center gap-1 rounded-full bg-surface-2 px-3 py-2 text-sm font-semibold active:bg-border";

/** The suggested week: change an answer, look into a day, swap exercises, and add it all as routines. */
export function ProgramResult({ userId, places, goal, days: dayCount, placeId, added }: { userId: string; places: Place[]; goal: ProgramGoal; days: ProgramDays; placeId: string; added: boolean }) {
  const { elsewhere, swaps } = useDraft();
  const all = [...places, NO_EQUIPMENT];
  const find = (id: string | undefined) => all.find((p) => p.id === id);
  const main = find(placeId) ?? NO_EQUIPMENT;
  const program = buildProgram({ goal, days: dayCount }, (d) => find(elsewhere[d]) ?? main);
  const [open, setOpen] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState<RoutineFull[]>([]);
  const [start, setStart] = useState(false);

  const library = useLiveQuery(async () => {
    const rows = await db.exercises.filter((e) => inLibrary(e, userId)).toArray();
    return { all: rows, bySlug: new Map<string, Exercise>(rows.map((e) => [e.slug, e])), bests: await recentBests(db, userId, rows.map((e) => e.id)) };
  }, [userId]);
  const own = useLiveQuery(() => listRoutines(db, userId), [userId]);
  if (!library || !own) return null;

  if (added && saved.length) {
    const first = saved[0]!;
    return (
      <main className="mx-auto flex min-h-dvh max-w-md flex-col items-center justify-center gap-3 px-6 pb-28 text-center">
        <span className="text-good"><CircleCheckIcon size={64} /></span>
        <h1 className="text-2xl font-bold">Your program is ready</h1>
        <p className="text-muted">{saved.map((r) => r.routine.name).join(", ")} are now among your routines. Change them whenever you like.</p>
        <Button className="mt-4" onClick={() => setStart(true)}>Start {first.routine.name}</Button>
        <Button variant="ghost" onClick={() => navigate("/routines", { replace: true })}>See my routines</Button>
        {start && (
          <StartRoutineSheet
            full={first}
            suggested="heavy"
            userId={userId}
            onClose={() => setStart(false)}
            onStarted={() => navigate("/", { replace: true })}
            onEdit={() => navigate(`/routines/${first.routine.id}`)}
          />
        )}
      </main>
    );
  }

  const swapKey = (day: number, i: number) => [goal, dayCount, program.days[day]!.place.id, day, i].join("/");
  const days = program.days.map((day, d) => {
    const entries = day.exercises.flatMap((x, i): DayEntry[] => {
      const options = x.options.flatMap((s) => library.bySlug.get(s) ?? []);
      const more = moreFor(x, day.place, library.all);
      const exercise = [...options, ...more].find((e) => e.slug === swaps[swapKey(d, i)]) ?? library.bySlug.get(x.slug);
      if (!exercise) return [];
      return [{ key: swapKey(d, i), exercise, options, more, ...doseFor(program.goal, x.role, exercise, library.bests.get(exercise.id), day.place) }];
    });
    return { ...day, entries, minutes: minutesFor(entries) };
  });
  const minutes = days.map((d) => d.minutes);
  const [shortest, longest] = [Math.min(...minutes), Math.max(...minutes)];
  const muscles = trainedMuscles(days.flatMap((d) => d.entries).map((e) => ({ exercise: e.exercise, sets: e.list.map((s) => ({ ...s, completedAt: "planned" })) })));
  const weighted = days.some((d) => d.entries.some((e) => e.list[0]?.weightKg));

  async function add() {
    setSaving(true);
    const made: RoutineFull[] = [];
    for (const day of days) {
      const id = await saveRoutine(db, userId, dayDraft(freeName(day.name, own!), day.place, day.entries));
      made.push((await getRoutineFull(db, id))!);
    }
    requestSync();
    setSaved(made);
    updateDraft({ elsewhere: {}, swaps: {} });
    setSaving(false);
    navigate("/programs/added", { replace: true });
  }

  return (
    <main className="mx-auto flex max-w-md flex-col gap-4 px-4 pb-52 pt-4">
      <header>
        <button onClick={() => history.back()} data-back className="-ml-2 flex items-center text-accent" aria-label="Back"><ChevronLeft /></button>
      </header>
      <div>
        <p className="text-sm font-semibold text-accent">Your program</p>
        <h1 className="mt-0.5 text-3xl font-bold leading-tight">{program.title}</h1>
        <p className="mt-2 text-muted">{program.why}</p>
      </div>

      <div className="flex flex-wrap gap-2">
        <SheetSelect label="Goal" title="Goal" className={CHIP} sections={[{ items: choices(GOALS, goal, (g) => GOAL_TEXT[g].label) }]} onSelect={(g) => updateDraft({ goal: g })}>
          {GOAL_TEXT[goal].label}<ChevronDown />
        </SheetSelect>
        <SheetSelect label="Days a week" title="Days a week" className={CHIP} sections={[{ items: choices(DAYS, dayCount, (n) => `${n} days`) }]} onSelect={(n) => updateDraft({ days: n, elsewhere: {} })}>
          {dayCount} days<ChevronDown />
        </SheetSelect>
        <SheetSelect
          label="Where you train"
          title="Where you train"
          className={CHIP}
          sections={[{ items: choices(all.map((p) => p.id), main.id, (id) => find(id)!.name) }, { items: [{ value: "edit", label: "Add or change places" }] }]}
          onSelect={(id) => (id === "edit" ? navigate("/places") : updateDraft({ placeId: id, elsewhere: {} }))}
        >
          {main.name}<ChevronDown />
        </SheetSelect>
      </div>

      <section aria-label="Your week" className="rounded-2xl bg-surface p-4">
        <div className="flex items-baseline justify-between gap-3">
          <h2 className="font-semibold">A week could look like this</h2>
          <span className="shrink-0 text-sm text-muted">{shortest === longest ? shortest : `${shortest}–${longest}`} min</span>
        </div>
        <ol className="mt-3 grid grid-cols-7 gap-1.5 text-center text-xs">
          {WEEKDAYS.map((name, w) => {
            const on = program.days.some((d) => d.weekday === w);
            return (
              <li key={name} aria-label={`${name}, ${on ? "workout" : "rest"}`} className="flex flex-col items-center gap-1.5">
                <span className={`h-9 w-full rounded-lg ${on ? "bg-accent" : "bg-surface-2"}`} />
                <span className={on ? "font-semibold" : "text-muted"}>{name}</span>
              </li>
            );
          })}
        </ol>
      </section>

      <section aria-label="Workouts" className="flex flex-col divide-y divide-border overflow-hidden rounded-2xl bg-surface">
        {days.map((day, d) => (
          <button key={day.name} onClick={() => setOpen(d)} className="flex items-center gap-3 px-4 py-3.5 text-left active:bg-surface-2">
            <span className="min-w-0 flex-1">
              <span className="flex items-baseline justify-between gap-2">
                <span className="font-semibold">{day.name}{day.place.id !== main.id && <span className="font-normal text-accent"> · {day.place.name}</span>}</span>
                <span className="shrink-0 text-sm text-muted">about {day.minutes} min</span>
              </span>
              <span className="mt-0.5 line-clamp-2 text-sm text-muted">{day.entries.map((e) => e.exercise.name).join(", ")}</span>
            </span>
            <span className="shrink-0 text-muted"><ChevronRight /></span>
          </button>
        ))}
      </section>
      <p className="-mt-2 px-1 text-sm text-muted">
        Tap a workout to swap exercises or train it somewhere else.
        {weighted && " Weights come from what you've lifted lately."}
      </p>

      {program.noBack && (
        <p role="note" className="rounded-2xl bg-warn/15 px-4 py-3 text-sm text-warn">Nothing here trains your back. A pull-up bar, a pair of dumbbells or a kettlebell would fill that gap.</p>
      )}

      <section aria-label="Muscles trained" className="rounded-2xl bg-surface p-4">
        <h2 className="font-semibold">Muscles over the week</h2>
        <BodyFigures muscles={muscles} className="mt-3" />
        <p className="sr-only">{[...muscles.primary, ...muscles.secondary].join(", ")}</p>
      </section>

      <div className="fixed inset-x-0 z-20 mx-auto max-w-md px-4" style={{ bottom: "calc(var(--tab-bar-bottom) + 5rem)" }}>
        <Button className="shadow-lg shadow-black/30" disabled={saving} onClick={() => void add()}>Add {days.length} routines</Button>
      </div>

      {open !== null && days[open] && (
        <DaySheet
          name={days[open].name}
          minutes={days[open].minutes}
          entries={days[open].entries}
          userId={userId}
          place={days[open].place}
          places={all}
          onPlace={(id) => updateDraft({ elsewhere: { ...elsewhere, [open]: id } })}
          onSwap={(key, slug) => updateDraft({ swaps: { ...swaps, [key]: slug } })}
          onClose={() => setOpen(null)}
        />
      )}
    </main>
  );
}
