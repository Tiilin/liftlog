import { formatNames, type HighFiver } from "@liftlog/shared";
import { useState } from "react";
import { Avatar } from "../Avatar";
import { HandIcon } from "../icons";
import { Sheet } from "../sheet";

const FACES = 3;
/** "Robin", "Robin and Noa", "Robin and 3 others" */
const short = (names: string[]) => (names.length < 3 ? formatNames(names) : `${names[0]} and ${names.length - 1} others`);

/** Who gave a workout a high-five: faces and names, everyone in a sheet on tap. `byYou` adds the user, who isn't in the list. `icon` says what it is where there is no High-five button beside it. */
export function HighFives({ from, byYou = false, icon = false }: { from: readonly HighFiver[]; byYou?: boolean; icon?: boolean }) {
  const [open, setOpen] = useState(false);
  if (!from.length) return null;
  const names = [...(byYou ? ["You"] : []), ...from.map((p) => p.name)];
  return (
    <>
      <button onClick={() => setOpen(true)} aria-haspopup="dialog" aria-expanded={open} aria-label={`High-fives from ${formatNames(names)}`} className="flex min-h-9 min-w-0 items-center gap-2 text-left text-sm text-muted">
        {icon && <span className="text-accent"><HandIcon size={18} /></span>}
        <span className="flex shrink-0 -space-x-2">
          {from.slice(0, FACES).map((p) => (
            <span key={p.userId} className="rounded-full ring-2 ring-surface"><Avatar name={p.name} userId={p.userId} hash={p.avatarHash} size="sm" /></span>
          ))}
        </span>
        <span className="truncate">{short(names)}</span>
      </button>
      {open && (
        <Sheet label="High-fives" title="High-fives" onClose={() => setOpen(false)}>
          <ul className="flex flex-col divide-y divide-border overflow-hidden rounded-2xl bg-surface-2">
            {byYou && <li className="flex items-center gap-3 px-4 py-3"><span aria-hidden="true" className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-accent/15 text-accent"><HandIcon /></span><span className="font-semibold">You</span></li>}
            {from.map((p) => (
              <li key={p.userId} className="flex items-center gap-3 px-4 py-3"><Avatar name={p.name} userId={p.userId} hash={p.avatarHash} /><span className="min-w-0 truncate font-semibold">{p.name}</span></li>
            ))}
          </ul>
        </Sheet>
      )}
    </>
  );
}
