import { useMemo } from "react";
import type { Exercise } from "@liftlog/shared";
import { crossfitClass, dayIndex, readyCircuit, readySession } from "../data/class-plan";
import { dailyWod } from "../data/daily-wod";
import type { RoutineDraft } from "../data/routines";
import { classMinutes } from "../data/sessions";
import { useToday } from "../data/today";
import { wodAt, wodLevel } from "../data/wod-levels";
import { useKit, type Kit } from "./parts";
import { PowerliftingSession } from "./PowerliftingSession";
import { changeFirst } from "./SessionBuilder";
import { YogaSession } from "./YogaSession";
import { SessionStart } from "./SessionStart";

/** A made one to start right away: today's whole functional fitness session, or another session or a circuit by its id. Nothing is saved as a routine. */
export function ReadySession({ what, userId, onClose, onStarted }: { what: string; userId: string; onClose: () => void; onStarted: () => void }) {
  const kit = useKit(userId);
  if (kit && what === "powerlifting") return <PowerliftingSession kit={kit} userId={userId} onClose={onClose} onStarted={onStarted} />;
  if (kit && what === "yoga") return <YogaSession kit={kit} userId={userId} onClose={onClose} onStarted={onStarted} />;
  return kit ? <Ready what={what} kit={kit} userId={userId} onClose={onClose} onStarted={onStarted} /> : null;
}

function Ready({ what, kit, userId, onClose, onStarted }: { what: string; kit: Kit; userId: string; onClose: () => void; onStarted: () => void }) {
  const today = useToday();
  const level = wodLevel.use();
  const minutes = classMinutes.use();
  const crossfit = what === "crossfit";
  // Made once, so that a part left out stays out.
  const draft = useMemo((): RoutineDraft => {
    const bySlug: ReadonlyMap<string, Exercise> = kit.bySlug;
    return crossfit ? crossfitClass({ minutes, wod: wodAt(dailyWod(today), level), index: dayIndex(today), level, place: kit.place, bySlug, bests: kit.bests }) : (readySession(what, bySlug) ?? readyCircuit(what, bySlug));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the kit is a new object every time, what is in it isn't
  }, [what, crossfit, minutes, level, today]);
  return <SessionStart draft={draft} kit={kit} userId={userId} timed={crossfit} onClose={onClose} onStarted={onStarted} editLabel="Change" onEdit={() => { onClose(); changeFirst(draft); }} />;
}
