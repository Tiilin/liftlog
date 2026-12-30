import { expandTarget, itemAmount, moveLine, type Exercise, type SessionPart } from "@liftlog/shared";
import type { RoutineDraft } from "../data/routines";
import { heavyWords, isHeavyPlan } from "../data/heavy-plan";
import { expand, type KnownRoutine } from "../data/routine-kind";
import { outlineOf } from "../data/yoga-plan";
import { MoveText } from "../wod/parts";
import { PartIcon, useDailyWod, type Kit } from "./parts";

/** Everything in a part, to look at. */
export function PartContents({ part, exercises, kit }: { part: SessionPart; exercises: RoutineDraft["exercises"]; kit: Pick<Kit, "byId"> }) {
  const daily = useDailyWod();
  const wod = part.wod ?? daily;
  const rows: [string, string][] = part.kind === "strength"
    ? exercises.filter((e) => e.partId === part.id).map((e) => { const list = expandTarget(e.heavy), n = list.length; if (isHeavyPlan(list)) return [kit.byId.get(e.exerciseId)?.name ?? "", heavyWords(list).slice(0, 2).map((w) => `${w.value} ${w.unit}`).join(", ")]; return [kit.byId.get(e.exerciseId)?.name ?? "", `${n} ${n === 1 ? "set" : "sets"}`]; })
    : part.yoga ? outlineOf(part.yoga).flatMap((b): [string, string][] => (b.block === "Sun salutations" ? [["Sun salutations", `${Math.round(b.seconds / 60)} min`]] : b.poses.map((p): [string, string] => [p.name, `${p.seconds} s`])))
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

/** A friend's session or routine, read-only: every part with what is in it. */
export function PartsToRead({ draft, routines, byId }: { draft: Pick<RoutineDraft, "parts" | "exercises">; routines: ReadonlyMap<string, KnownRoutine>; byId: ReadonlyMap<string, Exercise> }) {
  const { parts, exercises } = expand(draft, routines);
  return (
    <ol aria-label="Parts" className="flex flex-col gap-5">
      {parts?.map((p) => (
        <li key={p.id}>
          <h3 className="mb-2 flex items-center gap-3 px-1 font-semibold"><PartIcon kind={p.kind} />{p.name}</h3>
          <PartContents part={p} exercises={exercises} kit={{ byId }} />
        </li>
      ))}
    </ol>
  );
}
