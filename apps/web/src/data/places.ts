import { GEAR, type Exercise, type PlaceKind, type PlaceRow } from "@liftlog/shared";
import { useLiveQuery } from "dexie-react-hooks";
import { db as appDb, type LiftlogDB } from "./db";
import { DEFAULT_BAR_KG, DEFAULT_PLATES_KG, getPlateSettings } from "./plates";
import { getActiveWorkout } from "./workouts";

/**
 * Where the user trains and what is there: home, one or more gyms. Programs pick exercises from it,
 * and suggested weights are weights that can be loaded there.
 */
export type Place = Omit<PlaceRow, "userId" | "createdAt" | "updatedAt" | "deletedAt">;

/** Training without anything, always there to choose. */
export const NO_EQUIPMENT: Place = { id: "none", name: "No equipment", kind: "home", gear: [], dumbbells: null, kettlebells: null, barKg: DEFAULT_BAR_KG, platesKg: [], maxBarKg: null };

export const DUMBBELL_CHOICES = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 12, 14, 16, 18, 20, 22, 24, 26, 28, 30, 32, 36, 40];
export const KETTLEBELL_CHOICES = [4, 6, 8, 10, 12, 14, 16, 18, 20, 24, 28, 32, 40, 48];

/** The user's places in the order they were added. */
export async function listPlaces(db: LiftlogDB, userId: string): Promise<PlaceRow[]> {
  const rows = await db.places.where("userId").equals(userId).filter((p) => !p.deletedAt).toArray();
  return rows.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}

export const usePlaces = (userId: string): Place[] | undefined => useLiveQuery(() => listPlaces(appDb, userId), [userId]);

/** A new place to edit: a gym starts with everything, a home with nothing. */
export async function newPlace(kind: PlaceKind, name: string): Promise<Place> {
  const { barKg, platesKg } = await getPlateSettings(appDb);
  const base = { id: crypto.randomUUID(), name, kind, barKg, maxBarKg: null };
  return kind === "gym"
    ? { ...base, gear: [...GEAR], dumbbells: null, kettlebells: null, platesKg: platesKg.length ? platesKg : DEFAULT_PLATES_KG }
    : { ...base, gear: [], dumbbells: [], kettlebells: [], platesKg: [] };
}

export async function savePlace(db: LiftlogDB, userId: string, place: Place, now = new Date()) {
  const stamp = now.toISOString();
  // Named one by one: a place read from Dexie also carries its sync flag.
  const { id, name, kind, gear, dumbbells, kettlebells, barKg, platesKg, maxBarKg } = place;
  await db.transaction("rw", db.places, async () => {
    const createdAt = (await db.places.get(id))?.createdAt ?? stamp;
    await db.places.put({ id, userId, name, kind, gear, dumbbells, kettlebells, barKg, platesKg, maxBarKg, createdAt, updatedAt: stamp, deletedAt: null });
  });
}

/** Routines keep pointing at it, which then counts as no place. */
export async function deletePlace(db: LiftlogDB, id: string, now = new Date()) {
  const stamp = now.toISOString();
  await db.places.update(id, { deletedAt: stamp, updatedAt: stamp });
}

/** Where a routine is done, when that is known. Null for a friend's routine: their place isn't the user's. */
export async function placeOfRoutine(db: LiftlogDB, userId: string, routineId: string | null): Promise<Place | null> {
  const placeId = routineId ? (await db.routines.get(routineId))?.placeId : null;
  const place = placeId ? await db.places.get(placeId) : undefined;
  return place && place.userId === userId && !place.deletedAt ? place : null;
}

/** Where the bar and plates of the workout in progress are: the routine's place, else the first with a barbell. */
export async function barPlace(db: LiftlogDB, userId: string): Promise<Place | null> {
  const active = await getActiveWorkout(db, userId);
  const own = await placeOfRoutine(db, userId, active?.routineId ?? null);
  return own?.gear.includes("barbell") ? own : ((await listPlaces(db, userId)).find((p) => p.gear.includes("barbell")) ?? null);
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
