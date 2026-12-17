import type { TrackingType, Variant } from "@liftlog/shared";
import { useLiveQuery } from "dexie-react-hooks";
import { useState } from "react";
import { db } from "../data/db";
import { exerciseHistory } from "../data/history";
import { metricsFor, type MetricId } from "../data/metrics";
import { navigate } from "../router";
import { formatMetric, formatSet } from "./format-set";
import { ProgressChart } from "./ProgressChart";

export function ExerciseHistory({ userId, exerciseId, tracking }: { userId: string; exerciseId: string; tracking: TrackingType }) {
  const allSessions = useLiveQuery(() => exerciseHistory(db, userId, exerciseId), [userId, exerciseId]);
  const [variant, setVariant] = useState<Variant | "all">("all");
  const hasVariants = !!allSessions?.some((s) => s.workout.variant);
  const sessions = allSessions?.filter((s) => variant === "all" || s.workout.variant === variant);
  const metrics = metricsFor(tracking);
  const [metricId, setMetricId] = useState<MetricId>(metrics[0]!.id);
  const metric = metrics.find((m) => m.id === metricId) ?? metrics[0]!;

  const points = (sessions ?? [])
    .map((s) => ({ date: s.workout.startedAt, value: metric.compute(s.sets) }))
    .filter((p): p is { date: string; value: number } => p.value != null);

  if (!sessions || !allSessions) return null;
  if (allSessions.length === 0) {
    return (
      <section className="mt-8">
        <h2 className="text-lg font-semibold">History</h2>
        <p className="mt-1 text-sm text-muted">Log this exercise in a workout to see your progress here.</p>
      </section>
    );
  }

  const best = points.length ? Math.max(...points.map((p) => p.value)) : null;
  const fmt = (v: number) => formatMetric(v, metric.unit);

  return (
    <section className="mt-8" aria-label="History">
      <h2 className="text-lg font-semibold">History</h2>

      {metrics.length > 1 && (
        <div role="radiogroup" aria-label="Metric" className="mt-3 flex gap-1 overflow-x-auto rounded-xl bg-surface p-1">
          {metrics.map((m) => (
            <button
              key={m.id}
              role="radio"
              aria-checked={m.id === metric.id}
              onClick={() => setMetricId(m.id)}
              className={`shrink-0 rounded-lg px-3 py-1.5 text-sm font-medium ${m.id === metric.id ? "bg-surface-2 text-white" : "text-muted"}`}
            >
              {m.label}
            </button>
          ))}
        </div>
      )}

      {hasVariants && (
        <div role="radiogroup" aria-label="Variant filter" className="mt-2 flex gap-1">
          {(["all", "heavy", "light"] as const).map((v) => (
            <button
              key={v}
              role="radio"
              aria-checked={variant === v}
              onClick={() => setVariant(v)}
              className={`rounded-full px-3 py-1 text-sm ${variant === v ? "bg-white text-bg" : "bg-surface text-muted"}`}
            >
              {v === "all" ? "All" : v === "heavy" ? "Heavy days" : "Light days"}
            </button>
          ))}
        </div>
      )}

      {best != null && (
        <p className="mt-4 text-sm text-muted">
          Best <span className="block text-3xl font-bold text-white tabular-nums">{fmt(best)}</span>
        </p>
      )}

      <div className="mt-2 rounded-2xl bg-surface p-2">
        {points.length > 0 ? (
          <ProgressChart points={points} format={fmt} label={metric.label} />
        ) : (
          <p className="p-4 text-sm text-muted">No data for this metric yet.</p>
        )}
      </div>

      <ol className="mt-4 flex flex-col gap-2" aria-label="Sessions">
        {[...sessions].reverse().map((s) => {
          const v = metric.compute(s.sets);
          return (
            <li key={s.workout.id}>
              <button onClick={() => navigate(`/workouts/${s.workout.id}`)} className="w-full rounded-xl bg-surface p-3 text-left active:bg-surface-2">
                <span className="flex items-baseline justify-between gap-2">
                  <span className="font-medium">
                    {new Date(s.workout.startedAt).toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" })}
                  </span>
                  {v != null && <span className="text-sm tabular-nums text-muted">{metric.label}: <strong className="text-white">{fmt(v)}</strong></span>}
                </span>
                <span className="mt-1 block text-sm text-muted">{s.sets.map((x) => formatSet(x, tracking)).join(" · ")}</span>
              </button>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
