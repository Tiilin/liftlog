import { useLiveQuery } from "dexie-react-hooks";
import type { LiftlogDB } from "./db";

export const DEFAULT_BAR_KG = 20;
export const DEFAULT_PLATES_KG = [25, 20, 15, 10, 5, 2.5, 1.25];
/** Plates offered in settings (the user ticks the ones their gym has). */
export const PLATE_CHOICES_KG = [50, 25, 20, 15, 10, 5, 2.5, 2, 1.25, 1, 0.5, 0.25];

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

const BAR_KEY = "settings.barKg";
const PLATES_KEY = "settings.platesKg";

export type PlateSettings = { barKg: number; platesKg: number[] };

export async function getPlateSettings(db: LiftlogDB): Promise<PlateSettings> {
  const [bar, plates] = await Promise.all([db.meta.get(BAR_KEY), db.meta.get(PLATES_KEY)]);
  const barKg = Number(bar?.value);
  return {
    barKg: bar && Number.isFinite(barKg) && barKg >= 0 ? barKg : DEFAULT_BAR_KG,
    platesKg: plates ? plates.value.split(",").filter(Boolean).map(Number).filter((p) => p > 0) : DEFAULT_PLATES_KG,
  };
}

export function usePlateSettings(db: LiftlogDB): PlateSettings | undefined {
  return useLiveQuery(() => getPlateSettings(db), []);
}

export async function setBarKg(db: LiftlogDB, kg: number) {
  await db.meta.put({ key: BAR_KEY, value: String(kg) });
}

export async function setPlatesKg(db: LiftlogDB, platesKg: number[]) {
  const sorted = [...new Set(platesKg)].sort((a, b) => b - a);
  await db.meta.put({ key: PLATES_KEY, value: sorted.join(",") });
}
