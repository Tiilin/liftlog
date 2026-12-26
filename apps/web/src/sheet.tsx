import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { CheckIcon, SearchIcon } from "./icons";

/**
 * App-styled bottom sheets that replace native `<select>` menus (issue #79), which on iOS
 * open the system picker or context menu and don't match the rest of the app.
 */

export type SheetItem<T> = {
  value: T;
  label: string;
  icon?: ReactNode;
  /** Red, for remove/delete. */
  destructive?: boolean;
  /** Shows a check and is announced as the current choice. Leave undefined for plain actions. */
  checked?: boolean;
};
export type SheetSection<T> = { title?: string; items: SheetItem<T>[] };

/** How far (px) or how fast (px/ms) a downward drag must go to close the sheet. */
const CLOSE_DISTANCE = 96;
const CLOSE_VELOCITY = 0.5;

/**
 * Backdrop + panel with a grab handle. Closes on backdrop tap, Escape, or a swipe down
 * (from the handle, or from the content when it is scrolled to the top).
 */
export function Sheet({
  label,
  title,
  onClose,
  children,
  role = "dialog",
}: {
  label: string;
  title?: string;
  onClose: () => void;
  children: ReactNode;
  /** `alertdialog` for confirmations (dialog.tsx). */
  role?: "dialog" | "alertdialog";
}) {
  const panel = useRef<HTMLDivElement>(null);
  const backdrop = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  useLayoutEffect(() => {
    close.current = onClose;
  });

  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    const first =
      panel.current?.querySelector<HTMLElement>("[data-autofocus]") ??
      panel.current?.querySelector<HTMLElement>('[aria-checked="true"]') ??
      panel.current?.querySelector<HTMLElement>("button");
    first?.focus({ preventScroll: true });
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        close.current();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      opener?.focus?.({ preventScroll: true });
    };
  }, []);

  // Swipe down to close. Native listeners: touchmove must be non-passive to stop the page
  // from scrolling or bouncing while the sheet follows the finger.
  useEffect(() => {
    const el = panel.current;
    if (!el) return;
    let start: { x: number; y: number; t: number } | null = null;
    let dragging = false;
    let dy = 0;
    const setOffset = (y: number, animate: boolean) => {
      el.style.transition = animate ? "transform 0.2s ease-out" : "none";
      el.style.transform = y ? `translateY(${y}px)` : "";
      if (backdrop.current) backdrop.current.style.opacity = String(Math.max(0, 1 - y / (el.offsetHeight || 1)));
    };
    const onStart = (e: TouchEvent) => {
      const target = e.target as HTMLElement;
      // Leave text fields and anything that scrolls sideways (e.g. plate chips) alone.
      if (e.touches.length !== 1 || target.closest("input, textarea, [data-no-swipe]")) return;
      // Inside a list that is scrolled down, a downward drag scrolls it back up instead.
      for (let n: HTMLElement | null = target; n && n !== el; n = n.parentElement) if (n.scrollTop > 0) return;
      start = { x: e.touches[0]!.clientX, y: e.touches[0]!.clientY, t: e.timeStamp };
      dragging = false;
      dy = 0;
    };
    const onMove = (e: TouchEvent) => {
      if (!start) return;
      const t = e.touches[0]!;
      const mx = t.clientX - start.x;
      const my = t.clientY - start.y;
      if (!dragging) {
        if (Math.abs(mx) < 8 && Math.abs(my) < 8) return;
        // Up, or mostly sideways: a normal scroll, not a dismiss.
        if (my <= 0 || Math.abs(mx) > Math.abs(my)) {
          start = null;
          return;
        }
        dragging = true;
      }
      e.preventDefault();
      dy = Math.max(0, my);
      setOffset(dy, false);
    };
    const onEnd = (e: TouchEvent) => {
      if (!start) return;
      const velocity = dy / Math.max(1, e.timeStamp - start.t);
      const wasDragging = dragging;
      start = null;
      dragging = false;
      if (!wasDragging) return;
      if (dy > CLOSE_DISTANCE || velocity > CLOSE_VELOCITY) {
        setOffset(el.offsetHeight, true);
        window.setTimeout(() => close.current(), 180);
      } else {
        setOffset(0, true);
      }
    };
    el.addEventListener("touchstart", onStart, { passive: true });
    el.addEventListener("touchmove", onMove, { passive: false });
    el.addEventListener("touchend", onEnd);
    el.addEventListener("touchcancel", onEnd);
    return () => {
      el.removeEventListener("touchstart", onStart);
      el.removeEventListener("touchmove", onMove);
      el.removeEventListener("touchend", onEnd);
      el.removeEventListener("touchcancel", onEnd);
    };
  }, []);

  // Portal so a sheet opened inside another sheet or a transformed card isn't clipped.
  return createPortal(
    <div role={role} aria-modal="true" aria-label={label} className="fixed inset-0 z-40 flex items-end">
      <div
        ref={backdrop}
        aria-hidden="true"
        className="sheet-backdrop absolute inset-0 bg-black/60"
        onClick={(e) => {
          // A portal still bubbles React events to its owner, e.g. a sheet opened from the exercise picker.
          e.stopPropagation();
          close.current();
        }}
      />
      <div
        ref={panel}
        className="sheet-panel relative mx-auto flex max-h-[85dvh] w-full max-w-md flex-col rounded-t-3xl bg-surface px-4 pt-2"
        style={{ paddingBottom: "calc(env(safe-area-inset-bottom) + 1rem)" }}
        onClick={(e) => e.stopPropagation()}
      >
        <div aria-hidden="true" className="-mx-4 -mt-2 mb-1 flex shrink-0 justify-center pb-2 pt-2">
          <div className="h-1.5 w-10 rounded-full bg-border" />
        </div>
        {title && <h2 className="mb-3 px-1 text-lg font-bold">{title}</h2>}
        <div className="-mx-4 overflow-y-auto overscroll-contain px-4">{children}</div>
      </div>
    </div>,
    document.body,
  );
}

