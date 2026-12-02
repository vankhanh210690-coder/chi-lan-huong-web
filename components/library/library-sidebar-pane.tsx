import Image from "next/image";
import Link from "next/link";

import { parseCategoryFilterToken } from "@/lib/lessons/queries";
import type { LibraryCategory, LibraryStats } from "@/lib/library/queries";

interface LibrarySidebarPaneProps {
  basePath: string;
  categories: LibraryCategory[];
  stats: LibraryStats;
  /** Raw `?category=` query token (nguyên bản, chưa parse). */
  currentCategoryToken: string | undefined;
  /** Dành tham số UI không reset khi click card. */
  queryToPreserve?: Record<string, string | undefined>;
  /** Số link trong footer stats — nguồn từ library stats (total_links). */
  title?: string;
  tagline?: string;
}

/**
 * Sidebar thư viện theo mockup v2 (gradient tím, pill card số thứ tự).
 *
 * Cấu trúc:
 *  - Logo + eyebrow brand
 *  - Tiêu đề lớn "Học liệu Tiếng Anh" (overridable)
 *  - Danh sách pill card (số + tên + "N học liệu" + chevron), active có glow
 *  - Footer stats: 3 badge (học liệu / bản giáo viên / link)
 *
 * Nguyên tắc:
 *  - Data: nhận categories + stats từ server (RLS đã lọc theo role).
 *  - URL state: click card → điều hướng với `?category=<code>` (giữ các query
 *    khác qua `queryToPreserve`). Reset `page` để tránh rơi vào trang trống.
 *  - Active detection: so sánh token raw (không decode lặp) với code từng
 *    category — cùng cơ chế với `CategoryChip`.
 */
