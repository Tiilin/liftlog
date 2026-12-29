import { useState } from "react";
import { chipsFor, useTrainingProfile } from "../data/training-profile";
import { categoryLabel, OWN_CHIP } from "./filter";

/** A category choice that survives navigation and reloads for this browser session (sessionStorage), per screen. */
export function useSessionCategory(key: string) {
  const storageKey = `liftlog:category:${key}`;
  const [value, setValue] = useState<string | null>(() => {
    try {
      return sessionStorage.getItem(storageKey);
    } catch {
      return null;
    }
  });
  const set = (v: string | null) => {
    setValue(v);
    try {
      if (v) sessionStorage.setItem(storageKey, v);
      else sessionStorage.removeItem(storageKey);
    } catch {
      // Private mode or storage disabled: the choice just isn't remembered.
    }
  };
  return [value, set] as const;
}

/** Horizontally scrolling single-select chips: All · Strength · Stretching · … */
export function CategoryChips({ userId, value, options, onChange }: { userId: string; value: string | null; options: string[]; onChange: (v: string | null) => void }) {
  // What you train comes first, the rest keep their order.
  const mine = chipsFor(useTrainingProfile(userId));
  if (options.length < 2) return null;
  const place = (o: string) => (o === OWN_CHIP ? -1 : mine.includes(o) ? mine.indexOf(o) : mine.length);
  const sorted = [...options].sort((a, b) => place(a) - place(b));
  const chip = (v: string | null, label: string) => {
    const active = value === v;
    return (
      <button
        key={v ?? ""}
        type="button"
        aria-pressed={active}
        onClick={() => onChange(v)}
        className={`shrink-0 rounded-full px-3.5 py-1.5 text-sm font-medium ${active ? "bg-accent text-white" : "bg-surface-2 text-fg active:brightness-95"}`}
      >
        {label}
      </button>
    );
  };
  return (
    <div role="group" aria-label="Category" className="-mx-4 flex gap-2 overflow-x-auto px-4 [scrollbar-width:none]">
      {chip(null, "All")}
      {sorted.map((o) => chip(o, categoryLabel(o)))}
    </div>
  );
}
