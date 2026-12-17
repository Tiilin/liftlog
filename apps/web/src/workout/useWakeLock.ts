import { useEffect } from "react";

/** Keep the screen on while mounted (iOS 18.4+ in Home Screen apps). Best effort. */
export function useWakeLock() {
  useEffect(() => {
    if (!("wakeLock" in navigator)) return;
    let lock: WakeLockSentinel | null = null;
    let cancelled = false;
    const acquire = async () => {
      try {
        if (document.visibilityState === "visible") lock = await navigator.wakeLock.request("screen");
      } catch {
        // Not allowed (low battery mode etc.) – ignore.
      }
      if (cancelled) void lock?.release();
    };
    void acquire();
    // The lock is released when the app is backgrounded; take it again on return.
    document.addEventListener("visibilitychange", acquire);
    return () => {
      cancelled = true;
      document.removeEventListener("visibilitychange", acquire);
      void lock?.release();
    };
  }, []);
}
