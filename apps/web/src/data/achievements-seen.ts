import { z } from "zod";
import type { LiftlogDB } from "./db";
import { json, localSetting } from "./local-setting";

export type Seen = { since: string; ids: string[]; rev?: number };

const seenSchema = z.union([
  z.object({
    /** When this device started watching; anything unlocked before (e.g. history pulled by sync) is never celebrated. */
    since: z.string(),
    ids: z.array(z.string()),
    rev: z.number().optional(),
  }),
  // The first version stored only the ids.
  z.array(z.string()).transform((ids): Seen => ({ since: new Date(0).toISOString(), ids })),
]);

/** Raise when achievements are added, so the ones old workouts have earned unlock quietly. 2: issue #211. */
export const ACHIEVEMENTS_REV = 2;

/** What to store when this device hasn't watched the current set of achievements yet; null when it has. */
export const startWatching = (stored: Seen | null, unlocked: readonly string[], now = new Date()): Seen | null =>
  stored?.rev === ACHIEVEMENTS_REV ? null : { since: now.toISOString(), ids: [...new Set([...(stored?.ids ?? []), ...unlocked])], rev: ACHIEVEMENTS_REV };

/** Achievements already celebrated on this device. Null = nothing seen yet; watching starts now. */
export const seenSetting = localSetting("achievements.seen", null, json<Seen>(seenSchema));

/** Adds `ids` to the celebrated list, so the popup doesn't show them again. */
export async function markAchievementsSeen(ids: readonly string[], db?: LiftlogDB) {
  if (!ids.length) return;
  const stored = (await seenSetting.get(db)) ?? { since: new Date().toISOString(), ids: [], rev: ACHIEVEMENTS_REV };
  await seenSetting.set({ ...stored, ids: [...new Set([...stored.ids, ...ids])] }, db);
}
