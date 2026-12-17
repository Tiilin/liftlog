import type { Exercise } from "@liftlog/shared";

export interface LibraryFilter {
  query: string;
  muscle: string | null;
  equipment: string | null;
}

export const EMPTY_FILTER: LibraryFilter = { query: "", muscle: null, equipment: null };

const normalize = (s: string) =>
  s.toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, " ").trim();

/**
 * Filter and rank exercises. Every query word must match the start of a word in
 * the name (so "bench" finds "Barbell Bench Press", "db curl" does not need to
 * be exact; shorthand like "db" expands to "dumbbell"). Names starting with the query rank first, then alphabetical.
 */
/** Gym shorthand people actually type. */
const ALIASES: Record<string, string> = { db: "dumbbell", bb: "barbell", kb: "kettlebell", ohp: "overhead", rdl: "romanian" };

export function filterExercises(list: readonly Exercise[], f: LibraryFilter): Exercise[] {
  const q = normalize(f.query);
  const terms = q ? q.split(" ").map((t) => ALIASES[t] ?? t) : [];

  const scored: { e: Exercise; score: number }[] = [];
  for (const e of list) {
    if (f.muscle && !e.primaryMuscles.includes(f.muscle)) continue;
    if (f.equipment && (e.equipment ?? "other") !== f.equipment) continue;
    if (terms.length) {
      const name = normalize(e.name);
      const words = name.split(" ");
      if (!terms.every((t) => words.some((w) => w.startsWith(t)))) continue;
      scored.push({ e, score: name.startsWith(q) ? 0 : 1 });
    } else {
      scored.push({ e, score: 0 });
    }
  }
  scored.sort((a, b) => a.score - b.score || a.e.name.localeCompare(b.e.name));
  return scored.map((s) => s.e);
}

/** Distinct, sorted values for the filter pickers. */
export function facets(list: readonly Exercise[]) {
  const muscles = new Set<string>();
  const equipment = new Set<string>();
  for (const e of list) {
    e.primaryMuscles.forEach((m) => muscles.add(m));
    equipment.add(e.equipment ?? "other");
  }
  return {
    muscles: [...muscles].sort(),
    equipment: [...equipment].sort(),
  };
}

export const titleCase = (s: string) => s.replace(/\b\w/g, (c) => c.toUpperCase());
