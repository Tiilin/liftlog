import { useLiveQuery } from "dexie-react-hooks";
import { useEffect } from "react";
import { applyUpdate, useUpdateReady } from "./data/app-update";
import { db } from "./data/db";
import { markNewsSeen, NEWS, seenNews, unseenNews, type NewsItem } from "./data/news";
import { lastSummary } from "./data/rewards";
import { getActiveWorkout } from "./data/workouts";
import { SparklesIcon } from "./icons";
import { navigate } from "./router";
import { Sheet } from "./sheet";
import { Button } from "./ui";

/**
 * True when a newer build is ready and nothing would be interrupted: not during a workout, and not
 * before the finish page is closed. `false` while that is still being read.
 */
export function useMustUpdate(userId: string): boolean {
  const ready = useUpdateReady();
  const busy = useLiveQuery(async () => !!(await getActiveWorkout(db, userId)) || !!(await lastSummary.get()), [userId], true);
  return ready && !busy;
}

/** Takes the place of the whole app until Update is tapped (App.tsx). The new build is already downloaded, so it works offline too. */
export function UpdateScreen() {
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center gap-3 px-8 text-center">
      <span className="mb-2 text-accent"><SparklesIcon size={56} strokeWidth={1.5} /></span>
      <h1 className="text-2xl font-bold">Time for a new version</h1>
      <p className="max-w-xs text-muted">Update to keep using Liftlog. Takes a second, and your workouts are safe.</p>
      <Button className="mt-4 max-w-xs" autoFocus onClick={applyUpdate}>Update</Button>
    </main>
  );
}

/**
 * Opens once after an update that brought something new, with everything since the last time.
 * Rendered on the start page only, so it never covers a workout, and it waits for the finish page.
 */
export function WhatsNewSheet() {
  const state = useLiveQuery(async () => ({ seen: await seenNews.get(), finishing: !!(await lastSummary.get()) }), []);
  const firstStart = state?.seen === null;
  useEffect(() => {
    if (firstStart) void markNewsSeen();
  }, [firstStart]);
  const fresh = unseenNews(state?.seen ?? null);
  if (state?.finishing || !fresh.length) return null;
  return (
    <Sheet label="What's new" title="What's new" onClose={() => void markNewsSeen()}>
      <NewsList items={fresh} />
      <div className="mt-6 flex flex-col gap-1">
        <Button data-autofocus onClick={() => void markNewsSeen()}>Got it</Button>
        <Button
          variant="ghost"
          onClick={() => {
            void markNewsSeen();
            navigate("/settings/whats-new");
          }}
        >
          Earlier updates
        </Button>
      </div>
    </Sheet>
  );
}

function NewsList({ items }: { items: readonly NewsItem[] }) {
  return (
    <ul className="flex flex-col gap-5 px-1">
      {items.map((n) => (
        <li key={n.id} className="flex gap-4">
          <span className="shrink-0 pt-0.5 text-accent">{n.icon}</span>
          <span className="flex min-w-0 flex-col">
            <span className="font-semibold">{n.title}</span>
            <span className="text-sm text-muted">{n.text}</span>
          </span>
        </li>
      ))}
    </ul>
  );
}

const dayTitle = (date: string) => new Date(`${date}T12:00:00`).toLocaleDateString(undefined, { day: "numeric", month: "long", year: "numeric" });

/** Settings → What's new: every update, by day. */
export function WhatsNewPage() {
  const days = [...new Set(NEWS.map((n) => n.date))];
  return (
    <>
      {days.map((d) => (
        <section key={d} aria-label={dayTitle(d)} className="flex flex-col gap-2">
          <h2 className="px-1 text-sm font-semibold text-muted">{dayTitle(d)}</h2>
          <div className="rounded-2xl bg-surface p-4">
            <NewsList items={NEWS.filter((n) => n.date === d)} />
          </div>
        </section>
      ))}
    </>
  );
}
