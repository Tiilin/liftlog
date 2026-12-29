import { useMemo } from "react";
import type { Exercise } from "@liftlog/shared";
import { crossfitClass, dayIndex, readyCircuit } from "../data/class-plan";
import { dailyWod } from "../data/daily-wod";
import type { RoutineDraft } from "../data/routines";
import { classMinutes } from "../data/sessions";
import { useToday } from "../data/today";
import { wodAt, wodLevel } from "../data/wod-levels";
import { useKit, type Kit } from "./parts";
import { changeFirst } from "./SessionBuilder";
import { SessionStart } from "./SessionStart";

/** A made one to start right away: today's whole CrossFit session, or a circuit by its id. Nothing is saved as a routine. */
export function ReadySession({ what, userId, onClose }: { what: string; userId: string; onClose: () => void }) {
  const kit = useKit(userId);
  return kit ? <Ready what={what} kit={kit} userId={userId} onClose={onClose} /> : null;
}

function Ready({ what, kit, userId, onClose }: { what: string; kit: Kit; userId: string; onClose: () => void }) {
  const today = useToday();
  const level = wodLevel.use();
  const minutes = classMinutes.use();
  const crossfit = what === "crossfit";
  // Made once, so that a part left out stays out.
  const draft = useMemo((): RoutineDraft => {
    const bySlug: ReadonlyMap<string, Exercise> = kit.bySlug;
    return crossfit ? crossfitClass({ minutes, wod: wodAt(dailyWod(today), level), index: dayIndex(today), level, place: kit.place, bySlug, bests: kit.bests }) : readyCircuit(what, bySlug);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the kit is a new object every time, what is in it isn't
  }, [what, crossfit, minutes, level, today]);
  return <SessionStart draft={draft} kit={kit} userId={userId} timed={crossfit} onClose={onClose} onStarted={onClose} editLabel="Change" onEdit={() => { onClose(); changeFirst(draft); }} />;
}
