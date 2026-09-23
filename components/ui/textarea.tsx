import type { TextareaHTMLAttributes } from "react";
import { forwardRef } from "react";
import { cn } from "@/lib/ui/cn";

interface TextareaProps extends TextareaHTMLAttributes<HTMLTextAreaElement> {
  invalid?: boolean;
}

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaProps>(function Textarea(
  { className, invalid, rows = 4, ...rest },
  ref,
) {
  return (
    <textarea
      ref={ref}
      rows={rows}
      aria-invalid={invalid || undefined}
      className={cn(
        "block w-full rounded-[10px] bg-white px-4 py-3 text-[16px]",
        "border border-[color:var(--color-border)]",
        "placeholder:text-[color:var(--color-text-muted)]",
        "focus:border-[color:var(--color-brand-navy)]",
        "focus-visible:outline-2 focus-visible:outline-offset-2",
        "focus-visible:outline-[color:var(--color-focus-ring)]",
        "disabled:bg-[color:var(--color-bg)] disabled:cursor-not-allowed",
        "resize-y min-h-[96px]",
        invalid && "border-[color:var(--color-danger)]",
        className,
      )}
      {...rest}
    />
  );
});
