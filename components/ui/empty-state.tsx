import type { ReactNode } from "react";

interface EmptyStateProps {
  title: ReactNode;
  description?: ReactNode;
  action?: ReactNode;
}

export function EmptyState({ title, description, action }: EmptyStateProps) {
  return (
    <div className="rounded-[14px] border border-dashed border-[color:var(--color-border)] bg-[color:var(--color-surface)] p-8 text-center flex flex-col items-center gap-3">
      <p className="text-[16px] font-semibold text-[color:var(--color-text-primary)]">{title}</p>
      {description && (
        <p className="text-[14px] text-[color:var(--color-text-muted)] max-w-md">{description}</p>
      )}
      {action && <div className="mt-2">{action}</div>}
    </div>
  );
}
