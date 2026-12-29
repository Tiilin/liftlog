import type { Wood } from "../data/tree-rings";

/** What each wood is called, and the training it grew from: one, several. */
export const WOOD_TEXT: Record<Wood, { name: string; one: string; many: string; look: string }> = {
  heavy: { name: "Walnut", one: "heavy day", many: "heavy days", look: "dark and dense" },
  light: { name: "Oak", one: "lifting day", many: "lifting days", look: "pale and calm" },
  crossfit: { name: "Padauk", one: "WOD", many: "WODs", look: "red, with a jagged edge" },
  calisthenics: { name: "Maple", one: "bodyweight day", many: "bodyweight days", look: "golden, with a scalloped edge" },
  running: { name: "Cherry", one: "run", many: "runs", look: "warm, with footsteps" },
  cycling: { name: "Poplar", one: "ride", many: "rides", look: "green, with spokes" },
  swimming: { name: "Blue pine", one: "swim", many: "swims", look: "blue, with waves" },
  skiing: { name: "Birch", one: "ski session", many: "ski sessions", look: "white, with a ski track" },
  yoga: { name: "Purpleheart", one: "yoga session", many: "yoga sessions", look: "purple and soft, with beads" },
};
