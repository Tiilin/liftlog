import { dayStreak, formatWodResult, wodFormatLine, type Wod, type WodFormat } from "@liftlog/shared";
import { useLiveQuery } from "dexie-react-hooks";
import { useState } from "react";
import { dailyWod } from "../data/daily-wod";
import { BadgeArt } from "../badge-art";
import { db } from "../data/db";
import { useToday } from "../data/today";
import { bestAttempt, FORMAT_HELP, KNOWN_WODS, movesLine, useOwnWods, wodAttempts, type WodAttempt } from "../data/wods";
import { LEVEL_LABEL, levelsOf, versionLine, wodAt, wodLevel } from "../data/wod-levels";
import { CheckIcon, ChevronRight, FlameIcon, TrophyIcon } from "../icons";
import { PageHeader } from "../profile/PageHeader";
import { navigate } from "../router";
import { Button } from "../ui";
import { DayBoard } from "./DayBoard";
import { MoveText } from "./parts";
import { WodEditor } from "./WodEditor";
import { WodPage } from "./WodPage";

const CHIPS: readonly (readonly [WodFormat | null, string])[] = [[null, "All"], ["time", "For time"], ["amrap", "AMRAP"], ["emom", "EMOM"]];

export function WodsPage({ userId, path }: { userId: string; path: string }) {
  const id = path.split("/")[2];
  if (id === "new" || path.endsWith("/edit")) return <WodEditor key={path} userId={userId} id={id === "new" ? null : id!} />;
  if (id) return <WodPage key={id} userId={userId} id={id} />;
  return <WodList userId={userId} />;
}

/** The user's own WODs and the well-known ones, each with the best result so far. */
function WodList({ userId }: { userId: string }) {
  const own = useOwnWods(userId);
  const attempts = useLiveQuery(() => wodAttempts(db, userId), [userId]);
  const [format, setFormat] = useState<WodFormat | null>(null);
  if (!attempts || !own) return null;
  const shown = (list: readonly Wod[]) => list.filter((w) => !format || w.format === format);
  return (
    <main className="mx-auto flex max-w-md flex-col gap-4 px-4 pb-28 pt-4">
      <PageHeader title="WOD" parent="/" />
      <Today userId={userId} attempts={attempts} />
      <div role="group" aria-label="Format" className="-mx-4 flex gap-2 overflow-x-auto px-4 [scrollbar-width:none]">
        {CHIPS.map(([f, label]) => (
          <button key={label} type="button" aria-pressed={f === format} onClick={() => setFormat(f)} className={`shrink-0 rounded-full px-3.5 py-1.5 text-sm font-medium ${f === format ? "bg-accent text-white" : "bg-surface-2 text-fg"}`}>
            {label}
          </button>
        ))}
      </div>
      {format && <p className="-mt-1 px-1 text-sm text-muted">{FORMAT_HELP[format]}.</p>}
      <button onClick={() => navigate("/wods/new")} className="rounded-2xl border border-dashed border-border px-4 py-3.5 text-left active:bg-surface">
        <span className="block font-semibold text-accent">Make your own</span>
        <span className="block text-sm text-muted">Today's WOD from your gym, or your own idea</span>
      </button>
      <Group title="Yours" wods={shown(own)} attempts={attempts} />
      <Group title="Well-known" wods={shown(KNOWN_WODS)} attempts={attempts} />
    </main>
  );
}

/** The day's suggestion. "Another one" is kept for the tab only; the day's own is back tomorrow. */
let other = { day: "", count: 0 };

