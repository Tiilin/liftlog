import { activityBySlug, clearGarminNews, useGarmin, useGarminNews, useGarminWaiting } from "../data/garmin";
import { ChevronRight, WatchIcon } from "../icons";
import { navigate } from "../router";
import { Button, Card } from "../ui";
import { ActivityIcon } from "../workout/ActivityIcon";
import { describeResult } from "./describe";
import { FoundList, useChoice } from "./FoundList";

/** On the Workout page: what just came from the watch, or a question about it. Nothing to show most days. */
export function GarminCard({ userId }: { userId: string }) {
  const status = useGarmin(userId)?.status;
  const news = useGarminNews(userId);
  const waiting = useGarminWaiting(userId);
  const { off, chosen, saving, error, toggle, answer } = useChoice(userId, waiting);

  if (status === "expired") {
    return (
      <button onClick={() => navigate("/settings/garmin")} className="flex items-center gap-4 rounded-2xl bg-surface p-4 text-left active:bg-surface-2">
        <span className="shrink-0 text-accent"><WatchIcon /></span>
        <span className="min-w-0 flex-1">
          <span className="block font-semibold">Time for a new Garmin key</span>
          <span className="block text-sm text-muted">Then your activities come in again.</span>
        </span>
        <span className="shrink-0 text-muted"><ChevronRight /></span>
      </button>
    );
  }
  if (waiting.length) {
    return (
      <Card>
        <section aria-label="New from your watch">
          <h2 className="flex items-center gap-2 font-semibold"><span className="text-accent"><WatchIcon /></span>New from your watch</h2>
          <FoundList found={waiting} off={off} onToggle={toggle} />
          {error && <p role="alert" className="text-sm text-danger">{error}</p>}
          <div className="mt-2 grid grid-cols-2 gap-2">
            <Button variant="secondary" disabled={saving} onClick={() => void answer([])}>Skip</Button>
            <Button disabled={saving || !chosen.length} onClick={() => void answer(chosen)}>Add</Button>
          </div>
        </section>
      </Card>
    );
  }
  if (!news.length) return null;
  return (
    <section aria-label="Added from your watch" className="overflow-hidden rounded-2xl bg-surface">
      <div className="flex items-center justify-between pl-4">
        <h2 className="flex items-center gap-2 text-sm font-semibold text-muted"><WatchIcon size={18} />Added from your watch</h2>
        <button onClick={() => void clearGarminNews()} className="px-4 py-3 text-sm font-semibold text-accent">OK</button>
      </div>
      <ul className="divide-y divide-border">
        {news.map((n) => (
          <li key={n.workoutId}>
            <button onClick={() => navigate(`/workouts/${n.workoutId}`)} className="flex w-full items-center gap-3 px-4 pb-4 pt-2 text-left active:bg-surface-2">
              <span className="text-accent"><ActivityIcon activity={activityBySlug(n.slug)} /></span>
              <span className="min-w-0 flex-1">
                <span className="block font-semibold">{activityBySlug(n.slug).label}</span>
                <span className="block text-sm tabular-nums text-muted">{describeResult(activityBySlug(n.slug), n)}</span>
              </span>
              <span className="text-muted"><ChevronRight /></span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
