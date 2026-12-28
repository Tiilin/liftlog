import { navigate } from "../router";

export type ProfileTab = "overview" | "activities";

/** Overview or activities, on one's own profile and a friend's. Each has a path, so Back finds its way. */
export function ProfileTabs({ tab, base }: { tab: ProfileTab; base: string }) {
  return (
    <div role="tablist" aria-label="Profile" className="-mx-4 grid grid-cols-2 border-b border-border px-4">
      {([["overview", "Overview", base], ["activities", "Activities", `${base}/activities`]] as const).map(([id, label, to]) => (
        <button
          key={id}
          role="tab"
          aria-selected={tab === id}
          onClick={() => navigate(to, { replace: true })}
          className={`-mb-px min-h-12 border-b-[3px] font-semibold ${tab === id ? "border-accent text-fg" : "border-transparent text-muted"}`}
        >
          {label}
        </button>
      ))}
    </div>
  );
}
