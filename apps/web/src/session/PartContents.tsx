import type { SessionPart } from "@liftlog/shared";
import type { RoutineDraft } from "../data/routines";
import { itemAmount, moveLine } from "../data/sessions";
import { expandTarget } from "@liftlog/shared";
import { MoveText } from "../wod/parts";
import { useDailyWod, type Kit } from "./parts";

/** Everything in a part, to look at. */
export function PartContents({ part, exercises, kit }: { part: SessionPart; exercises: RoutineDraft["exercises"]; kit: Kit }) {
  const daily = useDailyWod();
  const wod = part.wod ?? daily;
  const rows: [string, string][] = part.kind === "strength"
    ? exercises.filter((e) => e.partId === part.id).map((e) => { const n = expandTarget(e.heavy).length; return [kit.byId.get(e.exerciseId)?.name ?? "", `${n} ${n === 1 ? "set" : "sets"}`]; })
    : part.circuit ? part.circuit.moves.map((m, i) => [m.name, moveLine(part.circuit!, i)])
    : (part.items ?? []).map((i) => [i.name, itemAmount(i)]);
  return (
    <ul className="divide-y divide-border rounded-2xl bg-surface-2 px-4">
      {part.kind === "wod"
        ? wod.moves.map((m, i) => <li key={i} className="flex py-2.5"><MoveText wod={wod} move={m} /></li>)
        : rows.map(([name, amount], i) => <li key={i} className="flex justify-between gap-3 py-2.5"><span>{name}</span><span className="shrink-0 tabular-nums text-muted">{amount}</span></li>)}
    </ul>
  );
}
