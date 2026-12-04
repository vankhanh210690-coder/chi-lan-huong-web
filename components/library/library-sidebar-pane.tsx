import Image from "next/image";
import Link from "next/link";

import type { LibraryCategory, LibraryGroup, LibraryStats } from "@/lib/library/queries";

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
 * LibrarySidebarPane v9 — tích hợp LH_UI_Kit cô Hương cấp 03.12.2026.
 *
 * Tất cả design tokens, background texture, fonts đều lấy nguyên từ bộ kit
 * (không tự chế). Map 1:1 với `.lh-panel`, `.lh-card`, `.lh-glow`, `.lh-pill`
 * trong `05-code/lh-ui.css`.
 *
 * Tokens lấy từ `05-code/tokens.json`:
 *  - plum #35105D, purple #542080, amethyst #763BAB, lavender #C493EF
 *  - glow #EBC9FF, white #FFF9FF, muted #DEC9EE
 *  - gold #FFE08A, goldText #593064
 *  - radius card 18px, badge 14px, pill 999px
 *  - font Be Vietnam Pro 400/500/600/700
 *
 * Nền: `/brand/ui-kit/purple-silk.png` (texture lụa tím, KHÔNG dùng gradient
 * phẳng theo chỉ dẫn GIAO-CHO-CLAUDE.txt).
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

  const GROUP_ORDER: LibraryGroup[] = ["lop-hoc", "on-thi", "giao-vien", "khac"];
  const grouped = new Map<LibraryGroup, LibraryCategory[]>();
  for (const cat of categories) {
    const arr = grouped.get(cat.group) ?? [];
    arr.push(cat);
    grouped.set(cat.group, arr);
  }
  const groupsWithData = GROUP_ORDER.filter((g) => (grouped.get(g)?.length ?? 0) > 0);
  const hasMultiGroups = groupsWithData.length > 1;

  let runningIdx = 0;

  return (
    <section
      aria-label="Thư viện học liệu"
      className="relative isolate overflow-hidden"
      style={{
        // .lh-panel: background: plum + silk texture, padding 28/18/40, border-radius 24
        background: "#35105D url('/brand/ui-kit/purple-silk.png') center/100% 100% no-repeat",
        color: "#FFF9FF",
        fontFamily: "var(--font-lh), 'Be Vietnam Pro', sans-serif",
        padding: "28px 18px 40px",
        borderRadius: "24px",
        maxWidth: "420px",
        margin: "0 auto",
      }}
    >
      {/* Header */}
      <header className="relative text-center" style={{ padding: "0 0 22px" }}>
        {/* Halo radial phía sau logo — SVG inline từ UI kit để không file thêm */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute left-1/2 -translate-x-1/2"
          style={{
            top: "0",
            width: "320px",
            height: "250px",
            background: "radial-gradient(ellipse, #E8C2FFB0, #BB7BEA44 35%, transparent 70%)",
            filter: "blur(12px)",
            zIndex: 0,
          }}
        />
        <Image
          src="/brand/logo-mark.png"
          alt=""
          width={502}
          height={368}
          priority
          className="relative mx-auto"
          style={{
            width: "144px",
            height: "108px",
            objectFit: "contain",
            marginBottom: "14px",
            filter: "drop-shadow(0 0 22px #E3B7FF99)",
            zIndex: 1,
          }}
        />
        <div
          className="relative"
          style={{
            fontSize: "11px",
            letterSpacing: "0.24em",
            color: "#F1DCFF",
            fontWeight: 500,
            zIndex: 1,
          }}
        >
          {tagline}
        </div>
        {/* Divider với sao ✦ ở giữa */}
        <div
          aria-hidden="true"
          className="relative flex items-center justify-center"
          style={{ gap: "9px", color: "#FFF1FF", margin: "14px 0", zIndex: 1 }}
        >
          <span
            style={{
              width: "80px",
              height: "1px",
              background: "linear-gradient(90deg, transparent, #E9C6FF)",
            }}
          />
          <span style={{ fontSize: "12px" }}>✦</span>
          <span
            style={{
              width: "80px",
              height: "1px",
              background: "linear-gradient(90deg, #E9C6FF, transparent)",
            }}
          />
        </div>
        <h1
          className="relative"
          style={{
            fontSize: "clamp(23px, 7vw, 32px)",
            fontWeight: 700,
            letterSpacing: "-0.035em",
            margin: 0,
            lineHeight: 1.35,
            zIndex: 1,
          }}
        >
          {title}
        </h1>
      </header>

      {/* Category list */}
      <div className="relative" style={{ display: "grid", gap: "10px" }}>
        {GROUP_ORDER.map((group) => {
          const items = grouped.get(group);
          if (!items || items.length === 0) return null;
          return (
            <div key={group}>
              {hasMultiGroups && (
                <div
                  style={{
                    fontSize: "11px",
                    letterSpacing: "0.14em",
                    textTransform: "uppercase",
                    color: "#DEC9EE",
                    fontWeight: 600,
                    padding: "8px 2px 6px",
                  }}
                >
                  {GROUP_LABEL[group]}
                </div>
              )}
              <div style={{ display: "grid", gap: "10px" }}>
                {items.map((cat) => {
                  runningIdx += 1;
                  const idx = runningIdx;
                  const isActive = cat.code === activeCode;
                  const href = makeHref(cat.code);
                  return (
                    <Link
                      key={cat.code}
                      href={href}
                      aria-current={isActive ? "page" : undefined}
                      aria-label={`${cat.display_name}, ${cat.count} học liệu`}
                      className="group relative flex items-center transition-[background,box-shadow] duration-200 focus-visible:outline-[3px] focus-visible:outline-offset-[4px] focus-visible:outline-[#FFE08A]"
                      style={{
                        gap: "14px",
                        minHeight: isActive ? "94px" : "64px",
                        border: isActive ? "1.5px solid #FFE7FF" : "1px solid #E0B8FF50",
                        borderRadius: "18px",
                        padding: "12px 16px",
                        background: isActive
                          ? "linear-gradient(120deg, #AD70E986, #8545C34D)"
                          : "linear-gradient(115deg, #E9CAFF20, #C494ED12)",
                        boxShadow: isActive
                          ? "0 0 4px #fff, 0 0 13px #D28AFFBD, 0 0 28px #AE5AEB66, inset 0 0 18px #E9BCFF66"
                          : "inset 0 1px 1px #ffffff20, 0 5px 12px #20043420",
                        backdropFilter: "blur(8px)",
                        WebkitBackdropFilter: "blur(8px)",
                        color: "#FFF9FF",
                        textAlign: "left",
                      }}
                    >
                      {/* Number badge */}
                      <span
                        aria-hidden="true"
                        className="grid place-items-center"
                        style={{
                          flex: "0 0 38px",
                          height: "38px",
                          borderRadius: "14px",
                          background: isActive
                            ? "linear-gradient(135deg, #FFF2B4, #FFD56E)"
                            : "linear-gradient(140deg, #DDB6FF44, #B280D72C)",
                          boxShadow: isActive
                            ? "0 0 18px #FFDF8A55, inset 0 1px 2px #FFF9D9"
                            : "inset 0 1px 1px #ffffff25",
                          color: isActive ? "#593064" : "#F8EAFF",
                          fontSize: "20px",
                          fontWeight: 600,
                        }}
                      >
                        {idx}
                      </span>
                      {/* Name + description */}
                      <div className="min-w-0" style={{ flex: 1 }}>
                        <span
                          className="block truncate"
                          style={{ fontSize: "20px", fontWeight: 600, lineHeight: 1.35 }}
                        >
                          {cat.display_name}
                        </span>
                        {isActive && cat.count > 0 && (
                          <span
                            className="block truncate"
                            style={{
                              color: "#DEC9EE",
                              fontSize: "15px",
                              lineHeight: 1.6,
                              marginTop: "6px",
                            }}
                          >
                            {cat.count} học liệu đang xem
                          </span>
                        )}
                      </div>
                      {/* Count + chevron */}
                      <div className="flex shrink-0 items-center" style={{ gap: "8px" }}>
                        <span
                          style={{
                            fontSize: "14px",
                            color: "#DEC9EE",
                            whiteSpace: "nowrap",
                          }}
                        >
                          {cat.count} học liệu
                        </span>
                        <span
                          aria-hidden="true"
                          style={{
                            width: "9px",
                            height: "9px",
                            border: "solid #DBC0EF",
                            borderWidth: "1.5px 1.5px 0 0",
                            transform: "rotate(45deg)",
                            flexShrink: 0,
                          }}
                        />
                      </div>
                    </Link>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>

      {/* Footer stats pills */}
      <footer
        className="relative flex flex-wrap"
        style={{
          gap: "8px",
          marginTop: "24px",
          paddingTop: "20px",
          borderTop: "1px solid #D8ACFF35",
        }}
      >
        <StatPill icon={<IconBook />} value={stats.total_resources} label="học liệu" />
        <StatPill icon={<IconUsers />} value={stats.teacher_only} label="bản giáo viên" />
        <StatPill icon={<IconLink />} value={stats.total_links} label="link" />
      </footer>
    </section>
  );
}

function StatPill({ icon, value, label }: { icon: React.ReactNode; value: number; label: string }) {
  return (
    <span
      className="flex items-center"
      style={{
        gap: "7px",
        borderRadius: "999px",
        padding: "12px 14px",
        border: "1px solid #EDCFFF55",
        background: "linear-gradient(110deg, #D7B4F028, #B17FDA20)",
        boxShadow: "inset 0 1px 1px #ffffff22",
        fontSize: "14px",
        color: "#F3E3FC",
      }}
    >
      <span
        aria-hidden="true"
        style={{
          width: "21px",
          height: "21px",
          display: "inline-block",
        }}
      >
        {icon}
      </span>
      <b style={{ fontSize: "20px", color: "#FFE08A", fontWeight: 600 }}>{value}</b>
      <span>{label}</span>
    </span>
  );
}

function IconBook() {
  return (
    <svg
      viewBox="0 0 24 24"
      style={{
        stroke: "#D9B8ED",
        fill: "none",
        strokeWidth: 1.7,
        strokeLinecap: "round",
        strokeLinejoin: "round",
      }}
    >
      <path d="M3 4q5-2 9 1q4-3 9-1v15q-5-2-9 1q-4-3-9-1zM12 5v15" />
    </svg>
  );
}

function IconUsers() {
  return (
    <svg
      viewBox="0 0 24 24"
      style={{
        stroke: "#D9B8ED",
        fill: "none",
        strokeWidth: 1.7,
        strokeLinecap: "round",
        strokeLinejoin: "round",
      }}
    >
      <circle cx="8" cy="7" r="3" />
      <circle cx="17" cy="8" r="2.5" />
      <path d="M2 21v-3a6 6 0 0 1 12 0v3M16 13q6 0 6 6v2" />
    </svg>
  );
}

function IconLink() {
  return (
    <svg
      viewBox="0 0 24 24"
      style={{
        stroke: "#D9B8ED",
        fill: "none",
        strokeWidth: 1.7,
        strokeLinecap: "round",
        strokeLinejoin: "round",
      }}
    >
      <path d="M10 8l3-3a5 5 0 0 1 7 7l-3 3M14 16l-3 3a5 5 0 0 1-7-7l3-3M8 16l8-8" />
    </svg>
  );
}
