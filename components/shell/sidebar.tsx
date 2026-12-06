"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { Role } from "@/lib/auth/roles";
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

const BRAND_INITIAL = "LH";

/**
 * App shell sidebar — compact navigation rail.
 *
 * Dự định: KHÔNG có logo lớn + decorations ở đây để tránh trùng lặp với
 * LibrarySidebarPane (nơi tái hiện mockup học liệu đầy đủ). Rail này chỉ
 * phục vụ chuyển trang chính + tên user.
 *
 * Phong cách: tím đậm nhẹ + text/badge Roboto Condensed khớp library pane
 * để visual language đồng bộ, nhưng không "cạnh tranh" độ nổi với khối học
 * liệu bên phải.
 */
export function Sidebar({ items, displayName, email, role }: SidebarProps) {
  const pathname = usePathname();
  const initial = (displayName?.trim().charAt(0) || email?.trim().charAt(0) || "·").toUpperCase();

  return (
    <aside
      aria-label="Điều hướng chính"
      className="relative hidden md:flex md:w-[216px] md:flex-shrink-0 md:flex-col"
      style={{
        background: "linear-gradient(180deg, #2A1440 0%, #3A1C61 100%)",
        color: "#EADFF4",
      }}
    >
      {/* Compact brand mark — chỉ LH text badge, logo lớn dành cho library pane */}
      <div
        className="flex items-center gap-2"
        style={{ padding: "18px 16px 14px", borderBottom: "1px solid rgba(255,255,255,0.1)" }}
      >
        <Link
          href="/"
          aria-label="Về trang chủ levienlanhuong.com"
          className="flex items-center gap-2 rounded focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#FCB715]"
        >
          <div
            aria-hidden="true"
            className="grid place-items-center font-bold"
            style={{
              width: "34px",
              height: "34px",
              borderRadius: "9px",
              background: "linear-gradient(135deg, #7A3E9C, #4A2467)",
              color: "#FCB715",
              fontFamily: "var(--font-roboto-condensed), Arial, sans-serif",
              fontSize: "13px",
              letterSpacing: "0.02em",
              border: "1px solid rgba(252,183,21,0.4)",
            }}
          >
            {BRAND_INITIAL}
          </div>
          <div
            style={{
              fontFamily: "var(--font-roboto-condensed), Arial, sans-serif",
              fontSize: "11px",
              letterSpacing: "0.14em",
              color: "#EADFF4",
              textTransform: "uppercase",
              fontWeight: 700,
            }}
          >
            levienlanhuong
          </div>
        </Link>
      </div>

      {/* Nav items */}
      <nav className="flex-1 overflow-y-auto" style={{ padding: "10px 10px 14px" }}>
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
                    isActive ? "" : "hover:bg-white/[0.06]",
                  )}
                  style={{
                    gap: "10px",
                    padding: "9px 12px",
                    borderRadius: "9px",
                    fontFamily: "var(--font-roboto-condensed), 'Arial Narrow', Arial, sans-serif",
                    fontWeight: 700,
                    fontSize: "14px",
                    letterSpacing: "0.01em",
                    borderLeft: `3px solid ${isActive ? "#FCB715" : "transparent"}`,
                    background: isActive ? "rgba(255,255,255,0.1)" : "transparent",
                    color: isActive ? "#fff" : "#C9B3DF",
                  }}
                >
                  <span
                    aria-hidden="true"
                    className="shrink-0 grid place-items-center"
                    style={{
                      width: "22px",
                      height: "22px",
                      borderRadius: "6px",
                      background: isActive
                        ? "linear-gradient(135deg, #DD5A28, #FCB715)"
                        : "rgba(255,255,255,0.08)",
                      fontFamily: "var(--font-roboto-mono), Menlo, monospace",
                      fontSize: "11px",
                      color: isActive ? "#3A1E00" : "#C9B3DF",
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

      {/* User card */}
      {displayName && (
        <div
          className="flex items-center gap-2"
          style={{
            padding: "12px 14px 16px",
            borderTop: "1px solid rgba(255,255,255,0.1)",
          }}
        >
          <div
            aria-hidden="true"
            className="grid place-items-center font-bold shrink-0"
            style={{
              width: "32px",
              height: "32px",
              borderRadius: "9px",
              background: "linear-gradient(135deg, #DD5A28, #FCB715)",
              color: "#3A1E00",
              fontFamily: "var(--font-roboto-condensed), Arial, sans-serif",
              fontSize: "14px",
            }}
          >
            {initial}
          </div>
          <div className="min-w-0 flex-1">
            <div className="truncate" style={{ color: "#fff", fontSize: "12px", fontWeight: 600 }}>
              {displayName}
            </div>
            {role && (
              <div
                className="truncate"
                style={{ color: "#B9A3CF", fontSize: "10.5px", letterSpacing: "0.02em" }}
              >
                {ROLE_SHORT[role]}
              </div>
            )}
          </div>
        </div>
      )}
    </aside>
  );
}
