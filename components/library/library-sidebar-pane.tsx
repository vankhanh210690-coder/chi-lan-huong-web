import Image from "next/image";
import Link from "next/link";

import type { LibraryCategory, LibraryStats } from "@/lib/library/queries";

import { LibraryLeafDecorations } from "./library-decorations";

interface LibrarySidebarPaneProps {
  basePath: string;
  categories: LibraryCategory[];
  stats: LibraryStats;
  /** Raw `?category=` query token (nguyên bản, chưa parse). */
  currentCategoryToken: string | undefined;
  /** Dành tham số UI không reset khi click card. */
  queryToPreserve?: Record<string, string | undefined>;
  title?: string;
  tagline?: string;
}

/**
 * Library sidebar pane — khớp mockup Dec-2026 (gradient tím, pill card số
 * thứ tự, decorative leaves + sparkles).
 *
 * Nguyên tắc:
 *  - Data từ server, RLS tự filter theo role.
 *  - URL state: click card → `?category=<code>` (preserve query khác).
 *  - Active: badge số cam + glow + sub-label "N học liệu đang xem".
 *  - Decoration: SVG overlays trong `LibraryLeafDecorations` (không raster,
 *    không phụ thuộc file ảnh ngoài).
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
  // Compare token thô với cat.code — chúng cùng format (__null__ hoặc p:<val>).
  // Không cần parse — buildCategoryHref ở lib/library/href.ts sinh query URL
  // đúng `?category=<code>` với code từ categoryCodeForProgram.
  const activeCode =
    currentCategoryToken && currentCategoryToken.trim().length > 0
      ? currentCategoryToken.trim()
      : null;

  const makeHref = (code: string) => {
    const sp = new URLSearchParams();
    for (const [key, value] of Object.entries(queryToPreserve)) {
      if (value !== undefined && value !== "") sp.set(key, value);
    }
    sp.set("category", code);
    sp.delete("page");
    return `${basePath}?${sp.toString()}`;
  };

  return (
    <aside
      aria-label="Thư viện học liệu"
      className="relative overflow-hidden rounded-[28px] p-5 text-white shadow-[0_10px_40px_rgba(90,40,152,0.3)] sm:p-6"
      style={{
        background: "radial-gradient(ellipse at 50% 20%, #7a3bbd 0%, #4a1a85 40%, #2a0e4d 100%)",
      }}
    >
      <LibraryLeafDecorations />

      {/* Header */}
      <div className="relative flex flex-col items-center gap-2 pb-5 pt-1">
        <Image
          src="/brand/logo-mark.png"
          alt=""
          width={502}
          height={368}
          priority
          className="h-24 w-auto select-none drop-shadow-[0_6px_20px_rgba(0,0,0,0.4)] sm:h-28"
        />
        <p className="text-[11px] font-medium uppercase tracking-[0.22em] text-white/85">
          {tagline}
        </p>
        <div className="my-1 flex items-center gap-2">
          <span className="h-px w-8 bg-white/30" aria-hidden="true" />
          <span className="text-[10px] text-white/50" aria-hidden="true">
            ✦
          </span>
          <span className="h-px w-8 bg-white/30" aria-hidden="true" />
        </div>
        <h2 className="text-center text-[22px] font-bold leading-tight sm:text-[26px]">{title}</h2>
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
                  "group flex items-center gap-3 rounded-full px-3 py-3",
                  "backdrop-blur-sm transition-all duration-200",
                  "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white",
                  isActive
                    ? "bg-gradient-to-r from-[#a56bf0]/30 to-[#7a3bbd]/30 ring-2 ring-[#d4b3ff] shadow-[0_0_30px_rgba(212,179,255,0.55)]"
                    : "bg-white/[0.08] ring-1 ring-white/20 hover:bg-white/[0.14] hover:ring-white/35",
                ].join(" ")}
              >
                <span
                  aria-hidden="true"
                  className={[
                    "inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-[16px] font-bold tabular-nums",
                    isActive
                      ? "bg-gradient-to-br from-[#ffc857] to-[#f5a623] text-[#2c0a4e] shadow-[0_0_14px_rgba(245,166,35,0.7)]"
                      : "bg-white/15 text-white ring-1 ring-white/25",
                  ].join(" ")}
                >
                  {i + 1}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="truncate text-[17px] font-bold leading-tight">
                    {cat.display_name}
                  </div>
                  {isActive && (
                    <div className="mt-0.5 truncate text-[12px] text-white/75">
                      {cat.count > 0 ? `${cat.count} học liệu đang xem` : "Chưa có học liệu"}
                    </div>
                  )}
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <span
                    className={[
                      "text-[13px] tabular-nums",
                      isActive ? "text-white/90" : "text-white/70",
                    ].join(" ")}
                  >
                    {cat.count} học liệu
                  </span>
                  <svg
                    aria-hidden="true"
                    viewBox="0 0 20 20"
                    className={[
                      "h-4 w-4 transition-transform",
                      isActive ? "text-white" : "text-white/60 group-hover:text-white/90",
                    ].join(" ")}
                  >
                    <path
                      d="M7.5 5l5 5-5 5"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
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
      <div className="relative mt-5 flex flex-wrap gap-2 pt-1">
        <StatPill icon={<IconBook />} value={stats.total_resources} label="học liệu" />
        <StatPill icon={<IconUsers />} value={stats.teacher_only} label="bản giáo viên" />
        <StatPill icon={<IconLink />} value={stats.total_links} label="link" />
      </div>
    </aside>
  );
}

function StatPill({ icon, value, label }: { icon: React.ReactNode; value: number; label: string }) {
  return (
    <div className="inline-flex items-center gap-2 rounded-full bg-white/[0.1] px-3.5 py-2 ring-1 ring-white/25 backdrop-blur-sm">
      <span aria-hidden="true" className="text-white/85">
        {icon}
      </span>
      <span className="text-[15px] font-bold tabular-nums text-[#ffc857]">{value}</span>
      <span className="text-[13px] text-white/85">{label}</span>
    </div>
  );
}

function IconBook() {
  return (
    <svg viewBox="0 0 24 24" className="h-4 w-4">
      <path
        d="M4 4h5a3 3 0 0 1 3 3v13a2 2 0 0 0-2-2H4V4zm16 0h-5a3 3 0 0 0-3 3v13a2 2 0 0 1 2-2h6V4z"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function IconUsers() {
  return (
    <svg viewBox="0 0 24 24" className="h-4 w-4">
      <circle cx="9" cy="8" r="3" fill="none" stroke="currentColor" strokeWidth="1.5" />
      <circle cx="17" cy="9" r="2.5" fill="none" stroke="currentColor" strokeWidth="1.5" />
      <path
        d="M3 20c0-3.3 2.7-6 6-6s6 2.7 6 6M14 20c0-2.2 1.8-4 4-4s3 1 3 4"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
      />
    </svg>
  );
}

function IconLink() {
  return (
    <svg viewBox="0 0 24 24" className="h-4 w-4">
      <path
        d="M10 14l-3 3a3.5 3.5 0 0 1-5-5l3-3m4-4l3-3a3.5 3.5 0 0 1 5 5l-3 3M9 15l6-6"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
