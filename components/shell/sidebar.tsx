"use client";

/**
 * Sidebar V3 dùng chung cho cả 3 không gian (admin · giáo viên · học viên),
 * theo mẫu sidebar bài giảng của cô Hương
 * (levienlanhuongk84.github.io/life-pre-u10cd-stuff-websites-en):
 *
 *  - Nền lụa tím đậm, khung logo JH + quầng sáng + vạch vàng (BrandLockup).
 *  - Nhóm có nhãn chữ hoa nhỏ, giãn cách (BẮT ĐẦU, HỌC TẬP…).
 *  - Mỗi mục là thẻ kính tím bo 13px: ô vuông chứa icon · nhãn · mũi tên ›.
 *    Hover: nền + viền sáng hơn. Bấm: nhún nhẹ. Đang mở: thẻ tím sáng viền
 *    trắng phát quang, ô icon vàng mật ong, sóng lụa ở góc.
 *  - Thẻ người dùng ở đáy (mở menu đăng xuất).
 *
 * `ShellNavList` dùng chung cho sidebar desktop và drawer mobile.
 * Styles: `.admin-v2__*` trong app/(dashboard)/admin/admin.css.
 */

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";

import { BrandLockup } from "@/components/brand/brand-lockup";
import { pickActiveHref } from "@/lib/shell/active-nav";

import type { NavItem } from "./nav-config";
import { AdminIcon, NAV_ICON } from "./admin-icons";
import { AdminSignOut } from "./admin-sign-out";
import { initials, useShellConfig } from "./shell-config";

interface SidebarProps {
  items: NavItem[];
  displayName: string;
  email?: string;
  /** Dòng phụ trong thẻ người dùng; mặc định theo không gian hiện tại. */
  userRoleLabel?: string;
}

export function Sidebar({ items, displayName, email, userRoleLabel }: SidebarProps) {
  const config = useShellConfig();

  return (
    <aside className="admin-v2__sidebar hidden lg:flex" aria-label="Điều hướng chính">
      <Link
        href={config.homeHref}
        className="admin-v2__brand"
        aria-label={`Về trang tổng quan — ${config.spaceLabel}`}
      >
        <BrandLockup markWidth={156} priority />
      </Link>

      <nav className="admin-v2__nav" aria-label="Danh mục">
        <ShellNavList items={items} />
      </nav>

      <hr className="admin-v2__gold-rule" />

      <ShellUserMenu
        displayName={displayName}
        email={email}
        roleLabel={userRoleLabel ?? config.userRoleLabel}
      />
    </aside>
  );
}

/** Danh mục chia nhóm theo `navGroups` của không gian hiện tại. */
export function ShellNavList({ items }: { items: NavItem[] }) {
  const { navGroups } = useShellConfig();
  const pathname = usePathname() ?? "";
  const activeHref = pickActiveHref(items, pathname);

  const grouped = new Set(navGroups.flatMap((g) => g.hrefs));
  const groups = navGroups.map((g) => ({
    label: g.label,
    items: items.filter((i) => g.hrefs.includes(i.href)),
  }));
  const rest = items.filter((i) => !grouped.has(i.href));
  if (rest.length > 0) groups.push({ label: "Khác", items: rest });

  return (
    <>
      {groups
        .filter((g) => g.items.length > 0)
        .map((g) => (
          <div key={g.label} className="admin-v2__nav-group" role="group" aria-label={g.label}>
            <div className="admin-v2__nav-group-label" aria-hidden="true">
              {g.label}
            </div>
            {g.items.map((item) => {
              const isActive = item.href === activeHref;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className="admin-v2__nav-item"
                  aria-current={isActive ? "page" : undefined}
                >
                  <span className="admin-v2__nav-idx" aria-hidden="true">
                    <AdminIcon name={NAV_ICON[item.href] ?? "home"} size={17} strokeWidth={1.8} />
                  </span>
                  <span className="truncate">{item.label}</span>
                </Link>
              );
            })}
          </div>
        ))}
    </>
  );
}

/**
 * Thẻ người dùng ở đáy sidebar: avatar · tên · vai trò · mũi tên mở menu
 * (email + đăng xuất).
 */
function ShellUserMenu({
  displayName,
  email,
  roleLabel,
}: {
  displayName: string;
  email?: string;
  roleLabel: string;
}) {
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
          <span className="block truncate text-[13px] opacity-75">{roleLabel}</span>
        </span>
        <AdminIcon name="chevron-down" size={20} />
      </button>
    </div>
  );
}
