import { useState } from "react";
import { db } from "../data/db";
import { deletePlace, newPlace, savePlace, usePlaces, type Place } from "../data/places";
import { requestSync } from "../data/sync";
import { confirmDialog } from "../dialog";
import { BuildingIcon, ChevronRight, HouseIcon } from "../icons";
import { PageHeader } from "../profile/PageHeader";
import { navigate, usePath } from "../router";
import { Button } from "../ui";
import { gearText } from "./gear";
import { PlaceEditor } from "./PlaceEditor";

export const PlaceIcon = ({ kind }: { kind: Place["kind"] }) => (kind === "gym" ? <BuildingIcon /> : <HouseIcon />);

/** Home and the gyms the user trains at, each with its own equipment (Settings, Workouts). */
export function PlacesPage({ userId }: { userId: string }) {
  const path = usePath();
  const places = usePlaces(userId);
  const [adding, setAdding] = useState<Place | null>(null);
  if (!places) return null;
  const id = path.split("/")[2];
  const place = id === "new" ? adding : places.find((p) => p.id === id);

  if (place)
    return (
      <PlaceEditor
        key={place.id}
        place={place}
        isNew={id === "new"}
        onCancel={() => history.back()}
        onSave={(p) => void savePlace(db, userId, p).then(() => {
          requestSync();
          history.back();
        })}
        onDelete={
          id === "new"
            ? undefined
            : async () => {
                if (!(await confirmDialog({ title: `Delete ${place.name}?`, message: "Your routines and workouts are kept.", confirmLabel: "Delete place", destructive: true }))) return;
                await deletePlace(db, place.id);
                requestSync();
                history.back();
              }
        }
      />
    );

  const add = async (kind: Place["kind"]) => {
    const taken = places.some((p) => p.kind === kind);
    setAdding(await newPlace(kind, taken ? "" : kind === "gym" ? "Gym" : "Home"));
    navigate("/places/new");
  };
  return (
    <main className="mx-auto flex max-w-md flex-col gap-4 px-4 pb-28 pt-4">
      <PageHeader title="Where you train" parent="/settings/workouts" />
      <p className="text-muted">Programs and suggested weights go by what you have at each place.</p>
      {places.length > 0 && (
        <ul aria-label="Places" className="flex flex-col divide-y divide-border overflow-hidden rounded-2xl bg-surface">
          {places.map((p) => (
            <li key={p.id}>
              <button onClick={() => navigate(`/places/${p.id}`)} className="flex w-full items-center gap-4 px-4 py-4 text-left active:bg-surface-2">
                <span className="shrink-0 text-accent"><PlaceIcon kind={p.kind} /></span>
                <span className="min-w-0 flex-1">
                  <span className="block font-semibold">{p.name}</span>
                  <span className="line-clamp-2 text-sm text-muted">{gearText(p)}</span>
                </span>
                <span className="shrink-0 text-muted"><ChevronRight /></span>
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className="grid grid-cols-2 gap-3">
        <Button variant="secondary" onClick={() => void add("home")}>Add home</Button>
        <Button variant="secondary" onClick={() => void add("gym")}>Add gym</Button>
      </div>
    </main>
  );
}
