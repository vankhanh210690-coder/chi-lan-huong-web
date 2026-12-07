import Link from "next/link";

import type { LessonKindFilter } from "@/lib/lessons/types";

interface KindChipProps {
  label: string;
  active: boolean;
  href: string;
}

function KindChip({ label, active, href }: KindChipProps) {
  // `.a-chip` chỉ tô vàng khi aria-current="true"; chip này giữ
  // aria-current="page" (contract cũ) nên tô vàng bằng class riêng.
  return (
    <Link
      href={href}
      aria-current={active ? "page" : undefined}
      className={`a-chip a-chip--sm shrink-0 ${
        active
          ? "border-[color:var(--a-gold-dark)] bg-[color:var(--a-gold)] font-semibold text-[color:var(--a-gold-ink)] hover:bg-[color:var(--a-gold-light)]"
          : ""
      }`}
    >
      {label}
    </Link>
  );
}

/**
 * Chip strip filter theo vai trò bài giảng (practice/unit/result/all).
 * URL state: query param `?kind=`. Skin V3: chip lavender, chip đang chọn
 * màu mật ong; mobile cuộn ngang (không xuống dòng).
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
      className="a-scroll-x -mx-1 flex items-center gap-2 px-1 py-0.5 sm:flex-wrap"
    >
      <span className="shrink-0 text-[12px] font-semibold uppercase tracking-wider text-[color:var(--a-text-on-cream-muted)]">
        Vai trò
      </span>
      <KindChip label="Tất cả" href={makeHref("all")} active={current === "all"} />
      <KindChip label="Luyện tập" href={makeHref("practice")} active={current === "practice"} />
      <KindChip label="Bài học (Unit)" href={makeHref("unit")} active={current === "unit"} />
      <KindChip label="Kết quả" href={makeHref("result")} active={current === "result"} />
    </div>
  );
}
