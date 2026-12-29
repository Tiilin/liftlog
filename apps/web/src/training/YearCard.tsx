import { nextPart, partOf, type Season, type YearPart } from "../data/season";
import { MONTH_NAMES, PART_TEXT } from "./text";

const PARTS: YearPart[] = ["season", "recovery", "base", "pre"];

/** The twelve months, coloured by the part of the training year they are in. */
export function YearStrip({ season, month, legend = false }: { season: Season; month: number | null; legend?: boolean }) {
  return (
    <>
      <ol aria-label="The training year" className="grid grid-cols-12 gap-1">
        {MONTH_NAMES.map((name, m) => (
          <li key={name} aria-label={`${name}: ${PART_TEXT[partOf(season, m)].label}`} aria-current={m === month ? "date" : undefined} className="flex flex-col items-center gap-1">
            <span className={`h-3 w-full rounded-full ${PART_TEXT[partOf(season, m)].bar}`} />
            <span aria-hidden="true" className={`flex h-6 w-6 items-center justify-center rounded-full text-xs ${m === month ? "bg-fg font-bold text-bg" : "text-muted"}`}>{name[0]}</span>
          </li>
        ))}
      </ol>
      {legend && (
        <ul className="mt-3 grid grid-cols-2 gap-x-3 gap-y-1.5 text-sm text-muted">
          {PARTS.map((p) => <li key={p} className="flex items-center gap-2"><span className={`h-3 w-3 shrink-0 rounded-full ${PART_TEXT[p].bar}`} />{PART_TEXT[p].label}</li>)}
        </ul>
      )}
    </>
  );
}

/** Where in the year the skier is, what it is about and what comes next. */
export function YearCard({ season, month, part }: { season: Season; month: number; part: YearPart }) {
  const next = nextPart(season, month);
  return (
    <section aria-label="Your year" className="rounded-2xl bg-surface p-4">
      <h2 className="text-lg font-bold">{PART_TEXT[part].label}</h2>
      <p className="mb-3 mt-0.5 text-sm text-muted">{PART_TEXT[part].about}</p>
      <YearStrip season={season} month={month} />
      <p className="mt-2 text-sm text-muted">{PART_TEXT[next.part].label} starts in {MONTH_NAMES[next.month]}.</p>
    </section>
  );
}
