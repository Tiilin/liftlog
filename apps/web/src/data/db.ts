import type { Exercise } from "@liftlog/shared";
import Dexie, { type EntityTable } from "dexie";

export interface MetaRow {
  key: string;
  value: string;
}

export class LiftlogDB extends Dexie {
  exercises!: EntityTable<Exercise, "id">;
  meta!: EntityTable<MetaRow, "key">;

  constructor(name = "liftlog") {
    super(name);
    this.version(1).stores({
      exercises: "id, name, category, equipment, *primaryMuscles, updatedAt",
      meta: "key",
    });
  }
}

export const db = new LiftlogDB();
