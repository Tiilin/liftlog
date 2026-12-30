import { PART_KINDS, type PartKind, type SessionPart } from "@liftlog/shared";
import { isSession } from "../data/routine-kind";
import { areasOf, cooldownItems, newPart, warmupItems } from "../data/class-plan";
import type { RoutineDraft } from "../data/routines";
import { yogaPlan } from "../data/yoga-plan";
import { Sheet } from "../sheet";
import { KIND_TEXT, PartIcon, routineLine, useDailyWod, type Kit } from "./parts";

/** What the session already has. */
export type Around = Pick<RoutineDraft, "parts"> & { exercises: readonly { exerciseId: string }[] };

/** A new part of a kind. A warm-up and a cool-down are suggested from what is around them. */
export function startPart(kind: PartKind, around: Around, kit: Kit, daily: { moves: readonly { slug?: string | null }[] }): SessionPart {
  const areas = () => areasOf([
    ...(around.parts ?? []).flatMap((p) => (p.kind === "wod" ? (p.wod ?? daily).moves.map((m) => kit.bySlug.get(m.slug ?? "")) : (p.circuit?.moves.map((m) => kit.byId.get(m.exerciseId)) ?? []))),
    ...around.exercises.map((e) => kit.byId.get(e.exerciseId)),
  ]);
  return newPart(kind, kind === "wod" ? "WOD of the day" : KIND_TEXT[kind].label,
    kind === "circuit" ? { circuit: { rounds: 3, clock: { work: 40, rest: 20 }, between: 60, moves: [] } }
    : kind === "yoga" ? { yoga: yogaPlan({ style: "hatha", focus: "whole", minutes: 10, level: "beginner", mix: 0, bySlug: kit.bySlug }) }
    : kind === "warmup" ? { minutes: 8, items: warmupItems(areas()) }
    : kind === "cooldown" ? { minutes: 5, items: cooldownItems(areas()) }
    : kind === "skill" ? { minutes: 8, items: [] }
    : {});
}

/** One of your routines, or something new that is only in this session. */
export function AddPartSheet({ around, kit, onAdd, onClose }: { around: Around; kit: Kit; onAdd: (part: SessionPart) => void; onClose: () => void }) {
  const daily = useDailyWod();
  // A session has one WOD, so its result has one place to be.
  const hasWod = !!around.parts?.some((p) => p.kind === "wod");
  const mine = [...kit.routines.values()].filter((r) => !r.friend && !isSession(r.draft) && !(hasWod && r.kind === "wod"));
  const row = "flex w-full items-center gap-3 px-3 py-3 text-left active:bg-border";
  return (
    <Sheet label="Add a part" title="Add a part" onClose={onClose}>
      <div className="flex flex-col gap-4 pb-1">
        {mine.length > 0 && (
          <section aria-label="Your routines">
            <h3 className="mb-1.5 px-1 text-sm font-semibold text-muted">Your routines</h3>
            <ul className="flex flex-col divide-y divide-border overflow-hidden rounded-2xl bg-surface-2">
              {mine.map((r) => (
                <li key={r.draft.id}>
                  <button onClick={() => onAdd(newPart(r.kind, r.draft.name, { routineId: r.draft.id }))} className={row}>
                    <PartIcon kind={r.kind} />
                    <span className="min-w-0"><span className="block font-semibold">{r.draft.name}</span><span className="block truncate text-sm text-muted">{routineLine(r.draft, kit, daily)}</span></span>
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )}
        <section aria-label="New">
          <h3 className="mb-1.5 px-1 text-sm font-semibold text-muted">New, only for this session</h3>
          <ul className="flex flex-col divide-y divide-border overflow-hidden rounded-2xl bg-surface-2">
            {PART_KINDS.filter((k) => k !== "wod" || !hasWod).map((k) => (
              <li key={k}>
                <button onClick={() => onAdd(startPart(k, around, kit, daily))} className={row}>
                  <PartIcon kind={k} />
                  <span><span className="block font-semibold">{KIND_TEXT[k].label}</span><span className="block text-sm text-muted">{KIND_TEXT[k].about}</span></span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </Sheet>
  );
}
