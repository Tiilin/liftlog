import { useSyncExternalStore } from "react";

const subscribe = (l: () => void) => {
  document.addEventListener("visibilitychange", l);
  return () => document.removeEventListener("visibilitychange", l);
};

/** Today on this phone as YYYY-MM-DD; a new day shows when the app is opened again. */
export const today = () => new Date().toLocaleDateString("sv-SE");
export const useToday = () => useSyncExternalStore(subscribe, today);
