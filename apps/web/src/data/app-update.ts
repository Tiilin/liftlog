import { useSyncExternalStore } from "react";

/**
 * Knows when a newer build has been downloaded. The service worker installs it in the background and
 * takes over by itself, but the open page keeps running the old code until it is loaded again. The
 * page is never reloaded without a tap: someone may be in the middle of typing.
 */
let ready = false;
let registration: ServiceWorkerRegistration | undefined;
const listeners = new Set<() => void>();

export function watchForUpdates() {
  const sw = navigator.serviceWorker as ServiceWorkerContainer | undefined;
  if (!sw) return;
  // On the very first visit the service worker also takes over, but that isn't an update.
  let hadWorker = !!sw.controller;
  sw.addEventListener("controllerchange", () => {
    if (hadWorker) {
      ready = true;
      listeners.forEach((l) => l());
    }
    hadWorker = true;
  });
  void sw.ready.then((r) => (registration = r));
}

/** Asks for a new build when the app is resumed. iOS can keep the app open for days without a fresh start. */
export const checkForUpdate = () => void registration?.update().catch(() => undefined);

export const useUpdateReady = () =>
  useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => ready,
  );

/** Starts the new build on the Workout page, where What's new opens. */
export const applyUpdate = () => window.location.assign("/");
