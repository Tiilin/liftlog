import { useLiveQuery } from "dexie-react-hooks";
import { db } from "./db";

const KEY = "settings.showRpe";

export function useShowRpe(): boolean {
  return useLiveQuery(async () => (await db.meta.get(KEY))?.value === "1", [], false);
}

export async function setShowRpe(on: boolean) {
  await db.meta.put({ key: KEY, value: on ? "1" : "0" });
}
