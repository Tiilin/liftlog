import { z } from "zod";

/**
 * Profile pictures (issue #11). The phone crops and resizes the photo to a 256 px square and
 * encodes it as WebP (JPEG where the browser can't encode WebP); the original is never uploaded.
 */
export const AVATAR_SIZE = 256;
/** Upload limit enforced by the API. The client aims for < 50 kB. */
export const AVATAR_MAX_BYTES = 200 * 1024;
export const AVATAR_TARGET_BYTES = 50 * 1024;
export const AVATAR_TYPES = ["image/webp", "image/jpeg"] as const;
export type AvatarType = (typeof AVATAR_TYPES)[number];

/** First 16 hex characters of the image's SHA-256: changes whenever the picture does. */
export const avatarHashSchema = z.string().regex(/^[0-9a-f]{16}$/);

export const avatarResponseSchema = z.object({ avatarHash: avatarHashSchema.nullable() });
export type AvatarResponse = z.infer<typeof avatarResponseSchema>;

/** Immutable URL for one version of a user's picture, so browsers and the service worker cache it for good. */
export function avatarUrl(userId: string, hash: string): string {
  return `/api/avatars/${encodeURIComponent(userId)}/${hash}`;
}

/** Image type from the file's first bytes (never trust the Content-Type header). */
export function sniffAvatarType(bytes: Uint8Array): AvatarType | null {
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "image/jpeg";
  const ascii = (from: number, to: number) => String.fromCharCode(...bytes.subarray(from, to));
  if (bytes.length >= 12 && ascii(0, 4) === "RIFF" && ascii(8, 12) === "WEBP") return "image/webp";
  return null;
}
