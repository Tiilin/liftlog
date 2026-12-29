import { wodFormatLine, type PartKind } from "@liftlog/shared";
import { useState, type ReactNode } from "react";
import { READY_CIRCUITS, READY_SESSIONS } from "../data/class-plan";
import { ChevronLeft, ChevronRight, LayersIcon, SparklesIcon } from "../icons";
import { navigate } from "../router";
import { ReadySession } from "../session/ReadySession";
import { PartIcon, useDailyWod } from "../session/parts";
import { TrainingLink } from "../training/WeekCards";
import { RoutineGroup } from "./RoutineGroup";
import { StartRoutineSheet } from "./StartRoutineSheet";
import { useRoutineList, type ListedRoutine } from "./useRoutineList";

const TEXT = {
  routine: { title: "Routines", yours: "Your routines", make: "/sessions/new", empty: "A routine is one kind of training to do again, such as your upper day or a circuit. Make your own, or try one below." },
  session: { title: "Sessions", yours: "Your sessions", make: "/sessions/new/mix", empty: "A session is several routines in a row, such as a warm-up, your upper day and a circuit. Make your own, or try one below." },
};

/** The routines, or the sessions made of them: yours, the ones friends share with you and ready-made ones. */
export function RoutinesPage({ userId, of }: { userId: string; of: "routine" | "session" }) {
  const list = useRoutineList(userId);
  const daily = useDailyWod();
  const [picked, setPicked] = useState<ListedRoutine | null>(null);
  const [ready, setReady] = useState<string | null>(null);
  const text = TEXT[of];
  const only = (all: ListedRoutine[]) => all.filter((r) => (r.kind === "session") === (of === "session"));
  const own = list && only(list.own);
  const started = () => navigate("/", { replace: true });
  return (
    <main className="mx-auto flex max-w-md flex-col gap-4 px-4 pb-28 pt-4">
      <header className="flex items-center gap-1">
        <button onClick={() => (history.length > 1 ? history.back() : navigate("/"))} className="-ml-2 flex items-center text-accent" aria-label="Back">
          <ChevronLeft />
        </button>
        <h1 className="flex-1 text-2xl font-bold">{text.title}</h1>
        <button onClick={() => navigate(text.make)} className="min-h-11 text-sm font-semibold text-accent">+ New {of}</button>
      </header>
      {/* What is below waits for the list, so nothing moves under a finger. */}
      {list && own && (
        <>
          {own.length === 0 && <p className="px-1 text-sm text-muted">{text.empty}</p>}
          <RoutineGroup title={text.yours} routines={own} icons={own.some((r) => r.kind !== "strength")} onPick={setPicked} />
          <RoutineGroup title="From friends" routines={only(list.shared)} onPick={setPicked} />
          <section aria-label="Ready-made">
            <h2 className="mb-1.5 px-1 text-sm font-semibold text-muted">Ready-made</h2>
            <div className="flex flex-col divide-y divide-border overflow-hidden rounded-2xl bg-surface">
              {of === "session"
                ? READY_SESSIONS.map((s) => <ReadyRow key={s.id} title={s.name} about={s.about} onClick={() => setReady(s.id)} />)
                : (
                  <>
                    <ReadyRow kind="wod" title="Today's WOD" about={`${daily.name}, ${wodFormatLine(daily)}`} onClick={() => navigate("/wods")} />
                    {READY_CIRCUITS.map((c) => <ReadyRow key={c.id} kind="circuit" title={c.name} about={c.about} onClick={() => setReady(c.id)} />)}
                    <ReadyRow icon={<SparklesIcon />} title="Find a program" about="Three questions, and a week of routines" onClick={() => navigate("/programs")} />
                  </>
                )}
            </div>
          </section>
          <TrainingLink userId={userId} about="Your week, with a session for every day" />
        </>
      )}
      {ready && <ReadySession what={ready} userId={userId} onClose={() => setReady(null)} onStarted={started} />}
      {picked && (
        <StartRoutineSheet
          full={picked.full}
          suggested={picked.suggested}
          sharedBy={picked.sharedBy}
          userId={userId}
          onClose={() => setPicked(null)}
          onStarted={started}
          onEdit={() => navigate(`/routines/${picked.full.routine.id}`)}
        />
      )}
    </main>
  );
}

const ReadyRow = ({ kind, icon = <LayersIcon size={22} />, title, about, onClick }: { kind?: PartKind; icon?: ReactNode; title: string; about: string; onClick: () => void }) => (
  <button onClick={onClick} className="flex items-center gap-3 px-4 py-3 text-left active:bg-surface-2">
    {kind ? <PartIcon kind={kind} /> : <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-accent/15 text-accent">{icon}</span>}
    <span className="min-w-0 flex-1">
      <span className="block font-semibold">{title}</span>
      <span className="block truncate text-sm text-muted">{about}</span>
    </span>
    <span className="shrink-0 text-muted"><ChevronRight /></span>
  </button>
);
