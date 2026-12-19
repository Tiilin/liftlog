import { useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { CheckIcon } from "./icons";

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

/** Backdrop + panel with a grab handle. Closes on backdrop tap and Escape. */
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
  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    const first =
      panel.current?.querySelector<HTMLElement>("input") ??
      panel.current?.querySelector<HTMLElement>('[aria-checked="true"]') ??
      panel.current?.querySelector<HTMLElement>("button");
    first?.focus({ preventScroll: true });
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        onClose();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      opener?.focus?.({ preventScroll: true });
    };
    // Focus once on open; onClose may change identity on every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // Portal so a sheet opened inside another sheet or a transformed card isn't clipped.
  return createPortal(
    <div
      role={role}
      aria-modal="true"
      aria-label={label}
      className="sheet-backdrop fixed inset-0 z-40 flex items-end bg-black/60"
      onClick={(e) => {
        // A portal still bubbles React events to its owner, e.g. a sheet opened from the exercise picker.
        e.stopPropagation();
        onClose();
      }}
    >
      <div
        ref={panel}
        className="sheet-panel mx-auto flex max-h-[85dvh] w-full max-w-md flex-col rounded-t-3xl bg-surface px-4 pt-2"
        style={{ paddingBottom: "calc(env(safe-area-inset-bottom) + 1rem)" }}
        onClick={(e) => e.stopPropagation()}
      >
        <div aria-hidden="true" className="mx-auto mb-3 h-1.5 w-10 shrink-0 rounded-full bg-border" />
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
  onSelect,
  onClose,
}: {
  label: string;
  title?: string;
  sections: SheetSection<T>[];
  onSelect: (value: T) => void;
  onClose: () => void;
}) {
  return (
    <Sheet label={label} title={title} onClose={onClose}>
      <div role="menu" aria-label={label} className="flex flex-col gap-4">
        {sections.map((s, i) => (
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
  onSelect,
  className = "",
  children,
}: {
  id?: string;
  label: string;
  title?: string;
  sections: SheetSection<T>[];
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
        <MenuSheet label={label} title={title} sections={sections} onSelect={onSelect} onClose={() => setOpen(false)} />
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
