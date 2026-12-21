import { useLiveQuery } from "dexie-react-hooks";
import type { LiftlogDB } from "./db";
import { localSetting, number } from "./local-setting";

export const DEFAULT_BAR_KG = 20;
export const DEFAULT_PLATES_KG = [25, 20, 15, 10, 5, 2.5, 1.25];
/** Plates offered in settings (the user ticks the ones their gym has). */
export const PLATE_CHOICES_KG = [50, 25, 20, 15, 10, 5, 2.5, 2, 1.25, 1, 0.5, 0.25];

/** Bars offered in the plate calculator; any other weight set in Settings shows as "Custom". */
export const BAR_CHOICES = [
  { kg: 20, label: "Standard" },
  { kg: 15, label: "Women's" },
  { kg: 10, label: "Technique" },
];

export type PlateLook = {
  color: string;
  /** Text colour on the plate. */
  ink: string;
  /** Drawing units: thickness along the sleeve and diameter. */
  thickness: number;
  height: number;
};

// Colours follow the usual competition code (25 red, 20 blue, 15 yellow, 10 green, 5 white,
// change plates repeating it smaller); sizes are rough real proportions.
const LOOKS: Record<string, PlateLook> = {
  "50": { color: "#1f2937", ink: "#fff", thickness: 30, height: 120 },
  "25": { color: "#dc2626", ink: "#fff", thickness: 26, height: 120 },
  "20": { color: "#2563eb", ink: "#fff", thickness: 23, height: 120 },
  "15": { color: "#eab308", ink: "#111", thickness: 20, height: 120 },
  "10": { color: "#16a34a", ink: "#fff", thickness: 17, height: 120 },
  "5": { color: "#f3f4f6", ink: "#111", thickness: 13, height: 80 },
  "2.5": { color: "#dc2626", ink: "#fff", thickness: 11, height: 64 },
  "2": { color: "#2563eb", ink: "#fff", thickness: 10, height: 58 },
  "1.25": { color: "#9ca3af", ink: "#111", thickness: 9, height: 52 },
  "1": { color: "#16a34a", ink: "#fff", thickness: 8, height: 48 },
  "0.5": { color: "#f3f4f6", ink: "#111", thickness: 7, height: 42 },
  "0.25": { color: "#9ca3af", ink: "#111", thickness: 6, height: 38 },
};

export function plateLook(kg: number): PlateLook {
  return LOOKS[String(kg)] ?? { color: "#6b7280", ink: "#fff", thickness: Math.max(6, Math.min(30, kg)), height: kg >= 10 ? 120 : 50 };
}

export type PlateLoad = {
  /** Plates on each side, heaviest first. */
  perSide: number[];
  /** Total weight loaded, bar included: the target, or the closest loadable weight below it. */
  totalKg: number;
  exact: boolean;
};

// Work in grams so 1.25 kg plates don't hit float rounding.
const g = (kg: number) => Math.round(kg * 1000);
const gcd = (a: number, b: number): number => (b ? gcd(b, a % b) : a);

/**
 * Plates per side for a barbell weight, using the fewest plates (any number of each size).
 * If the weight can't be made exactly, loads the closest lower weight instead.
 * Returns null when the target is below the bar.
 */
export function calculatePlates(targetKg: number, barKg: number, platesKg: number[]): PlateLoad | null {
  if (!(targetKg >= barKg)) return null;
  const plates = [...new Set(platesKg.map(g).filter((p) => p > 0))].sort((a, b) => b - a);
  const sideG = Math.floor((g(targetKg) - g(barKg)) / 2);
  if (plates.length === 0 || sideG <= 0) return { perSide: [], totalKg: barKg, exact: sideG === 0 && g(targetKg) === g(barKg) };

  // Min-plate change-making over steps of the plates' common divisor.
  const unit = plates.reduce(gcd);
  const n = Math.floor(sideG / unit);
  const count = new Array<number>(n + 1).fill(Infinity);
  const last = new Array<number>(n + 1).fill(0);
  count[0] = 0;
  for (let i = 1; i <= n; i++) {
    for (const p of plates) {
      const u = p / unit;
      if (u <= i && count[i - u]! + 1 < count[i]!) {
        count[i] = count[i - u]! + 1;
        last[i] = p;
      }
    }
  }
  let best = n;
  while (count[best] === Infinity) best--;

  const perSide: number[] = [];
  for (let i = best; i > 0; i -= last[i]! / unit) perSide.push(last[i]! / 1000);
  perSide.sort((a, b) => b - a);
  const totalG = g(barKg) + 2 * best * unit;
  return { perSide, totalKg: totalG / 1000, exact: totalG === g(targetKg) };
}

const bar = localSetting("settings.barKg", DEFAULT_BAR_KG, number());
/** "25,20,15"; empty = no plates. */
const plates = localSetting("settings.platesKg", DEFAULT_PLATES_KG, {
  encode: (kg: number[]) => kg.join(","),
  decode: (raw) => raw.split(",").filter(Boolean).map(Number).filter((p) => p > 0),
});

export type PlateSettings = { barKg: number; platesKg: number[] };

export async function getPlateSettings(db: LiftlogDB): Promise<PlateSettings> {
  const [barKg, platesKg] = await Promise.all([bar.get(db), plates.get(db)]);
  return { barKg, platesKg };
}

export function usePlateSettings(db: LiftlogDB): PlateSettings | undefined {
  return useLiveQuery(() => getPlateSettings(db), []);
}

export const setBarKg = (db: LiftlogDB, kg: number) => bar.set(kg, db);

export async function setPlatesKg(db: LiftlogDB, platesKg: number[]) {
  const sorted = [...new Set(platesKg)].sort((a, b) => b - a);
  await plates.set(sorted, db);
}
