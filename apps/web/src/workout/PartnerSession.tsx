import { formatTogether, type Partner, type PartnerSessionResponse } from "@liftlog/shared";
import { useLiveQuery } from "dexie-react-hooks";
import { useEffect, useState } from "react";
import { db } from "../data/db";
import { getPartnerSession, setWorkoutPartner, syncedFinishedWorkout } from "../data/partners";
import { requestSync } from "../data/sync";
import { loggedVolume } from "../data/workout-badges";
import { useTrainingPartners } from "../friends/store";
import { HandshakeIcon } from "../icons";
import { navigate } from "../router";

/**
 * "Together you lifted 12.4 t" for a workout linked with a training partner's, or an offer to add
 * the partner who tagged you (issue #82). Asks the API once the workout has synced; shows nothing
 * offline, or until the partner's workout has arrived.
 */
export function PartnerSession({ workoutId, userId, className = "", onLeave }: { workoutId: string; userId: string; className?: string; onLeave?: () => Promise<void> }) {
  const workout = useLiveQuery(() => syncedFinishedWorkout(db, workoutId), [workoutId]);
  const volume = useLiveQuery(() => loggedVolume(db, workoutId), [workoutId]);
  const partners = useTrainingPartners(userId);
  const [answer, setAnswer] = useState<{ version: string; session: PartnerSessionResponse } | null>(null);
  const version = workout && partners.length > 0 ? `${workout.id} ${workout.updatedAt}` : null;

  useEffect(() => {
    if (!version) return;
    let cancelled = false;
    getPartnerSession(workoutId)
      .then((session) => !cancelled && setAnswer({ version, session }))
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [version, workoutId]);

  async function add(partner: Partner) {
    await setWorkoutPartner(db, workoutId, partner);
    requestSync();
  }

  // An answer about an earlier version of the workout (before the partner was changed) no longer holds.
  const session = answer && answer.version === version ? answer.session : null;
  if (!session || volume === undefined) return null;
  const { linked, suggestion } = session;
  const card = `flex items-center gap-3 rounded-2xl bg-surface p-4 text-left ${className}`;
  const icon = <span className="shrink-0 text-accent"><HandshakeIcon size={28} strokeWidth={1.75} /></span>;
  if (session.conflictWith) {
    return (
      <section aria-label="Logged twice" className={card}>
        {icon}
        <p className="min-w-0 flex-1">
          <span className="block font-semibold">{session.conflictWith} logged this workout for you too</span>
          <span className="block text-sm text-muted">Choose which one to keep.</span>
        </p>
        <button onClick={() => void Promise.resolve(onLeave?.()).then(() => navigate("/friends"))} className="shrink-0 rounded-lg bg-accent px-3 py-2 text-sm font-semibold text-white">
          Choose
        </button>
      </section>
    );
  }
  if (linked) {
    const total = volume + linked.volumeKg;
    if (Math.round(total) <= 0) return null;
    return (
      <section aria-label="Together" className={card}>
        {icon}
        <p>
          <span className="block text-sm text-muted">You and {linked.name}</span>
          <span className="block font-semibold">Together you lifted {formatTogether(total)}</span>
        </p>
      </section>
    );
  }
  if (suggestion) {
    return (
      <section aria-label="Trained together?" className={card}>
        {icon}
        <p className="min-w-0 flex-1 font-semibold">{suggestion.name} trained with you</p>
        <button onClick={() => void add(suggestion)} aria-label={`Add ${suggestion.name}`} className="shrink-0 rounded-lg bg-accent px-3 py-2 text-sm font-semibold text-white">
          Add
        </button>
      </section>
    );
  }
  return null;
}
