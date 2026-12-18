import { effectiveTracking, useTrackingOverrides } from "../data/tracking";
import { exerciseImageUrl } from "@liftlog/shared";
import { useLiveQuery } from "dexie-react-hooks";
import { useEffect, useState } from "react";
import { db } from "../data/db";
import { ChevronLeft } from "../icons";
import { ExerciseHistory } from "../history/ExerciseHistory";
import { navigate } from "../router";
import { titleCase } from "./filter";

/** `onBack` turns the page into an overlay (used from the exercise picker so the selection survives). */
export function ExerciseDetail({ id, userId, onBack }: { id: string; userId: string; onBack?: () => void }) {
  const exercise = useLiveQuery(async () => (await db.exercises.get(id)) ?? null, [id]);
  const overrides = useTrackingOverrides(db, userId);
  const frames = exercise?.imagePaths ?? [];
  const [frame, setFrame] = useState(0);
  const [imagesFailed, setImagesFailed] = useState(false);

  // free-exercise-db has start/end positions: alternate them as a simple animation.
  useEffect(() => {
    if (frames.length < 2) return;
    const t = setInterval(() => setFrame((f) => (f + 1) % frames.length), 1000);
    return () => clearInterval(t);
  }, [frames.length]);

  const back = onBack ?? (() => (history.length > 1 ? history.back() : navigate("/exercises", { replace: true })));

  if (exercise === undefined) return null;
  if (exercise === null) {
    return (
      <main className="mx-auto max-w-md px-4 pt-4">
        <BackButton onClick={back} label={onBack ? "Back" : "Exercises"} />
        <p className="mt-8 text-center text-muted">Exercise not found.</p>
      </main>
    );
  }

  const tags = [
    exercise.equipment && titleCase(exercise.equipment),
    exercise.level && titleCase(exercise.level),
    exercise.mechanic && titleCase(exercise.mechanic),
  ].filter(Boolean);

  return (
    <main className="mx-auto max-w-md px-4 pb-28 pt-4">
      <BackButton onClick={back} label={onBack ? "Back" : "Exercises"} />
      <h1 className="mt-2 text-2xl font-bold">{exercise.name}</h1>

      {frames.length > 0 && !imagesFailed && (
        <div className="relative mt-4 aspect-[3/2] overflow-hidden rounded-2xl bg-surface-2">
          {frames.map((p, i) => (
            <img
              key={p}
              src={exerciseImageUrl(p)}
              alt={i === 0 ? `${exercise.name} demonstration` : ""}
              onError={() => setImagesFailed(true)}
              className={`absolute inset-0 h-full w-full object-cover transition-opacity duration-300 ${i === frame ? "opacity-100" : "opacity-0"}`}
            />
          ))}
        </div>
      )}

      <section className="mt-4 flex flex-wrap gap-2" aria-label="Details">
        {tags.map((t) => (
          <span key={t} className="rounded-full bg-surface-2 px-3 py-1 text-sm">{t}</span>
        ))}
      </section>

      <dl className="mt-4 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
        <dt className="text-muted">Primary</dt>
        <dd>{titleCase(exercise.primaryMuscles.join(", ")) || "–"}</dd>
        {exercise.secondaryMuscles.length > 0 && (
          <>
            <dt className="text-muted">Secondary</dt>
            <dd>{titleCase(exercise.secondaryMuscles.join(", "))}</dd>
          </>
        )}
      </dl>

      {exercise.instructions.length > 0 && (
        <section className="mt-6">
          <h2 className="mb-2 text-lg font-semibold">Instructions</h2>
          <ol className="flex flex-col gap-3">
            {exercise.instructions.map((step, i) => (
              <li key={i} className="flex gap-3">
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-surface-2 text-xs font-semibold">
                  {i + 1}
                </span>
                <span className="text-[15px] leading-relaxed text-fg/90">{step}</span>
              </li>
            ))}
          </ol>
        </section>
      )}

      <ExerciseHistory userId={userId} exerciseId={exercise.id} tracking={effectiveTracking(exercise, overrides)} />
    </main>
  );
}

function BackButton({ onClick, label }: { onClick: () => void; label: string }) {
  return (
    <button onClick={onClick} className="-ml-2 flex items-center text-accent">
      <ChevronLeft />
      {label}
    </button>
  );
}
