import { type Exercise, exerciseImageUrl, isIllustration } from "@liftlog/shared";
import { useState } from "react";
import { animationFor } from "../exercise-animation/animations";
import { AnimationThumb } from "../exercise-animation/ExerciseAnimation";

/** Up to two initials for exercises without an image (custom exercises), Hevy-style. */
export function initials(name: string | undefined): string {
  const words = (name ?? "").replace(/\(.*?\)/g, "").split(/[\s-]+/).filter((w) => /[a-zåäö0-9]/i.test(w));
  if (!words.length) return "";
  if (words.length === 1) return words[0]!.slice(0, 2).toUpperCase();
  return (words[0]![0]! + words[1]![0]!).toUpperCase();
}

/** The part of an exercise its picture needs. */
export type Pictured = Pick<Exercise, "slug" | "imagePaths" | "primaryMuscles" | "secondaryMuscles">;

/**
 * Thumbnail from jsDelivr (never our own hosting; cached on view by the SW).
 * Exercises with an animation instead of photos show its hardest position.
 * Falls back to the exercise's initials when it has no image or it fails to load.
 */
export function ExerciseThumb({ exercise, name, className = "" }: { exercise: Pictured | undefined; name?: string; className?: string }) {
  const [failed, setFailed] = useState(false);
  const path = exercise?.imagePaths[0];
  const animation = animationFor(exercise);
  if (animation) return <AnimationThumb animation={animation} primaryMuscles={exercise!.primaryMuscles} secondaryMuscles={exercise!.secondaryMuscles} className={className} />;
  if (!path || failed) {
    return (
      <div
        className={`flex shrink-0 items-center justify-center rounded-xl bg-surface-2 text-sm font-semibold text-muted ${className}`}
        aria-hidden="true"
        data-testid="exercise-thumb"
      >
        {initials(name)}
      </div>
    );
  }
  return (
    <img
      src={exerciseImageUrl(path)}
      alt=""
      loading="lazy"
      decoding="async"
      onError={() => setFailed(true)}
      data-testid="exercise-thumb"
      className={`shrink-0 rounded-xl bg-white ${isIllustration(path) ? "object-contain" : "object-cover"} ${className}`}
    />
  );
}
