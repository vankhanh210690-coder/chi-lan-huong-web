"use client";

/**
 * AdminShellV2 — layout quản trị theo mockup V2 (04/12/2026, cô Hương chốt).
 *
 *  - Sidebar tím đậm cố định bên trái desktop; mobile collapse về top bar + drawer.
 *  - Logo kem phía trên sidebar (dùng logo.png — nguồn chính thức).
 *  - Breadcrumb "Quản trị / <trang>" + h1 serif Noto Serif.
 *  - Styles scope qua `.admin-v2` (xem `admin.css`).
 *
 * Client component: dùng `usePathname()` để highlight nav active. Layout
 * server-side gọi component này và chỉ truyền prop đã verify (displayName,
 * email) — không có logic server bị kéo vào client bundle.
 */

import type { ReactNode } from "react";
import Link from "next/link";
import Image from "next/image";
import { usePathname } from "next/navigation";

import type { NavItem } from "./nav-config";
import { navForRole } from "./nav-config";
import { AdminMobileNav } from "./admin-mobile-nav";
import { AdminSignOut } from "./admin-sign-out";

interface AdminShellV2Props {
  displayName: string;
  email?: string;
  children: ReactNode;
}

export function AdminShellV2({ displayName, email, children }: AdminShellV2Props) {
  const items = navForRole("admin");
  const currentPath = usePathname() ?? "/admin";

  return (
    <div className="admin-v2">
      <a
        href="#admin-main"
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:rounded focus:bg-white focus:px-3 focus:py-2"
      >
        Bỏ qua điều hướng
      </a>

      <AdminMobileNav items={items} currentPath={currentPath} displayName={displayName} />

      <div className="admin-v2__layout">
        <aside className="admin-v2__sidebar hidden lg:flex" aria-label="Điều hướng quản trị">
          <Link
            href="/admin"
            className="admin-v2__brand"
            aria-label="Về trang tổng quan quản trị"
          >
            <Image
              src="/brand/logo.png"
              alt="levienlanhuong.com — Learn with clarity · Write with confidence"
              width={2172}
              height={724}
              priority
            />
          </Link>

          <nav className="admin-v2__nav" aria-label="Danh mục quản trị">
            {items.map((item) => (
              <AdminNavLink key={item.href} item={item} active={isActive(currentPath, item.href)} />
            ))}
          </nav>

          <div className="admin-v2__user">
            <span className="admin-v2__user-avatar" aria-hidden="true">
              {initials(displayName)}
            </span>
            <div className="min-w-0 flex-1">
              <div className="truncate font-semibold text-[13px]">{displayName}</div>
              {email && <div className="truncate text-[11px] opacity-80">{email}</div>}
            </div>
            <AdminSignOut />
          </div>
        </aside>

        <main id="admin-main" className="admin-v2__main min-w-0">
          {children}
        </main>
      </div>
    </div>
  );
}

function AdminNavLink({ item, active }: { item: NavItem; active: boolean }) {
  return (
    <Link
      href={item.href}
      className="admin-v2__nav-item"
      aria-current={active ? "page" : undefined}
    >
      <NavIcon href={item.href} />
      <span className="truncate">{item.label}</span>
    </Link>
  );
}

/**
 * Icon SVG inline cho từng nav item — không cần icon pack lib.
 */
function NavIcon({ href }: { href: string }) {
  const common = {
    className: "admin-v2__nav-icon",
    "aria-hidden": true,
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 1.6,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
  };
  switch (href) {
    case "/admin":
      return (
        <svg viewBox="0 0 24 24" {...common}>
          <path d="M3 12 12 4l9 8" />
          <path d="M5 10v10h14V10" />
        </svg>
      );
    case "/admin/accounts":
      return (
        <svg viewBox="0 0 24 24" {...common}>
          <circle cx="12" cy="8" r="4" />
          <path d="M4 20c1.5-4 5-6 8-6s6.5 2 8 6" />
        </svg>
      );
    case "/admin/classes":
      return (
        <svg viewBox="0 0 24 24" {...common}>
          <rect x="3" y="5" width="18" height="14" rx="2" />
          <path d="M3 9h18" />
        </svg>
      );
    case "/admin/lessons":
      return (
        <svg viewBox="0 0 24 24" {...common}>
          <path d="M4 5h11a3 3 0 0 1 3 3v12H7a3 3 0 0 1-3-3V5z" />
          <path d="M4 5v12" />
        </svg>
      );
    case "/admin/ai-credits":
      return (
        <svg viewBox="0 0 24 24" {...common}>
          <path d="M12 3v3M12 18v3M4.2 4.2l2.1 2.1M17.7 17.7l2.1 2.1M3 12h3M18 12h3M4.2 19.8l2.1-2.1M17.7 6.3l2.1-2.1" />
          <circle cx="12" cy="12" r="3" />
        </svg>
      );
    case "/admin/review-routing":
      return (
        <svg viewBox="0 0 24 24" {...common}>
          <path d="M4 7h12l-3-3M20 17H8l3 3" />
        </svg>
      );
    case "/admin/rubrics":
      return (
        <svg viewBox="0 0 24 24" {...common}>
          <path d="M9 11l2 2 4-4" />
          <rect x="4" y="4" width="16" height="16" rx="2" />
        </svg>
      );
    case "/admin/reports":
      return (
        <svg viewBox="0 0 24 24" {...common}>
          <path d="M4 20V10M10 20V4M16 20v-8M22 20H2" />
        </svg>
      );
    case "/admin/audit-logs":
      return (
        <svg viewBox="0 0 24 24" {...common}>
          <path d="M6 3h9l4 4v14H6z" />
          <path d="M8 11h8M8 15h5" />
        </svg>
      );
    case "/admin/settings":
      return (
        <svg viewBox="0 0 24 24" {...common}>
          <circle cx="12" cy="12" r="3" />
          <path d="M12 3v2M12 19v2M5.6 5.6l1.4 1.4M17 17l1.4 1.4M3 12h2M19 12h2M5.6 18.4L7 17M17 7l1.4-1.4" />
        </svg>
      );
    default:
      return (
        <svg viewBox="0 0 24 24" {...common}>
          <circle cx="12" cy="12" r="4" />
        </svg>
      );
  }
}

function isActive(currentPath: string, href: string): boolean {
  if (href === "/admin") return currentPath === "/admin";
  return currentPath === href || currentPath.startsWith(href + "/");
}

function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0].slice(0, 1).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

/**
 * Breadcrumb + heading dùng ở mỗi trang admin V2. Đặt ở top của main content.
 */
export function AdminPageHeader({
  breadcrumb,
  title,
  description,
  actions,
}: {
  breadcrumb?: ReactNode;
  title: string;
  description?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <header className="mb-4">
      <div className="admin-v2__breadcrumb">
        <Link href="/admin">Quản trị</Link>
        {breadcrumb && (
          <>
            <span className="mx-2">/</span>
            {breadcrumb}
          </>
        )}
      </div>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <h1 className="admin-v2__h1">{title}</h1>
          {description && <p className="admin-v2__subtitle">{description}</p>}
        </div>
        {actions && <div className="flex flex-wrap gap-2 pt-1">{actions}</div>}
      </div>
    </header>
  );
}
