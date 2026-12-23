import type { Partner } from "@liftlog/shared";
import { useId } from "react";
import { logForBoth } from "../data/partners";
import { SWITCH } from "../ui";
import { PartnerChip } from "./PartnerChip";

/** The "With…" chip plus the switch to log that friend's sets on this phone too (issue #111). */
export function PartnerPicker({
  partners,
  value,
  logging,
  onChange,
  className = "",
}: {
  partners: Partner[];
  value: Partner | null;
  logging: boolean;
  onChange: (partner: Partner | null, logging: boolean) => void;
  className?: string;
}) {
  const id = useId();
  const remembered = logForBoth.use();
  return (
    <div className={`flex flex-col gap-2 ${className}`}>
      <PartnerChip
        partners={partners}
        value={value}
        onChange={(p) => {
          if (p?.userId !== value?.userId) onChange(p, !!p && !!remembered);
        }}
      />
      {value && (
        <>
          <div className="flex items-center justify-between gap-3 rounded-xl bg-surface-2 px-3 py-2.5">
            <label htmlFor={id} className="min-w-0 text-sm font-medium">Log {value.name}'s sets too</label>
            <input
              id={id}
              type="checkbox"
              role="switch"
              checked={logging}
              onChange={(e) => {
                void logForBoth.set(e.target.checked);
                onChange(value, e.target.checked);
              }}
              className={`${SWITCH} !bg-border checked:!bg-emerald-500`}
            />
          </div>
          <p className="text-xs text-muted">When you finish, {value.name} is asked to add the workout too.</p>
        </>
      )}
    </div>
  );
}
