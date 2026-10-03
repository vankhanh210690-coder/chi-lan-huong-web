import type { ReactNode } from "react";
import { cn } from "@/lib/ui/cn";

type Tone = "info" | "success" | "warning" | "danger";

interface AlertProps {
  tone?: Tone;
  title?: ReactNode;
  children?: ReactNode;
  className?: string;
  role?: "alert" | "status";
}

const tones: Record<Tone, { bg: string; border: string; text: string; icon: string }> = {
  info: {
    bg: "bg-[color:var(--color-primary-soft)]",
    border: "border-[color:var(--color-border)]",
    text: "text-[color:var(--color-primary)]",
    icon: "ⓘ",
  },
  success: {
    bg: "bg-[#E6F4EC]",
    border: "border-[#C5E5D2]",
    text: "text-[color:var(--color-success-text)]",
    icon: "✓",
  },
  warning: {
    bg: "bg-[#FBEEDD]",
    border: "border-[#EFD3AA]",
    text: "text-[color:var(--color-warning-text)]",
    icon: "⚠",
  },
  danger: {
    bg: "bg-[#FBE5E7]",
    border: "border-[#EFC0C6]",
    text: "text-[color:var(--color-danger-text)]",
    icon: "!",
  },
};

export function Alert({ tone = "info", title, children, className, role }: AlertProps) {
  const t = tones[tone];
  const inferredRole = role ?? (tone === "danger" ? "alert" : "status");
  return (
    <div
      role={inferredRole}
      className={cn("rounded-[10px] border p-4 flex gap-3", t.bg, t.border, className)}
    >
      <span aria-hidden="true" className={cn("mt-0.5 text-[16px] font-semibold", t.text)}>
        {t.icon}
      </span>
      <div className="min-w-0 flex-1">
        {title && <p className={cn("font-semibold text-[15px]", t.text)}>{title}</p>}
        {children && (
          <div className="text-[14px] text-[color:var(--color-text-primary)] mt-1">{children}</div>
        )}
      </div>
    </div>
  );
}
