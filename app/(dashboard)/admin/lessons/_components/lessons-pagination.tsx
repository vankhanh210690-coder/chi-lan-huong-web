/**
 * Phân trang admin V3: "‹ Trước 1 2 3 Tiếp ›", trang hiện tại nền vàng
 * (`aria-current="page"`). Server component — href dựng từ query hiện tại,
 * giữ mọi filter (status/skill/search/category/page_size), chỉ thay `page`.
 * Trang 1 → bỏ param `page` (giống `LessonsPagination` dùng chung).
 */

import Link from "next/link";

import { AdminIcon } from "@/components/shell/admin-icons";

interface AdminLessonsPaginationProps {
  page: number;
  totalPages: number;
  basePath: string;
  query: Record<string, string | undefined>;
}

export function AdminLessonsPagination({
  page,
  totalPages,
  basePath,
  query,
}: AdminLessonsPaginationProps) {
  if (totalPages <= 1) return null;

  const hrefFor = (p: number): string => {
    const params = new URLSearchParams();
    for (const [k, v] of Object.entries(query)) {
      if (k !== "page" && v) params.set(k, v);
    }
    if (p > 1) params.set("page", String(p));
    const qs = params.toString();
    return `${basePath}${qs ? `?${qs}` : ""}`;
  };

  const canPrev = page > 1;
  const canNext = page < totalPages;
  const btn = "a-btn a-btn--secondary a-btn--sm min-w-[44px] px-3!";

  return (
    <nav aria-label="Phân trang bài giảng" className="flex items-center justify-center gap-2">
      {canPrev ? (
        <Link href={hrefFor(page - 1)} className={btn} rel="prev">
          <AdminIcon name="chevron-left" size={16} />
          Trước
        </Link>
      ) : (
        <span className={btn} aria-disabled="true">
          <AdminIcon name="chevron-left" size={16} />
          Trước
        </span>
      )}

      <ul className="flex items-center gap-2">
        {pageItems(page, totalPages).map((item, i) =>
          item === "gap" ? (
            <li
              key={`gap-${i}`}
              aria-hidden="true"
              className="px-1 text-[color:var(--a-text-on-cream-muted)]"
            >
              …
            </li>
          ) : (
            <li key={item}>
              <Link
                href={hrefFor(item)}
                className={
                  item === page
                    ? "a-btn a-btn--primary a-btn--sm min-w-[40px] px-3! tabular-nums"
                    : `${btn} min-w-[40px]! tabular-nums`
                }
                aria-current={item === page ? "page" : undefined}
                aria-label={`Trang ${item}`}
              >
                {item}
              </Link>
            </li>
          ),
        )}
      </ul>

      {canNext ? (
        <Link href={hrefFor(page + 1)} className={btn} rel="next">
          Tiếp
          <AdminIcon name="chevron-right" size={16} />
        </Link>
      ) : (
        <span className={btn} aria-disabled="true">
          Tiếp
          <AdminIcon name="chevron-right" size={16} />
        </span>
      )}
    </nav>
  );
}

/** 1 … (p-1) p (p+1) … N — tối đa ~7 ô, luôn có trang đầu + cuối. */
function pageItems(page: number, total: number): (number | "gap")[] {
  if (total <= 7) return Array.from({ length: total }, (_, i) => i + 1);
  const items: (number | "gap")[] = [1];
  const start = Math.max(2, page - 1);
  const end = Math.min(total - 1, page + 1);
  if (start > 2) items.push("gap");
  for (let p = start; p <= end; p++) items.push(p);
  if (end < total - 1) items.push("gap");
  items.push(total);
  return items;
}
