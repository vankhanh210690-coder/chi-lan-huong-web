"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { BrandLogo } from "@/components/brand/brand-logo";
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

export function Sidebar(_props: SidebarProps) {
  const { items } = _props;
  const pathname = usePathname();

  return (
    <aside
      aria-label="Điều hướng chính"
      className="hidden md:flex md:w-64 md:flex-shrink-0 md:flex-col bg-[color:var(--color-surface)] border-r border-[color:var(--color-border)]"
    >
      <div className="px-5 py-5 border-b border-[color:var(--color-border)]">
        <Link
          href="/"
          aria-label="Về trang chủ levienlanhuong.com"
          className="inline-flex focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[color:var(--color-focus-ring)] rounded"
        >
          <BrandLogo size="sm" priority />
        </Link>
      </div>
      <nav className="flex-1 overflow-y-auto py-4">
        <ul className="flex flex-col gap-1 px-3">
          {items.map((item) => {
            const isActive =
              pathname === item.href || (item.href !== "/" && pathname.startsWith(`${item.href}/`));
            return (
              <li key={item.href}>
                <Link
                  href={item.href}
                  aria-current={isActive ? "page" : undefined}
                  className={cn(
                    "flex items-center min-h-[44px] rounded-[10px] px-3 text-[15px]",
                    "transition-colors focus-visible:outline-2 focus-visible:outline-offset-2",
                    "focus-visible:outline-[color:var(--color-focus-ring)]",
                    isActive
                      ? "bg-[color:var(--color-primary-soft)] text-[color:var(--color-primary)] font-semibold"
                      : "text-[color:var(--color-text-primary)] hover:bg-[color:var(--color-primary-soft)]",
                  )}
                >
                  <span
                    aria-hidden="true"
                    className={cn(
                      "inline-block w-1.5 h-6 rounded-full mr-3 flex-shrink-0 transition-colors",
                      isActive ? "bg-[color:var(--color-primary)]" : "bg-transparent",
                    )}
                  />
                  <span>{item.label}</span>
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
    </aside>
  );
}
