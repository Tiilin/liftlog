import { useSyncExternalStore } from "react";

/**
 * "Install app" on Android Chrome (and desktop Chromium). Chrome fires `beforeinstallprompt` when
 * the manifest makes the app installable and it isn't installed yet; keeping the event lets a
 * button show the install dialog later. Safari never fires it: iPhone users use Share → Add to
 * Home Screen instead, so nothing is shown there.
 */

/** Not in lib.dom.d.ts yet (Chromium only). */
export interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>;
  readonly userChoice: Promise<{ outcome: "accepted" | "dismissed"; platform: string }>;
}

let deferred: BeforeInstallPromptEvent | null = null;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

export function listenForInstallPrompt(win: Window = window): void {
  win.addEventListener("beforeinstallprompt", (e) => {
    // Keep Chrome's own mini-infobar from appearing mid-workout; the button in Settings offers it.
    e.preventDefault();
    deferred = e as BeforeInstallPromptEvent;
    emit();
  });
  win.addEventListener("appinstalled", () => {
    deferred = null;
    emit();
  });
}

/** Whether the browser can show its install dialog right now. */
export function useCanInstall(): boolean {
  return useSyncExternalStore(
    (l) => (listeners.add(l), () => void listeners.delete(l)),
    () => deferred !== null,
  );
}

/** Show the install dialog (call from a tap). The event can only be used once. */
export async function promptInstall(): Promise<"accepted" | "dismissed" | "unavailable"> {
  const e = deferred;
  if (!e) return "unavailable";
  deferred = null;
  emit();
  await e.prompt();
  return (await e.userChoice).outcome;
}

/** Opened from the Home Screen rather than in a browser tab. */
export const isInstalled = (): boolean =>
  (navigator as Navigator & { standalone?: boolean }).standalone === true || matchMedia("(display-mode: standalone)").matches;