export function LibrarySidebarPane({
  basePath,
  categories,
  stats,
  currentCategoryToken,
  queryToPreserve = {},
  title = "Học liệu Tiếng Anh",
  tagline = "LEVIENLANHUONG.COM",
}: LibrarySidebarPaneProps) {
  const currentFilter = parseCategoryFilterToken(currentCategoryToken ?? null);
  const activeCode =
    currentFilter.kind === "none"
      ? null
      : currentFilter.kind === "null"
        ? "__null__"
        : `p:${currentFilter.value}`;

  const makeHref = (code: string) => {
    const sp = new URLSearchParams();
    for (const [key, value] of Object.entries(queryToPreserve)) {
      if (value !== undefined && value !== "") sp.set(key, value);
    }
    sp.set("category", code);
    sp.delete("page");
    return `${basePath}?${sp.toString()}`;
  };

  // Teacher pack đếm = số category trong group "giao-vien" + "lop-hoc" (không tính on-thi + khac)
  // giữ đúng ngữ cảnh mockup: "N bản giáo viên" = số lesson pack giáo viên up.
  const teacherPackCount = stats.teacher_only;

  return (
    <aside
      aria-label="Thư viện học liệu"
      className="relative overflow-hidden rounded-[24px] bg-gradient-to-b from-[#3a1259] via-[#5a2898] to-[#3a1259] p-5 text-white shadow-[0_8px_40px_rgba(90,40,152,0.25)] sm:p-6"
    >
      {/* Decorative sparkles — pure CSS để không add dependency */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 opacity-30"
        style={{
          background:
            "radial-gradient(circle at 15% 10%, rgba(255,255,255,0.15) 0 1px, transparent 2px), " +
            "radial-gradient(circle at 85% 20%, rgba(255,255,255,0.1) 0 1px, transparent 2px), " +
            "radial-gradient(circle at 70% 85%, rgba(255,255,255,0.12) 0 1px, transparent 2px)",
          backgroundSize: "260px 260px, 300px 300px, 240px 240px",
        }}
      />

      {/* Header */}
      <div className="relative flex flex-col items-center gap-2 pb-6 pt-2">
        <Image
          src="/brand/logo-mark.png"
          alt=""
          width={340}
          height={290}
          priority
          className="h-24 w-auto select-none sm:h-28"
        />
        <p className="text-[11px] font-medium uppercase tracking-[0.18em] text-white/85">
          {tagline}
        </p>
        <div className="my-2 h-px w-20 bg-white/30" aria-hidden="true" />
        <h2 className="text-center text-[22px] font-semibold leading-tight sm:text-[24px]">
          {title}
        </h2>
      </div>

      {/* Category pill cards */}
      <ul className="relative flex flex-col gap-2.5">
        {categories.map((cat, i) => {
          const isActive = cat.code === activeCode;
          const href = makeHref(cat.code);
          return (
            <li key={cat.code} className="list-none">
              <Link
                href={href}
                aria-current={isActive ? "page" : undefined}
                aria-label={`${cat.display_name}, ${cat.count} học liệu`}
                className={[
                  "group flex items-center gap-3 rounded-full px-3 py-2.5",
                  "backdrop-blur-sm transition-all duration-200",
                  "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white",
                  isActive
                    ? "bg-white/10 ring-2 ring-[#c8a4ff] shadow-[0_0_24px_rgba(200,164,255,0.45)]"
                    : "bg-white/5 ring-1 ring-white/15 hover:bg-white/10 hover:ring-white/30",
                ].join(" ")}
              >
                <span
                  aria-hidden="true"
                  className={[
                    "inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-[15px] font-bold tabular-nums",
                    isActive
                      ? "bg-[#f5a623] text-[#2c0a4e] shadow-[0_0_12px_rgba(245,166,35,0.6)]"
                      : "bg-white/15 text-white/90",
                  ].join(" ")}
                >
                  {i + 1}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="truncate text-[16px] font-semibold leading-tight">
                    {cat.display_name}
                  </div>
                  {isActive && cat.count > 0 && (
                    <div className="mt-0.5 truncate text-[12px] text-white/70">
                      {/* Subtitle placeholder — chi tiết sẽ gắn ở sau khi có per-category subtitle */}
                      Đang xem danh sách
                    </div>
                  )}
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <span className="text-[13px] tabular-nums text-white/80">
                    {cat.count} học liệu
                  </span>
                  <svg aria-hidden="true" viewBox="0 0 20 20" className="h-4 w-4 text-white/70">
                    <path
                      d="M7.5 5l5 5-5 5"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.8"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </svg>
                </div>
              </Link>
            </li>
          );
        })}
      </ul>

      {/* Footer stats */}
      <div className="relative mt-5 flex flex-wrap gap-2 pt-3">
        <StatPill
          icon={
            <svg viewBox="0 0 24 24" className="h-4 w-4">
              <path
                d="M4 5h5a3 3 0 0 1 3 3v12a2 2 0 0 0-2-2H4V5zm16 0h-5a3 3 0 0 0-3 3v12a2 2 0 0 1 2-2h6V5z"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.5"
                strokeLinejoin="round"
              />
            </svg>
          }
          value={stats.total_resources}
          label="học liệu"
        />
        <StatPill
          icon={
            <svg viewBox="0 0 24 24" className="h-4 w-4">
              <circle cx="9" cy="8" r="3" fill="none" stroke="currentColor" strokeWidth="1.5" />
              <circle cx="17" cy="9" r="2.5" fill="none" stroke="currentColor" strokeWidth="1.5" />
              <path
                d="M3 20c0-3 3-5 6-5s6 2 6 5M14 20c0-2 2-4 4-4s3 1 3 4"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.5"
                strokeLinecap="round"
              />
            </svg>
          }
          value={teacherPackCount}
          label="bản giáo viên"
        />
        <StatPill
          icon={
            <svg viewBox="0 0 24 24" className="h-4 w-4">
              <path
                d="M10 14l-4 4a3 3 0 0 1-4-4l4-4m8-2l4-4a3 3 0 0 0-4-4l-4 4m-2 6l6-6"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.5"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          }
          value={stats.total_links}
          label="link"
        />
      </div>
    </aside>
  );
}

function StatPill({ icon, value, label }: { icon: React.ReactNode; value: number; label: string }) {
  return (
    <div className="inline-flex items-center gap-2 rounded-full bg-white/10 px-3 py-1.5 ring-1 ring-white/20 backdrop-blur-sm">
      <span aria-hidden="true" className="text-white/80">
        {icon}
      </span>
      <span className="text-[14px] font-bold tabular-nums text-[#f5a623]">{value}</span>
      <span className="text-[13px] text-white/80">{label}</span>
    </div>
  );
}