/** A sheet of grouped rows (Hevy-style): actions, or choices where the current one is checked. */
export function MenuSheet<T>({
  label,
  title,
  sections,
  search,
  onSelect,
  onClose,
}: {
  label: string;
  title?: string;
  sections: SheetSection<T>[];
  /** Label of a search field above the rows, for long lists. */
  search?: string;
  onSelect: (value: T) => void;
  onClose: () => void;
}) {
  const [query, setQuery] = useState("");
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const shown = sections.map((s) => ({ ...s, items: s.items.filter((it) => words.every((w) => it.label.toLowerCase().includes(w))) })).filter((s) => s.items.length);
  return (
    <Sheet label={label} title={title} onClose={onClose}>
      {search && (
        <label className="sticky top-0 z-10 mb-3 flex items-center gap-2 rounded-xl bg-surface-2 px-3 text-muted ring-4 ring-surface">
          <SearchIcon />
          <input type="search" aria-label={search} placeholder={search} value={query} onChange={(e) => setQuery(e.target.value)} className="w-full bg-transparent py-3 text-base text-fg outline-none placeholder:text-muted" />
        </label>
      )}
      {/* As tall with few hits as with many, so the field stays above the keyboard. */}
      <div role="menu" aria-label={label} className={`flex flex-col gap-4 ${search ? "min-h-[60dvh]" : ""}`}>
        {!shown.length && <p className="px-1 text-muted">Nothing found.</p>}
        {shown.map((s, i) => (
          <div key={i} role="group" aria-label={s.title}>
            {s.title && <p className="mb-1.5 px-1 text-xs font-semibold uppercase tracking-wide text-muted">{s.title}</p>}
            <div className="flex flex-col divide-y divide-border overflow-hidden rounded-2xl bg-surface-2">
              {s.items.map((it) => (
                <button
                  key={String(it.value)}
                  type="button"
                  role={it.checked === undefined ? "menuitem" : "menuitemradio"}
                  aria-checked={it.checked}
                  onClick={() => {
                    onClose();
                    onSelect(it.value);
                  }}
                  className={`flex min-h-12 items-center gap-3 px-4 py-3 text-left text-base active:bg-border ${it.destructive ? "text-danger" : "text-fg"}`}
                >
                  {it.icon && <span className="flex w-6 shrink-0 justify-center">{it.icon}</span>}
                  <span className="min-w-0 flex-1">{it.label}</span>
                  {it.checked && <span className="shrink-0 text-accent"><CheckIcon /></span>}
                </button>
              ))}
            </div>
          </div>
        ))}
      </div>
    </Sheet>
  );
}

/**
 * A button that opens a MenuSheet: the drop-in replacement for a `<select>`. The trigger's
 * look comes from `className` and `children`; `label` names both the button and the sheet.
 */
export function SheetSelect<T>({
  id,
  label,
  title,
  sections,
  search,
  onSelect,
  className = "",
  children,
}: {
  id?: string;
  label: string;
  title?: string;
  sections: SheetSection<T>[];
  search?: string;
  onSelect: (value: T) => void;
  className?: string;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button id={id} type="button" aria-label={label} aria-haspopup="dialog" aria-expanded={open} onClick={() => setOpen(true)} className={className}>
        {children}
      </button>
      {open && (
        <MenuSheet label={label} title={title} sections={sections} search={search} onSelect={onSelect} onClose={() => setOpen(false)} />
      )}
    </>
  );
}

/** Choices for a single-value picker: marks the current one. */
export function choices<T>(values: readonly T[], current: T, label: (v: T) => string): SheetItem<T>[] {
  return values.map((v) => ({ value: v, label: label(v), checked: v === current }));
}

/** Look of a picker that shows its current value, like a form field. */
export const FIELD = "inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-surface-2 px-3 py-2 text-base active:bg-border";
