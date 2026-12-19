import { BODY_WEIGHT_MAX_KG, BODY_WEIGHT_MIN_KG, type BodyWeight } from "@liftlog/shared";
import type { LiftlogDB } from "./db";

/**
 * Body weight log (issue #4). Entries live in Dexie and sync like workouts; deletes are soft.
 * Charts are derived on the phone, nothing extra is fetched.
 */

export type BodyWeightRange = "week" | "month" | "year";
export const RANGE_DAYS: Record<BodyWeightRange, number> = { week: 7, month: 30, year: 365 };

export interface BodyWeightInput {
  weightKg: number;
  measuredAt: string;
  notes: string | null;
}

/** "82,5" or "82.5" → 82.5; null when it isn't a plausible body weight. */
export function parseBodyWeight(text: string): number | null {
  const v = Number(text.trim().replace(",", "."));
  if (!text.trim() || !Number.isFinite(v) || v < BODY_WEIGHT_MIN_KG || v > BODY_WEIGHT_MAX_KG) return null;
  return Math.round(v * 10) / 10;
}

const pad = (n: number) => String(n).padStart(2, "0");
/** Local calendar day, `YYYY-MM-DD` (the value of an `<input type="date">`). */
export function localDay(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** A weigh-in today keeps the current time (so two on one day stay in order); an earlier day gets local noon. */
export function measuredAtFor(day: string, now = new Date()): string {
  if (day === localDay(now)) return now.toISOString();
  const [y, m, d] = day.split("-").map(Number);
  return new Date(y!, m! - 1, d!, 12).toISOString();
}

/** Live entries, newest first. */
export async function listBodyWeights(db: LiftlogDB, userId: string): Promise<BodyWeight[]> {
  const rows = await db.bodyWeights.where("userId").equals(userId).toArray();
  return rows.filter((r) => !r.deletedAt).sort((a, b) => b.measuredAt.localeCompare(a.measuredAt));
}

export async function addBodyWeight(db: LiftlogDB, userId: string, input: BodyWeightInput, now = new Date()): Promise<BodyWeight> {
  const stamp = now.toISOString();
  const row: BodyWeight = { id: crypto.randomUUID(), userId, ...input, createdAt: stamp, updatedAt: stamp, deletedAt: null };
  await db.bodyWeights.add(row);
  return row;
}

export async function updateBodyWeight(db: LiftlogDB, id: string, input: BodyWeightInput, now = new Date()) {
  await db.bodyWeights.update(id, { ...input, updatedAt: now.toISOString() });
}

export async function deleteBodyWeight(db: LiftlogDB, id: string, now = new Date()) {
  const stamp = now.toISOString();
  await db.bodyWeights.update(id, { deletedAt: stamp, updatedAt: stamp });
}

export interface BodyWeightPoint {
  date: string;
  value: number;
}

const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
/** Monday of the local week. */
const startOfWeek = (d: Date) => {
  const s = startOfDay(d);
  s.setDate(s.getDate() - ((s.getDay() + 6) % 7));
  return s;
};

/**
 * Chart points for the last 7, 30 or 365 days (today included): the average per local day,
 * or per week for the year view so a daily weigher gets ~52 points instead of 365.
 */
export function bodyWeightPoints(entries: readonly BodyWeight[], range: BodyWeightRange, now = new Date()): BodyWeightPoint[] {
  const from = startOfDay(now);
  from.setDate(from.getDate() - (RANGE_DAYS[range] - 1));
  const bucket = range === "year" ? startOfWeek : startOfDay;
  const sums = new Map<number, { sum: number; n: number }>();
  for (const e of entries) {
    const at = new Date(e.measuredAt);
    if (e.deletedAt || at < from || at > now) continue;
    const key = bucket(at).getTime();
    const b = sums.get(key) ?? { sum: 0, n: 0 };
    b.sum += e.weightKg;
    b.n += 1;
    sums.set(key, b);
  }
  return [...sums.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([key, b]) => ({ date: new Date(key).toISOString(), value: Math.round((b.sum / b.n) * 10) / 10 }));
}

/** Change over the shown points (last − first), or null with fewer than two. */
export function bodyWeightChange(points: readonly BodyWeightPoint[]): number | null {
  if (points.length < 2) return null;
  return Math.round((points[points.length - 1]!.value - points[0]!.value) * 10) / 10;
}

export const formatKg = (v: number) => `${v.toLocaleString(undefined, { maximumFractionDigits: 1 })} kg`;
