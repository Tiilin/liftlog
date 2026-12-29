import type { Variant } from "@liftlog/shared";

export function VariantBadge({ variant, className = "" }: { variant: Variant; className?: string }) {
  const style = variant === "heavy" ? "variant-heavy" : "variant-light";
  return (
    <span className={`inline-block rounded-full px-2 py-0.5 text-xs font-semibold ${style} ${className}`}>
      {variant === "heavy" ? "Heavy" : "Light"}
    </span>
  );
}
