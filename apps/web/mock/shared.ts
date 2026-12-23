/**
 * Stands in for `@liftlog/shared` in the mock: the same module, except that pictures come from the
 * page's own `demo.json`. Artifacts can't show images from other hosts. The build empties
 * `imagePaths` for exercises whose photos it doesn't include, so they show their initials.
 */
export * from "../../../packages/shared/src/index";

/** Data URLs by image path, and by `avatars/<userId>`. Filled by main.ts before the app starts. */
export const demoImages: Record<string, string> = {};

export const exerciseImageUrl = (path: string): string => demoImages[path] ?? path;
export const avatarUrl = (userId: string, _hash: string): string => demoImages[`avatars/${userId}`] ?? "";
