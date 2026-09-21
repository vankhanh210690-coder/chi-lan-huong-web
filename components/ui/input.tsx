import type { InputHTMLAttributes } from "react";
import { forwardRef } from "react";
import { cn } from "@/lib/ui/cn";

interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
  invalid?: boolean;
}

export const Input = forwardRef<HTMLInputElement, InputProps>(function Input(
  { className, invalid, ...rest },
  ref,
) {
  return (
    <input
      ref={ref}
      aria-invalid={invalid || undefined}
      className={cn(
        "block w-full rounded-[10px] bg-white px-4 min-h-[44px] text-[16px]",
        "border border-[color:var(--color-border)]",
        "placeholder:text-[color:var(--color-text-muted)]",
        "focus:border-[color:var(--color-brand-navy)]",
        "focus-visible:outline-2 focus-visible:outline-offset-2",
        "focus-visible:outline-[color:var(--color-focus-ring)]",
        "disabled:bg-[color:var(--color-bg)] disabled:cursor-not-allowed",
        invalid && "border-[color:var(--color-danger)]",
        className,
      )}
      {...rest}
    />
  );
});
