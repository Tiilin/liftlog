import { formatKg } from "@liftlog/shared";
import { useLiveQuery } from "dexie-react-hooks";
import { useMemo, useState } from "react";
import { db } from "../data/db";
import { loadable, suggestHeavy } from "../data/heavy-plan";
import { heavyBasis } from "../data/heavy-set";
import { exerciseHistory } from "../data/history";
import { powerliftingEvidence } from "../data/plan-evidence";
import { HEAVY_FOR, HEAVY_REPS, heavyFor, LIFT_NAME, LIFT_SLUG, LIFTS, powerliftingSession, SPOTS, type HeavyReps, type Lift } from "../data/powerlifting";
import { useToday } from "../data/today";
import { liftPlanNow, repsOf } from "../data/block-plan";
import { useTrainingProfile } from "../data/training-profile";
import { ChevronDown } from "../icons";
import { choices, SheetSelect } from "../sheet";
import { PlanEvidence } from "../training/PlanEvidence";
import { Segments } from "../wod/parts";
import type { Kit } from "./parts";
import { changeFirst } from "./SessionBuilder";
import { SessionStart } from "./SessionStart";

/** The ready-made powerlifting session: which lift, how heavy, and where it gets hard. */
export function PowerliftingSession({ kit, userId, onClose, onStarted }: { kit: Kit; userId: string; onClose: () => void; onStarted: () => void }) {
  const profile = useTrainingProfile(userId);
  const today = useToday();
  // The one that has waited the longest comes first.
  const turn = useLiveQuery(async () => {
    const last = await Promise.all(LIFTS.map(async (lift) => ({ lift, at: (await exerciseHistory(db, userId, kit.bySlug.get(LIFT_SLUG[lift])?.id ?? "")).at(-1)?.workout.startedAt ?? "" })));
    return last.sort((a, b) => a.at.localeCompare(b.at))[0]!.lift;
  }, [userId]);
  const [ids] = useState(() => ({ warmup: crypto.randomUUID(), lift: crypto.randomUUID(), variation: crypto.randomUUID(), support: crypto.randomUUID() }));
  const [picked, setPicked] = useState<Lift | null>(null);
  const [pickedReps, setReps] = useState<HeavyReps | null>(null);
  const [spots, setSpots] = useState<Partial<Record<Lift, string>>>({});
  const lift = picked ?? turn ?? "squat";
  const level = profile?.levels.strength ?? "intermediate";
  const now = profile && liftPlanNow(profile, today)?.week;
  const reps = pickedReps ?? (now ? repsOf(now) : HEAVY_FOR[level]);
  const spot = SPOTS[lift].find((s) => s.id === spots[lift]) ?? SPOTS[lift][0]!;
  const draft = useMemo(() => powerliftingSession({ lift, reps, spot, level, place: kit.place, bySlug: kit.bySlug, bests: kit.bests, ids }), [lift, reps, spot, level, kit, ids]);
  if (profile === undefined || turn === undefined) return null;
  const extra = (
    <div className="mt-4 flex flex-col gap-3">
      <Segments label="Lift" options={LIFTS.map((l) => [l, l === "bench" ? "Bench" : LIFT_NAME[l]] as const)} value={lift} onPick={setPicked} />
      <div>
        <p aria-hidden="true" className="mb-1.5 text-sm text-muted">Reps in the heavy set</p>
        <Segments label="Reps in the heavy set" options={HEAVY_REPS.map((r) => [String(r), r === 1 ? "1 rep" : `${r} reps`] as const)} value={String(reps)} onPick={(r) => setReps(Number(r) as HeavyReps)} />
      </div>
      <SheetSelect
        label="Where it gets hard"
        title={`Where does your ${LIFT_NAME[lift].toLowerCase()} get hard?`}
        sections={[{ items: choices(SPOTS[lift].map((s) => s.id), spot.id, (id) => { const s = SPOTS[lift].find((x) => x.id === id)!; return s.id === "any" ? s.label : `${s.label}: ${kit.bySlug.get(s.slug)?.name ?? ""}`; }) }]}
        onSelect={(id) => setSpots({ ...spots, [lift]: id })}
        className="flex min-h-12 w-full items-center justify-between gap-3 rounded-xl bg-surface-2 px-4 text-left active:bg-border"
      >
        <span className="text-sm text-muted">Where it gets hard</span>
        <span className="flex items-center gap-1 font-semibold">{spot.label}<ChevronDown /></span>
      </SheetSelect>
      <Today kit={kit} userId={userId} lift={lift} reps={reps} level={level} />
      <PlanEvidence list={powerliftingEvidence()} title="What this session is based on" className="bg-surface-2 active:bg-border" />
    </div>
  );
  return <SessionStart draft={draft} kit={kit} userId={userId} onClose={onClose} onStarted={onStarted} editLabel="Change" onEdit={() => { onClose(); changeFirst(draft); }} extra={extra} />;
}

/** The numbers to expect, before the workout starts. */
function Today({ kit, userId, lift, reps, level }: { kit: Kit; userId: string; lift: Lift; reps: HeavyReps; level: Parameters<typeof heavyFor>[1] }) {
  const plan = heavyFor(reps, level);
  const id = kit.bySlug.get(LIFT_SLUG[lift])?.id ?? "";
  const found = useLiveQuery(async () => ({ key: `${lift}${reps}`, basis: await heavyBasis(db, userId, id, plan) }), [userId, id, reps, level]);
  const basis = found?.key === `${lift}${reps}` ? found.basis : undefined;
  const top = basis && suggestHeavy(plan, basis);
  return (
    <section aria-label="Today" className="min-h-[7.25rem] rounded-xl bg-accent/10 px-4 py-3 ring-1 ring-inset ring-accent/40">
      {basis && (
        <>
          <p className="text-lg font-bold tabular-nums">{top ? `${formatKg(top.kg)} kg × ${reps}` : `A heavy set of ${reps}`}</p>
          <p className="tabular-nums">then {plan.back.sets} × {plan.back.reps} {top ? `at about ${formatKg(loadable(top.kg * plan.back.share, basis.weights))} kg` : `at ${Math.round(plan.back.share * 100)} % of it`}</p>
          <p className="mt-1 text-sm text-muted">{top ? top.why : `Work up until you have about ${plan.left} ${plan.left === 1 ? "rep" : "reps"} left.`} The lighter sets follow what you lift today.</p>
        </>
      )}
    </section>
  );
}
