import type { ReactNode } from "react";
import Link from "next/link";
import { BrandLogo } from "@/components/brand/brand-logo";

export default function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <div className="min-h-screen flex flex-col bg-[color:var(--color-canvas)]">
      <header className="px-6 py-5">
        <Link
          href="/"
          aria-label="Về trang chủ levienlanhuong.com"
          className="inline-flex focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[color:var(--color-focus-ring)] rounded"
        >
          <BrandLogo size="md" priority />
        </Link>
      </header>
      <main className="flex-1 flex items-start justify-center px-4 py-6 md:py-12">
        <div className="w-full max-w-md">{children}</div>
      </main>
      <footer className="px-6 py-4 text-center text-[12px] text-[color:var(--color-text-muted)]">
        Hệ thống nội bộ. Tài khoản do giáo viên hoặc quản trị viên cấp.
      </footer>
    </div>
  );
}
