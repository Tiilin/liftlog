import { useEffect } from "react";
import { HighFives } from "../activity/HighFives";
import { refreshIfOld, useFriendsState } from "./store";

/** Who has given each of the user's own workouts a high-five, by workout id. */
export function useOwnHighFives(userId: string) {
  const { data, partners } = useFriendsState(userId);
  const hasFriends = partners.length > 0;
  useEffect(() => {
    // Once per start of the app is enough here; someone without friends has nothing to fetch.
    if (hasFriends) refreshIfOld(userId);
  }, [hasFriends, userId]);
  return data?.workoutHighFives ?? {};
}

export function OwnHighFives({ userId, workoutId, className = "" }: { userId: string; workoutId: string; className?: string }) {
  const from = useOwnHighFives(userId)[workoutId];
  return from?.length ? <div aria-label="High-fives" role="group" className={`flex ${className}`}><HighFives from={from} icon /></div> : null;
}
