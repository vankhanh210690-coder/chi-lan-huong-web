import type { ReactNode } from "react";

import { AdminIcon } from "@/components/shell/admin-icons";

import { LibraryPageHead } from "./library-hero";

interface LibraryHeroCompactProps {
  /** Dòng tên miền nhỏ góc phải thanh breadcrumb (desktop). */
  subtitle?: string;
  /** Tổng số bài giảng khả dụng — hiển thị khi >= 0. */
  totalBadge?: number;
  /** Mô tả ngắn dưới tiêu đề. */
  description?: ReactNode;
}

/**
 * Header thư viện thu gọn cho `/student/lessons` — skin V3 (06/12/2026).
 *
 * Không còn banner gradient + logo riêng (logo đã nằm ở sidebar shell V3):
 * header trang trên nền tím y như các trang khác — breadcrumb "Học viên /
 * Bài giảng" → h1 "Thư viện bài giảng" → mô tả; badge "N bài" (viền vàng,
 * icon sách mật ong) căn phải trên desktop, xuống dưới tiêu đề trên mobile.
 */
export function LibraryHeroCompact({ subtitle, totalBadge, description }: LibraryHeroCompactProps) {
  return (
    <LibraryPageHead
      titleId="library-hero-title"
      title="Thư viện bài giảng"
      site={subtitle ?? "LEVIENLANHUONG.COM"}
      breadcrumb="Bài giảng"
      description={description}
      aside={
        typeof totalBadge === "number" && totalBadge >= 0 ? (
          <span
            className="inline-flex min-h-[44px] w-fit items-center gap-2.5 rounded-full border border-[color:var(--a-gold-line)] bg-white/10 py-1 pr-5 pl-1.5 text-[15px] font-semibold text-[color:var(--a-text-on-plum)] lg:mb-1"
            aria-label={`Tổng ${totalBadge} bài giảng`}
          >
            <span
              aria-hidden="true"
              className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-[color:var(--a-gold)] text-[color:var(--a-gold-ink)]"
            >
              <AdminIcon name="book" size={17} strokeWidth={2} />
            </span>
            <span>{totalBadge} bài</span>
          </span>
        ) : null
      }
    />
  );
}
