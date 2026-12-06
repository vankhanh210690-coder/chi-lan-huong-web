"use client";

/**
 * AdminShellV2 — layout quản trị. Skin V3 theo 10 ảnh "Thiết kế đề xuất"
 * (desktop 1440 + mobile 390, cô Hương 06/12/2026).
 *
 *  - Sidebar tím đậm cố định bên trái desktop: logo kem, vạch vàng, nav
 *    icon nét + vạch vàng bên trái mục active, thẻ người dùng ở đáy.
 *  - Mobile: top bar (menu · logo · avatar) + drawer.
 *  - Mỗi trang dùng `AdminPageHeader` (breadcrumb + h1 serif + notice).
 *  - Styles scope qua `.admin-v2` (xem `app/(dashboard)/admin/admin.css`).
 *
 * Client component: dùng `usePathname()` để highlight nav active. Layout
 * server-side chỉ truyền prop đã verify (displayName, email).
 */

import { useEffect, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import Image from "next/image";
import { usePathname } from "next/navigation";

import type { NavItem } from "./nav-config";
import { navForRole } from "./nav-config";
import { AdminMobileNav } from "./admin-mobile-nav";
import { AdminSignOut } from "./admin-sign-out";
import { AdminIcon, NAV_ICON } from "./admin-icons";
import { UiSkinProvider } from "@/components/ui/ui-skin";

interface AdminShellV2Props {
  displayName: string;
  email?: string;
  children: ReactNode;
}

export function AdminShellV2({ displayName, email, children }: AdminShellV2Props) {
  const items = navForRole("admin");
  const currentPath = usePathname() ?? "/admin";

  return (
    <UiSkinProvider skin="admin">
      <div className="admin-v2">
        <a
          href="#admin-main"
          className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:rounded focus:bg-white focus:px-3 focus:py-2"
        >
          Bỏ qua điều hướng
        </a>

        <AdminMobileNav
          items={items}
          currentPath={currentPath}
          displayName={displayName}
          email={email}
        />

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

            <hr className="admin-v2__gold-rule" />

            <nav className="admin-v2__nav" aria-label="Danh mục quản trị">
              {items.map((item) => (
                <AdminNavLink
                  key={item.href}
                  item={item}
                  active={isActive(currentPath, item.href)}
                />
              ))}
            </nav>

            <hr className="admin-v2__gold-rule" />

            <AdminUserMenu displayName={displayName} email={email} />
          </aside>

          <main id="admin-main" className="admin-v2__main min-w-0">
            {children}
          </main>
        </div>
      </div>
    </UiSkinProvider>
  );
}

export function AdminNavLink({ item, active }: { item: NavItem; active: boolean }) {
  return (
    <Link
      href={item.href}
      className="admin-v2__nav-item"
      aria-current={active ? "page" : undefined}
    >
      <AdminIcon name={NAV_ICON[item.href] ?? "home"} className="admin-v2__nav-icon" />
      <span className="truncate">{item.label}</span>
    </Link>
  );
}

/**
 * Thẻ người dùng ở đáy sidebar: avatar · tên · mũi tên mở menu (đăng xuất).
 */
function AdminUserMenu({ displayName, email }: { displayName: string; email?: string }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDoc = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onDoc);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDoc);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <div ref={ref} className="relative">
      {open && (
        <div
          role="menu"
          aria-label="Tài khoản của bạn"
          className="absolute bottom-full left-0 right-0 mb-2 rounded-xl border border-[color:var(--a-border-cream)] bg-[color:var(--a-cream-50)] p-2 shadow-xl"
        >
          {email && (
            <div className="truncate px-3 pt-1 pb-2 text-[13px] text-[color:var(--a-text-on-cream-muted)]">
              {email}
            </div>
          )}
          <AdminSignOut variant="item" />
        </div>
      )}
      <button
        type="button"
        className="admin-v2__user w-full rounded-xl text-left hover:bg-white/5 focus-visible:outline-2 focus-visible:outline-[color:var(--a-gold)]"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
      >
        <span className="admin-v2__user-avatar" aria-hidden="true">
          {initials(displayName)}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate font-semibold">{displayName}</span>
          <span className="block truncate text-[13px] opacity-75">Quản trị hệ thống</span>
        </span>
        <AdminIcon name="chevron-down" size={20} />
      </button>
    </div>
  );
}

function isActive(currentPath: string, href: string): boolean {
  if (href === "/admin") return currentPath === "/admin";
  return currentPath === href || currentPath.startsWith(href + "/");
}

export function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

/**
 * Breadcrumb + heading dùng ở mỗi trang admin. Đặt ở top của main content.
 *
 *  - `breadcrumb`: phần sau "Quản trị /" (chuỗi hoặc node). Chuỗi được đánh
 *    dấu `aria-current="page"`.
 *  - `notice`: dải vàng dưới tiêu đề (vd. "Thiết kế đề xuất — chức năng
 *    chưa triển khai"). Chỉ dùng cho trang chưa có chức năng thật.
 *  - `actions`: nút bên phải tiêu đề (desktop) / xếp dưới (mobile).
 */
export function AdminPageHeader({
  breadcrumb,
  title,
  description,
  actions,
  notice,
  showSite = false,
}: {
  breadcrumb?: ReactNode;
  title: string;
  description?: ReactNode;
  actions?: ReactNode;
  notice?: ReactNode;
  showSite?: boolean;
}) {
  return (
    <header className="admin-v2__page-head">
      <div className="admin-v2__topbar">
        <nav className="admin-v2__breadcrumb" aria-label="Vị trí">
          <Link href="/admin">Quản trị</Link>
          <span aria-hidden="true">/</span>
          {breadcrumb ? (
            typeof breadcrumb === "string" ? (
              <span aria-current="page">{breadcrumb}</span>
            ) : (
              breadcrumb
            )
          ) : (
            <span aria-current="page">{title}</span>
          )}
        </nav>
        {showSite && <span className="admin-v2__site hidden lg:inline">levienlanhuong.com</span>}
      </div>
      <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div className="min-w-0 flex-1">
          <h1 className="admin-v2__h1">{title}</h1>
          {description && <p className="admin-v2__subtitle">{description}</p>}
        </div>
        {actions && <div className="flex flex-wrap gap-3 lg:pb-1">{actions}</div>}
      </div>
      {notice && <div className="mt-5">{notice}</div>}
    </header>
  );
}

/**
 * Dải vàng thông báo. `inline` = co theo nội dung (mockup Tài khoản / Lượt AI).
 */
export function AdminNotice({
  children,
  icon = "alert",
  inline = false,
}: {
  children: ReactNode;
  icon?: "alert" | "info";
  inline?: boolean;
}) {
  return (
    <div className={inline ? "a-notice a-notice--inline" : "a-notice"} role="note">
      <AdminIcon name={icon} size={22} />
      <span>{children}</span>
    </div>
  );
}

/** Notice chuẩn cho trang chưa triển khai chức năng. */
export function AdminDraftNotice({ inline = true }: { inline?: boolean }) {
  return (
    <AdminNotice icon="info" inline={inline}>
      <em className="not-italic lg:italic">Thiết kế đề xuất — chức năng chưa triển khai</em>
    </AdminNotice>
  );
}
