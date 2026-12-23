import { createContext, useContext, type ReactNode } from "react";
import { Avatar } from "./Avatar";
import { useOwnAvatarHash } from "./data/avatar";
import { navigate, usePath } from "./router";

const Me = createContext<{ userId: string; name: string } | null>(null);
export const MeProvider = ({ userId, name, children }: { userId: string; name: string; children: ReactNode }) => <Me value={{ userId, name }}>{children}</Me>;

/** Pages reached from the profile: the portrait gets a ring there, like a lit tab. */
const PROFILE_PATHS = ["/profile", "/settings", "/statistics", "/calendar", "/achievements", "/import", "/history", "/workouts", "/week", "/my-exercises", "/body-weight", "/routines"];

/** Your picture; opens the profile. */
export function ProfileButton() {
  const me = useContext(Me);
  return me && <Portrait {...me} />;
}

function Portrait({ userId, name }: { userId: string; name: string }) {
  const hash = useOwnAvatarHash(userId);
  const path = usePath();
  const current = PROFILE_PATHS.some((p) => path.startsWith(p));
  return (
    <button
      onClick={() => navigate("/profile")}
      aria-label="Profile"
      aria-current={current ? "page" : undefined}
      className="-m-1 flex shrink-0 rounded-full p-1"
    >
      <span className={`rounded-full ${current ? "ring-2 ring-accent ring-offset-2 ring-offset-bg" : ""}`}>
        <Avatar name={name} userId={userId} hash={hash} size="sm" />
      </span>
    </button>
  );
}

/** The portrait in the top right corner of a page. Takes no space, so headers leave room for it (`pr-12`). */
export function ProfileCorner() {
  return (
    <div className="relative mx-auto h-0 max-w-md">
      <div className="absolute right-4 top-3.5 z-10">
        <ProfileButton />
      </div>
    </div>
  );
}
