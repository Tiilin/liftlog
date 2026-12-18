import { useLiveQuery } from "dexie-react-hooks";
import { db } from "../data/db";
import { dismissFinishSummary, getFinishSummary, summaryLine } from "../data/rewards";
import { Card } from "../ui";

/** "4 sets beat last time · 1 new PR" after finishing a workout, listing which, until dismissed. */
export function FinishSummary() {
  const summary = useLiveQuery(() => getFinishSummary(db), []);
  const line = summary && summaryLine(summary);
  if (!summary || !line) return null;

  return (
    <Card className="flex flex-col gap-2">
      <div className="flex items-start justify-between gap-3">
        <h2 role="status" aria-label="Workout rewards" className="font-semibold">{line}</h2>
        <button aria-label="Dismiss rewards summary" onClick={() => void dismissFinishSummary(db)} className="-mr-1 -mt-1 px-2 text-xl leading-none text-muted">
          ×
        </button>
      </div>
      <ul className="flex flex-col gap-1 text-sm">
        {summary.prs.map((r, i) => (
          <li key={`pr${i}`} className="flex gap-2">
            <span aria-hidden="true">🏆</span>
            <span><span className="font-semibold">{r.exercise}</span> <span className="text-muted">· PR {r.label}</span></span>
          </li>
        ))}
        {summary.beat.map((r, i) => (
          <li key={`b${i}`} className="flex gap-2">
            <span aria-hidden="true" className="text-good">↑</span>
            <span><span className="font-semibold">{r.exercise}</span> <span className="text-muted">· {r.label}</span></span>
          </li>
        ))}
      </ul>
    </Card>
  );
}
