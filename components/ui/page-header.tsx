"use client";

import type { ReactNode } from "react";
import { AdminPageHeader } from "@/components/shell/admin-shell-v2";
import { useUiSkin } from "./ui-skin";

interface PageHeaderProps {
  title: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
}

/**
 * Tiêu đề trang. Trong khung V3 (admin · giáo viên · học viên) nhường cho
 * `AdminPageHeader` (breadcrumb + h1 trên nền lụa tím); ngoài khung giữ kiểu
 * cũ trên nền sáng.
 */
export function PageHeader({ title, description, actions }: PageHeaderProps) {
  const skin = useUiSkin();
  if (skin !== "default") {
    return <AdminPageHeader title={title} description={description} actions={actions} />;
  }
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
