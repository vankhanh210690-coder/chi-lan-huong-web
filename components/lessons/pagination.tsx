"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";

interface PaginationProps {
  page: number;
  totalPages: number;
  basePath: string;
}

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

  const btn =
    "inline-flex items-center px-3 min-h-[40px] rounded-[8px] border border-[color:var(--color-border)] text-[14px] font-medium hover:bg-[color:var(--color-bg)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[color:var(--color-focus-ring)]";

  return (
    <nav aria-label="Phân trang" className="flex items-center gap-2">
      {canPrev ? (
        <Link href={hrefFor(page - 1)} className={btn}>
          ← Trước
        </Link>
      ) : (
        <span aria-disabled="true" className={`${btn} opacity-50 cursor-not-allowed`}>
          ← Trước
        </span>
      )}
      <span className="text-[14px] tabular-nums" aria-live="polite">
        Trang <span className="font-medium">{page}</span> / <span>{totalPages}</span>
      </span>
      {canNext ? (
        <Link href={hrefFor(page + 1)} className={btn}>
          Sau →
        </Link>
      ) : (
        <span aria-disabled="true" className={`${btn} opacity-50 cursor-not-allowed`}>
          Sau →
        </span>
      )}
    </nav>
  );
}
