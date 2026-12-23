import type { ReactNode } from "react";
import { useFriendsBadge } from "./friends/store";
import { DumbbellIcon, UserIcon, UsersIcon } from "./icons";
import { navigate } from "./router";

const tabs: { path: string; label: string; icon: ReactNode }[] = [
  { path: "/", label: "Workout", icon: <DumbbellIcon /> },
  { path: "/friends", label: "Friends", icon: <UsersIcon /> },
  { path: "/profile", label: "Profile", icon: <UserIcon /> },
];

export function TabBar({ path, userId }: { path: string; userId: string }) {
  const badge = useFriendsBadge(userId);
  // History, workouts and settings are reached from the profile, so they keep that tab lit.
  const profilePaths = ["/profile", "/settings", "/statistics", "/calendar", "/achievements", "/import", "/history", "/workouts", "/week", "/my-exercises"];
  // So do the exercise catalogue and routines for the Workout tab.
  const workoutPaths = ["/exercises", "/routines"];
  const active = (p: string) =>
    p === "/" ? path === "/" || workoutPaths.some((x) => path.startsWith(x)) : p === "/profile" ? profilePaths.some((x) => path.startsWith(x)) : path.startsWith(p);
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
              <span className="relative">
                {t.icon}
                {t.path === "/friends" && badge > 0 && (
                  <span className="absolute -right-1.5 -top-1 h-2.5 w-2.5 rounded-full bg-danger ring-2 ring-bg" aria-label={`${badge} new`} />
                )}
              </span>
              {t.label}
            </button>
          </li>
        ))}
      </ul>
    </nav>
  );
}
