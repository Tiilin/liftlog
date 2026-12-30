import { createHash } from "node:crypto";
import { inferTrackingType, type Exercise } from "@liftlog/shared";
import { toActivityRows, toCalisthenicsRows, toCrossfitRows, toPausedRows, toYogaRows } from "../../../packages/db/src/exercise-import";
import { CALISTHENICS_SLUGS } from "../../../packages/db/src/calisthenics";
import { CROSSFIT_SLUGS } from "../../../packages/db/src/crossfit";
import { isPregnancyFriendly } from "../../../packages/db/src/pregnancy";
import { isRemoved } from "../../../packages/db/src/removed-exercises";

/**
 * Fake demo data for the README screenshots: a made-up user ("Alex") training three times a
 * week for 14 weeks on an Upper / Lower / Full body plan with heavy and light weeks.
 * Nothing here comes from a real account.
 */

export const NOW = new Date("2026-12-17T18:40:00+01:00");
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

/** The real library (free-exercise-db plus yoga poses and calisthenics), mapped like the seed script does. */
export async function loadLibrary(): Promise<Exercise[]> {
  const raw = (await (await fetch(`${FREE_EXERCISE_DB}/dist/exercises.json`)).json()) as RawExercise[];
  const added = [...toYogaRows(), ...toCalisthenicsRows(), ...toCrossfitRows(), ...toPausedRows(), ...toActivityRows()].map((r) => ({ ...r, updatedAt: "2026-12-01T00:00:00.000Z", deletedAt: null })) as Exercise[];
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
    calisthenics: CALISTHENICS_SLUGS.has(r.id),
    crossfit: CROSSFIT_SLUGS.has(r.id),
    isCustom: false,
    ownerId: null,
    updatedAt: "2026-12-01T00:00:00.000Z",
    deletedAt: null,
  })) as Exercise[];
  return [...new Map([...library, ...added].filter((e) => !isRemoved(e.slug)).map((e) => [e.id, e])).values()];
}

let seq = 0;
const id = () => `00000000-0000-4000-8000-${String(++seq).padStart(12, "0")}`;
const iso = (d: Date) => d.toISOString();
const sync = (d: Date) => ({ userId: "demo", createdAt: iso(d), updatedAt: iso(d), deletedAt: null });
const round = (kg: number) => Math.round(kg / 2.5) * 2.5;

type Plan = { slug: string; sets: number; reps: number; kg: number; step: number; rest?: number; only?: "heavy" | "light"; superset?: number; notes?: string; warmups?: number; repsMax?: number };

const ROUTINES: { name: string; notes: string | null; days: number[]; hour: number; plan: Plan[] }[] = [
  {
    name: "Upper",
    notes: "Push the main lifts on heavy weeks, chase reps on light weeks.",
    days: [1], hour: 7,
    plan: [
      { slug: "Barbell_Bench_Press_-_Medium_Grip", sets: 4, reps: 5, kg: 80, step: 1.25, rest: 180, notes: "Pause the first rep.", warmups: 1 },
      { slug: "Bent_Over_Barbell_Row", sets: 4, reps: 6, kg: 70, step: 1.25, rest: 150 },
      { slug: "Standing_Military_Press", sets: 3, reps: 6, kg: 47.5, step: 0.6, rest: 150 },
      { slug: "Wide-Grip_Lat_Pulldown", sets: 3, reps: 10, kg: 60, step: 1, rest: 90, only: "light" },
      { slug: "Dumbbell_Bicep_Curl", sets: 3, reps: 10, kg: 14, step: 0.3, rest: 60, superset: 1, repsMax: 12 },
      { slug: "Triceps_Pushdown", sets: 3, reps: 12, kg: 25, step: 0.5, rest: 60, superset: 1 },
    ],
  },
  {
    name: "Lower",
    notes: null,
    days: [3], hour: 18,
    plan: [
      { slug: "Barbell_Squat", sets: 5, reps: 5, kg: 105, step: 2, rest: 180 },
      { slug: "Romanian_Deadlift", sets: 3, reps: 8, kg: 90, step: 1.5, rest: 150 },
      { slug: "Leg_Press", sets: 3, reps: 10, kg: 160, step: 2.5, rest: 120, only: "light", repsMax: 12 },
      { slug: "Lying_Leg_Curls", sets: 3, reps: 10, kg: 40, step: 0.5, rest: 90 },
      { slug: "Standing_Calf_Raises", sets: 4, reps: 12, kg: 60, step: 1, rest: 60 },
    ],
  },
  {
    name: "Full body",
    notes: null,
    days: [6], hour: 10,
    plan: [
      { slug: "Barbell_Deadlift", sets: 3, reps: 5, kg: 130, step: 2.5, rest: 180 },
      { slug: "Incline_Dumbbell_Press", sets: 3, reps: 8, kg: 28, step: 0.4, rest: 120 },
      { slug: "Pullups", sets: 3, reps: 8, kg: 0, step: 0, rest: 120 },
      { slug: "Seated_Cable_Rows", sets: 3, reps: 10, kg: 60, step: 1, rest: 90 },
      { slug: "Side_Lateral_Raise", sets: 3, reps: 15, kg: 8, step: 0.1, rest: 60 },
      { slug: "Plank", sets: 3, reps: 0, kg: 0, step: 0, rest: 60 },
    ],
  },
];

