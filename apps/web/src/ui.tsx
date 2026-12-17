import type { ButtonHTMLAttributes, ReactNode } from "react";

export function Button({
  variant = "primary",
  className = "",
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: "primary" | "secondary" | "ghost" }) {
  const styles = {
    primary: "bg-accent active:bg-accent-strong text-white",
    secondary: "bg-surface-2 active:bg-border text-white",
    ghost: "text-muted active:text-white",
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
