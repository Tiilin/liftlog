import { useLiveQuery } from "dexie-react-hooks";
import { useState } from "react";
import { db } from "../data/db";
import { localDayKey, workoutFacts, workoutsByDay } from "../data/profile-stats";
import { navigate } from "../router";
import { VariantBadge } from "../routines/VariantBadge";
import { formatWeekly } from "./WeeklyChart";
import { PageHeader } from "./PageHeader";

const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

/** Month calendar with a dot on every training day; tap a day to see its workouts. */
export function CalendarPage({ userId }: { userId: string }) {
  const facts = useLiveQuery(() => workoutFacts(db, userId), [userId]);
  const today = new Date();
  const [month, setMonth] = useState(new Date(today.getFullYear(), today.getMonth(), 1));
  const [day, setDay] = useState<string | null>(localDayKey(today));
  const byDay = workoutsByDay(facts ?? []);

  const first = new Date(month);
  const lead = (first.getDay() + 6) % 7;
  const daysInMonth = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
  const cells: (Date | null)[] = [
    ...Array.from({ length: lead }, () => null),
    ...Array.from({ length: daysInMonth }, (_, i) => new Date(month.getFullYear(), month.getMonth(), i + 1)),
  ];
  const trainedThisMonth = cells.filter((d) => d && byDay.has(localDayKey(d))).length;
  const shift = (n: number) => setMonth(new Date(month.getFullYear(), month.getMonth() + n, 1));
  const selected = day ? (byDay.get(day) ?? []) : [];

  return (
    <main className="mx-auto flex max-w-md flex-col gap-4 px-4 pb-28 pt-4">
      <PageHeader title="Calendar" />
      <section aria-label="Month" className="rounded-2xl bg-surface p-4">
        <div className="mb-3 flex items-center justify-between">
          <button onClick={() => shift(-1)} aria-label="Previous month" className="rounded-lg px-3 py-1 text-xl text-accent">‹</button>
          <div className="text-center">
            <p className="font-semibold">{month.toLocaleDateString(undefined, { month: "long", year: "numeric" })}</p>
            <p className="text-xs text-muted">{trainedThisMonth} training {trainedThisMonth === 1 ? "day" : "days"}</p>
          </div>
          <button onClick={() => shift(1)} aria-label="Next month" className="rounded-lg px-3 py-1 text-xl text-accent">›</button>
        </div>
        <div className="grid grid-cols-7 gap-1 text-center text-xs text-muted">
          {WEEKDAYS.map((w) => <span key={w}>{w}</span>)}
        </div>
        <div className="mt-1 grid grid-cols-7 gap-1">
          {cells.map((d, i) => {
            if (!d) return <span key={`e${i}`} />;
            const key = localDayKey(d);
            const trained = byDay.has(key);
            const isToday = key === localDayKey(today);
            return (
              <button
                key={key}
                onClick={() => setDay(key)}
                aria-label={`${d.toLocaleDateString(undefined, { day: "numeric", month: "long" })}${trained ? ", workout" : ""}`}
                aria-pressed={day === key}
                className={`flex aspect-square flex-col items-center justify-center rounded-xl text-sm ${day === key ? "bg-surface-2" : ""} ${isToday ? "font-bold text-accent" : ""}`}
              >
                <span className={trained ? "flex h-8 w-8 items-center justify-center rounded-full bg-accent font-semibold text-white" : ""}>{d.getDate()}</span>
              </button>
            );
          })}
        </div>
      </section>

      {day && (
        <section aria-label="Selected day" className="flex flex-col gap-2">
          <h2 className="font-semibold">{new Date(`${day}T12:00:00`).toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long" })}</h2>
          {selected.length === 0 && <p className="text-sm text-muted">Rest day.</p>}
          {selected.map((f) => (
            <button key={f.workout.id} onClick={() => navigate(`/workouts/${f.workout.id}`)} className="rounded-2xl bg-surface p-4 text-left active:bg-surface-2">
              <span className="flex items-center gap-2 font-semibold">
                {new Date(f.workout.startedAt).toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" })}
                {f.workout.variant && <VariantBadge variant={f.workout.variant} />}
              </span>
              <span className="mt-1 block text-sm text-muted">
                {f.activity
                  ? [f.activity.label, f.activity.distance, formatWeekly("duration", f.durationMin)].filter(Boolean).join(" · ")
                  : `${formatWeekly("duration", f.durationMin)} · ${formatWeekly("volume", f.volumeKg)}`}
              </span>
            </button>
          ))}
        </section>
      )}
    </main>
  );
}
