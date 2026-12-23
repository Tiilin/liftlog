import { useSyncExternalStore } from "react";

/**
 * Stands in for `src/router.ts` in the mock: an artifact's own URL can't change, so the app's path
 * is kept in the history entry instead. Back and the iOS back swipe work as in the real app.
 */
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((l) => l());
window.addEventListener("popstate", notify);

const current = () => new URL((history.state as { mockPath?: string } | null)?.mockPath ?? "/", "http://mock");

export function navigate(path: string, opts: { replace?: boolean } = {}) {
  if (path === current().pathname) return;
  const state = { mockPath: path };
  if (opts.replace) history.replaceState(state, "");
  else history.pushState(state, "");
  window.scrollTo(0, 0);
  notify();
}

export function usePath(): string {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => current().pathname,
  );
}

export const currentSearch = (): string => current().search;
