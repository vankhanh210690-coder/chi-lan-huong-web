"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import type { NavItem } from "./nav-config";

interface Props {
  items: NavItem[];
  currentPath: string;
  displayName: string;
}

export function AdminMobileNav({ items, currentPath, displayName }: Props) {
  const [open, setOpen] = useState(false);

  // Đóng drawer khi mở trang khác: dùng event delegation ở panel nav
  // (xem onClick dưới), KHÔNG đặt setState trong useEffect chạy theo
  // currentPath — rule `react-hooks/set-state-in-effect` của Next 16 chặn.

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

  return (
    <div className="lg:hidden">
      <header
        className="sticky top-0 z-30 flex items-center gap-3 border-b px-4 py-3"
        style={{
          background: "linear-gradient(180deg, #2c0e46 0%, #1f0a35 100%)",
          borderBottomColor: "rgba(255,255,255,0.1)",
          color: "#f3e9ff",
        }}
      >
        <button
          type="button"
          onClick={() => setOpen(true)}
          aria-label="Mở danh mục"
          className="inline-flex h-10 w-10 items-center justify-center rounded-lg bg-white/10 hover:bg-white/20"
        >
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth={1.8}
            strokeLinecap="round"
            className="h-5 w-5"
            aria-hidden="true"
          >
            <path d="M4 7h16M4 12h16M4 17h16" />
          </svg>
        </button>
        <Link
          href="/admin"
          aria-label="Về trang tổng quan"
          className="inline-flex items-center rounded-lg bg-[#f9f3e5] px-2 py-1"
        >
          <Image
            src="/brand/logo.png"
            alt="levienlanhuong.com"
            width={2172}
            height={724}
            priority
            className="h-7 w-auto"
          />
        </Link>
        <span className="ml-auto truncate text-[13px] opacity-80">{displayName}</span>
      </header>

      {open && (
        <div
          className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-label="Danh mục quản trị"
          onClick={(e) => {
            if (e.target === e.currentTarget) setOpen(false);
          }}
        >
          <nav
            className="absolute left-0 top-0 flex h-full w-72 flex-col gap-2 overflow-y-auto p-4 shadow-xl"
            style={{
              background: "linear-gradient(180deg, #2c0e46 0%, #1f0a35 100%)",
              color: "#f3e9ff",
            }}
            onClick={(e) => {
              // Đóng drawer khi click trúng 1 Link bên trong — tránh setState
              // trong useEffect theo currentPath (rule set-state-in-effect).
              const target = e.target as HTMLElement;
              if (target.closest("a[href]")) setOpen(false);
            }}
          >
            <div className="mb-2 flex items-center justify-between">
              <div className="rounded-xl bg-[#f9f3e5] p-2">
                <Image
                  src="/brand/logo.png"
                  alt="levienlanhuong.com"
                  width={2172}
                  height={724}
                  priority
                  className="h-8 w-auto"
                />
              </div>
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Đóng"
                className="inline-flex h-9 w-9 items-center justify-center rounded-lg bg-white/10 hover:bg-white/20"
              >
                <svg
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth={1.8}
                  strokeLinecap="round"
                  className="h-5 w-5"
                  aria-hidden="true"
                >
                  <path d="M6 6l12 12M18 6L6 18" />
                </svg>
              </button>
            </div>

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
                  style={{
                    background: active
                      ? "linear-gradient(90deg, rgba(246,216,117,0.18), rgba(246,216,117,0.06))"
                      : undefined,
                    border: active ? "1px solid rgba(246,216,117,0.35)" : "1px solid transparent",
                  }}
                >
                  <span className="truncate">{item.label}</span>
                </Link>
              );
            })}
          </nav>
        </div>
      )}
    </div>
  );
}
