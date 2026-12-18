import type { ReactNode } from "react";
import { ClockIcon, DumbbellIcon, ListIcon, UserIcon } from "./icons";
import { navigate } from "./router";

const tabs: { path: string; label: string; icon: ReactNode }[] = [
  { path: "/", label: "Workout", icon: <DumbbellIcon /> },
  { path: "/history", label: "History", icon: <ClockIcon /> },
  { path: "/exercises", label: "Exercises", icon: <ListIcon /> },
  { path: "/profile", label: "Profile", icon: <UserIcon /> },
];

export function TabBar({ path }: { path: string }) {
  const profilePaths = ["/profile", "/settings", "/statistics", "/calendar"];
  const active = (p: string) =>
    p === "/"
      ? path === "/"
      : p === "/history"
        ? path.startsWith("/history") || path.startsWith("/workouts")
        : p === "/profile"
          ? profilePaths.some((x) => path.startsWith(x))
          : path.startsWith(p);
  return (
    <nav
      aria-label="Main"
      className="fixed inset-x-0 bottom-0 border-t border-border bg-bg/95 backdrop-blur"
      style={{ paddingBottom: "env(safe-area-inset-bottom)" }}
    >
      <ul className="mx-auto flex max-w-md">
        {tabs.map((t) => (
          <li key={t.path} className="flex-1">
            <button
              onClick={() => navigate(t.path)}
              aria-current={active(t.path) ? "page" : undefined}
              className={`flex w-full flex-col items-center gap-0.5 py-2 text-xs ${active(t.path) ? "text-accent" : "text-muted"}`}
            >
              {t.icon}
              {t.label}
            </button>
          </li>
        ))}
      </ul>
    </nav>
  );
}
