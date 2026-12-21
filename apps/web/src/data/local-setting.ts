import { useLiveQuery } from "dexie-react-hooks";
import type { ZodType } from "zod";
import { db as appDb, type LiftlogDB } from "./db";

/**
 * Device-local settings and state in Dexie `meta` (never synced). `meta` stores strings, so each
 * value has a codec. Keys and encodings are what is already on people's phones: never change them.
 */

export interface Codec<T> {
  encode: (value: T) => string;
  /** `undefined` when the stored text isn't valid; the setting's default is used instead. */
  decode: (raw: string) => T | undefined;
}

/** "1" / "0". */
export const bool: Codec<boolean> = {
  encode: (v) => (v ? "1" : "0"),
  decode: (raw) => (raw === "1" ? true : raw === "0" ? false : undefined),
};

/** "true" / "false": the older encoding the sharing settings are stored in. New settings use `bool`. */
export const boolWord: Codec<boolean> = {
  encode: String,
  decode: (raw) => (raw === "true" ? true : raw === "false" ? false : undefined),
};

/** A number of at least `min`; decimals are allowed (a 7.5 kg bar). */
export const number = (min = 0): Codec<number> => ({
  encode: String,
  decode: (raw) => {
    const n = raw.trim() === "" ? NaN : Number(raw);
    return Number.isFinite(n) && n >= min ? n : undefined;
  },
});

/** JSON checked with a Zod schema. */
export const json = <T>(schema: ZodType<T>): Codec<T> => ({
  encode: (v) => JSON.stringify(v),
  decode: (raw) => {
    try {
      return schema.safeParse(JSON.parse(raw)).data;
    } catch {
      return undefined;
    }
  },
});

/**
 * One typed key in `meta`. `D` is the type of the default, so `null` can mean "not set".
 * Everything takes the database last, for tests; the app leaves it out or passes its own.
 */
export function localSetting<T, D = T>(key: string, fallback: D, codec: Codec<T>) {
  const get = async (db: LiftlogDB = appDb): Promise<T | D> => {
    const raw = (await db.meta.get(key))?.value;
    return (raw === undefined ? undefined : codec.decode(raw)) ?? fallback;
  };
  return {
    key,
    get,
    set: async (value: T, db: LiftlogDB = appDb): Promise<void> => {
      await db.meta.put({ key, value: codec.encode(value) });
    },
    /** Back to the default. */
    clear: (db: LiftlogDB = appDb): Promise<void> => db.meta.delete(key),
    /** Live value; the default until the first read is done. Export it as `useSomething` so the hook lint rules apply. */
    use: (db: LiftlogDB = appDb): T | D => useLiveQuery(() => get(db), [db], fallback),
  };
}
