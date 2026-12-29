import { useState } from "react";
import { seasonOf, useTrainingProfile } from "../data/training-profile";
import { partOf } from "../data/season";
import { sessionLine } from "../data/training-week";
import { CheckIcon, ChevronRight, SparklesIcon } from "../icons";
import { navigate } from "../router";
import { ActivityIcon } from "../workout/ActivityIcon";
import { SessionSheet } from "./SessionSheet";
import { PART_TEXT, profileTitle, SPORT_TEXT } from "./text";
import { sessionTitle, useMyWeek, type PlannedSession } from "./useWeek";

/** A small tile with the sport's icon, or a tick once the session is done. */
export function SessionIcon({ session }: { session: PlannedSession }) {
  return <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${session.done ? "bg-good/15 text-good" : "bg-accent/15 text-accent"}`}>{session.done ? <CheckIcon /> : session.plan.kind === "activity" ? <ActivityIcon activity={session.plan.activity} /> : SPORT_TEXT[session.as ?? session.sport].icon}</span>;
}

/** On the Workout page: the next session of the week, for those with a plan. */
export function NextSession({ userId }: { userId: string }) {
  const week = useMyWeek(userId);
  const [open, setOpen] = useState<string | null>(null);
  if (!week) return null;
  const { next, sessions, part, month } = week;
  // Never a new kind of week without a word about it.
  const isNew = part !== null && partOf(seasonOf(week.profile), (month + 11) % 12) !== part;
  const done = sessions.filter((s) => s.done).length;
  const shown = sessions.find((s) => s.key === open);
  return (
    <section aria-label="Up next" className="rounded-2xl bg-surface p-4">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-sm font-semibold text-accent">{next ? "Up next" : "This week is done"}</h2>
        <button onClick={() => navigate("/training")} className="-my-2 flex min-h-10 items-center text-sm font-semibold text-accent">Your plan<ChevronRight /></button>
      </div>
      {part && (
        <button onClick={() => navigate("/training")} className="mt-1 block text-left text-sm text-muted">
          <span className="font-semibold text-fg">{PART_TEXT[part].label}</span>{isNew ? ` started this month. ${PART_TEXT[part].about}` : ""}
        </button>
      )}
      {next ? (
        <>
          <button onClick={() => setOpen(next.key)} className="mt-3 flex w-full items-center gap-3 text-left">
            <SessionIcon session={next} />
            <span className="min-w-0 flex-1">
              <span className="block text-xl font-bold leading-tight">{sessionTitle(next)}</span>
              <span className="mt-0.5 line-clamp-2 text-sm text-muted">{next.own ? next.own.preview : sessionLine(next)}</span>
            </span>
          </button>
          <div className="mt-4 flex items-center gap-3">
            <Dots done={done} of={sessions.length} />
            <button onClick={() => setOpen(next.key)} className="rounded-xl bg-accent px-6 py-2.5 font-semibold text-white active:bg-accent-strong">See and start</button>
          </div>
        </>
      ) : (
        <p className="mt-2 text-lg font-bold">All {sessions.length} sessions done. Nice work.</p>
      )}
      {shown && <SessionSheet session={shown} week={week} userId={userId} onClose={() => setOpen(null)} />}
    </section>
  );
}
function Dots({ done, of }: { done: number; of: number }) {
  return (
    <span className="flex flex-1 items-center gap-2 text-sm text-muted">
      <span className="flex gap-1" aria-hidden="true">{Array.from({ length: of }, (_, i) => <span key={i} className={`h-2.5 w-2.5 rounded-full ${i < done ? "bg-good" : "bg-surface-2 ring-1 ring-border"}`} />)}</span>
      {done} of {of}
    </span>
  );
}

const ROW = "flex items-center gap-3 rounded-2xl px-4 py-4 text-left";

/** The one way in to a plan, until there is one. */
export function PlanOffer({ userId }: { userId: string }) {
  if (useTrainingProfile(userId) !== null) return null;
  return (
    <button onClick={() => navigate("/training/setup/sports")} className={`${ROW} bg-accent/15 active:bg-accent/25`}>
      <span className="flex shrink-0 text-accent"><SparklesIcon /></span>
      <span className="min-w-0 flex-1">
        <span className="block font-semibold">Get a training plan</span>
        <span className="block text-sm text-muted">A week that fits what you train</span>
      </span>
      <span className="shrink-0 text-muted"><ChevronRight /></span>
    </button>
  );
}

/** On the Profile: who the training is for, and the way to the plan. */
export function TrainingLink({ userId }: { userId: string }) {
  const profile = useTrainingProfile(userId);
  if (!profile) return null;
  return (
    <button onClick={() => navigate("/training")} aria-label="Your plan" className={`${ROW} bg-surface active:bg-surface-2`}>
      <span className="flex shrink-0 text-accent">{SPORT_TEXT[profile.sports[0]!].icon}</span>
      <span className="min-w-0 flex-1">
        <span className="block font-semibold">{profileTitle(profile)}</span>
        <span className="block text-sm text-muted">{profile.days} days a week</span>
      </span>
      <span className="shrink-0 text-muted"><ChevronRight /></span>
    </button>
  );
}
