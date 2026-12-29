/**
 * The training year of a sport with a season (issue #216): the season itself, a month to recover,
 * base training, and the months just before the next season. Months are 0–11.
 */
export interface Season {
  from: number;
  to: number;
}
export type YearPart = "season" | "recovery" | "base" | "pre";

/** Snow in most of Scandinavia. */
export const SKI_SEASON: Season = { from: 11, to: 2 };
const MONTHS = 12;
const PRE_MONTHS = 3;
/** A season leaves room for the other parts of the year. */
export const LONGEST_SEASON = 8;

const after = (from: number, month: number) => (month - from + MONTHS) % MONTHS;
export const seasonMonths = (s: Season) => after(s.from, s.to) + 1;

export function partOf(s: Season, month: number): YearPart {
  const length = seasonMonths(s);
  const n = after(s.from, month);
  if (n < length) return "season";
  if (n === length) return "recovery";
  return n >= MONTHS - PRE_MONTHS ? "pre" : "base";
}

/** What comes after this part, and in which month. */
export function nextPart(s: Season, month: number): { part: YearPart; month: number } {
  const now = partOf(s, month);
  let m = month;
  do m = (m + 1) % MONTHS;
  while (partOf(s, m) === now);
  return { part: partOf(s, m), month: m };
}
