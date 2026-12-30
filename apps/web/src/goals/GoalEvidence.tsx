import type { GoalSport } from "@liftlog/shared";
import { useState } from "react";
import { evidenceFor, GRADES, type Evidence } from "../data/goal-evidence";
import { ChevronRight } from "../icons";
import { Sheet } from "../sheet";

const LOOK: Record<Evidence["grade"], string> = { studied: "bg-good/15 text-good", partly: "bg-accent/15 text-accent", judgement: "bg-surface-2 text-muted" };

/** What the plan builds on, and what is only judgement. */
export function GoalEvidence({ sport }: { sport: GoalSport }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button onClick={() => setOpen(true)} className="flex w-full items-center gap-3 rounded-2xl bg-surface px-4 py-3.5 text-left active:bg-surface-2">
        <span className="min-w-0 flex-1">
          <span className="block font-semibold">What the plan is based on</span>
          <span className="block text-sm text-muted">Which parts are studied, and which are not</span>
        </span>
        <span className="shrink-0 text-muted"><ChevronRight /></span>
      </button>
      {open && (
        <Sheet label="What the plan is based on" title="What the plan is based on" onClose={() => setOpen(false)}>
          <ul className="flex flex-col divide-y divide-border">
            {evidenceFor(sport).map((e) => (
              <li key={e.rule} className="py-4 first:pt-0">
                <span className={`inline-block rounded-full px-2.5 py-0.5 text-xs font-semibold ${LOOK[e.grade]}`}>{GRADES[e.grade]}</span>
                <h3 className="mt-1.5 font-semibold">{e.rule}</h3>
                <p className="mt-0.5 text-sm text-muted">{e.why}</p>
                {e.links.length > 0 && <p className="mt-1.5 flex flex-wrap gap-x-4 text-sm">{e.links.map((l) => <a key={l.url} href={l.url} target="_blank" rel="noreferrer" className="py-1 font-medium text-accent underline">{l.label}</a>)}</p>}
              </li>
            ))}
          </ul>
          <p className="text-sm text-muted">A plan can't see how you feel. If something hurts, rest, and ask a doctor or physio if it stays.</p>
        </Sheet>
      )}
    </>
  );
}
