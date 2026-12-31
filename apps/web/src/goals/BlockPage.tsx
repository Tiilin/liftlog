import { BLOCK_WEEKS, MEET_LIFTS, type LiftBlock, type TrainingProfile } from "@liftlog/shared";
import { useState } from "react";
import { blockNow, blockWeeks, liftWeekOf } from "../data/block-plan";
import { db } from "../data/db";
import { addDays, mondayOf } from "../data/goal-plan";
import { blockEvidence } from "../data/plan-evidence";
import { requestSync } from "../data/sync";
import { useToday } from "../data/today";
import { saveTrainingProfile } from "../data/training-profile";
import { confirmDialog } from "../dialog";
import { PageHeader } from "../profile/PageHeader";
import { navigate } from "../router";
import { PlanEvidence } from "../training/PlanEvidence";
import { Button } from "../ui";
import { Segments } from "../wod/parts";
import { dayText } from "./GoalWay";
import { LiftPhases, LiftWay, useStrength, weekLine } from "./LiftWay";

/** /training/block: before there is one, how it would look and Start; then the weeks, done and to come. */
export function BlockPage({ userId, profile }: { userId: string; profile: TrainingProfile }) {
  const today = useToday();
  const monday = mondayOf(today);
  const [length, setLength] = useState<LiftBlock["weeks"]>(6);
  const strength = useStrength(userId);
  const on = profile.block;
  const block = on ?? { weeks: length, from: monday };
  const weeks = blockNow(profile, today) ?? blockWeeks(block, today);
  const week = liftWeekOf(weeks, today)!;
  const level = profile.levels.strength ?? "beginner";
  const save = async (next: LiftBlock | undefined) => {
    await saveTrainingProfile(db, userId, { ...profile, block: next });
    requestSync();
  };
  const pick = (n: string) => {
    const w = Number(n) as LiftBlock["weeks"];
    if (!on) return setLength(w);
    void confirmDialog({ title: `Blocks of ${w} weeks?`, message: "A new block starts this week. What you have done stays.", confirmLabel: "Start it" }).then((yes) => { if (yes) void save({ weeks: w, from: monday }); });
  };
  return (
    <main className={`mx-auto flex max-w-md flex-col gap-4 px-4 pt-4 ${on ? "pb-28" : "pb-44"}`}>
      <PageHeader title={on ? "Your block" : "Train in blocks"} />
      {on ? (
        <section aria-label="This week" className="rounded-2xl bg-surface p-4">
          <p className="text-3xl font-bold">Week {weeks.indexOf(week) + 1} of {weeks.length}</p>
          <p className="mt-1 text-muted">{weekLine(week, level)}.</p>
        </section>
      ) : <p className="-mt-2 text-muted">Start with sets of five and go heavier with fewer reps, week by week. Then a lighter week, and the next block starts from where you are.</p>}
      <section aria-label="Length" className="rounded-2xl bg-surface p-4">
        <h2 className="mb-3 font-semibold">Weeks in a block</h2>
        <Segments label="Weeks in a block" options={BLOCK_WEEKS.map((n) => [String(n), String(n)] as const)} value={String(block.weeks)} onPick={pick} />
      </section>
      <section aria-label="Week by week" className="rounded-2xl bg-surface p-4">
        <h2 className="mb-3 font-semibold">The heavy set, week by week</h2>
        <LiftWay key={block.weeks} weeks={weeks} lifts={MEET_LIFTS} today={today} strength={strength} level={level} />
      </section>
      <section aria-label="The parts" className="rounded-2xl bg-surface p-4"><LiftPhases weeks={weeks} today={today} /></section>
      {on && <p className="px-1 text-sm text-muted">The next block starts on {dayText(addDays(weeks[0]!.monday, 7 * weeks.length))}, a little heavier if this one went well.</p>}
      <PlanEvidence list={blockEvidence()} title="What the block is based on" />
      {on ? (
        <div>
          <Button variant="secondary" onClick={() => void confirmDialog({ title: "Start again from week 1?", message: "The new block starts this week.", confirmLabel: "Start again" }).then((yes) => { if (yes) void save({ ...on, from: monday }); })}>Start again from week 1</Button>
          <button onClick={() => void confirmDialog({ title: "Stop training in blocks?", message: "Every week looks the same again. What you have done stays.", confirmLabel: "Stop" }).then((yes) => { if (yes) void save(undefined).then(() => navigate("/training", { replace: true })); })} className="mt-2 w-full py-3 text-sm font-semibold text-danger">Stop training in blocks</button>
        </div>
      ) : (
        <div className="fixed inset-x-0 z-20 mx-auto max-w-md px-4" style={{ bottom: "calc(var(--tab-bar-bottom) + 5rem)" }}>
          <Button className="shadow-lg shadow-black/30" onClick={() => void save(block)}>Start this week</Button>
        </div>
      )}
    </main>
  );
}
