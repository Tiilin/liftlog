import { BuildingIcon, HouseIcon } from "../icons";
import type { Post } from "./post";

/** The gym (or home) a workout was done at. */
export function PlaceLine({ place, className = "" }: { place: NonNullable<Post["place"]>; className?: string }) {
  const Icon = place.kind === "gym" ? BuildingIcon : HouseIcon;
  return (
    <p className={`flex items-center gap-1.5 text-sm text-muted ${className}`}>
      <Icon size={15} />
      <span className="truncate">{place.name}</span>
    </p>
  );
}