function Today({ userId, attempts }: { userId: string; attempts: WodAttempt[] }) {
  const day = useToday();
  const [, redraw] = useState(0);
  const count = other.day === day ? other.count : 0;
  const written = dailyWod(day, count);
  const level = wodLevel.use();
  const mine = attempts.filter((a) => a.wod.id === written.id);
  // The way it was done last, else at the level picked last.
  const wod = mine[0]?.wod ?? wodAt(written, level);
  const levels = levelsOf(written);
  const doneToday = count === 0 ? mine.find((a) => a.wod.day === day) : undefined;
  const streak = dayStreak(attempts.map((a) => a.wod.day), day);
  const show = (n: number) => { other = { day, count: n }; redraw((x) => x + 1); };
  const best = mine[0] && bestAttempt(mine[0].wod, mine);
  return (
    <>
    <section aria-label="Today's WOD" className="rounded-2xl bg-surface p-4">
      <div className="flex items-center justify-between gap-2">
        <h2 className="flex items-center gap-1.5 text-sm font-semibold text-accent"><FlameIcon size={18} />{count ? "Another idea" : "Today's WOD"}</h2>
        {count > 0 ? <button onClick={() => show(0)} className="-my-2 min-h-10 text-sm font-semibold text-accent">Back to today's</button> : <span className="text-sm text-muted">{new Date(`${day}T12:00`).toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "short" })}</span>}
      </div>
      <p className="mt-2 text-2xl font-bold">{wod.name}</p>
      <p className="font-medium text-muted">{[wodFormatLine(wod), levels.length > 1 && !mine[0] && LEVEL_LABEL[levels.includes(level) ? level : "rx"]].filter(Boolean).join(" · ")}</p>
      <ul className="mt-3 border-t border-border pt-2">
        {wod.moves.map((m, i) => <li key={i} className="flex py-1"><MoveText wod={wod} move={m} /></li>)}
      </ul>
      {(doneToday ?? best) && (
        <p className="mt-2 flex items-center gap-1.5 text-sm font-semibold tabular-nums">
          <span className={doneToday ? "text-good" : "text-amber-500"}>{doneToday ? <CheckIcon /> : <TrophyIcon size={14} />}</span>
          {doneToday ? "Done today: " : "To beat: "}{formatWodResult((doneToday ?? best)!.wod, (doneToday ?? best)!.result)}
        </p>
      )}
      <div className="mt-3 grid grid-cols-2 gap-3">
        <Button variant="secondary" onClick={() => show(count + 1)}>Another one</Button>
        <Button onClick={() => navigate(`/wods/${wod.id}`)}>{doneToday ? "See it" : "Let's go"}</Button>
      </div>
      {streak > 0 && count === 0 && (
        <p className="mt-3 flex items-center gap-2 border-t border-border pt-3 text-sm">
          <BadgeArt art="flame" className="h-7 w-7 shrink-0" />
          <span><span className="font-semibold">{streak} {streak === 1 ? "WOD" : "WODs"} in a row</span><span className="block text-muted">{doneToday ? "One rest day a week is fine" : `Today's makes it ${streak + 1}`}</span></span>
        </p>
      )}
    </section>
    {count === 0 && <DayBoard userId={userId} day={day} />}
    </>
  );
}

function Group({ title, wods, attempts }: { title: string; wods: Wod[]; attempts: WodAttempt[] }) {
  if (!wods.length) return null;
  return (
    <section aria-label={title} className="flex flex-col gap-2">
      <h2 className="text-lg font-semibold">{title}</h2>
      <ul className="flex flex-col divide-y divide-border overflow-hidden rounded-2xl bg-surface">
        {wods.map((w) => {
          const mine = attempts.filter((a) => a.wod.id === w.id);
          // The version done last is the one being worked on.
          const best = mine[0] && bestAttempt(mine[0].wod, mine);
          return (
            <li key={w.id}>
              <button onClick={() => navigate(`/wods/${w.id}`)} className="flex w-full items-center gap-3 px-4 py-3 text-left active:bg-surface-2">
                <span className="min-w-0 flex-1">
                  <span className="flex items-baseline gap-2">
                    <span className="font-semibold">{w.name}</span>
                    <span className="text-sm text-accent">{wodFormatLine(w)}</span>
                  </span>
                  <span className="block text-sm text-muted">{movesLine(w)}</span>
                  {best && (
                    <span className="mt-1 flex items-center gap-1.5 text-sm font-semibold tabular-nums">
                      <span className="text-amber-500"><TrophyIcon size={14} /></span>
                      {formatWodResult(best.wod, best.result)}
                      {KNOWN_WODS.includes(w) && versionLine(best.wod) && <span className="font-normal text-muted">{versionLine(best.wod)}</span>}
                    </span>
                  )}
                </span>
                <span className="shrink-0 text-muted"><ChevronRight /></span>
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
