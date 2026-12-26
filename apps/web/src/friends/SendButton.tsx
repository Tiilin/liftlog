import type { ReactNode } from "react";

/**
 * A button for something sent to a friend. It gives a little at the tap; once `done`, the icon turns
 * into a check that draws itself and the text changes to "Sent" (index.css, "Send button").
 */
export function SendButton({ icon: Icon, text, done, label, onClick, stacked = false }: { icon: (p: { size?: number }) => ReactNode; text: string; done: boolean; label: string; onClick: () => void; stacked?: boolean }) {
  const size = stacked ? 24 : 18;
  const shape = stacked ? "flex-col rounded-2xl px-3 py-2 text-xs" : "five-line gap-1.5 rounded-full px-3.5 py-2 text-sm";
  const look = done ? "bg-surface-2 text-muted" : stacked ? "bg-accent text-white" : "bg-accent/15 text-accent";
  return (
    <button onClick={onClick} disabled={done} aria-label={label} data-done={done || undefined} className={`five flex shrink-0 items-center font-semibold ${shape} ${look}`}>
      <span className="five-swap">
        <span className="five-before"><Icon size={size} /></span>
        <svg className="five-check" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path pathLength={1} d="m5 12.5 4.5 4.5L19 7.5" />
        </svg>
      </span>
      {/* Both words keep their place, so the button doesn't change width. */}
      <span className="five-swap">
        <span className="five-before">{text}</span>
        <span className="five-after">Sent</span>
      </span>
    </button>
  );
}
