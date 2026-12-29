import { platform } from "./device";
import { pageBelow, type PageBelow } from "./page-below";

/** Where iOS may start a back swipe of its own. Ours starts there too, so theirs is asked to stay out. */
const EDGE = 24;
/** Let go past this share of the width, or faster than this (px/ms), and it goes back. */
const FAR = 0.4;
const FLICK = 0.35;
/** How far to the left the page below starts, as a share of the width. */
const BEHIND = 0.3;
const SETTLE_MS = 280;

type Drag = { main: HTMLElement; moving: HTMLElement; back: HTMLElement; below: Below | null; pinned: HTMLElement[] };
type Below = { el: HTMLElement; scroll: HTMLElement; shade: HTMLElement; edge: HTMLElement; page: PageBelow | undefined };

/**
 * Swipe right anywhere on a page to go back, like in iOS 26, where it is no longer only the edge.
 * It presses the page's own Back button (`data-back`), so a page without one stays, and full-screen
 * layers with one (an exercise opened from the picker) close. `data-no-swipe` keeps a part or a whole
 * page out of it: what has a sideways gesture of its own, and editors with unsaved changes.
 */
export function swipeBack() {
  if (platform() === "android") return; // it has its own back gesture from either edge
  let start: { x: number; y: number; target: Element; main: HTMLElement; back: HTMLElement } | null = null;
  let drag: Drag | null = null;
  let x = 0;
  let trail: { x: number; t: number }[] = [];
  /** From letting go until the page is back in place. */
  let settling = false;
  let touched = false;

  const place = (to: number, animate = false) => {
    if (!drag) return;
    x = to;
    const { moving, below } = drag;
    const w = innerWidth;
    const move = (el: HTMLElement, what: string, value: string) => {
      el.style.transition = animate ? `all ${SETTLE_MS}ms cubic-bezier(0.2, 0.8, 0.2, 1)` : "none";
      el.style.setProperty(what, value);
    };
    move(moving, "transform", `translateX(${to}px)`);
    if (!below) return;
    move(below.el, "clip-path", `inset(0 ${w - to}px 0 0)`);
    move(below.scroll, "transform", `translateX(${(to / w - 1) * BEHIND * w}px)`);
    move(below.shade, "opacity", String(1 - to / w));
    move(below.edge, "transform", `translateX(${to}px)`);
    move(below.edge, "opacity", String(1 - to / w));
  };

  const begin = (main: HTMLElement, back: HTMLElement): Drag => {
    const layer = main.parentElement!.closest<HTMLElement>(".fixed");
    // The real page is already there under a full-screen layer.
    if (layer) return { main, moving: layer, back, below: null, pinned: [] };
    const below = buildBelow(pageBelow());
    // A moved page carries its fixed buttons with it: keep them at the same height.
    const pinned = [...main.querySelectorAll<HTMLElement>(".fixed")];
    const before = pinned.map((el) => el.getBoundingClientRect().top);
    main.style.transform = "translateX(0)";
    pinned.forEach((el, i) => (el.style.translate = `0 ${before[i]! - el.getBoundingClientRect().top}px`));
    return { main, moving: main, back, below, pinned };
  };

  const reset = (d: Drag) => {
    for (const p of ["transform", "transition"]) d.moving.style.removeProperty(p);
    for (const el of d.pinned) el.style.removeProperty("translate");
  };
  const finish = () => {
    if (drag) {
      reset(drag);
      drag.below?.el.remove();
    }
    document.documentElement.classList.remove("swiping-back");
    drag = null;
    settling = false;
  };

  const goBack = async (d: Drag) => {
    const from = location.href + JSON.stringify(history.state);
    d.back.click();
    if (!d.below) {
      await frames(300, () => !d.moving.isConnected);
      return finish();
    }
    const left = await frames(1000, () => !d.main.isConnected || location.href + JSON.stringify(history.state) !== from);
    reset(d); // the next page may be drawn in the same element
    const { page } = d.below;
    // Lists are read from the phone after the page is shown. The picture stays until they are there, or
    // until the next touch, which should meet the real page.
    if (left && page) {
      touched = false;
      await frames(1500, () => touched || (document.querySelector<HTMLElement>("#root > main")?.offsetHeight ?? 0) >= page.height - 1);
      scrollTo(0, page.scrollY);
      await frames(50, () => false);
    }
    finish();
  };

  const onStart = (e: TouchEvent) => {
    touched = true;
    // A second finger is a pinch: let go of the page.
    if (e.touches.length !== 1) return drag && !settling ? release(false) : void (start = null);
    start = null;
    if (settling || drag) return;
    const { clientX, clientY } = e.touches[0]!;
    const target = e.target as Element;
    const found = pageAt(target);
    if (!found) return;
    // Stops iOS's swipe, but also the tap, so not on something to tap. If iOS takes the touch anyway
    // it is cancelled for us, and our page goes back in place.
    if (clientX < EDGE && !target.closest("button, a, input, textarea, label")) e.preventDefault();
    start = { x: clientX, y: clientY, target, ...found };
  };

  const onMove = (e: TouchEvent) => {
    const t = e.touches[0]!;
    if (!drag) {
      if (!start) return;
      const mx = t.clientX - start.x;
      const my = t.clientY - start.y;
      if (Math.abs(mx) < 10 && Math.abs(my) < 10) return;
      const { main, back, target } = start;
      // Scrolling, going left, or something under the finger already took it (an open Delete button closing).
      if (mx < 10 || mx < Math.abs(my) * 1.3 || e.defaultPrevented || !e.cancelable || !main.isConnected || ownsSideways(target)) {
        start = null;
        return;
      }
      (document.activeElement as HTMLElement | null)?.blur?.();
      start.x = t.clientX; // no jump by the distance it took to decide
      document.documentElement.classList.add("swiping-back");
      drag = begin(main, back);
      trail = [];
    }
    if (settling || !start) return;
    e.preventDefault();
    trail = [...trail.filter((p) => e.timeStamp - p.t < 100), { x: t.clientX, t: e.timeStamp }];
    place(Math.max(0, t.clientX - start.x));
  };

  const release = (back: boolean) => {
    const d = drag!;
    settling = true;
    start = null;
    place(back ? innerWidth : 0, true);
    setTimeout(() => (back ? void goBack(d) : finish()), matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : SETTLE_MS);
  };

  const onEnd = (e: TouchEvent) => {
    if (!drag || settling) {
      start = null;
      return;
    }
    // The browser took over, with its own swipe at the edge: no spring of ours under it.
    if (e.type === "touchcancel") {
      start = null;
      return finish();
    }
    const first = trail[0];
    const last = trail[trail.length - 1];
    // Held still before letting go: no speed left.
    const speed = first && last && e.timeStamp - last.t < 80 ? (last.x - first.x) / Math.max(1, last.t - first.t) : 0;
    release(speed > -FLICK && (speed > FLICK || x > innerWidth * FAR));
  };

  // Non-passive to keep iOS's own swipe out at the edge, and the page from scrolling along.
  document.addEventListener("touchstart", onStart, { passive: false });
  document.addEventListener("touchmove", onMove, { passive: false });
  document.addEventListener("touchend", onEnd);
  document.addEventListener("touchcancel", onEnd);
}

