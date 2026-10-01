import type { ReactNode } from "react";
import { cn } from "@/lib/ui/cn";

type Tone = "neutral" | "info" | "success" | "warning" | "danger";

interface StatusBadgeProps {
  tone?: Tone;
  icon?: ReactNode;
  children: ReactNode;
  className?: string;
}

const tones: Record<Tone, string> = {
  neutral:
    "bg-[color:var(--color-bg)] text-[color:var(--color-text-primary)] " +
    "border-[color:var(--color-border)]",
  info: "bg-[color:var(--color-primary-soft)] text-[color:var(--color-primary)] border-[color:var(--color-border)]",
  success: "bg-[#E6F4EC] text-[color:var(--color-success-text)] border-[#C5E5D2]",
  warning: "bg-[#FBEEDD] text-[color:var(--color-warning-text)] border-[#EFD3AA]",
  danger: "bg-[#FBE5E7] text-[color:var(--color-danger-text)] border-[#EFC0C6]",
};

const toneIcons: Record<Tone, string> = {
  neutral: "•",
  info: "ⓘ",
  success: "✓",
  warning: "⚠",
  danger: "!",
};

export function StatusBadge({ tone = "neutral", icon, children, className }: StatusBadgeProps) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1",
        "text-[13px] font-medium",
        tones[tone],
        className,
      )}
    >
      <span aria-hidden="true" className="inline-flex text-[12px]">
        {icon ?? toneIcons[tone]}
      </span>
      <span>{children}</span>
    </span>
  );
}
