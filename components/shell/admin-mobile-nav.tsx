"use client";

/**
 * Top bar + drawer cho admin trên màn hình < lg (mockup mobile 390):
 * nút menu bên trái · logo kem ở giữa · avatar tròn bên phải.
 */

import { useEffect, useState } from "react";
import Link from "next/link";
import Image from "next/image";

import type { NavItem } from "./nav-config";
import { AdminIcon, NAV_ICON } from "./admin-icons";
import { AdminSignOut } from "./admin-sign-out";

interface Props {
  items: NavItem[];
  currentPath: string;
  displayName: string;
  email?: string;
}

export function AdminMobileNav({ items, currentPath, displayName, email }: Props) {
  const [open, setOpen] = useState(false);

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

  const avatar = initialsOf(displayName);

  return (
    <div className="lg:hidden">
      <header
        className="sticky top-0 z-30 grid grid-cols-[44px_1fr_44px] items-center gap-3 px-4 py-2.5"
        style={{
          background: "linear-gradient(180deg, var(--a-plum-900) 0%, var(--a-plum-800) 100%)",
          color: "var(--a-text-on-plum)",
        }}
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
          href="/admin"
          aria-label="Về trang tổng quan"
          className="mx-auto inline-flex max-w-[230px] items-center rounded-xl bg-[color:var(--a-cream-50)] px-3 py-1.5 shadow-md"
        >
          <Image
            src="/brand/logo.png"
            alt="levienlanhuong.com"
            width={2172}
            height={724}
            priority
            className="h-9 w-auto"
          />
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
          aria-label="Danh mục quản trị"
          onClick={(e) => {
            if (e.target === e.currentTarget) setOpen(false);
          }}
        >
          <nav
            className="absolute left-0 top-0 flex h-full w-[290px] flex-col overflow-y-auto p-4 shadow-xl"
            style={{
              background: "linear-gradient(180deg, var(--a-plum-900) 0%, var(--a-plum-950) 100%)",
              color: "var(--a-text-on-plum)",
            }}
            onClick={(e) => {
              const target = e.target as HTMLElement;
              if (target.closest("a[href]")) setOpen(false);
            }}
          >
            <div className="flex items-center justify-between gap-3">
              <div className="rounded-xl bg-[color:var(--a-cream-50)] px-3 py-2">
                <Image
                  src="/brand/logo.png"
                  alt="levienlanhuong.com"
                  width={2172}
                  height={724}
                  priority
                  className="h-9 w-auto"
                />
              </div>
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Đóng"
                className="inline-flex h-10 w-10 items-center justify-center rounded-lg hover:bg-white/10"
              >
                <AdminIcon name="x" size={22} />
              </button>
            </div>

            <hr className="admin-v2__gold-rule" />

            <div className="flex flex-col gap-1">
              {items.map((item) => {
                const active =
                  item.href === "/admin"
                    ? currentPath === "/admin"
                    : currentPath === item.href || currentPath.startsWith(item.href + "/");
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    aria-current={active ? "page" : undefined}
                    className="admin-v2__nav-item"
                  >
                    <AdminIcon
                      name={NAV_ICON[item.href] ?? "home"}
                      className="admin-v2__nav-icon"
                    />
                    <span>{item.label}</span>
                  </Link>
                );
              })}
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

function initialsOf(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}
