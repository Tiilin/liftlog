/** Every muscle group the exercise library uses (free-exercise-db's own names; the yoga poses use the same). */
export const MUSCLE_GROUPS = [
  "neck", "traps", "shoulders", "chest", "biceps", "triceps", "forearms", "abdominals",
  "middle back", "lats", "lower back", "glutes", "abductors", "adductors", "quadriceps", "hamstrings", "calves",
] as const;
export type MuscleGroup = (typeof MUSCLE_GROUPS)[number];

export const isMuscleGroup = (m: string): m is MuscleGroup => (MUSCLE_GROUPS as readonly string[]).includes(m);

/** The six groups the Statistics page sums muscles into, in the order they sit around its radar chart (clockwise from the top). */
export const BODY_PARTS = ["shoulders", "chest", "core", "legs", "back", "arms"] as const;
export type BodyPart = (typeof BODY_PARTS)[number];

export const BODY_PART_OF: Record<MuscleGroup, BodyPart> = {
  neck: "back", traps: "back", "middle back": "back", lats: "back", "lower back": "back",
  shoulders: "shoulders",
  chest: "chest",
  abdominals: "core",
  glutes: "legs", abductors: "legs", adductors: "legs", quadriceps: "legs", hamstrings: "legs", calves: "legs",
  biceps: "arms", triceps: "arms", forearms: "arms",
};

/** What a set counts for a muscle that is only secondary in its exercise. */
export const SECONDARY_SET = 0.5;

export interface BodyPartSets {
  /** Sets of exercises with a primary muscle here. */
  primary: number;
  /** Sets of exercises with only secondary muscles here, already at SECONDARY_SET each. */
  secondary: number;
  total: number;
  /** Largest first. One set can count for several muscles, so these can add up to more than the total. */
  muscles: { muscle: MuscleGroup; sets: number }[];
  /** Largest first, same counting as the total. */
  exercises: { name: string; sets: number }[];
}

/** A run is one long set. Counting it as a leg set would say nothing about strength training, so cardio has no sets per muscle (issue #164). */
export const countsForMuscles = (e: { category?: string | null }): boolean => e.category !== "cardio";

/** Working sets per body part, cardio left out. A set counts at most once per body part, however many of its muscles the exercise trains. */
export function bodyPartSets(
  entries: readonly { name: string; category?: string | null; primaryMuscles: readonly string[]; secondaryMuscles: readonly string[]; sets: number }[],
): Record<BodyPart, BodyPartSets> {
  const acc = new Map(BODY_PARTS.map((p) => [p, { primary: 0, secondary: 0, muscles: new Map<MuscleGroup, number>(), exercises: new Map<string, number>() }]));
  const add = <K>(m: Map<K, number>, k: K, n: number) => m.set(k, (m.get(k) ?? 0) + n);
  for (const { name, sets, ...e } of entries) {
    if (sets <= 0 || !countsForMuscles(e)) continue;
    const primary = new Set(e.primaryMuscles.filter(isMuscleGroup));
    const secondary = new Set(e.secondaryMuscles.filter(isMuscleGroup).filter((m) => !primary.has(m)));
    for (const m of primary) add(acc.get(BODY_PART_OF[m])!.muscles, m, sets);
    for (const m of secondary) add(acc.get(BODY_PART_OF[m])!.muscles, m, sets * SECONDARY_SET);
    const primaryParts = new Set([...primary].map((m) => BODY_PART_OF[m]));
    for (const part of new Set([...primaryParts, ...[...secondary].map((m) => BODY_PART_OF[m])])) {
      const kind = primaryParts.has(part) ? "primary" : "secondary";
      const counted = kind === "primary" ? sets : sets * SECONDARY_SET;
      acc.get(part)![kind] += counted;
      add(acc.get(part)!.exercises, name, counted);
    }
  }
  const largestFirst = <K>(m: Map<K, number>) => [...m].sort((a, b) => b[1] - a[1]);
  return Object.fromEntries(
    [...acc].map(([part, a]) => [
      part,
      {
        primary: a.primary,
        secondary: a.secondary,
        total: a.primary + a.secondary,
        muscles: largestFirst(a.muscles).map(([muscle, sets]) => ({ muscle, sets })),
        exercises: largestFirst(a.exercises).map(([name, sets]) => ({ name, sets })),
      },
    ]),
  ) as Record<BodyPart, BodyPartSets>;
}
