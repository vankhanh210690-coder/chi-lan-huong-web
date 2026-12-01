import Link from "next/link";

import type { LessonKindFilter } from "@/lib/lessons/types";

interface KindChipProps {
  label: string;
  active: boolean;
  href: string;
}

function KindChip({ label, active, href }: KindChipProps) {
  return (
    <Link
      href={href}
      aria-current={active ? "page" : undefined}
      className={`inline-flex min-h-[36px] items-center rounded-full px-4 text-[13px] font-medium transition-colors ${
        active
          ? "bg-[color:var(--color-brand-navy)] text-white"
          : "border border-[color:var(--color-border)] text-[color:var(--color-text-primary)] hover:bg-[color:var(--color-bg)]"
      }`}
    >
      {label}
    </Link>
  );
}

/**
 * Chip strip filter theo vai trò bài giảng (practice/unit/result/all).
 * URL state: query param `?kind=`.
 */
export function LessonKindChipStrip({
  basePath,
  current,
  queryToPreserve,
}: {
  basePath: string;
  current: LessonKindFilter;
  queryToPreserve: Record<string, string | undefined>;
}) {
  const makeHref = (k: LessonKindFilter) => {
    const sp = new URLSearchParams();
    for (const [key, value] of Object.entries(queryToPreserve)) {
      if (value !== undefined && value !== "") sp.set(key, value);
    }
    if (k !== "all") sp.set("kind", k);
    // Khi đổi filter, reset page về 1 để không rơi vào trang trống.
    sp.delete("page");
    const qs = sp.toString();
    return qs ? `${basePath}?${qs}` : basePath;
  };

  return (
    <div
      role="tablist"
      aria-label="Lọc theo vai trò bài giảng"
      className="flex flex-wrap items-center gap-2"
    >
      <span className="text-[12px] font-semibold uppercase tracking-wider text-[color:var(--color-text-muted)]">
        Vai trò
      </span>
      <KindChip label="Tất cả" href={makeHref("all")} active={current === "all"} />
      <KindChip label="Luyện tập" href={makeHref("practice")} active={current === "practice"} />
      <KindChip label="Bài học (Unit)" href={makeHref("unit")} active={current === "unit"} />
      <KindChip label="Kết quả" href={makeHref("result")} active={current === "result"} />
    </div>
  );
}
