"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";

import { AdminIcon } from "@/components/shell/admin-icons";

interface PaginationProps {
  page: number;
  totalPages: number;
}

export function Pagination({ page, totalPages }: PaginationProps) {
  const searchParams = useSearchParams();

  const hrefFor = (p: number): string => {
    const params = new URLSearchParams(searchParams.toString());
    if (p <= 1) params.delete("page");
    else params.set("page", String(p));
    // Trang mới → lớp đang chọn có thể không có trong trang → để mặc định.
    params.delete("selected");
    params.delete("tab");
    const qs = params.toString();
    return `/admin/classes${qs ? `?${qs}` : ""}`;
  };

  if (totalPages <= 1) return null;
  const canPrev = page > 1;
  const canNext = page < totalPages;

  return (
    <nav aria-label="Phân trang" className="flex items-center gap-2">
      {canPrev ? (
        <Link href={hrefFor(page - 1)} className="a-btn a-btn--secondary a-btn--sm">
          <AdminIcon name="chevron-left" size={16} />
          Trước
        </Link>
      ) : (
        <span aria-disabled="true" className="a-btn a-btn--secondary a-btn--sm">
          <AdminIcon name="chevron-left" size={16} />
          Trước
        </span>
      )}
      <span className="px-1 text-[14px] tabular-nums" aria-live="polite">
        Trang <span className="font-semibold">{page}</span> / <span>{totalPages}</span>
      </span>
      {canNext ? (
        <Link href={hrefFor(page + 1)} className="a-btn a-btn--secondary a-btn--sm">
          Sau
          <AdminIcon name="chevron-right" size={16} />
        </Link>
      ) : (
        <span aria-disabled="true" className="a-btn a-btn--secondary a-btn--sm">
          Sau
          <AdminIcon name="chevron-right" size={16} />
        </span>
      )}
    </nav>
  );
}
