import { BadgeMedal } from "../badge-art";
import { isNew, type AchievementState } from "../data/achievements";

/** Achievement medallion: tier-coloured ring when unlocked, a dashed ring, grey art and a lock while locked. */
export function Badge({ a, size = "md" }: { a: AchievementState; size?: "sm" | "md" | "lg" }) {
  const dims = { sm: "h-12 w-12", md: "h-14 w-14", lg: "h-28 w-28" }[size];
  const on = a.unlockedAt !== null;
  return <BadgeMedal art={a.icon} tier={a.tier} mark={isNew(a) ? a.mark : undefined} locked={!on} className={`shrink-0 ${dims} ${on ? "drop-shadow-md" : ""}`} />;
}
