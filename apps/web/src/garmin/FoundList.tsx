import { useState } from "react";
import { apiErrorText } from "../data/api";
import { db } from "../data/db";
import { garmin, type Found } from "../data/garmin";
import { CheckIcon } from "../icons";
import { ActivityIcon } from "../workout/ActivityIcon";
import { describeResult } from "./describe";

const day = (iso: string) => new Date(iso).toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" });

/** Which of the found activities to add: all of them until the user unticks some. */
export function useChoice(userId: string, found: readonly Found[]) {
  const [off, setOff] = useState<ReadonlySet<string>>(new Set());
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const chosen = found.filter((f) => !off.has(f.from.id));
  return {
    off,
    chosen,
    saving,
    error,
    toggle: (id: string) => setOff((s) => { const next = new Set(s); if (!next.delete(id)) next.add(id); return next; }),
    /** True when it was saved. */
    answer: async (add: readonly Found[]): Promise<boolean> => {
      setSaving(true);
      setError(null);
      try {
        await garmin.answer(db, userId, found, add);
        return true;
      } catch (e) {
        setError(apiErrorText(e, "Couldn't save that. Try again.", "No connection right now. Try again in a moment."));
        return false;
      } finally {
        setSaving(false);
      }
    },
  };
}

/** Activities from the watch, each with a tick. */
export function FoundList({ found, off, onToggle }: { found: readonly Found[]; off: ReadonlySet<string>; onToggle: (id: string) => void }) {
  return (
    <ul aria-label="From your watch" className="flex flex-col divide-y divide-border">
      {found.map(({ from, activity, same }) => {
        const on = !off.has(from.id);
        return (
          <li key={from.id}>
            <button role="checkbox" aria-checked={on} onClick={() => onToggle(from.id)} className="flex w-full items-center gap-3 py-3 text-left">
              <span className={on ? "text-accent" : "text-muted"}><ActivityIcon activity={activity} /></span>
              <span className={`min-w-0 flex-1 ${on ? "" : "opacity-50"}`}>
                <span className="block font-semibold">{activity.label} <span className="font-normal text-muted">{day(from.startedAt)}</span></span>
                <span className="block text-sm tabular-nums text-muted">{describeResult(activity, from)}</span>
                {same && <span className="block text-sm text-accent">Already in Crosscut, gets the watch's numbers</span>}
              </span>
              <span className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full ${on ? "bg-emerald-500 text-white" : "border-2 border-border"}`}>{on && <CheckIcon />}</span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}
