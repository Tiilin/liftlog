import type { Gear } from "@liftlog/shared";
import type { Place } from "../data/places";
import { formatKg } from "../workout/format";

export const GEAR_TEXT: Record<Gear, { label: string; about?: string }> = {
  barbell: { label: "Barbell and plates" },
  rack: { label: "Rack", about: "For squats and bench press" },
  bench: { label: "Bench" },
  dumbbells: { label: "Dumbbells" },
  kettlebells: { label: "Kettlebells" },
  bands: { label: "Resistance bands" },
  pullupBar: { label: "Pull-up bar" },
  dipBars: { label: "Dip bars" },
  cables: { label: "Cable machine" },
  machines: { label: "Machines", about: "Leg press, leg curl, chest press" },
};

/** "8, 10, 16 kg", "2–24 kg" when there are many. */
function weightText(kg: number[]): string {
  return kg.length > 3 ? `${formatKg(kg[0]!)}–${formatKg(kg.at(-1)!)} kg` : `${kg.map((k) => formatKg(k)).join(", ")} kg`;
}

/** What a place has, in one line. */
export function gearText(place: Place): string {
  if (place.id === "none") return "Just the floor";
  if (!place.gear.length) return "Nothing added yet";
  if (place.gear.length >= 9 && !place.dumbbells) return "Everything";
  return place.gear
    .map((g) => {
      const kg = g === "dumbbells" ? place.dumbbells : g === "kettlebells" ? place.kettlebells : null;
      if (g === "barbell") return place.maxBarKg ? `Barbell up to ${formatKg(place.maxBarKg)} kg` : "Barbell";
      return kg?.length ? `${GEAR_TEXT[g].label} ${weightText(kg)}` : GEAR_TEXT[g].label;
    })
    .join(", ")
    .replace(/, ([A-Z])/g, (_, c: string) => `, ${c.toLowerCase()}`);
}
