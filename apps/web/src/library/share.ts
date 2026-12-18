/** Absolute link to an exercise's detail page; opening it shows the exercise (after sign-in if needed). */
export function exerciseUrl(id: string, origin = location.origin): string {
  return `${origin}/exercises/${id}`;
}

export type ShareResult = "shared" | "copied" | "cancelled" | "failed";

type ShareNavigator = Pick<Navigator, "share" | "clipboard">;

/**
 * Native share sheet (Web Share API, iOS Safari and installed PWA) when there is one, otherwise copy
 * the link. Closing the share sheet is "cancelled", not an error.
 */
export async function shareLink(
  data: { title: string; url: string },
  nav: Partial<ShareNavigator> = navigator,
): Promise<ShareResult> {
  if (typeof nav.share === "function") {
    try {
      await nav.share({ title: data.title, url: data.url });
      return "shared";
    } catch (e) {
      if (e instanceof DOMException && e.name === "AbortError") return "cancelled";
      // NotAllowedError etc.: fall through to copying.
    }
  }
  try {
    if (!nav.clipboard) return "failed";
    await nav.clipboard.writeText(data.url);
    return "copied";
  } catch {
    return "failed";
  }
}
