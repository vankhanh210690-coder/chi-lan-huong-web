import type { ReactNode } from "react";

interface PageHeaderProps {
  title: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
}

export function PageHeader({ title, description, actions }: PageHeaderProps) {
  return (
    <header className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between mb-6">
      <div className="min-w-0">
        <h1 className="text-[24px] sm:text-[28px] font-semibold text-[color:var(--color-text-primary)] leading-tight">
          {title}
        </h1>
        {description && (
          <p className="mt-1 text-[15px] text-[color:var(--color-text-muted)] max-w-2xl">
            {description}
          </p>
        )}
      </div>
      {actions && <div className="flex-shrink-0">{actions}</div>}
    </header>
  );
}
