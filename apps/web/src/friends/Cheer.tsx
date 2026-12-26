import { CHEER_IDS, CHEERS, type CheerId, type Friend } from "@liftlog/shared";
import { useState } from "react";
import { localDayKey } from "../data/profile-stats";
import { CheckIcon, MegaphoneIcon, SendIcon } from "../icons";
import { Sheet } from "../sheet";
import { relativeDay } from "./format";
import { SendButton } from "./SendButton";
import { friendsAction } from "./store";

/** Long enough to see the button turn into "Sent" before the sheet closes. */
const SENT_MS = 1_100;

/**
 * Cheer a friend on, once a day while they have workouts left this week. What was sent stays on the
 * page, with when the next one can be sent.
 */
export function Cheer({ userId, friend: f, left }: { userId: string; friend: Friend; left: number }) {
  const [open, setOpen] = useState(false);
  const [sending, setSending] = useState(false);
  const [justSent, setJustSent] = useState(false);
  const last = f.lastCheer;
  // The page changes once the sheet is gone, so the message is seen arriving.
  const sentToday = last?.day === localDayKey(new Date()) && !open;

  async function send(cheer: CheerId): Promise<boolean> {
    setSending(true);
    const ok = await friendsAction(userId, `/${f.userId}/cheers`, "POST", { cheer, day: localDayKey(new Date()) });
    setSending(false);
    if (ok) setJustSent(true);
    return ok;
  }

  if (!sentToday && left === 0) return null;
  return (
    <div className="border-t border-border py-3">
      {sentToday ? (
        <Sent cheer={last.cheer} arriving={justSent} />
      ) : (
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-sm">
              {left} {left === 1 ? "workout" : "workouts"} to go this week
            </p>
            {last && (
              <p className="text-xs text-muted">
                You sent “{CHEERS[last.cheer]}” {relativeDay(last.day)}
              </p>
            )}
          </div>
          <button disabled={sending} onClick={() => setOpen(true)} aria-label={`Cheer ${f.name} on`} className="flex shrink-0 items-center gap-1.5 rounded-full bg-accent/15 px-3.5 py-2 text-sm font-semibold text-accent disabled:opacity-50">
            <MegaphoneIcon size={18} />
            Cheer on
          </button>
        </div>
      )}
      {open && <CheerSheet name={f.name} onSend={send} onClose={() => setOpen(false)} />}
    </div>
  );
}

/** What was sent today, in the row where the button was. */
function Sent({ cheer, arriving }: { cheer: CheerId; arriving: boolean }) {
  return (
    <div role="status" className="flex items-center justify-between gap-3">
      <div className="min-w-0">
        <p className={`truncate font-semibold ${arriving ? "cheer-in" : ""}`}>{CHEERS[cheer]}</p>
        <p className="text-xs text-muted">Next one tomorrow</p>
      </div>
      <span className="flex shrink-0 items-center gap-1.5 rounded-full bg-surface-2 px-3.5 py-2 text-sm font-semibold text-muted">
        <span className="text-good [&_svg]:h-4 [&_svg]:w-4"><CheckIcon /></span>
        Sent
      </span>
    </div>
  );
}

/** Pick what to say, then send it. The sheet closes by itself once the button has said "Sent". */
function CheerSheet({ name, onSend, onClose }: { name: string; onSend: (cheer: CheerId) => Promise<boolean>; onClose: () => void }) {
  const [chosen, setChosen] = useState<CheerId | null>(null);
  const [done, setDone] = useState(false);
  const [error, setError] = useState(false);

  async function send() {
    if (!chosen) return;
    setDone(true);
    setError(false);
    const [ok] = await Promise.all([onSend(chosen), new Promise((r) => setTimeout(r, SENT_MS))]);
    if (ok) return onClose();
    setDone(false);
    setError(true);
  }

  return (
    <Sheet label={`Cheer ${name} on`} title={`Cheer ${name} on`} onClose={onClose}>
      <div role="radiogroup" aria-label="What to say" className="flex flex-col divide-y divide-border overflow-hidden rounded-2xl bg-surface-2">
        {CHEER_IDS.map((id) => (
          <button key={id} type="button" role="radio" aria-checked={chosen === id} disabled={done} onClick={() => setChosen(id)} className="flex min-h-12 items-center gap-3 px-4 py-3 text-left text-base active:bg-border">
            <span className="min-w-0 flex-1">{CHEERS[id]}</span>
            {chosen === id && <span className="shrink-0 text-accent"><CheckIcon /></span>}
          </button>
        ))}
      </div>
      {error && <p role="alert" className="mt-3 text-sm text-danger">Couldn't reach the server. Try again in a moment.</p>}
      <div className="mt-4">
        <SendButton look="wide" icon={SendIcon} text="Send" done={done} disabled={!chosen} label={done ? "Sent" : "Send"} onClick={() => void send()} />
      </div>
    </Sheet>
  );
}
