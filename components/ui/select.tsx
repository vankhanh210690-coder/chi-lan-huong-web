import type { SelectHTMLAttributes } from "react";
import { forwardRef } from "react";
import { cn } from "@/lib/ui/cn";

interface SelectProps extends SelectHTMLAttributes<HTMLSelectElement> {
  invalid?: boolean;
}

export const Select = forwardRef<HTMLSelectElement, SelectProps>(function Select(
  { className, invalid, children, ...rest },
  ref,
) {
  return (
    <select
      ref={ref}
      aria-invalid={invalid || undefined}
      className={cn(
        "block w-full appearance-none rounded-[10px] bg-white pl-4 pr-10 min-h-[44px] text-[16px]",
        "border border-[color:var(--color-border)]",
        "focus:border-[color:var(--color-brand-navy)]",
        "focus-visible:outline-2 focus-visible:outline-offset-2",
        "focus-visible:outline-[color:var(--color-focus-ring)]",
        "disabled:bg-[color:var(--color-bg)] disabled:cursor-not-allowed",
        "bg-[url('data:image/svg+xml;utf8,<svg xmlns=%22http://www.w3.org/2000/svg%22 viewBox=%220 0 20 20%22 fill=%22none%22 stroke=%22%23445A6B%22 stroke-width=%221.5%22><path d=%22M5 8l5 5 5-5%22/></svg>')] bg-no-repeat bg-[position:right_0.75rem_center] bg-[length:1rem]",
        invalid && "border-[color:var(--color-danger)]",
        className,
      )}
      {...rest}
    >
      {children}
    </select>
  );
});
