import type { ReactNode } from "react";

export default function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <div className="min-h-screen flex flex-col bg-[color:var(--color-bg)]">
      <header className="px-6 py-5">
        <p className="text-[13px] font-medium uppercase tracking-wide text-[color:var(--color-text-muted)]">
          Lớp cô
        </p>
        <p className="text-[18px] font-semibold text-[color:var(--color-brand-navy)]">
          Lê Viên Lan Hương
        </p>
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
