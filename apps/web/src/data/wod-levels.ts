import { formatKg, moveAmount, WOD_LEVELS, wodLevelSchema, type Wod, type WodLevel, type WodMove } from "@liftlog/shared";
import { json, localSetting } from "./local-setting";
import { builtIn, rxLoads, wodVersion } from "./wods";

/**
 * Beginner, Intermediate and Rx (as written) for the WODs that come with the app. A level changes
 * weights, moves and, in the long ones, how much there is to do. Without anything to change in a
 * WOD (say running and air squats) there are no levels to pick from.
 */
export const LEVEL_LABEL: Record<WodLevel, string> = { beginner: "Beginner", intermediate: "Intermediate", rx: "Rx" };
export const LEVEL_HELP: Record<WodLevel, string> = { beginner: "Light weights and moves most people can do", intermediate: "A step on the way to Rx", rx: "As it's written" };

/** The level picked last, for WODs you haven't done yet. */
export const wodLevel = localSetting<WodLevel>("wod.level", "rx", json(wodLevelSchema));

type Scaled = Exclude<WodLevel, "rx">;
const same = (slug: string, name: string) => ({ intermediate: { slug, name }, beginner: { slug, name } });
const SWAPS: Record<string, Partial<Record<Scaled, { slug: string; name: string }>>> = {
  Pullups: { intermediate: { slug: "Band_Assisted_Pull-Up", name: "Band pull-ups" }, beginner: { slug: "Inverted_Row", name: "Inverted rows" } },
  Pushups: { beginner: { slug: "Calisthenics_Knee_Push_Up", name: "Knee push-ups" } },
  "Handstand_Push-Ups": { intermediate: { slug: "Calisthenics_Pike_Push_Up", name: "Pike push-ups" }, beginner: { slug: "Calisthenics_Knee_Push_Up", name: "Knee push-ups" } },
  Calisthenics_Pistol_Squat: same("Bodyweight_Squat", "Air squats"),
  "Double-Unders": same("Rope_Jumping", "Single-unders"),
  Calisthenics_Toes_to_Bar: { intermediate: { slug: "Hanging_Leg_Raise", name: "Hanging leg raises" }, beginner: { slug: "Sit-Up", name: "Sit-ups" } },
};

/** Weights that exist, by what they are at Rx: [intermediate, beginner]. */
const LIGHTER: Record<number, readonly [number, number]> = {
  100: [70, 50], 80: [55, 40], 70: [50, 35], 60: [42.5, 30], 55: [40, 30], 50: [35, 25], 42.5: [30, 20], 35: [25, 20], 30: [20, 15],
  24: [16, 12], 22.5: [15, 10], 20: [15, 10], 16: [12, 8], 15: [10, 7.5], 9: [6, 4], 6: [4, 3],
};
const kgAt = (kg: number, level: WodLevel) => (level === "rx" ? kg : (LIGHTER[kg]?.[level === "intermediate" ? 0 : 1] ?? kg));

/** The two suggested weights of a move at a level, heavier first. */
export const levelLoads = (w: Wod, m: WodMove, level: WodLevel = w.level ?? "rx"): readonly number[] => rxLoads(w, m).map((kg) => kgAt(kg, level));

const SHORTER: Record<string, readonly number[]> = { "21-15-9": [15, 12, 9], "15-12-9-6": [12, 9, 6], "30-20-10": [20, 15, 10], "10-8-6-4-2": [8, 6, 4, 2], "50-40-30-20-10": [40, 30, 20, 10] };
/** A long one, like Murph or Karen: all of it in one go. */
const isLong = (w: Wod) => w.format === "time" && w.rounds === 1 && !w.scheme && w.moves.reduce((n, m) => n + (m.unit === "reps" ? (m.amount ?? 0) : 0), 0) >= 80;

/** A WOD as written, turned into one of the levels. `light` takes the lighter of the two weights. */
export function wodAt(written: Wod, level: WodLevel, light = false): Wod {
  const pick = (m: WodMove) => (m.kg === null ? null : (levelLoads(written, m, level)[light ? 1 : 0] ?? m.kg));
  const moves = written.moves.map((m): WodMove => ({ ...m, ...(level !== "rx" && m.slug ? SWAPS[m.slug]?.[level] : {}), kg: pick(m) }));
  const w: Wod = { ...written, level, moves };
  if (level === "rx" || !moves.some((m, i) => m.slug !== written.moves[i]!.slug || m.kg !== null)) return w;
  if (isLong(written)) {
    const share = level === "beginner" ? 0.5 : 0.75;
    const less = (m: WodMove) => { const n = m.amount! * share; const step = m.unit === "m" ? 50 : n >= 100 ? 25 : 5; return Math.max(step, Math.round(n / step) * step); };
    return { ...w, moves: moves.map((m) => ({ ...m, amount: less(m) })) };
  }
  if (level !== "beginner") return w;
  const scheme = written.scheme && SHORTER[written.scheme.join("-")];
  if (scheme) return { ...w, scheme: [...scheme], rounds: scheme.length };
  return { ...w, rounds: written.rounds > 3 ? written.rounds - 1 : written.rounds };
}

/** The levels worth picking between, easiest first; only Rx when there's nothing to make easier. */
export function levelsOf(written: Wod): WodLevel[] {
  const versions = WOD_LEVELS.map((l) => wodVersion(wodAt(written, l)));
  return WOD_LEVELS.filter((_, i) => !versions.slice(i + 1).includes(versions[i]!));
}

/** The level a WOD was done at; null when it was changed by hand, or when it isn't one of the app's. */
export function levelOf(w: Wod): WodLevel | null {
  const written = builtIn(w.id);
  if (!written) return null;
  const level = w.level ?? "rx";
  return [false, true].some((light) => wodVersion(wodAt(written, level, light)) === wodVersion(w)) ? level : null;
}
/** "Intermediate"; null when changed by hand, for the user's own, and where there are no levels to pick from. */
export function levelLabel(w: Wod): string | null {
  const written = builtIn(w.id);
  const level = levelOf(w);
  return written && level && levelsOf(written).length > 1 ? LEVEL_LABEL[level] : null;
}
/** Whether the lighter of the two suggested weights is used. */
export const isLight = (w: Wod) => w.moves.some((m) => m.kg !== null && levelLoads(w, m)[1] === m.kg);

/** "Intermediate, 30 kg" or, changed by hand, "35 kg, band pull-ups". */
export function versionLine(w: Wod): string | null {
  const written = builtIn(w.id);
  const weights = w.moves.flatMap((m) => (m.kg === null ? [] : [`${formatKg(m.kg)} kg`]));
  if (levelOf(w)) return [levelLabel(w), ...weights].filter(Boolean).join(", ") || null;
  const changes = w.moves.flatMap((m, i) => {
    const std = written?.moves[i];
    return [std && std.slug !== m.slug && m.name.toLowerCase(), std && std.amount !== m.amount && `${moveAmount(w, m)} ${m.name.toLowerCase()}`].filter((x): x is string => !!x);
  });
  return [...new Set([...weights, ...changes])].join(", ") || null;
}

/** For ranking: Rx first, then the levels under it, then versions changed by hand. */
export const levelRank = (w: Wod) => { const l = levelOf(w); return l ? WOD_LEVELS.indexOf(l) : -1; };
