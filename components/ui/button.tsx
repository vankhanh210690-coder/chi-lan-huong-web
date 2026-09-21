import type { ButtonHTMLAttributes, ReactNode } from "react";
import { cn } from "@/lib/ui/cn";

type Variant = "primary" | "secondary" | "ghost" | "danger";
type Size = "md" | "lg";

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  size?: Size;
  fullWidth?: boolean;
  loading?: boolean;
  loadingText?: string;
  leadingIcon?: ReactNode;
}

const base =
  "inline-flex items-center justify-center gap-2 rounded-[10px] font-medium " +
  "transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 " +
  "focus-visible:outline-[color:var(--color-focus-ring)] " +
  "disabled:cursor-not-allowed disabled:opacity-60 " +
  "min-h-[44px] px-5 text-[16px]";

const sizes: Record<Size, string> = {
  md: "min-h-[44px] px-5 text-[16px]",
  lg: "min-h-[48px] px-6 text-[17px]",
};

const variants: Record<Variant, string> = {
  primary:
    "bg-[color:var(--color-brand-navy)] text-white " +
    "hover:bg-[color:var(--color-brand-navy-hover)] " +
    "active:bg-[color:var(--color-brand-navy-active)]",
  secondary:
    "bg-white text-[color:var(--color-brand-navy)] " +
    "border border-[color:var(--color-brand-navy)] " +
    "hover:bg-[color:var(--color-bg)]",
  ghost:
    "bg-transparent text-[color:var(--color-text-primary)] " + "hover:bg-[color:var(--color-bg)]",
  danger:
    "bg-[color:var(--color-danger)] text-white " + "hover:bg-[color:var(--color-danger-hover)]",
};

export function Button({
  variant = "primary",
  size = "md",
  fullWidth = false,
  loading = false,
  loadingText,
  leadingIcon,
  className,
  children,
  disabled,
  type = "button",
  ...rest
}: ButtonProps) {
  return (
    <button
      type={type}
      className={cn(base, sizes[size], variants[variant], fullWidth && "w-full", className)}
      aria-busy={loading || undefined}
      disabled={disabled || loading}
      {...rest}
    >
      {loading ? (
        <>
          <span
            aria-hidden="true"
            className="inline-block h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent"
          />
          <span>{loadingText ?? children}</span>
        </>
      ) : (
        <>
          {leadingIcon && (
            <span aria-hidden="true" className="inline-flex">
              {leadingIcon}
            </span>
          )}
          <span>{children}</span>
        </>
      )}
    </button>
  );
}
