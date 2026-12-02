import Image from "next/image";
import Link from "next/link";

import type { LibraryCategory, LibraryGroup, LibraryStats } from "@/lib/library/queries";

import { LibraryLeafDecorations } from "./library-decorations";

interface LibrarySidebarPaneProps {
  basePath: string;
  categories: LibraryCategory[];
  stats: LibraryStats;
  currentCategoryToken: string | undefined;
  queryToPreserve?: Record<string, string | undefined>;
  title?: string;
  tagline?: string;
}

const GROUP_LABEL: Record<LibraryGroup, string> = {
  "lop-hoc": "Lớp học",
  "on-thi": "Ôn thi",
  "giao-vien": "Giáo viên",
  khac: "Khác",
};

/**
 * Library sidebar pane — khớp 1:1 CSS tokens từ site cô Hương
 * (https://levienlanhuongk84.github.io/*). Design tokens:
 *   - Bg: linear-gradient(160deg, #4A2467 0%, #613087 62%, #7A3E9C 100%)
 *   - Rail-kicker (eyebrow): gold uppercase 0.12em letter-spacing
 *   - Rail-title: 1.5em font-weight 900 white
 *   - Rail-btn border-radius 10px + border-left 3px gold when active
 *   - Idx badge 26x26 border-radius 7px (rounded rect)
 *   - Active badge: gradient 135deg #DD5A28 → #FCB715
 *   - Font: Roboto Condensed cho button, Roboto Mono cho số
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

  // Group categories by LibraryGroup, ordered như site cô: Lớp học → Ôn thi → Giáo viên → Khác
  const GROUP_ORDER: LibraryGroup[] = ["lop-hoc", "on-thi", "giao-vien", "khac"];
  const grouped = new Map<LibraryGroup, LibraryCategory[]>();
  for (const cat of categories) {
    const arr = grouped.get(cat.group) ?? [];
    arr.push(cat);
    grouped.set(cat.group, arr);
  }

  let runningIdx = 0;

  return (
    <aside
      aria-label="Thư viện học liệu"
      className="relative overflow-hidden"
      style={{
        background: "linear-gradient(160deg, #4A2467 0%, #613087 62%, #7A3E9C 100%)",
        color: "#F4EAFB",
        borderRadius: "16px",
        boxShadow: "0 1px 2px rgba(74,36,103,.06), 0 10px 28px rgba(74,36,103,.18)",
      }}
    >
      <LibraryLeafDecorations />

      {/* Rail-brand */}
      <div
        className="relative flex flex-col items-center gap-2"
        style={{ padding: "26px 24px 18px", borderBottom: "1px solid rgba(255,255,255,0.14)" }}
      >
        <Image
          src="/brand/logo-mark.png"
          alt=""
          width={502}
          height={368}
          priority
          className="h-24 w-auto select-none drop-shadow-[0_6px_20px_rgba(0,0,0,0.4)] sm:h-28"
        />
        <p
          className="text-center"
          style={{
            fontFamily: "var(--font-roboto-condensed), 'Arial Narrow', Arial, sans-serif",
            textTransform: "uppercase",
            letterSpacing: "0.12em",
            fontSize: "0.74em",
            color: "#FCB715",
            fontWeight: 700,
          }}
        >
          {tagline}
        </p>
        <h2
          className="text-center"
          style={{
            fontFamily: "var(--font-roboto), 'Segoe UI', Arial, sans-serif",
            fontSize: "1.5em",
            fontWeight: 900,
            color: "#fff",
            letterSpacing: "-0.01em",
            lineHeight: 1.12,
            marginTop: "4px",
          }}
        >
          {title}
        </h2>
      </div>

      {/* Rail-nav */}
      <nav className="relative" style={{ padding: "12px 12px 18px" }}>
        {GROUP_ORDER.map((group) => {
          const items = grouped.get(group);
          if (!items || items.length === 0) return null;
          return (
            <div key={group}>
              <div
                style={{
                  fontFamily: "var(--font-roboto-condensed), Arial, sans-serif",
                  textTransform: "uppercase",
                  letterSpacing: "0.1em",
                  fontSize: "0.7em",
                  color: "#C9B3DF",
                  padding: "12px 12px 4px",
                  fontWeight: 700,
                }}
              >
                {GROUP_LABEL[group]}
              </div>
              <ul className="flex flex-col" style={{ gap: "2px" }}>
                {items.map((cat) => {
                  runningIdx += 1;
                  const idx = runningIdx;
                  const isActive = cat.code === activeCode;
                  const href = makeHref(cat.code);
                  return (
                    <li key={cat.code} className="list-none">
                      <Link
                        href={href}
                        aria-current={isActive ? "page" : undefined}
                        aria-label={`${cat.display_name}, ${cat.count} học liệu`}
                        className={
                          isActive
                            ? "flex items-center transition-colors"
                            : "flex items-center transition-colors hover:bg-white/[0.08]"
                        }
                        style={{
                          gap: "12px",
                          padding: "11px 12px",
                          borderRadius: "10px",
                          fontFamily:
                            "var(--font-roboto-condensed), 'Arial Narrow', Arial, sans-serif",
                          fontWeight: 700,
                          fontSize: "1em",
                          letterSpacing: "0.01em",
                          borderLeft: `3px solid ${isActive ? "#FCB715" : "transparent"}`,
                          background: isActive ? "rgba(255,255,255,0.12)" : "transparent",
                          color: isActive ? "#fff" : "#EADFF4",
                        }}
                      >
                        <span
                          aria-hidden="true"
                          className="shrink-0 grid place-items-center"
                          style={{
                            width: "26px",
                            height: "26px",
                            borderRadius: "7px",
                            background: isActive
                              ? "linear-gradient(135deg, #DD5A28, #FCB715)"
                              : "rgba(255,255,255,0.1)",
                            fontFamily: "var(--font-roboto-mono), Menlo, monospace",
                            fontSize: "0.78em",
                            color: isActive ? "#3A1E00" : "#E3D2F0",
                            fontWeight: 700,
                          }}
                        >
                          {idx}
                        </span>
                        <div className="min-w-0 flex-1">
                          <div className="truncate">{cat.display_name}</div>
                          {isActive && cat.count > 0 && (
                            <div
                              className="truncate"
                              style={{
                                marginTop: "2px",
                                fontSize: "0.72em",
                                color: "#D8C6EA",
                                fontWeight: 500,
                                letterSpacing: 0,
                              }}
                            >
                              {cat.count} học liệu đang xem
                            </div>
                          )}
                        </div>
                        <div className="flex shrink-0 items-center gap-2">
                          <span
                            style={{
                              fontFamily: "var(--font-roboto-mono), Menlo, monospace",
                              fontSize: "0.78em",
                              color: isActive ? "#FCB715" : "#D8C6EA",
                            }}
                          >
                            {cat.count}
                          </span>
                          <svg
                            aria-hidden="true"
                            viewBox="0 0 20 20"
                            className="h-3.5 w-3.5"
                            style={{ color: isActive ? "#fff" : "#C9B3DF" }}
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
            </div>
          );
        })}
      </nav>

      {/* Rail-foot stats */}
      <div
        className="relative flex flex-wrap gap-2"
        style={{
          padding: "12px 24px 18px",
          borderTop: "1px solid rgba(255,255,255,0.14)",
        }}
      >
        <StatPill icon={<IconBook />} value={stats.total_resources} label="học liệu" />
        <StatPill icon={<IconUsers />} value={stats.teacher_only} label="bản giáo viên" />
        <StatPill icon={<IconLink />} value={stats.total_links} label="link" />
      </div>
    </aside>
  );
}

function StatPill({ icon, value, label }: { icon: React.ReactNode; value: number; label: string }) {
  return (
    <div
      className="inline-flex items-center gap-2 backdrop-blur-sm"
      style={{
        background: "rgba(255,255,255,0.08)",
        padding: "6px 12px",
        borderRadius: "999px",
        border: "1px solid rgba(255,255,255,0.14)",
      }}
    >
      <span aria-hidden="true" style={{ color: "#D8C6EA" }}>
        {icon}
      </span>
      <span
        style={{
          fontFamily: "var(--font-roboto-mono), Menlo, monospace",
          fontSize: "0.9em",
          color: "#FCB715",
          fontWeight: 700,
        }}
      >
        {value}
      </span>
      <span
        style={{
          fontFamily: "var(--font-roboto-condensed), Arial, sans-serif",
          fontSize: "0.82em",
          color: "#EADFF4",
          fontWeight: 500,
        }}
      >
        {label}
      </span>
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
