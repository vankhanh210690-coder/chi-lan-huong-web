"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";

/**
 * Nút đăng xuất gọn cho sidebar admin V2. Chỉ 1 icon + label khi hover.
 * Không dùng component Button chuẩn vì cần size nhỏ trong user card.
 */
export function AdminSignOut({ variant = "icon" }: { variant?: "icon" | "item" } = {}) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState(false);
  const router = useRouter();

  const handle = () => {
    if (pending) return;
    setError(false);
    startTransition(async () => {
      let ok = false;
      try {
        const res = await fetch("/api/auth/sign-out", {
          method: "POST",
          credentials: "same-origin",
        });
        ok = res.ok;
      } catch {
        ok = false;
      }
      if (ok) {
        router.replace("/login");
        router.refresh();
      } else {
        setError(true);
      }
    });
  };

  if (variant === "item") {
    return (
      <button
        type="button"
        role="menuitem"
        onClick={handle}
        disabled={pending}
        className="flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left text-[15px] font-semibold text-[color:var(--a-text-on-cream)] hover:bg-[color:var(--a-lav-100)] disabled:opacity-60"
      >
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth={1.75}
          strokeLinecap="round"
          strokeLinejoin="round"
          className="h-5 w-5"
          aria-hidden="true"
        >
          <path d="M14 4h4a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-4" />
          <path d="M10 16.5 5.5 12 10 7.5M5.5 12H15" />
        </svg>
        {pending ? "Đang đăng xuất…" : error ? "Chưa đăng xuất được — thử lại" : "Đăng xuất"}
      </button>
    );
  }

  return (
    <button
      type="button"
      onClick={handle}
      disabled={pending}
      aria-label="Đăng xuất"
      title={error ? "Chưa đăng xuất được. Thử lại." : "Đăng xuất"}
      className="inline-flex h-8 w-8 flex-none items-center justify-center rounded-full bg-white/10 text-[color:var(--a-text-on-plum,#f3e9ff)] hover:bg-white/20 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[color:var(--a-gold,#e8b73c)] disabled:opacity-60"
    >
      <svg
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth={1.6}
        strokeLinecap="round"
        strokeLinejoin="round"
        className="h-4 w-4"
        aria-hidden="true"
      >
        <path d="M15 17l5-5-5-5" />
        <path d="M20 12H9" />
        <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
      </svg>
    </button>
  );
}