/** The page under the finger and its Back button, if a swipe may go back from here. */
function pageAt(target: Element): { main: HTMLElement; back: HTMLElement } | null {
  // Below a short page the finger is on what holds the page.
  const main = target.closest<HTMLElement>("main") ?? target.querySelector<HTMLElement>("main");
  if (!main || target.closest("[data-no-swipe]") || main.matches("[data-no-swipe]")) return null;
  const modal = target.closest('[aria-modal="true"]');
  if (modal && !modal.contains(main)) return null;
  const back = main.querySelector<HTMLElement>("[data-back]");
  return back && { main, back };
}

/** Whether something under the finger has a use of its own for a sideways drag. */
function ownsSideways(target: Element): boolean {
  if (target.matches("input, textarea") && (target === document.activeElement || target.matches('[type="range"]'))) return true;
  for (let n: Element | null = target; n && n !== document.body; n = n.parentElement) {
    const s = getComputedStyle(n);
    if (s.touchAction === "none") return true;
    if (n.scrollWidth > n.clientWidth && /auto|scroll/.test(s.overflowX)) return true;
  }
  return false;
}

function buildBelow(page: PageBelow | undefined): Below {
  const div = (className: string) => Object.assign(document.createElement("div"), { className });
  const el = div("page-below");
  el.inert = true;
  el.ariaHidden = "true";
  const scroll = div("page-below-scroll");
  const shade = div("page-below-shade");
  const edge = div("page-below-edge");
  el.append(scroll, shade, edge);
  document.body.append(el);
  if (page) {
    const inside = document.createElement("div");
    inside.append(page.main);
    inside.style.cssText = `padding-top:${page.top}px;margin-left:${page.left}px;width:${page.width}px;min-height:${page.scrollY + innerHeight}px`;
    scroll.append(inside);
    scroll.scrollTop = page.scrollY;
    // What was fixed to the screen would scroll along in the picture.
    for (const f of [page.main, ...page.main.querySelectorAll<HTMLElement>(".fixed")]) if (f.matches(".fixed")) f.style.translate = `0 ${page.scrollY}px`;
  }
  return { el, scroll, shade, edge, page };
}

/** Waits, a frame at a time, until `ok` or for `ms`. Says whether it was ok. */
async function frames(ms: number, ok: () => boolean): Promise<boolean> {
  const end = performance.now() + ms;
  while (!ok()) {
    if (performance.now() > end) return false;
    await new Promise((r) => requestAnimationFrame(r));
  }
  return true;
}
