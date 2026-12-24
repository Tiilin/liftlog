import { formatNames, MAX_PARTNERS, type Partner, type TaggedPartner } from "@liftlog/shared";
import { useState } from "react";
import { CheckIcon, HandshakeIcon } from "../icons";
import { Sheet } from "../sheet";
import { Button } from "../ui";

const keyOf = (p: { userId: string | null; name: string }) => p.userId ?? `name:${p.name}`;

/**
 * "With…" chip: tags the friends you train with on your own workout (issues #82 and #132). A
 * `finished` workout asks in the past tense. The choice is saved when the sheet closes, so a
 * friend unticked by mistake can be ticked again without losing their numbers.
 */
export function PartnerChip({ partners, value, onChange, finished = false, className = "" }: { partners: Partner[]; value: TaggedPartner[]; onChange: (p: TaggedPartner[]) => void; finished?: boolean; className?: string }) {
  const [picked, setPicked] = useState<TaggedPartner[] | null>(null);
  const label = finished ? "Trained with" : "Training with";
  // Someone tagged earlier who isn't a friend (any more) stays in the list, so they can be taken out.
  const options: TaggedPartner[] = [...partners.map((p) => ({ ...p, log: false })), ...value.filter((v) => !partners.some((p) => p.userId === v.userId))];
  const has = (p: TaggedPartner) => !!picked?.some((x) => keyOf(x) === keyOf(p));
  const full = !!picked && picked.length >= MAX_PARTNERS;

  function toggle(p: TaggedPartner) {
    setPicked((now) => (now!.some((x) => keyOf(x) === keyOf(p)) ? now!.filter((x) => keyOf(x) !== keyOf(p)) : [...now!, value.find((v) => keyOf(v) === keyOf(p)) ?? p]));
  }
  function close() {
    setPicked(null);
    if (picked && picked.map(keyOf).join() !== value.map(keyOf).join()) onChange(picked);
  }

  return (
    <div className={className}>
      <button
        type="button"
        aria-label={label}
        aria-haspopup="dialog"
        aria-expanded={!!picked}
        onClick={() => setPicked(value)}
        className="relative inline-flex max-w-full items-center gap-1.5 rounded-lg bg-surface-2 px-2.5 py-1.5 text-left text-sm font-medium text-fg active:bg-border"
      >
        <HandshakeIcon size={18} strokeWidth={2} />
        <span className="truncate">{value.length ? `With ${formatNames(value.map((p) => p.name))}` : finished ? "Did you work out with a friend?" : "With…"}</span>
      </button>
      {picked && (
        <Sheet label={label} title={finished ? "Who did you work out with?" : "Who are you training with?"} onClose={close}>
          <div role="group" aria-label="Friends" className="flex flex-col divide-y divide-border overflow-hidden rounded-2xl bg-surface-2">
            {options.map((p) => (
              <button
                key={keyOf(p)}
                type="button"
                role="checkbox"
                aria-checked={has(p)}
                disabled={full && !has(p)}
                onClick={() => toggle(p)}
                className="flex min-h-12 items-center gap-3 px-4 py-3 text-left text-base active:bg-border disabled:opacity-40"
              >
                <span className="min-w-0 flex-1 truncate">{p.name}</span>
                <span className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full ${has(p) ? "bg-accent text-white" : "border-2 border-border"}`}>{has(p) && <CheckIcon />}</span>
              </button>
            ))}
          </div>
          {options.length > MAX_PARTNERS && <p className="mt-2 px-1 text-xs text-muted">You can pick up to {MAX_PARTNERS} friends.</p>}
          <Button onClick={close} className="mt-4">Done</Button>
        </Sheet>
      )}
    </div>
  );
}
