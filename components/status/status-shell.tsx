import type { ReactNode } from "react";
import { Card } from "@/components/ui/card";

interface StatusShellProps {
  eyebrow?: string;
  title: string;
  description: ReactNode;
  actions?: ReactNode;
  tone?: "info" | "warning" | "danger";
}

const toneAccent: Record<NonNullable<StatusShellProps["tone"]>, string> = {
  info: "text-[color:var(--color-brand-navy)]",
  warning: "text-[color:var(--color-warning)]",
  danger: "text-[color:var(--color-danger)]",
};

export function StatusShell({
  eyebrow,
  title,
  description,
  actions,
  tone = "info",
}: StatusShellProps) {
  return (
    <div className="min-h-screen flex flex-col bg-[color:var(--color-bg)]">
      <main className="flex-1 flex items-center justify-center px-4 py-10 md:py-16">
        <Card padded className="w-full max-w-lg flex flex-col gap-4 text-left">
          {eyebrow && (
            <p className={`text-[13px] font-medium uppercase tracking-wide ${toneAccent[tone]}`}>
              {eyebrow}
            </p>
          )}
          <h1 className="text-[22px] sm:text-[24px] font-semibold text-[color:var(--color-text-primary)]">
            {title}
          </h1>
          <div className="text-[15px] text-[color:var(--color-text-primary)] leading-relaxed">
            {description}
          </div>
          {actions && <div className="flex flex-col gap-2 pt-2 sm:flex-row">{actions}</div>}
        </Card>
      </main>
      <footer className="px-6 py-4 text-center text-[12px] text-[color:var(--color-text-muted)]">
        Hệ thống nội bộ.
      </footer>
    </div>
  );
}
