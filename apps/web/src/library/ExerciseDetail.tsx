import { effectiveTracking, useTrackingOverrides } from "../data/tracking";
import { exerciseImageUrl, FLATICON_CREDITS, isIllustration } from "@liftlog/shared";
import { useLiveQuery } from "dexie-react-hooks";
import { useEffect, useState } from "react";
import { db } from "../data/db";
import { ExerciseAnimation } from "../exercise-animation/ExerciseAnimation";
import { animationFor } from "../exercise-animation/moves";
import { ChevronLeft, PencilIcon, ShareIcon } from "../icons";
import { ExerciseHistory } from "../history/ExerciseHistory";
import { navigate } from "../router";
import { titleCase } from "./filter";
import { OwnExerciseEditor } from "./OwnExerciseEditor";
import { exerciseUrl, shareLink } from "./share";

/**
 * `onBack` turns the page into an overlay (used from the exercise picker so the selection survives).
 * `syncing`: the library is still loading, so a missing exercise (e.g. a shared link opened on a new
 * device) shows a loading state rather than "not found".
 */
export function ExerciseDetail({
  id,
  userId,
  onBack,
  syncing = false,
}: {
  id: string;
  userId: string;
  onBack?: () => void;
  syncing?: boolean;
}) {
  const exercise = useLiveQuery(async () => (await db.exercises.get(id)) ?? null, [id]);
  const overrides = useTrackingOverrides(db, userId);
  const move = animationFor(exercise ?? undefined);
  // An animation takes the place of pictures.
  const frames = move ? [] : exercise?.imagePaths ?? [];
  const [frame, setFrame] = useState(0);
  const [editing, setEditing] = useState(false);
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
        <p className="mt-8 text-center text-muted">{syncing ? "Loading exercise…" : "Exercise not found."}</p>
      </main>
    );
  }

  const mine = exercise.isCustom && exercise.ownerId === userId;
  const tags = [
    mine && (exercise.deletedAt ? "Deleted" : "Yours"),
    exercise.equipment && titleCase(exercise.equipment),
    exercise.level && titleCase(exercise.level),
    exercise.mechanic && titleCase(exercise.mechanic),
  ].filter((t): t is string => !!t);

  return (
    <main className="mx-auto max-w-md px-4 pb-28 pt-4">
      <div className="flex items-center justify-between">
        <BackButton onClick={back} label={onBack ? "Back" : "Exercises"} />
        {/* Custom exercises are private to their owner, so a link would only say "not found". */}
        {!exercise.isCustom && <ShareButton id={exercise.id} name={exercise.name} />}
        {mine && !exercise.deletedAt && (
          <button onClick={() => setEditing(true)} aria-label="Edit exercise" className="-mr-2 flex items-center gap-1.5 p-2 text-accent">
            <PencilIcon />
            Edit
          </button>
        )}
      </div>
      <h1 className="mt-2 text-2xl font-bold">{exercise.name}</h1>

      {move && (
        <ExerciseAnimation key={exercise.id} move={move} name={exercise.name} primaryMuscles={exercise.primaryMuscles} secondaryMuscles={exercise.secondaryMuscles} />
      )}
      {frames.length > 0 && !imagesFailed && (
        <div className="relative mt-4 aspect-[3/2] overflow-hidden rounded-2xl bg-surface-2">
          {frames.map((p, i) => (
            <img
              key={p}
              src={exerciseImageUrl(p)}
              alt={i === 0 ? `${exercise.name} demonstration` : ""}
              onError={() => setImagesFailed(true)}
              className={`absolute inset-0 h-full w-full transition-opacity duration-300 ${isIllustration(p) ? "bg-white object-contain" : "object-cover"} ${i === frame ? "opacity-100" : "opacity-0"}`}
            />
          ))}
        </div>
      )}
      {frames.length > 0 && !imagesFailed && <ImageCredit slug={exercise.slug} />}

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
      {editing && <OwnExerciseEditor userId={userId} exercise={{ ...exercise, trackingType: effectiveTracking(exercise, overrides) }} onClose={() => setEditing(false)} onSaved={() => setEditing(false)} onDeleted={back} />}
    </main>
  );
}

function ShareButton({ id, name }: { id: string; name: string }) {
  const [message, setMessage] = useState<string | null>(null);
  useEffect(() => {
    if (!message) return;
    const t = setTimeout(() => setMessage(null), 2500);
    return () => clearTimeout(t);
  }, [message]);

  async function share() {
    const result = await shareLink({ title: name, url: exerciseUrl(id) });
    if (result === "copied") setMessage("Link copied");
    else if (result === "failed") setMessage("Couldn't share the link");
  }

  return (
    <div className="relative">
      <button onClick={() => void share()} aria-label="Share exercise" className="-mr-2 p-2 text-accent">
        <ShareIcon />
      </button>
      {message && (
        <p role="status" className="absolute right-0 top-full z-10 whitespace-nowrap rounded-xl bg-surface-2 px-3 py-2 text-sm shadow">
          {message}
        </p>
      )}
    </div>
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

/** Flaticon's free licence requires attribution wherever its icons are shown (issue #60). */
function ImageCredit({ slug }: { slug: string }) {
  const credit = FLATICON_CREDITS[slug];
  if (!credit) return null;
  return (
    <p className="mt-1 text-right text-xs text-muted">
      Illustration by {credit.author} from{" "}
      <a href={credit.url} target="_blank" rel="noreferrer" className="underline">
        Flaticon
      </a>
    </p>
  );
}
