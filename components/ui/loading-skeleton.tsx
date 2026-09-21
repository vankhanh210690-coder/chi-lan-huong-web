import { cn } from "@/lib/ui/cn";

interface LoadingSkeletonProps {
  className?: string;
  ariaLabel?: string;
}

export function LoadingSkeleton({ className, ariaLabel = "Đang tải" }: LoadingSkeletonProps) {
  return (
    <div
      role="status"
      aria-live="polite"
      aria-label={ariaLabel}
      className={cn("animate-pulse rounded-[10px] bg-[color:var(--color-border)]/60", className)}
    />
  );
}
