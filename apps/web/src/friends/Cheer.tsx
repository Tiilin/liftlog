import { CHEER_IDS, CHEERS, couldUseACheer, workoutsLeft, type CheerId, type Friend } from "@liftlog/shared";
import { useState } from "react";
import { Avatar } from "../Avatar";
import { MegaphoneIcon } from "../icons";
import { navigate } from "../router";
import { MenuSheet } from "../sheet";
import { currentWeekKey, toGo } from "./format";
import { SendButton } from "./SendButton";
import { friendsAction } from "./store";

/** Cheers a friend on, once a week: pick what to say and it's sent. Goes back to "Cheer on" if it didn't get through. */
export function CheerButton({ userId, friend: f, onSent }: { userId: string; friend: Friend; onSent?: () => void }) {
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const week = currentWeekKey();
  const sent = f.cheeredWeek === week;
  const label = `Cheer ${f.name} on`;

  async function send(cheer: CheerId) {
    setPending(true);
    onSent?.();
    await friendsAction(userId, `/${f.userId}/cheers`, "POST", { cheer, week });
    setPending(false);
  }

  return (
    <>
      <SendButton icon={MegaphoneIcon} text="Cheer on" done={sent || pending} label={sent ? `${label} – sent` : label} onClick={() => setOpen(true)} />
      {open && (
        <MenuSheet label={label} title={label} sections={[{ items: CHEER_IDS.map((id) => ({ value: id, label: CHEERS[id] })) }]} onSelect={(id) => void send(id)} onClose={() => setOpen(false)} />
      )}
    </>
  );
}

/** Friends who are close to their weekly goal with the week running out. Nothing when there is nobody to cheer on. */
export function CheerOn({ userId, friends }: { userId: string; friends: Friend[] }) {
  const now = new Date();
  const week = currentWeekKey(now);
  // Someone cheered on just now stays, so the button can say "Sent". Next time they're gone.
  const [justSent, setJustSent] = useState<string[]>([]);
  const shown = friends
    .filter((f) => f.summary && couldUseACheer(f.summary, week, now.getDay() || 7) && (f.cheeredWeek !== week || justSent.includes(f.userId)))
    .sort((a, b) => a.name.localeCompare(b.name));
  if (!shown.length) return null;
  return (
    <section aria-label="Cheer on" className="flex flex-col divide-y divide-border rounded-2xl bg-surface px-4">
      {shown.map((f) => (
        <div key={f.userId} className="flex items-center gap-3 py-3">
          <button onClick={() => navigate(`/friends/${f.userId}`)} className="flex min-w-0 flex-1 items-center gap-3 text-left">
            <Avatar name={f.name} userId={f.userId} hash={f.avatarHash} />
            <span className="min-w-0">
              <span className="block truncate font-semibold">{f.name}</span>
              <span className="block truncate text-sm text-muted">{toGo(workoutsLeft(f.summary!, week))}</span>
            </span>
          </button>
          <CheerButton userId={userId} friend={f} onSent={() => setJustSent((s) => [...s, f.userId])} />
        </div>
      ))}
    </section>
  );
}
