import type { Activity } from "../data/activities";
import { BikeIcon, MountainIcon, RunIcon, TreeIcon, WalkIcon } from "../icons";

const ICONS = { run: RunIcon, trail: TreeIcon, mountain: MountainIcon, bike: BikeIcon, walk: WalkIcon };

export function ActivityIcon({ activity, size }: { activity: Activity; size?: number }) {
  const Icon = ICONS[activity.icon];
  return <Icon size={size} />;
}
