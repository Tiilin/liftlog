import type { Variant } from "@liftlog/shared";

export function VariantBadge({ variant, className = "" }: { variant: Variant; className?: string }) {
  const style = variant === "heavy" ? "bg-orange-500/20 text-orange-300" : "bg-sky-500/20 text-sky-300";
  return (
    <span className={`inline-block rounded-full px-2 py-0.5 text-xs font-semibold ${style} ${className}`}>
      {variant === "heavy" ? "Heavy" : "Light"}
    </span>
  );
}
