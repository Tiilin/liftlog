/**
 * Works around an iOS 26 bug in Home Screen web apps: when the page is shorter than the screen
 * (Friends, or any tab for a moment while it loads), WebKit shrinks the viewport by about the top
 * safe area, so the fixed tab bar jumps up and anything pushed below that line is clipped. Pages
 * that scroll never show it (WebKit bug 313800 and related reports).
 *
 * So in the installed iPhone app every page is kept at least one pixel taller than the screen,
 * via `--page-min-height` on <html> (used by <body> in index.css). Elsewhere nothing changes.
 */

export type PageHeightInput = {
  standalone: boolean;
  screenWidth: number;
  screenHeight: number;
  viewportWidth: number;
  viewportHeight: number;
};

/** Minimum document height in px, or null when no minimum is needed. */
export function minPageHeight(i: PageHeightInput): number | null {
  if (!i.standalone) return null;
  // iOS reports screen.width/height in portrait whatever the orientation.
  const landscape = i.viewportWidth > i.viewportHeight;
  const full = landscape ? Math.min(i.screenWidth, i.screenHeight) : Math.max(i.screenWidth, i.screenHeight);
  return Math.ceil(full) + 1;
}

export function keepPagesScrollable() {
  // navigator.standalone exists only on iOS, so Android and browser tabs are untouched.
  const standalone = (navigator as Navigator & { standalone?: boolean }).standalone === true;
  if (!standalone) return;
  const update = () => {
    const h = minPageHeight({ standalone, screenWidth: screen.width, screenHeight: screen.height, viewportWidth: innerWidth, viewportHeight: innerHeight });
    if (h !== null) document.documentElement.style.setProperty("--page-min-height", `${h}px`);
  };
  update();
  window.addEventListener("resize", update);
  window.addEventListener("orientationchange", update);
}
