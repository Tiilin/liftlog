import { CHEERS, CHEERS_GOAL_REACHED, CHEERS_ON_THE_WAY, type CheerId, type Friend } from "@liftlog/shared";
import { useState } from "react";
import { localDayKey } from "../data/profile-stats";
import { CheckIcon, SendIcon } from "../icons";
import { Sheet } from "../sheet";
import { SendButton } from "./SendButton";
import { friendsAction } from "./store";

/** Long enough to see the button turn into "Sent" before the sheet closes. */
const SENT_MS = 1_100;

/** What the user cheered this friend on with today, if they have. */
export const cheerToday = (f: Friend, now = new Date()): CheerId | null => (f.lastCheer?.day === localDayKey(now) ? f.lastCheer.cheer : null);

/**
 * Cheer a friend on, or congratulate one who has reached their weekly goal: pick what to say, then send it. Once a day. The sheet closes by itself once
 * the button has said "Sent"; opened again the same day it shows what was sent.
 */
export function CheerSheet({ userId, friend: f, goalReached, onClose }: { userId: string; friend: Friend; goalReached: boolean; onClose: () => void }) {
  const today = cheerToday(f);
  const [chosen, setChosen] = useState<CheerId | null>(today);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState(false);
  const done = sending || today !== null;
  // What was sent earlier today may be from before they reached it.
  const congratulate = today ? CHEERS_GOAL_REACHED.includes(today) : goalReached;
  const title = congratulate ? `Congratulate ${f.name}` : `Cheer ${f.name} on`;

  async function send() {
    if (!chosen) return;
    setSending(true);
    setError(false);
    const request = friendsAction(userId, `/${f.userId}/cheers`, "POST", { cheer: chosen, day: localDayKey(new Date()) });
    const [ok] = await Promise.all([request, new Promise((r) => setTimeout(r, SENT_MS))]);
    if (ok) return onClose();
    setSending(false);
    setError(true);
  }

  return (
    <Sheet label={title} title={title} onClose={onClose}>
      <div role="radiogroup" aria-label="What to say" className="flex flex-col divide-y divide-border overflow-hidden rounded-2xl bg-surface-2">
        {(congratulate ? CHEERS_GOAL_REACHED : CHEERS_ON_THE_WAY).map((id) => (
          <button key={id} type="button" role="radio" aria-checked={chosen === id} disabled={done} onClick={() => setChosen(id)} className={`flex min-h-12 items-center gap-3 px-4 py-3 text-left text-base transition-colors ${done && chosen !== id ? "text-muted" : "active:bg-border"}`}>
            <span className="min-w-0 flex-1">{CHEERS[id]}</span>
            {chosen === id && <span className={`shrink-0 ${done ? "text-good" : "text-accent"}`}><CheckIcon /></span>}
          </button>
        ))}
      </div>
      <div className="mt-4">
        <SendButton look="wide" icon={SendIcon} text="Send" done={done} disabled={!chosen} label={done ? "Sent" : "Send"} onClick={() => void send()} />
      </div>
      {error ? (
        <p role="alert" className="mt-3 text-center text-sm text-danger">Couldn't reach the server. Try again in a moment.</p>
      ) : (
        <p className="mt-3 text-center text-sm text-muted">{done ? "You can send a new one tomorrow" : "You can send one a day"}</p>
      )}
    </Sheet>
  );
}
