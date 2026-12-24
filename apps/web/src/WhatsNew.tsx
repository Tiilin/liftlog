import { useLiveQuery } from "dexie-react-hooks";
import { useEffect } from "react";
import { applyUpdate, useUpdateReady } from "./data/app-update";
import { markNewsSeen, NEWS, seenNews, unseenNews, type NewsItem } from "./data/news";
import { lastSummary } from "./data/rewards";
import { navigate } from "./router";
import { Sheet } from "./sheet";
import { Button } from "./ui";

/** Shown on the start page when a newer build is ready. Left alone, the next start of the app uses it anyway. */
export function UpdateCard() {
  if (!useUpdateReady()) return null;
  return (
    <div role="status" className="flex items-center justify-between gap-4 rounded-2xl bg-surface py-3 pl-5 pr-3">
      <span className="flex min-w-0 flex-col">
        <span className="font-semibold">New version ready</span>
        <span className="text-sm text-muted">Takes a second.</span>
      </span>
      <button onClick={applyUpdate} className="min-h-11 shrink-0 rounded-xl bg-accent px-4 font-semibold text-white active:bg-accent-strong">
        Update
      </button>
    </div>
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
      <UpdateCard />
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
