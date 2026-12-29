/**
 * Pictures of the pages under the current one, so a swipe back (swipe-back.ts) can show where it
 * leads while the finger moves. A copy of the DOM rather than a second live page: nothing loads or
 * runs, and it looks exactly as it was left. Gone after a reload; then only the background shows.
 */
export type PageBelow = { main: HTMLElement; top: number; left: number; width: number; height: number; scrollY: number };

const KEEP = 10;
const pages = new Map<number, PageBelow>();

/** How many pages lie under this one, kept in the history entry. */
export const depth = (): number => (history.state as { depth?: number } | null)?.depth ?? 0;

/** Call just before a new page is opened on top of the current one. */
export function keepPage() {
  const main = document.querySelector<HTMLElement>("#root > main");
  const at = depth();
  pages.delete(at);
  if (!main) return;
  const box = main.getBoundingClientRect();
  const copy = main.cloneNode(true) as HTMLElement;
  // A copied canvas is empty.
  const from = main.querySelectorAll("canvas");
  copy.querySelectorAll("canvas").forEach((c, i) => from[i]!.width && from[i]!.height && c.getContext("2d")?.drawImage(from[i]!, 0, 0));
  pages.set(at, { main: copy, top: box.top + scrollY, left: box.left, width: box.width, height: box.height, scrollY });
  for (const k of pages.keys()) if (k <= at - KEEP || k > at) pages.delete(k);
}

export const pageBelow = (): PageBelow | undefined => pages.get(depth() - 1);
