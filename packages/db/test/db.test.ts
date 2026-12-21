import { isMuscleGroup } from "@liftlog/shared";
import { describe, expect, it } from "vitest";
import { toExerciseRows } from "../src/exercise-import";
import { uuidV5 } from "../src/uuid";
import { YOGA_POSES } from "../src/yoga-poses";

describe("uuidV5", () => {
  it("matches the RFC 4122 test vector", () => {
    // python: uuid.uuid5(uuid.NAMESPACE_DNS, "python.org")
    expect(uuidV5("python.org", "6ba7b810-9dad-11d1-80b4-00c04fd430c8")).toBe(
      "886313e1-3b8a-5372-9b90-0c9aee199e5d",
    );
  });
  it("is deterministic", () => {
    expect(uuidV5("Barbell_Squat")).toBe(uuidV5("Barbell_Squat"));
  });
});

describe("toExerciseRows", () => {
  it("maps a free-exercise-db record", () => {
    const [row] = toExerciseRows([
      {
        id: "Plank",
        name: "Plank",
        force: "static",
        level: "beginner",
        mechanic: "isolation",
        equipment: "body only",
        primaryMuscles: ["abdominals"],
        secondaryMuscles: [],
        instructions: ["Hold."],
        category: "strength",
        images: ["Plank/0.jpg", "Plank/1.jpg"],
      },
    ]);
    expect(row).toMatchObject({
      slug: "Plank",
      trackingType: "duration",
      isCustom: false,
      ownerId: null,
      imagePaths: ["Plank/0.jpg", "Plank/1.jpg"],
    });
    expect(row?.id).toBe(uuidV5("Plank"));
  });
  it("rejects malformed data", () => {
    expect(() => toExerciseRows([{ id: 1 }])).toThrow();
  });
});

describe("muscle groups", () => {
  it("yoga poses only use groups the muscle map knows", () => {
    const unknown = YOGA_POSES.flatMap((p) => [...p.primaryMuscles, ...p.secondaryMuscles]).filter((m) => !isMuscleGroup(m));
    expect(unknown).toEqual([]);
  });
});
