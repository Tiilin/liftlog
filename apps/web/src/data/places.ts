import type { Exercise } from "@liftlog/shared";
import { useLiveQuery } from "dexie-react-hooks";
import { z } from "zod";
import { db as appDb, type LiftlogDB } from "./db";
import { json, localSetting } from "./local-setting";
import { DEFAULT_BAR_KG, DEFAULT_PLATES_KG, getPlateSettings } from "./plates";
import { getActiveWorkout } from "./workouts";

/**
 * Where the user trains and what is there: home, one or more gyms. Programs pick exercises from it,
 * and suggested weights are weights that can be loaded there.
 */

export const GEAR = ["barbell", "rack", "bench", "dumbbells", "kettlebells", "bands", "pullupBar", "dipBars", "cables", "machines"] as const;
export type Gear = (typeof GEAR)[number];

const weights = z.array(z.number().positive());
const placeSchema = z.object({
  id: z.string(),
  name: z.string().min(1),
  kind: z.enum(["gym", "home"]),
  gear: z.array(z.enum(GEAR)),
  /** The weights there are, lightest first. Null: a full rack. */
  dumbbells: weights.nullable(),
  kettlebells: weights.nullable(),
  barKg: z.number().nonnegative(),
  platesKg: weights,
  /** The most the plates add up to on the bar, bar included. Null: more than you need. */
  maxBarKg: z.number().positive().nullable(),
});
export type Place = z.infer<typeof placeSchema>;

/** Training without anything, always there to choose. */
export const NO_EQUIPMENT: Place = { id: "none", name: "No equipment", kind: "home", gear: [], dumbbells: null, kettlebells: null, barKg: DEFAULT_BAR_KG, platesKg: [], maxBarKg: null };

export const DUMBBELL_CHOICES = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 12, 14, 16, 18, 20, 22, 24, 26, 28, 30, 32, 36, 40];
export const KETTLEBELL_CHOICES = [4, 6, 8, 10, 12, 14, 16, 18, 20, 24, 28, 32, 40, 48];

const store = localSetting("places", [] as Place[], json(z.array(placeSchema)));
/** Routine id to place id. */
const routinePlaces = localSetting("routines.places", {} as Record<string, string>, json(z.record(z.string(), z.string())));

export const usePlaces = (): Place[] | undefined => useLiveQuery(() => store.get(), []);

/** A new place to edit: a gym starts with everything, a home with nothing. */
export async function newPlace(kind: Place["kind"], name: string): Promise<Place> {
  const { barKg, platesKg } = await getPlateSettings(appDb);
  const base = { id: crypto.randomUUID(), name, kind, barKg, maxBarKg: null };
  return kind === "gym"
    ? { ...base, gear: [...GEAR], dumbbells: null, kettlebells: null, platesKg: platesKg.length ? platesKg : DEFAULT_PLATES_KG }
    : { ...base, gear: [], dumbbells: [], kettlebells: [], platesKg: [] };
}

export async function savePlace(place: Place, db: LiftlogDB = appDb) {
  const all = await store.get(db);
  await store.set(all.some((p) => p.id === place.id) ? all.map((p) => (p.id === place.id ? place : p)) : [...all, place], db);
}

export async function deletePlace(id: string, db: LiftlogDB = appDb) {
  await store.set((await store.get(db)).filter((p) => p.id !== id), db);
}

export async function setRoutinePlace(routineId: string, placeId: string, db: LiftlogDB = appDb) {
  await routinePlaces.set({ ...(await routinePlaces.get(db)), [routineId]: placeId }, db);
}

/** Where a routine is done, when that is known. */
export async function placeOfRoutine(routineId: string | null, db: LiftlogDB = appDb): Promise<Place | null> {
  const [all, byRoutine] = await Promise.all([store.get(db), routinePlaces.get(db)]);
  const id = routineId ? byRoutine[routineId] : undefined;
  return all.find((p) => p.id === id) ?? null;
}

/** Where the bar and plates of the workout in progress are: the routine's place, else the first with a barbell. */
export async function barPlace(userId: string, db: LiftlogDB = appDb): Promise<Place | null> {
  const active = await getActiveWorkout(db, userId);
  const own = await placeOfRoutine(active?.routineId ?? null, db);
  return own?.gear.includes("barbell") ? own : ((await store.get(db)).find((p) => p.gear.includes("barbell")) ?? null);
}

/** Every weight the bar can be loaded to, lightest first. */
function barWeights(place: Place): number[] {
  const g = (kg: number) => Math.round(kg * 1000);
  const side = (g(place.maxBarKg ?? 300) - g(place.barKg)) / 2;
  const reachable = new Set([0]);
  // A Set also visits what is added while looping, so any number of each plate is covered.
  for (const sum of reachable) for (const p of place.platesKg) if (sum + g(p) <= side) reachable.add(sum + g(p));
  return [...reachable].map((s) => (g(place.barKg) + 2 * s) / 1000).sort((a, b) => a - b);
}

/** The weights to choose from for an exercise at a place, lightest first. Null when any normal step is fine. */
export function weightsAt(place: Place | null, exercise: Pick<Exercise, "equipment"> | undefined): number[] | null {
  if (!place || !exercise) return null;
  const list = exercise.equipment === "dumbbell" ? place.dumbbells : exercise.equipment === "kettlebells" ? (place.kettlebells ?? KETTLEBELL_CHOICES) : exercise.equipment === "barbell" && place.platesKg.length ? barWeights(place) : null;
  return list?.length ? list : null;
}
