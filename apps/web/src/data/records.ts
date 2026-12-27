import { formatClock, formatKg, formatMeters, formatSet, metricsFor, type MetricDef, type MetricId, type TrackingType, type WorkoutSet } from "@liftlog/shared";

/**
 * The one definition of a personal record (SPEC: Personal records), used by the live badge, the
 * finish summary, Your week, achievements and the Friday summary: a completed working set that beats
 * the all-time best (every earlier workout, heavy and light) on a per-set metric of the exercise's
 * tracking type. The first time an exercise is done there is nothing to beat, so no record.
 * Outside the live badge, an exercise counts at most once per workout.
 */

/**
 * History metrics that are a best *single set* (so one set can beat them). Same definitions as the
 * history charts (`metricsFor`); totals like session volume or distance are left out.
 */
const PER_SET: Partial<Record<MetricId, true>> = { e1rm: true, heaviest: true, bestSetVolume: true, bestReps: true, longest: true, heaviestCarry: true, longestCarry: true };
export function recordMetrics(tracking: TrackingType): MetricDef[] {
  return metricsFor(tracking).filter((m) => PER_SET[m.id]);
}

export type Bests = Partial<Record<MetricId, number>>;

/** Best value per record metric. Metrics without any value are left out. */
export function bestsFrom(sessions: readonly { sets: WorkoutSet[] }[], tracking: TrackingType): Bests {
  const all = sessions.flatMap((s) => s.sets);
  const out: Bests = {};
  for (const m of recordMetrics(tracking)) {
    const v = m.compute(all);
    if (v != null) out[m.id] = v;
  }
  return out;
}

/** The metrics on which `now` beats `before`. A metric without an earlier value can't be beaten. */
export function beatenMetrics(now: Bests, before: Bests, tracking: TrackingType): MetricDef[] {
  return recordMetrics(tracking).filter((m) => now[m.id] != null && before[m.id] != null && now[m.id]! > before[m.id]!);
}

/** `now` on top of `before`: the highest of each. */
export function raiseBests(before: Bests, now: Bests): Bests {
  const out = { ...before };
  for (const [id, v] of Object.entries(now) as [MetricId, number][]) out[id] = Math.max(out[id] ?? v, v);
  return out;
}

export interface RecordValue {
  metric: MetricDef;
  value: number;
  /** The best before it. */
  previous: number;
  /** The set that made it. */
  set: WorkoutSet;
}

/** An exercise's records in one workout. One of these is one PR, however many sets or metrics it covers. */
export interface ExerciseRecord {
  exerciseId: string;
  tracking: TrackingType;
  /** At least one. */
  values: RecordValue[];
}

/** The records of one exercise's sets in a workout, or null when nothing beat `before`. */
export function exerciseRecord(exerciseId: string, sets: WorkoutSet[], tracking: TrackingType, before: Bests): ExerciseRecord | null {
  const now = bestsFrom([{ sets }], tracking);
  const values = beatenMetrics(now, before, tracking).map((metric): RecordValue => {
    const value = now[metric.id]!;
    // At the same value (e.g. two sets at the top weight), show the one with more reps.
    const [set] = sets.filter((s) => metric.compute([s]) === value).sort((a, b) => (b.reps ?? 0) - (a.reps ?? 0));
    return { metric, value, previous: before[metric.id]!, set: set! };
  });
  return values.length ? { exerciseId, tracking, values } : null;
}

const SHORT: Partial<Record<MetricId, string>> = { heaviest: "Weight", bestSetVolume: "Volume", e1rm: "1RM", bestReps: "Reps", longest: "Time", heaviestCarry: "Weight", longestCarry: "Distance" };

/** One word per record for a finished workout, heaviest weight first: "Weight", "Volume", "1RM". */
export function recordLabels(values: readonly RecordValue[]): string[] {
  const made = new Set(values.map((v) => v.metric.id));
  return (Object.entries(SHORT) as [MetricId, string][]).filter(([id]) => made.has(id)).map(([, label]) => label);
}

/** A workout's records by the set that made each one, so every metric is marked on a single set. */
export function recordsBySet(records: readonly ExerciseRecord[]): Map<string, RecordValue[]> {
  const out = new Map<string, RecordValue[]>();
  for (const v of records.flatMap((r) => r.values)) out.set(v.set.id, [...(out.get(v.set.id) ?? []), v]);
  return out;
}

/** Later records of the same exercise on top of earlier ones: the newest value, compared with the oldest previous. */
export function mergeRecords(earlier: ExerciseRecord, later: ExerciseRecord): ExerciseRecord {
  const values = new Map(earlier.values.map((v) => [v.metric.id, v]));
  for (const v of later.values) values.set(v.metric.id, { ...v, previous: values.get(v.metric.id)?.previous ?? v.previous });
  return { ...later, values: [...values.values()] };
}

/** One line for a record: the set ("110 kg × 3") and what it gained ("+10 kg"). A heavier weight comes before other metrics. */
export function recordText({ values, tracking }: ExerciseRecord): { set: string; gain: string } {
  const v = values.find((x) => x.metric.id === "heaviest" || x.metric.id === "heaviestCarry") ?? values[0]!;
  const by = v.value - v.previous;
  const amount: Record<MetricDef["unit"], () => string> = {
    // An estimate, so one decimal is plenty.
    kg: () => `${v.metric.id === "e1rm" ? Math.max(0.1, Math.round(by * 10) / 10) : formatKg(by)} kg`,
    reps: () => `${by} ${by === 1 ? "rep" : "reps"}`,
    time: () => formatClock(by),
    m: () => formatMeters(by),
    km: () => `${formatKg(by)} km`,
  };
  // "+3.5 kg" alone reads as weight on the bar, so say what it is when it isn't.
  const what = v.metric.id === "e1rm" ? " est. 1RM" : v.metric.id === "bestSetVolume" ? " best set" : "";
  return { set: formatSet({ ...v.set, setType: "normal", rpe: null }, tracking), gain: `+${amount[v.metric.unit]()}${what}` };
}