function isoWeekEven(d: Date) {
  const t = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
  const day = t.getUTCDay() || 7;
  t.setUTCDate(t.getUTCDate() + 4 - day);
  const y = new Date(Date.UTC(t.getUTCFullYear(), 0, 1));
  return Math.ceil(((t.getTime() - y.getTime()) / 86400000 + 1) / 7) % 2 === 0;
}

/** Sync rows (same shape the API returns from /api/sync/pull) for routines and finished workouts. */
export function buildDemoRows(library: Exercise[]) {
  const bySlug = new Map(library.map((e) => [e.slug, e]));
  const ex = (slug: string) => {
    const e = bySlug.get(slug);
    if (!e) throw new Error(`Unknown exercise ${slug}`);
    return e;
  };
  const created = new Date("2026-09-01T12:00:00Z");
  const rows: Record<string, Record<string, unknown>[]> = {
    routines: [], routineExercises: [], routineExerciseTargets: [], workouts: [], workoutExercises: [], workoutSets: [], exercisePrefs: [], bodyWeights: [], exerciseGoals: [], places: [], wods: [], trainingProfiles: [],
  };

  const routineIds = new Map<string, string>();
  for (const r of ROUTINES) {
    const rid = id();
    routineIds.set(r.name, rid);
    rows.routines!.push({ id: rid, name: r.name, notes: r.notes, variantsEnabled: true, alternation: "weekly", heavyWeekParity: "odd", ...sync(created) });
    r.plan.forEach((p, i) => {
      const reId = id();
      rows.routineExercises!.push({
        id: reId, routineId: rid, exerciseId: ex(p.slug).id, position: i, restSeconds: p.rest ?? null, notes: p.notes ?? null,
        supersetGroup: p.superset ?? null, variant: p.only ?? null, ...sync(created),
      });
      const plank = p.slug === "Plank";
      const heavyKg = p.kg ? round(p.kg + p.step * 14) : null;
      // Set by set for the exercises with warm-ups or a rep range.
      const plan = (kg: number | null, reps: number, repsMax: number | null) => {
        if (!p.warmups && !p.repsMax) return null;
        const set = { setType: "normal", reps, repsMax, weightKg: kg, durationSeconds: null, distanceM: null };
        const warmup = { ...set, setType: "warmup", reps: 8, repsMax: null, weightKg: kg && round(kg * 0.5) };
        return [...Array.from({ length: p.warmups ?? 0 }, () => warmup), ...Array.from({ length: p.sets }, () => set)];
      };
      const lightReps = (reps: number) => Math.max(reps + 3, Math.round(reps * 1.6));
      rows.routineExerciseTargets!.push(
        { id: id(), routineExerciseId: reId, variant: "heavy", targetSets: p.sets, targetReps: plank ? null : p.reps, targetWeightKg: heavyKg, targetDurationSeconds: plank ? 60 : null, targetDistanceM: null, sets: plan(heavyKg, p.reps, p.repsMax ?? null), ...sync(created) },
        { id: id(), routineExerciseId: reId, variant: "light", targetSets: p.sets, targetReps: plank ? null : lightReps(p.reps), targetWeightKg: heavyKg == null ? null : round(heavyKg * 0.75), targetDurationSeconds: plank ? 45 : null, targetDistanceM: null, sets: plan(heavyKg == null ? null : round(heavyKg * 0.75), lightReps(p.reps), p.repsMax ? lightReps(p.repsMax) : null), ...sync(created) },
      );
    });
  }

  // 14 weeks of training ending this week (Monday 2026-09-14 onwards).
  const firstMonday = new Date(2026, 8, 14);
  for (let week = 0; week < 14; week++) {
    for (const r of ROUTINES) {
      for (const dow of r.days) {
        const start = new Date(firstMonday);
        start.setDate(start.getDate() + week * 7 + (dow - 1));
        start.setHours(r.hour, week % 3 === 0 ? 5 : 20, 0, 0);
        if (start >= NOW) continue;
        if (week === 6 && r.name === "Full body") continue; // a missed session, for realism
        const variant = isoWeekEven(start) ? "light" : "heavy";
        const duration = (r.plan.length * 10 + (variant === "heavy" ? 12 : 4) + (week % 4)) * 60_000;
        const finished = new Date(start.getTime() + duration);
        const wid = id();
        rows.workouts!.push({ id: wid, routineId: routineIds.get(r.name), variant, startedAt: iso(start), finishedAt: iso(finished), notes: null, ...sync(finished) });
        let pos = 0;
        for (const p of r.plan) {
          if (p.only && p.only !== variant) continue;
          const weId = id();
          rows.workoutExercises!.push({ id: weId, workoutId: wid, exerciseId: ex(p.slug).id, position: pos++, notes: p.notes ?? null, supersetGroup: p.superset ?? null, ...sync(finished) });
          const plank = p.slug === "Plank";
          const kg = p.kg ? round((p.kg + p.step * week) * (variant === "light" ? 0.75 : 1)) : null;
          const reps = variant === "light" ? Math.max(p.reps + 3, Math.round(p.reps * 1.6)) : p.reps;
          const sets: { type: string; kg: number | null; reps: number | null; secs: number | null }[] = [];
          if (pos === 1 && kg) sets.push({ type: "warmup", kg: round(kg * 0.5), reps: 8, secs: null });
          for (let s = 0; s < p.sets; s++) {
            const tired = s === p.sets - 1 && (week + s) % 3 === 0 ? 1 : 0;
            if (plank) sets.push({ type: "normal", kg: null, reps: null, secs: 45 + week * 2 + (variant === "heavy" ? 15 : 0) });
            else if (p.slug === "Pullups") sets.push({ type: "normal", kg: null, reps: 6 + Math.floor(week / 3) - tired, secs: null });
            else sets.push({ type: "normal", kg, reps: reps - tired, secs: null });
          }
          sets.forEach((s, i) => rows.workoutSets!.push({
            id: id(), workoutExerciseId: weId, position: i, setType: s.type, weightKg: s.kg, reps: s.reps, durationSeconds: s.secs,
            distanceM: null, rpe: s.type === "normal" && variant === "heavy" && i === sets.length - 1 ? 8.5 : null,
            completedAt: iso(new Date(start.getTime() + (pos * 8 + i * 2) * 60_000)), ...sync(finished),
          }));
        }
      }
    }
  }
  // Two goals, set a few weeks ago.
  const goalSet = new Date(2026, 10, 23, 12);
  for (const [slug, startKg, kg, pace] of [["Barbell_Bench_Press_-_Medium_Grip", 92.5, 105, "faster"], ["Barbell_Squat", 125, 140, "steady"]] as const) {
    rows.exerciseGoals!.push({ id: id(), exerciseId: ex(slug).id, kg, startKg, pace, startedAt: iso(goalSet), ...sync(goalSet) });
  }

  // Morning weigh-ins every few days for ~4 months, drifting down about 3 kg with day-to-day noise.
  for (let daysAgo = 120; daysAgo >= 0; daysAgo -= daysAgo % 7 === 0 ? 3 : 4) {
    const at = new Date(NOW);
    at.setDate(at.getDate() - daysAgo);
    at.setHours(7, 10, 0, 0);
    const kg = Math.round((81.8 + daysAgo * 0.025 + Math.sin(daysAgo * 1.7) * 0.4) * 10) / 10;
    rows.bodyWeights!.push({ id: id(), measuredAt: iso(at), weightKg: kg, notes: daysAgo === 0 ? "After breakfast" : null, ...sync(at) });
  }
  return rows;
}

