import type { ReactNode } from "react";
import { cn } from "@/lib/ui/cn";

interface ValidationMessageProps {
  tone?: "danger" | "warning" | "success" | "muted";
  children: ReactNode;
  id?: string;
  className?: string;
}

const tones = {
  danger: "text-[color:var(--color-danger)]",
  warning: "text-[color:var(--color-warning)]",
  success: "text-[color:var(--color-success)]",
  muted: "text-[color:var(--color-text-muted)]",
};

const icons = {
  danger: "⚠",
  warning: "⚠",
  success: "✓",
  muted: "•",
};

export function ValidationMessage({
  tone = "danger",
  children,
  id,
  className,
}: ValidationMessageProps) {
  return (
    <p
      id={id}
      role={tone === "danger" ? "alert" : undefined}
      className={cn("text-[13px] flex items-start gap-1.5", tones[tone], className)}
    >
      <span aria-hidden="true">{icons[tone]}</span>
      <span>{children}</span>
    </p>
  );
}
