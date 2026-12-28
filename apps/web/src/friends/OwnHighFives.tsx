import { useEffect } from "react";
import { HighFives } from "../activity/HighFives";
import { loadFriends, useFriendsState } from "./store";

/** Who has given each of the user's own workouts a high-five, by workout id. */
export function useOwnHighFives(userId: string) {
  const { data } = useFriendsState(userId);
  useEffect(() => {
    if (!data) void loadFriends(userId);
  }, [data, userId]);
  return data?.workoutHighFives ?? {};
}

export function OwnHighFives({ userId, workoutId, className = "" }: { userId: string; workoutId: string; className?: string }) {
  const from = useOwnHighFives(userId)[workoutId];
  return from?.length ? <div aria-label="High-fives" role="group" className={`flex ${className}`}><HighFives from={from} icon /></div> : null;
}
