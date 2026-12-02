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
 * Sidebar nav app shell — redesign v3 (tím gradient + decoration + user card).
 *
 * So với v2:
 *  - Logo bỏ khung trắng vuông → render trực tiếp trên nền tím (logo mark
 *    đã có nền tím khớp).
 *  - Thêm `LibraryLeafDecorations` (reuse từ library pane) — soft leaves +
 *    sparkles + light flare cho sidebar sinh động, không bị phẳng.
 *  - Thêm user card ở bottom (avatar initial + tên + role) → fill chỗ trống
 *    + cho user quick-access thông tin tài khoản.
 *  - Active state giữ nguyên badge cam + ring glow, thêm micro-animation
 *    scale nhẹ khi hover (motion-safe only).
 */
export function Sidebar({ items, displayName, email, role }: SidebarProps) {
  const pathname = usePathname();
  const initial = (displayName?.trim().charAt(0) || email?.trim().charAt(0) || "·").toUpperCase();

  return (
    <aside
      aria-label="Điều hướng chính"
      className="relative hidden overflow-hidden md:flex md:w-64 md:flex-shrink-0 md:flex-col"
      style={{
        background: "radial-gradient(ellipse at 50% 20%, #7a3bbd 0%, #4a1a85 45%, #2a0e4d 100%)",
      }}
    >
      <LibraryLeafDecorations />

      {/* Logo mark + brand name */}
      <div className="relative flex flex-col items-center gap-2 px-4 pb-5 pt-6">
        <Link
          href="/"
          aria-label="Về trang chủ levienlanhuong.com"
          className="flex flex-col items-center gap-2 rounded focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
        >
          <Image
            src="/brand/logo-mark.png"
            alt=""
            width={502}
            height={368}
            priority
            className="h-20 w-auto select-none drop-shadow-[0_6px_20px_rgba(0,0,0,0.45)]"
          />
          <p className="text-[10px] font-medium uppercase tracking-[0.22em] text-white/85">
            LEVIENLANHUONG.COM
          </p>
        </Link>
        <div className="my-1 flex items-center gap-2" aria-hidden="true">
          <span className="h-px w-6 bg-white/25" />
          <span className="text-[9px] text-white/50">✦</span>
          <span className="h-px w-6 bg-white/25" />
        </div>
      </div>

      {/* Nav items */}
      <nav className="relative flex-1 overflow-y-auto px-3 pb-3">
        <ul className="flex flex-col gap-2">
          {items.map((item, idx) => {
            const isActive = isActiveItem(items, pathname, item.href);
            return (
              <li key={item.href} className="list-none">
                <Link
                  href={item.href}
                  aria-current={isActive ? "page" : undefined}
                  className={cn(
                    "group flex items-center gap-3 rounded-full px-3 py-2.5",
                    "backdrop-blur-sm transition-all duration-200",
                    "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white",
                    isActive
                      ? "bg-gradient-to-r from-[#a56bf0]/30 to-[#7a3bbd]/30 ring-2 ring-[#d4b3ff] shadow-[0_0_24px_rgba(212,179,255,0.5)]"
                      : "bg-white/[0.08] ring-1 ring-white/20 hover:bg-white/[0.14] hover:ring-white/35 motion-safe:hover:translate-x-0.5",
                  )}
                >
                  <span
                    aria-hidden="true"
                    className={cn(
                      "inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-[14px] font-bold tabular-nums",
                      isActive
                        ? "bg-gradient-to-br from-[#ffc857] to-[#f5a623] text-[#2c0a4e] shadow-[0_0_12px_rgba(245,166,35,0.65)]"
                        : "bg-white/15 text-white/95 ring-1 ring-white/20",
                    )}
                  >
                    {idx + 1}
                  </span>
                  <span
                    className={cn(
                      "flex-1 truncate text-[15px] font-semibold",
                      isActive ? "text-white" : "text-white/90",
                    )}
                  >
                    {item.label}
                  </span>
                  {isActive && (
                    <svg aria-hidden="true" viewBox="0 0 20 20" className="h-4 w-4 text-white">
                      <path
                        d="M7.5 5l5 5-5 5"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                    </svg>
                  )}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>

      {/* User card bottom */}
      {displayName && (
        <div className="relative mx-3 mb-4 flex items-center gap-3 rounded-2xl bg-white/[0.1] p-3 ring-1 ring-white/20 backdrop-blur-sm">
          <div
            aria-hidden="true"
            className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-[#ffc857] to-[#f5a623] text-[16px] font-bold text-[#2c0a4e] shadow-[0_0_10px_rgba(245,166,35,0.5)]"
          >
            {initial}
          </div>
          <div className="min-w-0 flex-1">
            <div className="truncate text-[13px] font-semibold text-white">{displayName}</div>
            {role && <div className="truncate text-[11px] text-white/70">{ROLE_SHORT[role]}</div>}
          </div>
        </div>
      )}
    </aside>
  );
}
