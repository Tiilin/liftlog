import type { Partner, TrainingPartner } from "@liftlog/shared";
import { useId } from "react";
import { logForBoth } from "../data/partners";
import { SWITCH } from "../ui";
import { PartnerChip } from "./PartnerChip";

/** The "With…" chip plus, when the partner allows it, the switch to log their sets on this phone too (issue #111). */
export function PartnerPicker({
  partners,
  value,
  logging,
  onChange,
  className = "",
}: {
  partners: TrainingPartner[];
  value: Partner | null;
  logging: boolean;
  onChange: (partner: Partner | null, logging: boolean) => void;
  className?: string;
}) {
  const id = useId();
  const remembered = logForBoth.use();
  const current = partners.find((p) => p.userId === value?.userId);
  return (
    <div className={`flex flex-col gap-2 ${className}`}>
      <PartnerChip
        partners={partners}
        value={value}
        onChange={(p) => {
          if (p?.userId === value?.userId) return;
          onChange(p, remembered && !!partners.find((x) => x.userId === p?.userId)?.canLog);
        }}
      />
      {value && (current?.canLog || logging) && (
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
      )}
      {value && current?.canLog === false && !logging && (
        <p className="text-xs text-muted">
          You each log your own workout. To log both on this phone, {value.name} turns that on under Friends, on your page.
        </p>
      )}
    </div>
  );
}
