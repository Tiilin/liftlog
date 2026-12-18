import { exerciseImageUrl, isIllustration } from "@liftlog/shared";
import { useState } from "react";

/** Up to two initials for exercises without an image (custom exercises), Hevy-style. */
export function initials(name: string | undefined): string {
  const words = (name ?? "").replace(/\(.*?\)/g, "").split(/[\s-]+/).filter((w) => /[a-zåäö0-9]/i.test(w));
  if (!words.length) return "";
  if (words.length === 1) return words[0]!.slice(0, 2).toUpperCase();
  return (words[0]![0]! + words[1]![0]!).toUpperCase();
}

/**
 * Thumbnail from jsDelivr (never our own hosting; cached on view by the SW).
 * Falls back to the exercise's initials when it has no image or it fails to load.
 */
export function ExerciseThumb({ path, name, className = "" }: { path: string | undefined; name?: string; className?: string }) {
  const [failed, setFailed] = useState(false);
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
