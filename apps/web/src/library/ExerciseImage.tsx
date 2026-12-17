import { exerciseImageUrl } from "@liftlog/shared";
import { useState } from "react";

/** Thumbnail from jsDelivr (never our own hosting; cached on view by the SW). */
export function ExerciseThumb({ path, className = "" }: { path: string | undefined; className?: string }) {
  const [failed, setFailed] = useState(false);
  if (!path || failed) {
    return <div className={`rounded-xl bg-surface-2 ${className}`} aria-hidden="true" />;
  }
  return (
    <img
      src={exerciseImageUrl(path)}
      alt=""
      loading="lazy"
      decoding="async"
      onError={() => setFailed(true)}
      className={`rounded-xl bg-surface-2 object-cover ${className}`}
    />
  );
}
