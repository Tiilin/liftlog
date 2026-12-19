/**
 * Works around an iOS 26 bug in Home Screen web apps (viewport-fit=cover + black-translucent status
 * bar): WebKit sometimes makes the layout viewport shorter than the screen by exactly the top safe
 * area (WebKit bug 313800). `bottom: 0` then ends ~60 pt above the bottom of the screen, so the tab
 * bar floats up with an empty strip under it. It shows on pages too short to scroll (Friends), since
 * scrolling makes iOS recompute the viewport.
 *
 * We measure the missing strip and publish it as `--screen-gap` on <html>; bottom-anchored fixed
 * elements use the `bottom-screen` utility (index.css) to reach the real bottom of the screen. The gap
 * is only set when it matches the bug exactly, so it stays 0 everywhere else.
 */

export type ScreenGapInput = {
  standalone: boolean;
  screenWidth: number;
  screenHeight: number;
  viewportWidth: number;
  viewportHeight: number;
  safeAreaTop: number;
};

export function screenGap(i: ScreenGapInput): number {
  if (!i.standalone || i.safeAreaTop <= 0) return 0;
  // iOS reports screen.width/height in portrait whatever the orientation.
  const landscape = i.viewportWidth > i.viewportHeight;
  const full = landscape ? Math.min(i.screenWidth, i.screenHeight) : Math.max(i.screenWidth, i.screenHeight);
  const gap = Math.round(full - i.viewportHeight);
  // A full-screen app has no gap; the bug is short by exactly the top inset. Anything else is left alone.
  return gap > 0 && Math.abs(gap - i.safeAreaTop) <= 2 ? gap : 0;
}

function safeAreaTop(): number {
  // <body> is padded by env(safe-area-inset-top) (index.css).
  return parseFloat(getComputedStyle(document.body).paddingTop) || 0;
}

export function watchScreenGap() {
  const standalone = (navigator as Navigator & { standalone?: boolean }).standalone === true;
  if (!standalone) return; // iOS-only property: Android and browser tabs never need this.
  let last = -1;
  const update = () => {
    const gap = screenGap({
      standalone,
      screenWidth: screen.width,
      screenHeight: screen.height,
      viewportWidth: window.innerWidth,
      viewportHeight: window.innerHeight,
      safeAreaTop: safeAreaTop(),
    });
    if (gap === last) return;
    last = gap;
    document.documentElement.style.setProperty("--screen-gap", `${gap}px`);
  };
  update();
  for (const e of ["resize", "orientationchange", "pageshow", "scroll"]) window.addEventListener(e, update, { passive: true });
  window.visualViewport?.addEventListener("resize", update);
  document.addEventListener("visibilitychange", update);
  // The viewport can change after a page renders without any event (the bug), so check on navigation too.
  window.addEventListener("liftlog:navigate", () => requestAnimationFrame(update));
}
