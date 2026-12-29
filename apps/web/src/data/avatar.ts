import { AVATAR_SIZE, AVATAR_TARGET_BYTES, avatarResponseSchema } from "@liftlog/shared";
import { useEffect, useSyncExternalStore } from "react";
import { fetchMe } from "./admin";
import { api, ApiError } from "./api";

/**
 * Profile pictures (issue #11). The photo is cropped to the centre square and resized on the
 * phone; only the small result is uploaded. The own picture's version (hash) is cached in
 * `localStorage` so it shows offline and without a request on every visit.
 */

type Rect = { sx: number; sy: number; size: number };

/** The largest centred square of a w × h image. */
export function centerSquare(w: number, h: number): Rect {
  const size = Math.min(w, h);
  return { sx: Math.round((w - size) / 2), sy: Math.round((h - size) / 2), size };
}

export type Encode = (type: "image/webp" | "image/jpeg", quality: number) => Promise<Blob | null>;
const QUALITIES = [0.85, 0.75, 0.6, 0.45];

/**
 * WebP if the browser can encode it (Safari < 17 hands back PNG for unsupported types), else
 * JPEG; the highest quality under the target size, or the smallest one tried.
 */
export async function encodeAvatar(encode: Encode): Promise<Blob> {
  const probe = await encode("image/webp", QUALITIES[0]!);
  const type = probe?.type === "image/webp" ? "image/webp" : "image/jpeg";
  let smallest: Blob | null = null;
  for (const q of QUALITIES) {
    const blob = type === "image/webp" && q === QUALITIES[0] ? probe : await encode(type, q);
    if (!blob || blob.type !== type) continue;
    if (blob.size <= AVATAR_TARGET_BYTES) return blob;
    if (!smallest || blob.size < smallest.size) smallest = blob;
  }
  if (!smallest) throw new Error("This browser can't encode images");
  return smallest;
}

/** Crop and resize a photo from the library or camera to a 256 px square (EXIF orientation applied). */
export async function resizeAvatar(file: Blob): Promise<Blob> {
  const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  try {
    const { sx, sy, size } = centerSquare(bitmap.width, bitmap.height);
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = AVATAR_SIZE;
    const g = canvas.getContext("2d");
    if (!g) throw new Error("No canvas");
    g.imageSmoothingQuality = "high";
    g.drawImage(bitmap, sx, sy, size, size, 0, 0, AVATAR_SIZE, AVATAR_SIZE);
    return await encodeAvatar((type, quality) => new Promise((resolve) => canvas.toBlob(resolve, type, quality)));
  } finally {
    bitmap.close();
  }
}

// --- Own picture -------------------------------------------------------------

const key = (userId: string) => `liftlog.avatar.${userId}`;
const listeners = new Set<() => void>();

export function cachedAvatarHash(userId: string): string | null {
  return localStorage.getItem(key(userId)) || null;
}

function setCachedHash(userId: string, hash: string | null) {
  if (hash) localStorage.setItem(key(userId), hash);
  else localStorage.removeItem(key(userId));
  listeners.forEach((l) => l());
}

/** Checked once per app start (when the Profile first opens), never polled. */
const refreshed = new Set<string>();

export function useOwnAvatarHash(userId: string): string | null {
  const hash = useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => cachedAvatarHash(userId),
  );
  useEffect(() => {
    if (refreshed.has(userId)) return;
    refreshed.add(userId);
    fetchMe()
      .then((me) => {
        if (me.id === userId) setCachedHash(userId, me.avatarHash ?? null);
      })
      .catch(() => refreshed.delete(userId));
  }, [userId]);
  return hash;
}

/** Turn a refusal into a message for the user; a failed connection keeps its own error. */
function failure(e: unknown, fallback: string): unknown {
  if (!(e instanceof ApiError)) return e;
  return new Error(e.status >= 500 ? "Can't reach Crosscut right now. Try again in a moment." : (e.userMessage ?? fallback));
}

export async function uploadAvatar(userId: string, image: Blob): Promise<string> {
  const { avatarHash } = await api.send("PUT", "/api/me/avatar", image, avatarResponseSchema).catch((e: unknown) => {
    throw failure(e, "Couldn't save the picture");
  });
  setCachedHash(userId, avatarHash);
  return avatarHash!;
}

export async function removeAvatar(userId: string): Promise<void> {
  await api.send("DELETE", "/api/me/avatar").catch((e: unknown) => {
    throw failure(e, "Couldn't remove the picture");
  });
  setCachedHash(userId, null);
}
