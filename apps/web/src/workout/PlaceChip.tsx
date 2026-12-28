import type { Workout } from "@liftlog/shared";
import { useLiveQuery } from "dexie-react-hooks";
import { db } from "../data/db";
import { placeFinder, setWorkoutPlace } from "../data/place-rows";
import { newPlace, savePlace, usePlaces } from "../data/places";
import { requestSync } from "../data/sync";
import { promptDialog } from "../dialog";
import { BuildingIcon, HouseIcon } from "../icons";
import { SheetSelect } from "../sheet";

/** "Where are you training?" chip: one of the user's places, or a new gym by name. Friends see the name of a gym, never of a home. */
export function PlaceChip({ workout, finished = false, className = "" }: { workout: Workout; finished?: boolean; className?: string }) {
  const places = usePlaces(workout.userId);
  const place = useLiveQuery(async () => (await placeFinder(db, workout.userId))(workout), [workout]);
  if (!places || place === undefined) return null;

  async function pick(id: string) {
    if (id !== "new") return save(id === "none" ? null : id);
    const name = (await promptDialog({ title: "Name of the gym" }))?.trim();
    if (!name) return;
    const gym = await newPlace("gym", name.slice(0, 40));
    await savePlace(db, workout.userId, gym);
    await save(gym.id);
  }
  const save = async (id: string | null) => {
    await setWorkoutPlace(db, workout.id, id);
    requestSync();
  };
  const Icon = place?.kind === "home" ? HouseIcon : BuildingIcon;

  return (
    <div className={className}>
      <SheetSelect
        label="Where you trained"
        title={finished ? "Where did you train?" : "Where are you training?"}
        sections={[
          { items: places.map((p) => ({ value: p.id, label: p.name, checked: p.id === place?.id })) },
          { items: [{ value: "new", label: "Add a gym" }, ...(place ? [{ value: "none", label: "Don't say where" }] : [])] },
        ]}
        onSelect={(id) => void pick(id)}
        className="relative inline-flex max-w-full items-center gap-1.5 rounded-lg bg-surface-2 px-2.5 py-1.5 text-left text-sm font-medium text-fg active:bg-border"
      >
        <Icon size={18} />
        <span className="truncate">{place?.name ?? (finished ? "Where did you train?" : "Where…")}</span>
      </SheetSelect>
    </div>
  );
}
