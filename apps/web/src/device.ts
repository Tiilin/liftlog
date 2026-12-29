/**
 * The few places where iPhone and Android need different words or flows (SPEC: Target devices).
 * Anything that isn't Android keeps the iPhone wording, the app's primary target.
 */

export type Platform = "ios" | "android" | "other";

export function platform(userAgent: string = navigator.userAgent): Platform {
  if (/iPhone|iPad|iPod/.test(userAgent)) return "ios";
  if (/Android/.test(userAgent)) return "android";
  return "other";
}

/** What the phone calls passkey unlock, for buttons like "Set up Face ID". */
export function unlockName(p: Platform = platform()): string {
  return p === "android" ? "fingerprint" : "Face ID";
}

/** "Set up fingerprint" → "Fingerprint" at the start of a sentence. */
export const capitalized = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** Default name for a new passkey, so the list in Settings tells devices apart. */
export function deviceName(p: Platform = platform()): string {
  return p === "android" ? "Android" : "iPhone";
}

/** Where to allow notifications after the user blocked them. */
export function blockedNotificationsHelp(p: Platform = platform()): string {
  return p === "android"
    ? "Notifications are blocked. In Chrome, tap the icon left of the address, then Permissions → Notifications. For the installed app: Android Settings → Apps → Crosscut → Notifications."
    : "Notifications are blocked. Allow them for Crosscut in your phone's Settings → Notifications.";
}

/** "iPhone · Home Screen app", for the list of places the user is signed in. */
export function describeDevice(userAgent: string | null): string {
  const ua = userAgent ?? "";
  const device = /iPhone|iPod/.test(ua) ? "iPhone" : /iPad/.test(ua) ? "iPad" : /Android/.test(ua) ? "Android" : /Macintosh/.test(ua) ? "Mac" : /Windows/.test(ua) ? "Windows" : /Linux|CrOS/.test(ua) ? "Computer" : null;
  if (!device) return "Unknown device";
  const browser = /Edg/.test(ua) ? "Edge" : /Firefox|FxiOS/.test(ua) ? "Firefox" : /SamsungBrowser/.test(ua) ? "Samsung Internet" : /Chrome|CriOS/.test(ua) ? "Chrome" : /Safari/.test(ua) ? "Safari" : null;
  // Only the Home Screen app leaves the browser's name out on iOS.
  return `${device} · ${browser ?? (device === "iPhone" || device === "iPad" ? "Home Screen app" : "Browser")}`;
}
