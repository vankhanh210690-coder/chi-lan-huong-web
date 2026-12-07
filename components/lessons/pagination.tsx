"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";

import { AdminIcon } from "@/components/shell/admin-icons";

interface PaginationProps {
  page: number;
  totalPages: number;
  basePath: string;
}

/**
 * Phân trang thư viện (học viên · giáo viên) — skin V3: nút "‹ Trước" /
 * "Tiếp ›" viền lavender (`a-btn--secondary`), số trang ở giữa.
 * Href giữ nguyên mọi query hiện tại, chỉ thay `page` (trang 1 → bỏ param).
 */
export function LessonsPagination({ page, totalPages, basePath }: PaginationProps) {
  const searchParams = useSearchParams();

  const hrefFor = (p: number): string => {
    const params = new URLSearchParams(searchParams.toString());
    if (p <= 1) params.delete("page");
    else params.set("page", String(p));
    const qs = params.toString();
    return `${basePath}${qs ? `?${qs}` : ""}`;
  };

  if (totalPages <= 1) return null;
  const canPrev = page > 1;
  const canNext = page < totalPages;

  const btn = "a-btn a-btn--secondary a-btn--sm px-3!";

  return (
    <nav aria-label="Phân trang" className="flex flex-wrap items-center justify-center gap-2">
      {canPrev ? (
        <Link href={hrefFor(page - 1)} className={btn} rel="prev">
          <AdminIcon name="chevron-left" size={16} />
          Trước
        </Link>
      ) : (
        <span aria-disabled="true" className={btn}>
          <AdminIcon name="chevron-left" size={16} />
          Trước
        </span>
      )}
      <span
        className="min-w-[96px] px-2 text-center text-[14px] tabular-nums text-[color:var(--a-text-on-cream-muted)]"
        aria-live="polite"
      >
        Trang <span className="font-semibold text-[color:var(--a-text-on-cream)]">{page}</span> /{" "}
        <span>{totalPages}</span>
      </span>
      {canNext ? (
        <Link href={hrefFor(page + 1)} className={btn} rel="next">
          Tiếp
          <AdminIcon name="chevron-right" size={16} />
        </Link>
      ) : (
        <span aria-disabled="true" className={btn}>
          Tiếp
          <AdminIcon name="chevron-right" size={16} />
        </span>
      )}
    </nav>
  );
}
