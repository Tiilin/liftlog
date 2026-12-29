import { WOODS, type Wood } from "@liftlog/shared";
import type { TreeRing } from "../data/tree-rings";
import { WOOD_TEXT } from "./woods";

/** The kinds of training in these rings, most common first. */
export const woodsIn = (rings: readonly TreeRing[]) => [...WOODS].reverse().map((wood) => ({ wood, n: rings.reduce((n, r) => n + (r.woods[wood] ?? 0), 0) })).filter((w) => w.n > 0).sort((a, b) => b.n - a.n);
export const countOf = (wood: Wood, n: number) => `${n} ${n === 1 ? WOOD_TEXT[wood].one : WOOD_TEXT[wood].many}`;

export const Swatch = ({ wood, big = false }: { wood: Wood; big?: boolean }) => (
  <svg viewBox="0 0 10 10" aria-hidden="true" className={`shrink-0 rounded-full ${big ? "h-7 w-7" : "h-3.5 w-3.5"}`}><rect width="10" height="10" className={`wood-${wood}`} /></svg>
);

/** What the woods of a tree are, and how many workouts of each. */
export const MadeOf = ({ rings, className = "" }: { rings: readonly TreeRing[]; className?: string }) => (
  <ul className={`flex flex-col divide-y divide-border px-4 ${className}`}>
    {woodsIn(rings).map(({ wood, n }) => (
      <li key={wood} className="flex items-center gap-3 py-2.5">
        <Swatch wood={wood} big />
        <span className="min-w-0 flex-1"><span className="font-semibold">{WOOD_TEXT[wood].name}</span><span className="block text-sm text-muted">{WOOD_TEXT[wood].look}</span></span>
        <span className="text-right text-sm tabular-nums">{countOf(wood, n)}</span>
      </li>
    ))}
  </ul>
);
