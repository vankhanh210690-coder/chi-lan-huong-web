import type { HTMLAttributes, ReactNode } from "react";
import { cn } from "@/lib/ui/cn";

interface CardProps extends HTMLAttributes<HTMLDivElement> {
  children: ReactNode;
  padded?: boolean;
}

export function Card({ children, padded = true, className, ...rest }: CardProps) {
  return (
    <div
      className={cn(
        "bg-[color:var(--color-surface)] text-[color:var(--color-text-primary)] rounded-[14px]",
        "border border-[color:var(--color-border)]",
        "shadow-[0_1px_2px_rgba(40,35,49,0.04),0_4px_12px_rgba(105,38,138,0.05)]",
        padded && "p-5 sm:p-6",
        className,
      )}
      {...rest}
    >
      {children}
    </div>
  );
}

interface CardHeaderProps {
  title: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  className?: string;
}

export function CardHeader({ title, description, actions, className }: CardHeaderProps) {
  return (
    <div className={cn("flex items-start justify-between gap-4 mb-4", className)}>
      <div className="min-w-0">
        <h2 className="text-[18px] font-semibold text-[color:var(--color-text-primary)]">
          {title}
        </h2>
        {description && (
          <p className="mt-1 text-[14px] text-[color:var(--color-text-muted)]">{description}</p>
        )}
      </div>
      {actions && <div className="flex-shrink-0">{actions}</div>}
    </div>
  );
}
