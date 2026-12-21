import { z } from "zod";
import type { LiftlogDB } from "./db";
import { json, localSetting } from "./local-setting";

const seenSchema = z.union([
  z.object({
    /** When this device started watching; anything unlocked before (e.g. history pulled by sync) is never celebrated. */
    since: z.string(),
    ids: z.array(z.string()),
  }),
  // The first version stored only the ids.
  z.array(z.string()).transform((ids) => ({ since: new Date(0).toISOString(), ids })),
]);

/** Achievements already celebrated on this device. Null = nothing seen yet; watching starts now. */
export const seenSetting = localSetting("achievements.seen", null, json(seenSchema));

/** Adds `ids` to the celebrated list, so the popup doesn't show them again. */
export async function markAchievementsSeen(ids: readonly string[], db?: LiftlogDB) {
  if (!ids.length) return;
  const stored = (await seenSetting.get(db)) ?? { since: new Date().toISOString(), ids: [] };
  await seenSetting.set({ ...stored, ids: [...new Set([...stored.ids, ...ids])] }, db);
}
