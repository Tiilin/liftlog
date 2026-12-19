import { useState, useSyncExternalStore } from "react";
import { Sheet } from "./sheet";

/**
 * App-styled replacements for window.confirm / alert / prompt (issue #98), which on iOS show
 * a system alert that doesn't match the app. Promise-based so call sites stay one line;
 * `<DialogHost />` (mounted once in main.tsx) renders whichever is open.
 */

type Base = { title: string; message?: string };
export type ConfirmOptions = Base & { confirmLabel: string; cancelLabel?: string; destructive?: boolean };
export type AlertOptions = Base & { okLabel?: string };
export type PromptOptions = Base & { defaultValue?: string; confirmLabel?: string; placeholder?: string };

type Open =
  | ({ kind: "confirm"; resolve: (ok: boolean) => void } & ConfirmOptions)
  | ({ kind: "alert"; resolve: () => void } & AlertOptions)
  | ({ kind: "prompt"; resolve: (value: string | null) => void } & PromptOptions);

let open: (Open & { id: number }) | null = null;
let nextId = 0;
const listeners = new Set<() => void>();
function show(next: Open) {
  // Only one at a time: a new one cancels the previous.
  cancel();
  open = { ...next, id: ++nextId };
  listeners.forEach((l) => l());
}
function close() {
  open = null;
  listeners.forEach((l) => l());
}
function cancel() {
  const o = open;
  if (!o) return;
  close();
  if (o.kind === "confirm") o.resolve(false);
  else if (o.kind === "prompt") o.resolve(null);
  else o.resolve();
}

export const confirmDialog = (o: ConfirmOptions) => new Promise<boolean>((resolve) => show({ kind: "confirm", resolve, ...o }));
export const alertDialog = (o: AlertOptions) => new Promise<void>((resolve) => show({ kind: "alert", resolve, ...o }));
export const promptDialog = (o: PromptOptions) => new Promise<string | null>((resolve) => show({ kind: "prompt", resolve, ...o }));

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

const BTN = "w-full rounded-xl px-4 py-3.5 text-base font-semibold active:opacity-80";

export function DialogHost() {
  const o = useSyncExternalStore(subscribe, () => open);
  if (!o) return null;
  return <DialogSheet key={o.id} o={o} />;
}

function DialogSheet({ o }: { o: Open }) {
  const [value, setValue] = useState(o.kind === "prompt" ? (o.defaultValue ?? "") : "");
  const ok = () => {
    close();
    if (o.kind === "confirm") o.resolve(true);
    else if (o.kind === "prompt") o.resolve(value);
    else o.resolve();
  };
  const okLabel = o.kind === "confirm" ? o.confirmLabel : o.kind === "prompt" ? (o.confirmLabel ?? "Save") : (o.okLabel ?? "OK");
  const destructive = o.kind === "confirm" && o.destructive;
  return (
    <Sheet role="alertdialog" label={o.title} onClose={cancel}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          ok();
        }}
        className="flex flex-col gap-2 pb-1"
      >
        <h2 className="px-1 text-lg font-bold">{o.title}</h2>
        {o.message && <p className="px-1 text-sm text-muted">{o.message}</p>}
        {o.kind === "prompt" && (
          <input
            data-autofocus
            aria-label={o.title}
            value={value}
            placeholder={o.placeholder}
            onChange={(e) => setValue(e.target.value)}
            className="mt-1 rounded-xl bg-surface-2 px-4 py-3 text-base outline-none focus:ring-2 focus:ring-accent"
          />
        )}
        <button type="submit" className={`mt-3 ${BTN} ${destructive ? "bg-danger text-white" : "bg-accent text-white"}`}>
          {okLabel}
        </button>
        {o.kind !== "alert" && (
          <button type="button" onClick={cancel} className={`${BTN} bg-surface-2 text-fg`}>
            {(o.kind === "confirm" && o.cancelLabel) || "Cancel"}
          </button>
        )}
      </form>
    </Sheet>
  );
}
