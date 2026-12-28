import { avatarUrl } from "@liftlog/shared";
import { useState } from "react";

const SIZES = { sm: "h-7 w-7 text-xs", ring: "h-13 w-13 text-xl", md: "h-11 w-11 text-lg", lg: "h-20 w-20 text-3xl" } as const;

/** Profile picture, or the first letter of the name when there is none (or it fails to load). */
export function Avatar({ name, userId, hash, size = "md" }: { name: string; userId?: string; hash?: string | null; size?: keyof typeof SIZES }) {
  const [failed, setFailed] = useState<string | null>(null);
  const dims = SIZES[size];
  if (userId && hash && failed !== hash) {
    return <img src={avatarUrl(userId, hash)} alt="" aria-hidden="true" decoding="async" onError={() => setFailed(hash)} className={`shrink-0 rounded-full bg-surface-2 object-cover ${dims}`} />;
  }
  return (
    <span aria-hidden="true" className={`flex shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-accent to-accent-strong font-bold text-white ${dims}`}>
      {name.slice(0, 1).toUpperCase()}
    </span>
  );
}
