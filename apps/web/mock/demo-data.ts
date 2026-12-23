import type { Exercise } from "@liftlog/shared";

/**
 * Fake demo data for the mock app and the README screenshots: a made-up user ("Alex") training
 * three times a week for 14 weeks on an Upper / Lower / Full body plan with heavy and light weeks.
 * Nothing here comes from a real account.
 */

const iso = (d: Date) => d.toISOString();
const sync = (d: Date) => ({ userId: "demo", createdAt: iso(d), updatedAt: iso(d), deletedAt: null });
const round = (kg: number) => Math.round(kg / 2.5) * 2.5;

type Plan = { slug: string; sets: number; reps: number; kg: number; step: number; rest?: number; only?: "heavy" | "light"; superset?: number; notes?: string };

export const ROUTINES: { name: string; notes: string | null; days: number[]; hour: number; plan: Plan[] }[] = [
  {
    name: "Upper",
    notes: "Push the main lifts on heavy weeks, chase reps on light weeks.",
    days: [1], hour: 7,
    plan: [
      { slug: "Barbell_Bench_Press_-_Medium_Grip", sets: 4, reps: 5, kg: 80, step: 1.25, rest: 180, notes: "Pause the first rep." },
      { slug: "Bent_Over_Barbell_Row", sets: 4, reps: 6, kg: 70, step: 1.25, rest: 150 },
      { slug: "Standing_Military_Press", sets: 3, reps: 6, kg: 47.5, step: 0.6, rest: 150 },
      { slug: "Wide-Grip_Lat_Pulldown", sets: 3, reps: 10, kg: 60, step: 1, rest: 90, only: "light" },
      { slug: "Dumbbell_Bicep_Curl", sets: 3, reps: 10, kg: 14, step: 0.3, rest: 60, superset: 1 },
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
      { slug: "Leg_Press", sets: 3, reps: 10, kg: 160, step: 2.5, rest: 120, only: "light" },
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

/** Monday 00:00 of the week `d` is in, local time. */
export function mondayOf(d: Date): Date {
  const m = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  m.setDate(m.getDate() - ((m.getDay() + 6) % 7));
  return m;
}

/** Sync rows (same shape the API returns from /api/sync/pull) for routines and finished workouts, up to `now`. */
export function buildDemoRows(library: Exercise[], now: Date) {
  let seq = 0;
  const id = () => `00000000-0000-4000-8000-${String(++seq).padStart(12, "0")}`;
  const bySlug = new Map(library.map((e) => [e.slug, e]));
  const ex = (slug: string) => {
    const e = bySlug.get(slug);
    if (!e) throw new Error(`Unknown exercise ${slug}`);
    return e;
  };
  const firstMonday = mondayOf(now);
  firstMonday.setDate(firstMonday.getDate() - 13 * 7);
  const created = new Date(firstMonday);
  created.setDate(created.getDate() - 13);
  const rows: Record<string, Record<string, unknown>[]> = {
    routines: [], routineExercises: [], routineExerciseTargets: [], workouts: [], workoutExercises: [], workoutSets: [], exercisePrefs: [], bodyWeights: [],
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
      rows.routineExerciseTargets!.push(
        { id: id(), routineExerciseId: reId, variant: "heavy", targetSets: p.sets, targetReps: plank ? null : p.reps, targetWeightKg: heavyKg, targetDurationSeconds: plank ? 60 : null, targetDistanceM: null, ...sync(created) },
        { id: id(), routineExerciseId: reId, variant: "light", targetSets: p.sets, targetReps: plank ? null : Math.max(p.reps + 3, Math.round(p.reps * 1.6)), targetWeightKg: heavyKg == null ? null : round(heavyKg * 0.75), targetDurationSeconds: plank ? 45 : null, targetDistanceM: null, ...sync(created) },
      );
    });
  }

  // 14 weeks of training ending this week.
  for (let week = 0; week < 14; week++) {
    for (const r of ROUTINES) {
      for (const dow of r.days) {
        const start = new Date(firstMonday);
        start.setDate(start.getDate() + week * 7 + (dow - 1));
        start.setHours(r.hour, week % 3 === 0 ? 5 : 20, 0, 0);
        if (start >= now) continue;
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
  // Morning weigh-ins every few days for ~4 months, drifting down about 3 kg with day-to-day noise.
  for (let daysAgo = 120; daysAgo >= 0; daysAgo -= daysAgo % 7 === 0 ? 3 : 4) {
    const at = new Date(now);
    at.setDate(at.getDate() - daysAgo);
    at.setHours(7, 10, 0, 0);
    const kg = Math.round((81.8 + daysAgo * 0.025 + Math.sin(daysAgo * 1.7) * 0.4) * 10) / 10;
    rows.bodyWeights!.push({ id: id(), measuredAt: iso(at), weightKg: kg, notes: daysAgo === 0 ? "After breakfast" : null, ...sync(at) });
  }
  return rows;
}

