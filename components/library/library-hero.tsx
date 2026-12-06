"use client";

import type { ReactNode } from "react";
import Link from "next/link";

import { useShellConfig } from "@/components/shell/shell-config";

interface LibraryHeroProps {
  title?: string;
  /** Dòng tên miền nhỏ góc phải thanh breadcrumb (desktop). */
  subtitle?: string;
  /**
   * @deprecated Từ V3 (06/12/2026) logo đã nằm ở sidebar của shell — hero
   * không hiển thị logo nữa. Giữ prop để không vỡ chỗ gọi cũ.
   */
  logoSrc?: string;
  /** Mục cuối của breadcrumb (mặc định = nhãn menu "Bài giảng"). */
  breadcrumb?: ReactNode;
  /** Mô tả ngắn dưới tiêu đề. */
  description?: ReactNode;
  /** Nút thao tác bên phải tiêu đề (vd. "+ Tạo bài giảng"). */
  actions?: ReactNode;
}

/**
 * Hero của Thư viện Học liệu — skin V3 (06/12/2026).
 *
 * Trước đây là khối tím có logo LH lớn ở giữa. Nay shell V3 đã có logo ở
 * sidebar nên hero chỉ còn là header trang trên nền tím, cùng cấu trúc với
 * `AdminPageHeader`: breadcrumb (gốc theo không gian) → h1 → mô tả, nút thao
 * tác căn phải (desktop) hoặc xuống dòng full-width (mobile).
 */
export function LibraryHero({
  title = "Học liệu Tiếng Anh",
  subtitle = "levienlanhuong.com",
  breadcrumb = "Bài giảng",
  description,
  actions,
}: LibraryHeroProps) {
  return (
    <LibraryPageHead
      title={title}
      site={subtitle}
      breadcrumb={breadcrumb}
      description={description}
      aside={actions ? <div className="flex flex-wrap gap-3 lg:pb-1">{actions}</div> : null}
    />
  );
}

/**
 * Header trang thư viện dùng chung cho `LibraryHero` (giáo viên) và
 * `LibraryHeroCompact` (học viên). Markup + class trùng `AdminPageHeader`
 * (`admin-v2__page-head`, `admin-v2__h1`…) để ba không gian nhìn như một,
 * nhưng cho phép gắn `id` vào h1 (header `aria-labelledby`).
 */
export function LibraryPageHead({
  titleId,
  title,
  site,
  breadcrumb,
  description,
  aside,
}: {
  titleId?: string;
  title: string;
  site?: string;
  breadcrumb?: ReactNode;
  description?: ReactNode;
  aside?: ReactNode;
}) {
  const config = useShellConfig();
  return (
    <header aria-labelledby={titleId} className="admin-v2__page-head">
      <div className="admin-v2__topbar">
        <nav className="admin-v2__breadcrumb" aria-label="Vị trí">
          <Link href={config.homeHref}>{config.rootLabel}</Link>
          <span aria-hidden="true">/</span>
          {typeof breadcrumb === "string" || breadcrumb === undefined ? (
            <span aria-current="page">{breadcrumb ?? title}</span>
          ) : (
            breadcrumb
          )}
        </nav>
        {site && (
          <span className="admin-v2__site hidden text-[13px] tracking-[0.18em] uppercase lg:inline">
            {site}
          </span>
        )}
      </div>
      <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div className="min-w-0 flex-1">
          <h1 id={titleId} className="admin-v2__h1">
            {title}
          </h1>
          {description && <p className="admin-v2__subtitle">{description}</p>}
        </div>
        {aside}
      </div>
    </header>
  );
}
