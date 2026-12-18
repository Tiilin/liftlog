import { createHash } from "node:crypto";

/** Namespace for library exercise IDs (UUIDv5 of the free-exercise-db id). */
export const EXERCISE_NAMESPACE = "6f1c9a52-3d6e-4b8a-9c2f-1e0b7d4a5c38";
/** Namespace for yoga pose IDs (UUIDv5 of the pose slug), so they can never collide with the above. */
export const YOGA_NAMESPACE = "2b8e4f71-9a3c-4d5e-8f60-7c1d2e3a4b59";

/** RFC 4122 UUID v5. Deterministic, so re-seeding keeps IDs stable for clients. */
export function uuidV5(name: string, namespace: string = EXERCISE_NAMESPACE): string {
  const ns = Buffer.from(namespace.replace(/-/g, ""), "hex");
  const hash = createHash("sha1").update(ns).update(name, "utf8").digest();
  const bytes = hash.subarray(0, 16);
  bytes[6] = (bytes[6]! & 0x0f) | 0x50;
  bytes[8] = (bytes[8]! & 0x3f) | 0x80;
  const hex = bytes.toString("hex");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}
