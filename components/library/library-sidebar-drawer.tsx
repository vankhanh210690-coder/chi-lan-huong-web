"use client";

import { useEffect, useState } from "react";
import { usePathname, useSearchParams } from "next/navigation";

import type { LibraryCategory, LibraryStats } from "@/lib/library/queries";

import { LibrarySidebarPane } from "./library-sidebar-pane";

interface LibrarySidebarDrawerProps {
  basePath: string;
  categories: LibraryCategory[];
  stats: LibraryStats;
  currentCategoryToken: string | undefined;
  queryToPreserve: Record<string, string | undefined>;
}

/**
 * Wrapper responsive cho LibrarySidebarPane.
 *
 * Desktop (≥lg): sidebar fixed bên trái, luôn hiển thị.
 * Mobile (<lg): drawer trượt từ trái, có button toggle + overlay nền mờ.
 *   - Mở: click button toggle ở đầu trang
 *   - Đóng: click overlay / click 1 category / navigate route khác
 *   - KHÔNG che nội dung sau khi chọn (auto-đóng khi URL đổi)
 */
export function LibrarySidebarDrawer(props: LibrarySidebarDrawerProps) {
  const [open, setOpen] = useState(false);
  // usePathname/useSearchParams còn giữ để React re-render khi URL đổi (dù
  // không dùng trực tiếp cho close logic — đã handle bằng event delegation
  // trên panel click bên dưới).
  usePathname();
  useSearchParams();

  // Lock body scroll khi drawer mở
  useEffect(() => {
    if (!open) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, [open]);

  return (
    <>
      {/* Mobile toggle button — chỉ hiện ở <lg */}
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="inline-flex min-h-[44px] items-center gap-2 rounded-full bg-gradient-to-r from-[#5a2898] to-[#7a3bbd] px-4 py-2 text-[14px] font-semibold text-white shadow-[0_4px_16px_rgba(90,40,152,0.35)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[color:var(--color-focus-ring)] lg:hidden"
        aria-expanded={open}
        aria-controls="library-sidebar-drawer"
      >
        <svg viewBox="0 0 24 24" className="h-5 w-5" aria-hidden="true">
          <path
            d="M4 6h16M4 12h16M4 18h16"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
          />
        </svg>
        Thư viện học liệu
      </button>

      {/* Desktop: always visible */}
      <div className="hidden lg:block">
        <LibrarySidebarPane {...props} />
      </div>

      {/* Mobile: drawer */}
      {open && (
        <div
          id="library-sidebar-drawer"
          role="dialog"
          aria-modal="true"
          aria-label="Thư viện học liệu"
          className="fixed inset-0 z-50 lg:hidden"
        >
          {/* Overlay */}
          <button
            type="button"
            aria-label="Đóng thư viện"
            onClick={() => setOpen(false)}
            className="absolute inset-0 bg-black/60 backdrop-blur-sm transition-opacity"
          />

          {/* Panel — event delegation: click vào <a> bên trong tự đóng drawer */}
          <div
            className="absolute inset-y-0 left-0 w-[88vw] max-w-sm overflow-y-auto p-3 shadow-[8px_0_40px_rgba(0,0,0,0.5)]"
            onClick={(e) => {
              e.stopPropagation();
              const target = e.target as HTMLElement;
              if (target.closest("a")) setOpen(false);
            }}
          >
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Đóng"
                className="mb-2 inline-flex h-10 w-10 items-center justify-center rounded-full bg-white/90 text-[#3a1259] shadow focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
              >
                <svg viewBox="0 0 24 24" className="h-5 w-5" aria-hidden="true">
                  <path
                    d="M6 6l12 12M18 6L6 18"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                  />
                </svg>
              </button>
            </div>
            <LibrarySidebarPane {...props} />
          </div>
        </div>
      )}
    </>
  );
}
