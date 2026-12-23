import type { Partner } from "@liftlog/shared";
import { HandshakeIcon } from "../icons";
import { SheetSelect } from "../sheet";

/** "With…" chip: tags the friend you train with on your own workout (issue #82). A `finished` workout asks in the past tense. */
export function PartnerChip({ partners, value, onChange, finished = false, className = "" }: { partners: Partner[]; value: Partner | null; onChange: (p: Partner | null) => void; finished?: boolean; className?: string }) {
  // Someone tagged earlier who is no longer a friend stays visible as the current choice.
  const options = value && !partners.some((p) => p.userId === value.userId) ? [...partners, value] : partners;
  return (
    <div className={className}>
      <SheetSelect
        label={finished ? "Trained with" : "Training with"}
        title={finished ? "Who did you work out with?" : "Who are you training with?"}
        sections={[
          {
            items: [
              ...options.map((p) => ({ value: p.userId, label: p.name, checked: p.userId === value?.userId })),
              { value: "", label: "No one", checked: !value },
            ],
          },
        ]}
        onSelect={(id) => onChange(options.find((p) => p.userId === id) ?? null)}
        className="relative inline-flex max-w-full items-center gap-1.5 rounded-lg bg-surface-2 px-2.5 py-1.5 text-sm font-medium text-fg active:bg-border"
      >
        <HandshakeIcon size={18} strokeWidth={2} />
        <span className="truncate">{value ? `With ${value.name}` : finished ? "Did you work out with a friend?" : "With…"}</span>
      </SheetSelect>
    </div>
  );
}
