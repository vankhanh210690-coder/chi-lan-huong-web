"use client";

/**
 * Top bar + drawer trên màn hình < lg (mockup mobile 390), dùng chung cho
 * admin · giáo viên · học viên: nút menu bên trái · logo ở giữa · avatar
 * tròn bên phải. Drawer lặp lại khung logo + danh mục của sidebar desktop.
 */

import { useEffect, useState } from "react";
import Link from "next/link";

import { BrandLockup } from "@/components/brand/brand-lockup";

import type { NavItem } from "./nav-config";
import { AdminIcon } from "./admin-icons";
import { AdminSignOut } from "./admin-sign-out";
import { initials, useShellConfig } from "./shell-config";
import { ShellNavList } from "./sidebar";

interface Props {
  items: NavItem[];
  displayName: string;
  email?: string;
}

export function ShellMobileNav({ items, displayName, email }: Props) {
  const [open, setOpen] = useState(false);
  const config = useShellConfig();

  // Khoá scroll body + Esc để đóng khi drawer mở.
  useEffect(() => {
    if (!open) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const handler = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("keydown", handler);
    return () => {
      document.body.style.overflow = prev;
      document.removeEventListener("keydown", handler);
    };
  }, [open]);

  const avatar = initials(displayName);

  return (
    <div className="lg:hidden">
      <header
        className="admin-v2__mbar sticky top-0 z-30 grid grid-cols-[44px_1fr_44px] items-center gap-3 px-4 py-2"
        style={{ color: "var(--a-text-on-plum)" }}
      >
        <button
          type="button"
          onClick={() => setOpen(true)}
          aria-label="Mở danh mục"
          aria-expanded={open}
          className="inline-flex h-11 w-11 items-center justify-center rounded-lg hover:bg-white/10"
        >
          <AdminIcon name="menu" size={26} />
        </button>
        <Link
          href={config.homeHref}
          aria-label={`Về trang tổng quan — ${config.spaceLabel}`}
          className="mx-auto inline-flex items-center rounded-xl px-2 py-1"
        >
          <BrandLockup variant="inline" priority />
        </Link>
        <span className="a-avatar a-avatar--sm justify-self-end" title={displayName}>
          {avatar}
        </span>
      </header>

      {open && (
        <div
          className="fixed inset-0 z-50 bg-black/55 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-label={`Danh mục — ${config.spaceLabel}`}
          onClick={(e) => {
            if (e.target === e.currentTarget) setOpen(false);
          }}
        >
          <nav
            className="admin-v2__drawer absolute left-0 top-0 flex h-full w-[290px] flex-col overflow-y-auto p-4 shadow-xl"
            style={{ color: "var(--a-text-on-plum)" }}
            onClick={(e) => {
              const target = e.target as HTMLElement;
              if (target.closest("a[href]")) setOpen(false);
            }}
          >
            {/* Khung logo giống sidebar desktop (quầng sáng · tên miền · vạch vàng) */}
            <div className="relative">
              <Link
                href={config.homeHref}
                aria-label={`Về trang tổng quan — ${config.spaceLabel}`}
                className="admin-v2__brand admin-v2__brand--drawer"
              >
                <BrandLockup markWidth={136} />
              </Link>
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Đóng"
                className="absolute right-0 top-0 inline-flex h-10 w-10 items-center justify-center rounded-lg bg-[rgba(37,10,61,0.35)] hover:bg-white/15"
              >
                <AdminIcon name="x" size={22} />
              </button>
            </div>

            <div className="admin-v2__nav admin-v2__nav--drawer">
              <ShellNavList items={items} />
            </div>

            <hr className="admin-v2__gold-rule" />

            <div className="flex items-center gap-3 px-1">
              <span className="admin-v2__user-avatar" aria-hidden="true">
                {avatar}
              </span>
              <div className="min-w-0 flex-1">
                <div className="truncate text-[15px] font-semibold">{displayName}</div>
                {email && <div className="truncate text-[12px] opacity-75">{email}</div>}
              </div>
              <AdminSignOut />
            </div>
          </nav>
        </div>
      )}
    </div>
  );
}
