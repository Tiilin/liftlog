import { createHash } from "node:crypto";
import { inferTrackingType, type Exercise } from "@liftlog/shared";
import { toYogaRows } from "../../../packages/db/src/exercise-import";
import { isPregnancyFriendly } from "../../../packages/db/src/pregnancy";

/**
 * The real exercise library for the mock app and the README screenshots, built in Node. Private
 * illustrations (Flaticon) are only in the production database, so they never end up here.
 */

export const FREE_EXERCISE_DB = "https://raw.githubusercontent.com/yuhonas/free-exercise-db/main";

/** Same UUIDv5 namespace as `packages/db/src/uuid.ts`, so ids match the real library. */
const EXERCISE_NAMESPACE = "6f1c9a52-3d6e-4b8a-9c2f-1e0b7d4a5c38";
function uuidV5(name: string): string {
  const ns = Buffer.from(EXERCISE_NAMESPACE.replace(/-/g, ""), "hex");
  const b = createHash("sha1").update(ns).update(name, "utf8").digest().subarray(0, 16);
  b[6] = (b[6]! & 0x0f) | 0x50;
  b[8] = (b[8]! & 0x3f) | 0x80;
  const h = b.toString("hex");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

type RawExercise = {
  id: string; name: string; primaryMuscles: string[]; secondaryMuscles: string[]; equipment: string | null;
  category: string; level: string | null; force: string | null; mechanic: string | null; instructions: string[]; images: string[];
};

/** The real library (free-exercise-db plus yoga poses), mapped like the seed script does. */
export async function loadLibrary(): Promise<Exercise[]> {
  const raw = (await (await fetch(`${FREE_EXERCISE_DB}/dist/exercises.json`)).json()) as RawExercise[];
  const yoga = toYogaRows().map((r) => ({ ...r, updatedAt: "2026-12-01T00:00:00.000Z", deletedAt: null })) as Exercise[];
  const library = raw.map((r) => ({
    id: uuidV5(r.id),
    slug: r.id,
    name: r.name,
    primaryMuscles: r.primaryMuscles,
    secondaryMuscles: r.secondaryMuscles,
    equipment: r.equipment ?? null,
    category: r.category,
    level: r.level ?? null,
    force: r.force ?? null,
    mechanic: r.mechanic ?? null,
    instructions: r.instructions,
    imagePaths: r.images,
    trackingType: inferTrackingType({ name: r.name, category: r.category, equipment: r.equipment ?? null }),
    pregnancyFriendly: isPregnancyFriendly(r.id),
    isCustom: false,
    ownerId: null,
    updatedAt: "2026-12-01T00:00:00.000Z",
    deletedAt: null,
  })) as Exercise[];
  return [...library, ...yoga];
}
