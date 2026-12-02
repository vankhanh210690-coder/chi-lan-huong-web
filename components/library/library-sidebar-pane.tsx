import Image from "next/image";
import Link from "next/link";

import type { LibraryCategory, LibraryGroup, LibraryStats } from "@/lib/library/queries";

import {
  FourPointStar,
  LibraryHaloBehindLogo,
  LibrarySilkDecorations,
} from "./library-decorations";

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
 * LibrarySidebarPane v8 — tái hiện mockup cô Hương theo spec chi tiết
 * (feedback Dec-2026).
 *
 * Thiết kế:
 *  - Nền: radial gradient (tím mận sâu rìa → tím sáng + lavender trung tâm)
 *  - Decorations: silk ribbons + leaves + 4-point sparkles pure SVG
 *  - Halo phía sau logo: lớp radial blur riêng (không ảnh hưởng logo sắc nét)
 *  - Header: logo H lớn + "LEVIENLANHUONG.COM" white-lavender + divider sao +
 *    tiêu đề "Học liệu Tiếng Anh" white 900
 *  - Cards: thẻ kính độc lập (bg rgba(255,255,255,.08), border 1px
 *    rgba(255,255,255,.15), border-radius 999 full pill)
 *  - Active: viền sáng BAO TOÀN THẺ (rgba(212,180,255,.65)) + glow box-shadow
 *    + bg sáng hơn + badge số pale yellow #FFE8A6 text tím đậm #4A2467
 *  - Stats pills cuối: 3 pill viên thuốc, số vàng nhạt, nhãn trắng lavender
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

  // Group categories theo thứ tự chuẩn của site cô
  const GROUP_ORDER: LibraryGroup[] = ["lop-hoc", "on-thi", "giao-vien", "khac"];
  const grouped = new Map<LibraryGroup, LibraryCategory[]>();
  for (const cat of categories) {
    const arr = grouped.get(cat.group) ?? [];
    arr.push(cat);
    grouped.set(cat.group, arr);
  }
  const hasGroups = GROUP_ORDER.filter((g) => (grouped.get(g)?.length ?? 0) > 0).length > 1;

  let runningIdx = 0;

  return (
    <aside
      aria-label="Thư viện học liệu"
      className="relative isolate overflow-hidden"
      style={{
        background:
          // Tím mận ở rìa → tím sáng/lavender ở trung tâm, như mockup
          "radial-gradient(ellipse 110% 70% at 50% 25%, #8552c4 0%, #613087 40%, #3d1660 72%, #2a0c47 100%)",
        color: "#F4EAFB",
        borderRadius: "28px",
        boxShadow:
          "0 1px 2px rgba(74,36,103,.1), 0 20px 60px rgba(60,20,100,.35), inset 0 1px 0 rgba(255,255,255,0.08)",
      }}
    >
      {/* Layer 1: halo behind logo */}
      <LibraryHaloBehindLogo />
      {/* Layer 2: silk + sparkles */}
      <LibrarySilkDecorations />

      {/* Rail-brand — header */}
      <div className="relative flex flex-col items-center" style={{ padding: "28px 24px 20px" }}>
        <Image
          src="/brand/logo-mark.png"
          alt=""
          width={502}
          height={368}
          priority
          className="relative z-10 h-24 w-auto select-none drop-shadow-[0_8px_24px_rgba(0,0,0,0.45)] sm:h-28"
        />
        <p
          className="relative z-10 text-center"
          style={{
            marginTop: "10px",
            fontFamily: "var(--font-roboto-condensed), 'Arial Narrow', Arial, sans-serif",
            textTransform: "uppercase",
            letterSpacing: "0.28em",
            fontSize: "11px",
            color: "#E9DCFF",
            fontWeight: 600,
          }}
        >
          {tagline}
        </p>
        <div
          className="relative z-10 flex items-center justify-center gap-2"
          style={{ marginTop: "8px", marginBottom: "6px" }}
          aria-hidden="true"
        >
          <span style={{ width: "40px", height: "1px", background: "rgba(255,255,255,0.35)" }} />
          <FourPointStar size={10} />
          <span style={{ width: "40px", height: "1px", background: "rgba(255,255,255,0.35)" }} />
        </div>
        <h2
          className="relative z-10 text-center"
          style={{
            marginTop: "6px",
            fontFamily: "var(--font-roboto), 'Segoe UI', Arial, sans-serif",
            fontSize: "24px",
            fontWeight: 800,
            color: "#fff",
            letterSpacing: "-0.01em",
            lineHeight: 1.15,
            textShadow: "0 2px 12px rgba(0,0,0,0.35)",
          }}
        >
          {title}
        </h2>
      </div>

      {/* Rail-nav — glass cards */}
      <nav className="relative z-10" style={{ padding: "6px 14px 18px" }}>
        {GROUP_ORDER.map((group) => {
          const items = grouped.get(group);
          if (!items || items.length === 0) return null;
          return (
            <div key={group}>
              {hasGroups && (
                <div
                  style={{
                    fontFamily: "var(--font-roboto-condensed), Arial, sans-serif",
                    textTransform: "uppercase",
                    letterSpacing: "0.14em",
                    fontSize: "11px",
                    color: "#C9B3DF",
                    padding: "12px 6px 6px",
                    fontWeight: 700,
                  }}
                >
                  {GROUP_LABEL[group]}
                </div>
              )}
              <ul className="flex flex-col" style={{ gap: "10px", padding: 0 }}>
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
                            ? "flex items-center transition-all"
                            : "flex items-center transition-all hover:bg-white/[0.12] hover:border-white/30"
                        }
                        style={{
                          gap: "14px",
                          padding: "12px 16px 12px 12px",
                          borderRadius: "999px",
                          fontFamily:
                            "var(--font-roboto-condensed), 'Arial Narrow', Arial, sans-serif",
                          fontWeight: 700,
                          fontSize: "16px",
                          letterSpacing: "0.005em",
                          border: isActive
                            ? "1px solid rgba(220,190,255,0.75)"
                            : "1px solid rgba(255,255,255,0.14)",
                          background: isActive
                            ? "linear-gradient(135deg, rgba(167,112,238,0.35), rgba(100,50,170,0.35))"
                            : "rgba(255,255,255,0.08)",
                          boxShadow: isActive
                            ? "0 0 0 1px rgba(220,190,255,0.25), 0 0 28px rgba(212,180,255,0.4), inset 0 1px 0 rgba(255,255,255,0.1)"
                            : "inset 0 1px 0 rgba(255,255,255,0.05)",
                          color: isActive ? "#fff" : "#E9DEF5",
                          backdropFilter: "blur(6px)",
                          WebkitBackdropFilter: "blur(6px)",
                        }}
                      >
                        <span
                          aria-hidden="true"
                          className="shrink-0 grid place-items-center"
                          style={{
                            width: "32px",
                            height: "32px",
                            borderRadius: "999px",
                            background: isActive ? "#FFE49A" : "rgba(255,255,255,0.14)",
                            fontFamily: "var(--font-roboto-mono), Menlo, monospace",
                            fontSize: "14px",
                            color: isActive ? "#3A1C61" : "#EADFF4",
                            fontWeight: 700,
                            boxShadow: isActive
                              ? "0 0 12px rgba(255,228,154,0.65), inset 0 1px 0 rgba(255,255,255,0.4)"
                              : "inset 0 1px 0 rgba(255,255,255,0.1)",
                          }}
                        >
                          {idx}
                        </span>
                        <div className="min-w-0 flex-1">
                          <div className="truncate" style={{ lineHeight: 1.15 }}>
                            {cat.display_name}
                          </div>
                          {isActive && cat.count > 0 && (
                            <div
                              className="truncate"
                              style={{
                                marginTop: "2px",
                                fontSize: "11px",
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
                              fontSize: "13px",
                              color: isActive ? "#FFE49A" : "#D8C6EA",
                              fontWeight: 600,
                            }}
                          >
                            {cat.count} học liệu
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

      {/* Rail-foot stats — pills */}
      <div
        className="relative z-10 flex flex-wrap gap-2.5"
        style={{
          padding: "16px 20px 20px",
          marginTop: "6px",
          borderTop: "1px solid rgba(255,255,255,0.12)",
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
      className="inline-flex items-center gap-2"
      style={{
        background: "rgba(255,255,255,0.08)",
        padding: "7px 14px",
        borderRadius: "999px",
        border: "1px solid rgba(255,255,255,0.16)",
        backdropFilter: "blur(6px)",
        WebkitBackdropFilter: "blur(6px)",
      }}
    >
      <span aria-hidden="true" style={{ color: "#E9DEF5" }}>
        {icon}
      </span>
      <span
        style={{
          fontFamily: "var(--font-roboto-mono), Menlo, monospace",
          fontSize: "15px",
          color: "#FFE49A",
          fontWeight: 700,
        }}
      >
        {value}
      </span>
      <span
        style={{
          fontFamily: "var(--font-roboto-condensed), Arial, sans-serif",
          fontSize: "13px",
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
