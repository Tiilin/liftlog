import type { Activity } from "../data/activities";
import { BikeIcon, MountainIcon, RollerSkiIcon, RunIcon, SkiErgIcon, SnowflakeIcon, SwimIcon, TreeIcon, WalkIcon, WavesIcon } from "../icons";

const ICONS = { run: RunIcon, trail: TreeIcon, mountain: MountainIcon, bike: BikeIcon, walk: WalkIcon, swim: SwimIcon, waves: WavesIcon, snow: SnowflakeIcon, rollerSki: RollerSkiIcon, skiErg: SkiErgIcon };

export function ActivityIcon({ activity, size }: { activity: Activity; size?: number }) {
  const Icon = ICONS[activity.icon];
  return <Icon size={size} />;
}
