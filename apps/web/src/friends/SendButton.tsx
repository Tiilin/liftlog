import type { ReactNode } from "react";

const LOOKS = {
  /** In a row or a card. */
  chip: { size: 18, shape: "five-line gap-1.5 rounded-full px-3.5 py-2 text-sm", before: "bg-accent/15 text-accent", after: "bg-surface-2 text-muted" },
  /** Icon over text. */
  stacked: { size: 24, shape: "flex-col rounded-2xl px-3 py-2 text-xs", before: "bg-accent text-white", after: "bg-surface-2 text-muted" },
  /** The main button of a sheet: the icon flies off and the button turns green. */
  wide: { size: 22, shape: "five-wide w-full justify-center gap-2 rounded-xl px-4 py-3.5 text-base", before: "bg-accent text-white", after: "bg-good text-bg" },
};

/**
 * A button for something sent to a friend. It gives a little at the tap; once `done`, the icon turns
 * into a check that draws itself and the text changes to "Sent" (index.css, "Send button").
 */
export function SendButton({ icon: Icon, text, done, label, onClick, look = "chip", disabled = false }: { icon: (p: { size?: number }) => ReactNode; text: string; done: boolean; label: string; onClick: () => void; look?: keyof typeof LOOKS; disabled?: boolean }) {
  const { size, shape, before, after } = LOOKS[look];
  return (
    <button onClick={onClick} disabled={done || disabled} aria-label={label} data-done={done || undefined} className={`five flex shrink-0 items-center font-semibold ${shape} ${done ? after : before} ${disabled && !done ? "opacity-50" : ""}`}>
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
