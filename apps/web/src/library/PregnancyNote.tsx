export const ACOG_URL = "https://www.acog.org/womens-health/faqs/exercise-during-pregnancy";

/** Shown with the Pregnancy chip (issue #15). The list is a browsing aid, not medical advice. */
export function PregnancyNote({ className = "" }: { className?: string }) {
  return (
    <p role="note" className={`rounded-xl bg-surface-2 px-3 py-2.5 text-sm text-muted ${className}`}>
      Talk to your midwife or doctor before starting or changing training during pregnancy. These exercises are a general
      starting point based on{" "}
      <a href={ACOG_URL} target="_blank" rel="noreferrer" className="font-medium text-accent underline">
        ACOG's guidance
      </a>
      , not personal advice.
    </p>
  );
}
