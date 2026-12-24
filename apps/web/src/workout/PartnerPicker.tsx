import { formatNames, isTaggedFriend, type Partner, type TaggedFriend, type TaggedPartner } from "@liftlog/shared";
import { useId } from "react";
import { useLogsFor, type PartnerChange } from "../data/partners";
import { SWITCH } from "../ui";
import { PartnerChip } from "./PartnerChip";

/** The "With…" chip plus a switch per friend to log their sets on this phone too (issues #111 and #132). */
export function PartnerPicker({ partners, value, onChange, className = "" }: { partners: Partner[]; value: TaggedPartner[]; onChange: (change: PartnerChange) => void; className?: string }) {
  const { logsFor, remember } = useLogsFor();
  const friends = value.filter(isTaggedFriend);
  const isNew = (p: TaggedPartner) => !value.some((v) => v.userId === p.userId);
  return (
    <div className={`flex flex-col gap-2 ${className}`}>
      <PartnerChip partners={partners} value={value} onChange={(picked) => onChange(picked.map((p) => (isTaggedFriend(p) && isNew(p) ? { ...p, log: logsFor(p.userId) } : p)))} />
      {friends.length > 0 && (
        <>
          <div role="region" aria-label="Friends' sets" className="divide-y divide-border rounded-xl bg-surface-2">
            {friends.map((f) => (
              <LogSwitch
                key={f.userId}
                friend={f}
                onChange={(log) => {
                  void remember(f.userId, log);
                  onChange((now) => now.map((p) => (p.userId === f.userId ? { ...p, log } : p)));
                }}
              />
            ))}
          </div>
          <p className="text-xs text-muted">
            When you finish, {formatNames(friends.map((f) => f.name))} {friends.length === 1 ? "is" : "are"} asked to add the workout too.
          </p>
        </>
      )}
    </div>
  );
}

function LogSwitch({ friend, onChange }: { friend: TaggedFriend; onChange: (log: boolean) => void }) {
  const id = useId();
  return (
    <div className="flex items-center justify-between gap-3 px-3 py-2.5">
      <label htmlFor={id} className="min-w-0 text-sm font-medium">Log {friend.name}'s sets too</label>
      <input id={id} type="checkbox" role="switch" checked={friend.log} onChange={(e) => onChange(e.target.checked)} className={`${SWITCH} !bg-border checked:!bg-emerald-500`} />
    </div>
  );
}
