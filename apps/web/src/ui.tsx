import { useLayoutEffect, useRef, useState, type ButtonHTMLAttributes, type ReactNode } from "react";

/** Class names for `<input type="checkbox" role="switch">`. */
export const SWITCH =
  "h-6 w-11 shrink-0 cursor-pointer appearance-none rounded-full bg-surface-2 transition before:block before:h-5 before:w-5 before:translate-x-0.5 before:rounded-full before:bg-white before:shadow before:transition checked:bg-emerald-500 checked:before:translate-x-[1.375rem] disabled:opacity-40";

export function Button({
  variant = "primary",
  className = "",
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: "primary" | "secondary" | "ghost" }) {
  const styles = {
    primary: "bg-accent active:bg-accent-strong text-white",
    secondary: "bg-surface-2 active:bg-border text-fg",
    ghost: "text-muted active:text-fg",
  }[variant];
  return (
    <button
      className={`w-full rounded-xl px-4 py-3.5 text-base font-semibold transition disabled:opacity-50 ${styles} ${className}`}
      {...props}
    />
  );
}

export function Card({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <div className={`rounded-2xl bg-surface p-5 ${className}`}>{children}</div>;
}

/**
 * Auto-growing note input (Hevy-style "Add notes here…").
 * `onChange` fires on every keystroke (editor drafts); `onCommit` fires on blur
 * with the final text (direct writes, e.g. during a workout).
 */
export function NoteField({
  label,
  value,
  onChange,
  onCommit,
  placeholder = "Add notes here…",
  className = "",
  autoFocus = false,
  onBlur,
}: {
  label: string;
  value: string;
  onChange?: (v: string) => void;
  onCommit?: (v: string) => void;
  placeholder?: string;
  className?: string;
  autoFocus?: boolean;
  /** Called with the final text when the field loses focus. */
  onBlur?: (v: string) => void;
}) {
  const [text, setText] = useState(value);
  const [focused, setFocused] = useState(false);
  const ref = useRef<HTMLTextAreaElement>(null);
  // Follow outside changes (e.g. sync) unless the user is typing.
  if (!focused && text !== value) setText(value);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${el.scrollHeight}px`;
  }, [text]);
  return (
    <textarea
      ref={ref}
      aria-label={label}
      rows={1}
      value={text}
      placeholder={placeholder}
      onFocus={() => setFocused(true)}
      onChange={(e) => {
        setText(e.target.value);
        onChange?.(e.target.value);
      }}
      autoFocus={autoFocus}
      onBlur={() => {
        setFocused(false);
        if (text !== value) onCommit?.(text);
        onBlur?.(text);
      }}
      className={`w-full resize-none overflow-hidden rounded-lg bg-transparent px-1 py-1 text-sm text-note outline-none placeholder:text-muted/70 focus:bg-surface-2 focus:ring-2 focus:ring-accent ${className}`}
    />
  );
}

/**
 * Covers the strip behind the iPhone status bar in the installed app, where the page scrolls under
 * the clock and battery. Pair it with a bar that sticks at `top-[env(safe-area-inset-top)]`: at
 * `top-0` the bar would slide under the status bar and its buttons could not be tapped.
 */
export function StatusBarFill() {
  return <div aria-hidden="true" className="fixed inset-x-0 top-0 z-20 h-[env(safe-area-inset-top)] bg-bg" />;
}
