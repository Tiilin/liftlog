import type { Exercise, TargetSet } from "@liftlog/shared";
import { useState } from "react";
import { createPortal } from "react-dom";
import { describeSets, effectiveTracking } from "../data/tracking";
import type { Place } from "../data/places";
import { ChevronDown, SwapIcon } from "../icons";
import { ExerciseDetail } from "../library/ExerciseDetail";
import { ExerciseSummary } from "../library/ExerciseSummary";
import { choices, Sheet, SheetSelect } from "../sheet";
import { Button } from "../ui";

export interface DayEntry {
  key: string;
  exercise: Exercise;
  /** The best ones to swap for, this one included, and the rest of the library for the same muscles. */
  options: Exercise[];
  more: Exercise[];
  list: TargetSet[];
  rest: number;
  /** Why the reps differ, when the weights at the place decide. */
  note: string | null;
}

/** One workout of a suggested program: tap an exercise to read about it, or swap it for one that does the same job. */
export function DaySheet({ name, minutes, entries, place, places, onPlace, userId, onSwap, onClose }: { place: Place; places: Place[]; onPlace: (id: string) => void; name: string; minutes: number; entries: DayEntry[]; userId: string; onSwap: (key: string, slug: string) => void; onClose: () => void }) {
  const [info, setInfo] = useState<string | null>(null);
  const sets = entries.reduce((n, e) => n + e.list.length, 0);
  const taken = new Set(entries.map((e) => e.exercise.id));
  return (
    <Sheet label={name} onClose={onClose}>
      <div className="px-1">
        <h2 className="text-2xl font-bold">{name}</h2>
        <p className="mt-0.5 text-sm text-muted">{entries.length} exercises · {sets} sets · about {minutes} min</p>
        <SheetSelect
          label="Train this day at"
          title="Train this day at"
          sections={[{ items: choices(places.map((p) => p.id), place.id, (id) => places.find((p) => p.id === id)!.name) }]}
          onSelect={onPlace}
          className="mt-3 inline-flex items-center gap-1 rounded-full bg-surface-2 px-3 py-2 text-sm font-semibold active:bg-border"
        >
          At: {place.name}<ChevronDown />
        </SheetSelect>
        {entries.some((e) => effectiveTracking(e.exercise, undefined) === "weight_reps" && !e.list[0]?.weightKg) && (
          <p className="mt-3 text-sm text-muted">Where there is no weight yet, start with one that leaves you 2 more reps.</p>
        )}
        <ul aria-label="Exercises" className="mt-4 flex flex-col divide-y divide-border overflow-hidden rounded-2xl bg-surface-2">
          {entries.map((e) => {
            const free = (list: Exercise[]) => choices(list.filter((o) => o.id === e.exercise.id || !taken.has(o.id)).map((o) => o.slug), e.exercise.slug, (s) => list.find((o) => o.slug === s)!.name);
            const sections = [{ title: "Suggested", items: free(e.options) }, { title: "More for the same muscles", items: free(e.more) }];
            const count = sections[0]!.items.length + sections[1]!.items.length;
            return (
              <li key={e.key} className="flex items-stretch">
                <button onClick={() => setInfo(e.exercise.id)} className="flex min-w-0 flex-1 items-center gap-3 py-3 pl-3 text-left active:bg-border">
                  <ExerciseSummary exercise={e.exercise} parts={describeSets(e.list, effectiveTracking(e.exercise, undefined))} note={e.note && <span className="mt-0.5 block text-sm text-note">{e.note}</span>} />
                </button>
                {count > 1 && (
                  <SheetSelect
                    label={`Swap ${e.exercise.name}`}
                    title="Swap for"
                    sections={sections}
                    search={count > 10 ? "Search exercise" : undefined}
                    onSelect={(slug) => onSwap(e.key, slug)}
                    className="flex w-14 shrink-0 items-center justify-center text-accent active:bg-border"
                  >
                    <SwapIcon />
                  </SheetSelect>
                )}
              </li>
            );
          })}
        </ul>
        <div className="sticky bottom-0 -mx-1 mt-4 bg-surface px-1 pt-3">
          <Button variant="secondary" onClick={onClose}>Done</Button>
        </div>
      </div>
      {info &&
        createPortal(
          <div className="fixed inset-0 z-50 overflow-y-auto bg-bg" style={{ paddingTop: "env(safe-area-inset-top)" }} onClick={(e) => e.stopPropagation()}>
            <ExerciseDetail id={info} userId={userId} onBack={() => setInfo(null)} />
          </div>,
          document.body,
        )}
    </Sheet>
  );
}
