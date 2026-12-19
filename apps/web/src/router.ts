import { useSyncExternalStore } from "react";

/** Minimal history-based router; keeps the iOS back swipe working. */
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((l) => l());
window.addEventListener("popstate", () => {
  notify();
  window.dispatchEvent(new Event("liftlog:navigate"));
});

export function navigate(path: string, opts: { replace?: boolean } = {}) {
  if (path === location.pathname) return;
  if (opts.replace) history.replaceState(null, "", path);
  else history.pushState(null, "", path);
  // A new page starts at the top. Keeping the old scroll offset also made iOS draw the fixed tab
  // bar too high when going from a long, scrolled page (Profile) to a short one (Friends).
  window.scrollTo(0, 0);
  notify();
  window.dispatchEvent(new Event("liftlog:navigate"));
}

export function usePath(): string {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => location.pathname,
  );
}
