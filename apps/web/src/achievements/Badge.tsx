import type { AchievementState } from "../data/achievements";

/** Round medal: full colour when unlocked, a dimmed silhouette while locked. */
export function Badge({ a, size = "md" }: { a: AchievementState; size?: "sm" | "md" | "lg" }) {
  const dims = { sm: "h-12 w-12 text-2xl", md: "h-14 w-14 text-[28px]", lg: "h-28 w-28 text-6xl" }[size];
  const on = a.unlockedAt !== null;
  return (
    <span
      aria-hidden="true"
      className={`flex shrink-0 items-center justify-center rounded-full ${dims} ${
        on ? "bg-gradient-to-br from-amber-300 to-orange-500 shadow-md shadow-orange-500/30 ring-2 ring-amber-200/60" : "bg-surface-2 ring-1 ring-border"
      }`}
    >
      <span className={on ? "" : "opacity-30 grayscale"}>{a.icon}</span>
    </span>
  );
}
