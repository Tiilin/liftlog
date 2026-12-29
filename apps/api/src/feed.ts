import { FEED_DAYS, type FeedItem, type HighFiver, type ProfileSummary } from "@liftlog/shared";

const DAY_MS = 86_400_000;

/**
 * The feed on the Friends page: what friends did in the last two weeks, newest day first. Built from
 * the summaries their apps publish, already stripped of what they don't share. Never from their workouts.
 */
export function buildFeed(friends: { userId: string; summary: ProfileSummary | null }[], trainedWith: Map<string, string>, highFives: Map<string, HighFiver[]>, now = new Date()): FeedItem[] {
  const oldest = new Date(now.getTime() - FEED_DAYS * DAY_MS).toISOString().slice(0, 10);
  const items = friends.flatMap(({ userId, summary }): FeedItem[] =>
    summary
      ? [
          ...(summary.recentWorkouts ?? []).map((w): FeedItem => ({ kind: "workout", ...w, userId, trainedWith: trainedWith.get(w.id), highFives: highFives.get(w.id) })),
          ...(summary.records ?? []).filter((r) => r.improved).map(({ exerciseId, name, weightKg, reps, day }): FeedItem => ({ kind: "record", id: `${userId}-${exerciseId}`, userId, day, exerciseId, name, weightKg, reps })),
          ...summary.achievements.recent.map((a): FeedItem => ({ kind: "achievement", id: `${userId}-${a.id}`, userId, day: a.day, achievementId: a.id, title: a.title })),
        ]
      : [],
  );
  // Workouts first within a day; sorting keeps the order above for the rest.
  const rank = (i: FeedItem) => (i.kind === "workout" ? 0 : 1);
  return items.filter((i) => i.day >= oldest).sort((a, b) => b.day.localeCompare(a.day) || rank(a) - rank(b));
}
