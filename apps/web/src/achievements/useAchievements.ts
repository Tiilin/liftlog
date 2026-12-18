import { useLiveQuery } from "dexie-react-hooks";
import { computeAchievements, type AchievementState } from "../data/achievements";
import { db } from "../data/db";
import { workoutFacts } from "../data/profile-stats";
import { useWeeklyGoal } from "../data/settings";

export function useAchievements(userId: string): AchievementState[] | undefined {
  const goal = useWeeklyGoal();
  const facts = useLiveQuery(() => workoutFacts(db, userId), [userId]);
  return facts && computeAchievements(facts, goal);
}
