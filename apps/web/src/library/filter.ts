import type { Exercise } from "@liftlog/shared";

export interface LibraryFilter {
  query: string;
  muscle: string | null;
  equipment: string | null;
  /** A category group (see `categoryGroup`), not a raw category. */
  category: string | null;
}

export const EMPTY_FILTER: LibraryFilter = { query: "", muscle: null, equipment: null, category: null };

/**
 * Raw categories folded into a broader chip. Powerlifting, olympic weightlifting and
 * strongman are all barbell/strength work, so they read better under "Strength" than
 * as three small chips. Any category not listed here (e.g. a future "yoga") is its own group.
 */
const CATEGORY_GROUPS: Record<string, string> = {
  powerlifting: "strength",
  "olympic weightlifting": "strength",
  strongman: "strength",
};
/** Chip order for known groups; unknown groups follow alphabetically. */
const CATEGORY_ORDER = ["strength", "calisthenics", "crossfit", "stretching", "cardio", "plyometrics"];
/**
 * Not a category: a chip for exercises curated as pregnancy-friendly (issue #15), across
 * categories. Shown last, and only when the synced library has flagged exercises.
 */
export const PREGNANCY_CHIP = "pregnancy";
/**
 * Not a category either: bodyweight strength moves, which keep their own category (mostly strength,
 * some yoga). Shown right after Strength, and only when the synced library has flagged exercises.
 */
export const CALISTHENICS_CHIP = "calisthenics";
/** Not a category either: moves common in functional fitness, across categories (issue #202). Same rules as Calisthenics. Called `crossfit` in the data, see SPEC.md. */
export const CROSSFIT_CHIP = "crossfit";
/** Not a category: the exercises the user created. Shown first, and only when there are any. */
export const OWN_CHIP = "own";
/** Display labels where title case isn't right. */
const CATEGORY_LABELS: Record<string, string> = { [OWN_CHIP]: "Yours", [CROSSFIT_CHIP]: "Functional" };

export const categoryGroup = (category: string) => CATEGORY_GROUPS[category] ?? category;
export const categoryLabel = (group: string) => CATEGORY_LABELS[group] ?? titleCase(group);

const normalize = (s: string) =>
  s.toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, " ").trim();

/** Gym shorthand people actually type. */
const ALIASES: Record<string, string> = { db: "dumbbell", bb: "barbell", kb: "kettlebell", ohp: "overhead", rdl: "romanian" };

function inCategory(e: Exercise, chip: string) {
  if (chip === OWN_CHIP) return e.isCustom;
  if (chip === PREGNANCY_CHIP) return !!e.pregnancyFriendly;
  if (chip === CALISTHENICS_CHIP) return !!e.calisthenics;
  if (chip === CROSSFIT_CHIP) return !!e.crossfit;
  return categoryGroup(e.category) === chip;
}

/**
 * Filter and rank exercises. Every query word must match the start of a word in
 * the name (so "bench" finds "Barbell Bench Press", "db curl" does not need to
 * be exact; shorthand like "db" expands to "dumbbell"). Names starting with the query rank first, then alphabetical.
 */
export function filterExercises(list: readonly Exercise[], f: LibraryFilter): Exercise[] {
  const q = normalize(f.query);
  const terms = q ? q.split(" ").map((t) => ALIASES[t] ?? t) : [];

  const scored: { e: Exercise; score: number }[] = [];
  for (const e of list) {
    if (f.muscle && !e.primaryMuscles.includes(f.muscle)) continue;
    if (f.equipment && (e.equipment ?? "other") !== f.equipment) continue;
    if (f.category && !inCategory(e, f.category)) continue;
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
  const categories = new Set<string>();
  let pregnancy = false;
  let own = false;
  for (const e of list) {
    if (e.isCustom) own = true;
    if (e.pregnancyFriendly) pregnancy = true;
    if (e.calisthenics) categories.add(CALISTHENICS_CHIP);
    if (e.crossfit) categories.add(CROSSFIT_CHIP);
    categories.add(categoryGroup(e.category));
    e.primaryMuscles.forEach((m) => muscles.add(m));
    equipment.add(e.equipment ?? "other");
  }
  return {
    muscles: [...muscles].sort(),
    equipment: [...equipment].sort(),
    categories: [...(own ? [OWN_CHIP] : []), ...[...categories].sort((a, b) => rank(a) - rank(b) || a.localeCompare(b)), ...(pregnancy ? [PREGNANCY_CHIP] : [])],
  };
}

function rank(group: string) {
  const i = CATEGORY_ORDER.indexOf(group);
  return i === -1 ? CATEGORY_ORDER.length : i;
}

export const titleCase = (s: string) => s.replace(/\b\w/g, (c) => c.toUpperCase());
