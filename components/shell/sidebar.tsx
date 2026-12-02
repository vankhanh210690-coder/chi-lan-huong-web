"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { isActiveItem } from "@/lib/shell/active-nav";
import { cn } from "@/lib/ui/cn";
import type { NavItem } from "./nav-config";

interface SidebarProps {
  items: NavItem[];
  /**
   * Giữ prop `brand` cho tương thích chữ ký cũ (S1C/S2B2 truyền vào), nhưng
   * hiển thị dùng ảnh logo chính thức thay cho chuỗi text. Prop có thể bỏ ở
   * sprint sau khi mọi caller không truyền nữa.
   */
  brand?: string;
}

/**
 * Sidebar nav app shell — redesign tím gradient theo mockup cô Hương Dec-2026.
 *
 * Thiết kế:
 *  - Background gradient tím đậm (#3a1259 → #5a2898 → #3a1259) phủ toàn bộ aside
 *  - Logo đóng khung trắng bo tròn (đặt lên nền tím để brand mark nổi)
 *  - Các nav item là pill rounded-full với số thứ tự + label
 *  - Active: badge số cam + glow trắng; non-active: trong suốt + hover tăng độ đục
 *  - Sparkle decorative pure CSS (radial-gradient dots)
 */
export function Sidebar(_props: SidebarProps) {
  const { items } = _props;
  const pathname = usePathname();

  return (
    <aside
      aria-label="Điều hướng chính"
      className="relative hidden overflow-hidden md:flex md:w-64 md:flex-shrink-0 md:flex-col"
      style={{
        background: "linear-gradient(180deg, #3a1259 0%, #5a2898 50%, #3a1259 100%)",
      }}
    >
      {/* Decorative sparkles */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 opacity-25"
        style={{
          background:
            "radial-gradient(circle at 20% 8%, rgba(255,255,255,0.18) 0 1.5px, transparent 2px), " +
            "radial-gradient(circle at 80% 15%, rgba(255,255,255,0.12) 0 1.5px, transparent 2px), " +
            "radial-gradient(circle at 70% 60%, rgba(255,255,255,0.14) 0 1.5px, transparent 2px), " +
            "radial-gradient(circle at 15% 85%, rgba(255,255,255,0.12) 0 1.5px, transparent 2px), " +
            "radial-gradient(circle at 85% 92%, rgba(255,255,255,0.15) 0 1.5px, transparent 2px)",
          backgroundSize: "260px 260px, 300px 300px, 240px 240px, 280px 280px, 300px 300px",
        }}
      />

      {/* Logo mark + brand name */}
      <div className="relative flex flex-col items-center gap-2 px-4 pb-6 pt-6">
        <Link
          href="/"
          aria-label="Về trang chủ levienlanhuong.com"
          className="flex flex-col items-center gap-2 rounded focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
        >
          <Image
            src="/brand/logo-mark.png"
            alt=""
            width={340}
            height={290}
            priority
            className="h-20 w-auto select-none"
          />
          <p className="text-[10px] font-medium uppercase tracking-[0.18em] text-white/85">
            LEVIENLANHUONG.COM
          </p>
        </Link>
      </div>

      {/* Nav items */}
      <nav className="relative flex-1 overflow-y-auto px-3 pb-5">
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
                      ? "bg-white/15 ring-2 ring-[#c8a4ff] shadow-[0_0_20px_rgba(200,164,255,0.4)]"
                      : "bg-white/5 ring-1 ring-white/10 hover:bg-white/10 hover:ring-white/25",
                  )}
                >
                  <span
                    aria-hidden="true"
                    className={cn(
                      "inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-[14px] font-bold tabular-nums",
                      isActive
                        ? "bg-[#f5a623] text-[#2c0a4e] shadow-[0_0_10px_rgba(245,166,35,0.55)]"
                        : "bg-white/15 text-white/85",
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
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
    </aside>
  );
}
