"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import type { Role } from "@/lib/auth/roles";
import { LibraryLeafDecorations } from "@/components/library/library-decorations";
import { isActiveItem } from "@/lib/shell/active-nav";
import { cn } from "@/lib/ui/cn";
import type { NavItem } from "./nav-config";

interface SidebarProps {
  items: NavItem[];
  displayName?: string;
  email?: string;
  role?: Role;
  brand?: string;
}

const ROLE_SHORT: Record<Role, string> = {
  student: "Học viên",
  teacher: "Giáo viên",
  admin: "Quản trị viên",
};

/**
 * Shell sidebar — khớp 1:1 CSS tokens từ site học liệu cô Hương
 * (https://levienlanhuongk84.github.io/*). Design tokens copy nguyên:
 *   - Rail bg: linear-gradient(160deg, #4A2467 0%, #613087 62%, #7A3E9C 100%)
 *   - Rail width: 296px (`--rail-w` ở site gốc)
 *   - Padding brand: 26px 24px 18px, border-bottom rgba(255,255,255,.14)
 *   - Font: Roboto Condensed cho nav items, Roboto Mono cho số
 *   - Active: border-left 3px #FCB715 (gold) + bg rgba(255,255,255,.12) + idx
 *     bg linear-gradient 135deg orange→gold (text #3A1E00)
 *   - Idx badge 26×26 border-radius 7px (rounded rectangle, KHÔNG phải circle)
 */
export function Sidebar({ items, displayName, email, role }: SidebarProps) {
  const pathname = usePathname();
  const initial = (displayName?.trim().charAt(0) || email?.trim().charAt(0) || "·").toUpperCase();

  return (
    <aside
      aria-label="Điều hướng chính"
      className="relative hidden overflow-hidden md:flex md:w-[296px] md:flex-shrink-0 md:flex-col"
      style={{
        background: "linear-gradient(160deg, #4A2467 0%, #613087 62%, #7A3E9C 100%)",
        color: "#F4EAFB",
      }}
    >
      <LibraryLeafDecorations />

      {/* Rail brand */}
      <div
        className="relative flex flex-col items-center gap-1"
        style={{ padding: "26px 24px 18px", borderBottom: "1px solid rgba(255,255,255,0.14)" }}
      >
        <Link
          href="/"
          aria-label="Về trang chủ levienlanhuong.com"
          className="flex flex-col items-center gap-2 rounded focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#FCB715]"
        >
          <Image
            src="/brand/logo-mark.png"
            alt=""
            width={502}
            height={368}
            priority
            className="h-20 w-auto select-none drop-shadow-[0_6px_20px_rgba(0,0,0,0.45)]"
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
            LEVIENLANHUONG.COM
          </p>
        </Link>
      </div>

      {/* Rail nav */}
      <nav className="relative flex-1 overflow-y-auto" style={{ padding: "12px 12px 18px" }}>
        <ul className="flex flex-col" style={{ gap: "2px" }}>
          {items.map((item, idx) => {
            const isActive = isActiveItem(items, pathname, item.href);
            return (
              <li key={item.href} className="list-none">
                <Link
                  href={item.href}
                  aria-current={isActive ? "page" : undefined}
                  className={cn(
                    "w-full flex items-center text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#FCB715]",
                    isActive ? "" : "hover:bg-white/[0.08]",
                  )}
                  style={{
                    gap: "12px",
                    padding: "11px 12px",
                    borderRadius: "10px",
                    fontFamily: "var(--font-roboto-condensed), 'Arial Narrow', Arial, sans-serif",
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
                      fontFamily: "var(--font-roboto-mono), 'SF Mono', Menlo, Consolas, monospace",
                      fontSize: "0.78em",
                      color: isActive ? "#3A1E00" : "#E3D2F0",
                      fontWeight: 700,
                    }}
                  >
                    {idx + 1}
                  </span>
                  <span className="flex-1 truncate">{item.label}</span>
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>

      {/* Rail foot — user card */}
      {displayName && (
        <div
          className="relative"
          style={{
            padding: "12px 24px 18px",
            borderTop: "1px solid rgba(255,255,255,0.14)",
            fontSize: "0.78em",
            color: "#B9A3CF",
          }}
        >
          <div className="flex items-center gap-3">
            <div
              aria-hidden="true"
              className="inline-flex shrink-0 items-center justify-center font-bold"
              style={{
                width: "36px",
                height: "36px",
                borderRadius: "10px",
                background: "linear-gradient(135deg, #DD5A28, #FCB715)",
                color: "#3A1E00",
                fontFamily: "var(--font-roboto-condensed), Arial, sans-serif",
                fontSize: "1.25em",
              }}
            >
              {initial}
            </div>
            <div className="min-w-0 flex-1">
              <div className="truncate font-semibold" style={{ color: "#fff", fontSize: "1.05em" }}>
                {displayName}
              </div>
              {role && <div className="truncate">{ROLE_SHORT[role]}</div>}
            </div>
          </div>
        </div>
      )}
    </aside>
  );
}
