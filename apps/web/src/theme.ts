import { useEffect, useState } from "react";

export type ThemeChoice = "system" | "light" | "dark";
const KEY = "liftlog.theme";
const COLORS = { light: "#f2f3f5", dark: "#0f1115" } as const;

/** A per-device preference, so it lives in localStorage (read before first paint), not in synced data. */
export function getThemeChoice(): ThemeChoice {
  try {
    const v = localStorage.getItem(KEY);
    return v === "light" || v === "dark" ? v : "system";
  } catch {
    return "system";
  }
}

const systemPrefersLight = () => window.matchMedia("(prefers-color-scheme: light)").matches;

export function resolveTheme(choice: ThemeChoice, prefersLight: boolean): "light" | "dark" {
  return choice === "system" ? (prefersLight ? "light" : "dark") : choice;
}

export function applyTheme(choice: ThemeChoice = getThemeChoice()) {
  const theme = resolveTheme(choice, systemPrefersLight());
  document.documentElement.classList.toggle("light", theme === "light");
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", COLORS[theme]);
  document
    .querySelector('meta[name="apple-mobile-web-app-status-bar-style"]')
    ?.setAttribute("content", theme === "light" ? "default" : "black-translucent");
}

export function setThemeChoice(choice: ThemeChoice) {
  try {
    if (choice === "system") localStorage.removeItem(KEY);
    else localStorage.setItem(KEY, choice);
  } catch {
    /* private mode: still apply for this session */
  }
  applyTheme(choice);
}

/** Keep following the OS while the choice is "System". Call once at the app root. */
export function useSystemThemeFollow() {
  useEffect(() => {
    const mq = window.matchMedia("(prefers-color-scheme: light)");
    const onChange = () => applyTheme();
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);
}

export function useThemeChoice(): [ThemeChoice, (c: ThemeChoice) => void] {
  const [choice, setChoice] = useState(getThemeChoice);
  return [choice, (c) => (setThemeChoice(c), setChoice(c))];
}
