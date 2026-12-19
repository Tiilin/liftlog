import { workoutVolumeTier } from "../data/workout-badges";
import { BadgeArt } from "../badge-art";

/** "You lifted about a T. rex in this workout" – belongs to the workout, not an achievement. */
export function WorkoutVolumeBadge({ volumeKg }: { volumeKg: number }) {
  const tier = workoutVolumeTier(volumeKg);
  if (!tier) return null;
  return (
    <section aria-label="Total lifted in this workout" className="mt-3 flex items-center gap-3 rounded-xl bg-surface p-3">
      <BadgeArt art={tier.icon} className="h-10 w-10 shrink-0" />
      <div>
        <p className="font-semibold">{tier.title}</p>
        <p className="text-sm text-muted">You lifted about {tier.object} in this workout</p>
      </div>
    </section>
  );
}
