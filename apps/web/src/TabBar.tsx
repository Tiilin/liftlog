import { useRef, useState, type CSSProperties, type PointerEvent, type ReactNode } from "react";
import { useFriendsBadge } from "./friends/store";
import { DumbbellIcon, UserIcon, UsersIcon } from "./icons";
import { navigate } from "./router";

const tabs: { path: string; label: string; icon: ReactNode }[] = [
  { path: "/", label: "Workout", icon: <DumbbellIcon /> },
  { path: "/friends", label: "Friends", icon: <UsersIcon /> },
  { path: "/profile", label: "Profile", icon: <UserIcon /> },
];

/** Pixels a finger must move before it counts as dragging the pill rather than a tap. */
const DRAG_START = 8;

/**
 * A floating glass bar like the native one on iOS 26: the page shows through, and a pill marks the
 * current tab. The pill slides to a tapped tab, and can be dragged along the bar.
 */
export function TabBar({ path, userId }: { path: string; userId: string }) {
  const badge = useFriendsBadge(userId);
  // History, workouts and settings are reached from the profile, so they keep that tab lit.
  const profilePaths = ["/profile", "/body-weight", "/settings", "/statistics", "/calendar", "/achievements", "/import", "/history", "/workouts", "/week", "/tree", "/my-exercises", "/places"];
  // So do the exercise catalogue and routines for the Workout tab.
  const workoutPaths = ["/exercises", "/routines", "/sessions", "/programs", "/wods", "/training"];
  const active = (p: string) =>
    p === "/" ? path === "/" || workoutPaths.some((x) => path.startsWith(x)) : p === "/profile" ? profilePaths.some((x) => path.startsWith(x)) : path.startsWith(p);
  const current = tabs.findIndex((t) => active(t.path));

  const list = useRef<HTMLUListElement>(null);
  const start = useRef<{ id: number; x: number } | null>(null);
  /** The browser still sends a click after a drag; that one must not count as a tap. */
  const dragged = useRef(false);
  const [pressed, setPressed] = useState(false);
  /** Where the pill is while dragged, in tabs from the left (1.5 = halfway between the second and third). */
  const [drag, setDrag] = useState<number | null>(null);
  const shown = drag ?? current;
  const lit = Math.round(shown);

  function onPointerDown(e: PointerEvent) {
    if (!e.isPrimary || e.button !== 0) return;
    start.current = { id: e.pointerId, x: e.clientX };
    dragged.current = false;
    setPressed(true);
  }
  function onPointerMove(e: PointerEvent) {
    if (start.current?.id !== e.pointerId || !list.current) return;
    if (drag === null && Math.abs(e.clientX - start.current.x) < DRAG_START) return;
    if (drag === null) list.current.setPointerCapture(e.pointerId);
    dragged.current = true;
    const box = list.current.getBoundingClientRect();
    setDrag(Math.min(tabs.length - 1, Math.max(0, ((e.clientX - box.left) / box.width) * tabs.length - 0.5)));
  }
  function onPointerEnd(e: PointerEvent) {
    if (start.current?.id !== e.pointerId) return;
    start.current = null;
    setPressed(false);
    setDrag(null);
    if (drag !== null && e.type === "pointerup") navigate(tabs[lit]!.path);
  }

  return (
    <>
      <div aria-hidden="true" className="tab-bar-fade" />
      <nav aria-label="Main" className="tab-bar" data-pressed={pressed || undefined}>
        <ul
          ref={list}
          className="relative flex touch-none select-none"
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerEnd}
          onPointerCancel={onPointerEnd}
          onClickCapture={(e) => {
            if (dragged.current) e.stopPropagation();
            dragged.current = false;
          }}
        >
          {current >= 0 && (
            <li role="presentation" className="tab-bar-pill" data-dragging={drag !== null || undefined} style={{ "--at": shown, width: `${100 / tabs.length}%` } as CSSProperties}>
              <span />
            </li>
          )}
          {tabs.map((t, i) => (
            <li key={t.path} className="relative w-23">
              <button
                onClick={() => navigate(t.path)}
                aria-current={i === current ? "page" : undefined}
                className={`flex h-13 w-full flex-col items-center justify-center gap-0.5 rounded-full text-[0.6875rem] font-medium transition-colors ${i === lit ? "text-accent" : "text-fg"}`}
              >
                <span className="relative">
                  {t.icon}
                  {t.path === "/friends" && badge > 0 && (
                    <span className="absolute -right-1.5 -top-0.5 h-2.5 w-2.5 rounded-full bg-danger" aria-label={`${badge} new`} />
                  )}
                </span>
                {t.label}
              </button>
            </li>
          ))}
        </ul>
      </nav>
    </>
  );
}
