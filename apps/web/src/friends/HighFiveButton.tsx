import { useState } from "react";
import { HandIcon } from "../icons";

/**
 * Sends a high-five. The button answers at the tap, before the request is done: it gives a little,
 * the hand turns into a check that draws itself and the text changes to "Sent" (index.css, "High-five").
 * If the request fails, it goes back to "High-five".
 */
export function HighFiveButton({ sent, onSend, label, stacked = false }: { sent: boolean; onSend: () => Promise<unknown>; label: string; stacked?: boolean }) {
  const [pending, setPending] = useState(false);
  const done = sent || pending;
  const size = stacked ? 24 : 18;

  async function send() {
    setPending(true);
    await onSend();
    setPending(false);
  }

  const shape = stacked ? "flex-col rounded-2xl px-3 py-2 text-xs" : "five-line gap-1.5 rounded-full px-3.5 py-2 text-sm";
  const look = done ? "bg-surface-2 text-muted" : stacked ? "bg-accent text-white" : "bg-accent/15 text-accent";
  return (
    <button
      onClick={() => void send()}
      disabled={done}
      aria-label={sent ? `${label} – sent` : label}
      data-done={done || undefined}
      className={`five flex shrink-0 items-center font-semibold ${shape} ${look}`}
    >
      <span className="five-swap">
        <span className="five-before"><HandIcon size={size} /></span>
        <svg className="five-check" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path pathLength={1} d="m5 12.5 4.5 4.5L19 7.5" />
        </svg>
      </span>
      {/* Both words keep their place, so the button doesn't change width. */}
      <span className="five-swap">
        <span className="five-before">High-five</span>
        <span className="five-after">Sent</span>
      </span>
    </button>
  );
}
