import type { ReactNode } from "react";
import Link from "next/link";
import type { Role } from "@/lib/auth/roles";
import { BrandLogo } from "@/components/brand/brand-logo";
import { Sidebar } from "./sidebar";
import { BottomNav } from "./bottom-nav";
import { UserMenu } from "./user-menu";
import { navForRole } from "./nav-config";

const ROLE_LABEL: Record<Role, string> = {
  student: "Không gian học viên",
  teacher: "Không gian giáo viên",
  admin: "Không gian quản trị",
};

interface AppShellProps {
  role: Role;
  displayName: string;
  email?: string;
  /**
   * Giữ prop cho tương thích chữ ký cũ (S1C/S2B2 truyền vào), nhưng hiển thị
   * dùng ảnh logo chính thức thay cho chuỗi text.
   */
  brand?: string;
  children: ReactNode;
}

export function AppShell({ role, displayName, email, children }: AppShellProps) {
  const items = navForRole(role);

  return (
    <div className="flex min-h-screen bg-[color:var(--color-canvas)]">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:bg-white focus:px-3 focus:py-2 focus:rounded"
      >
        Bỏ qua điều hướng
      </a>

      <Sidebar items={items} displayName={displayName} email={email} role={role} />

      <div className="flex-1 flex flex-col min-w-0">
        <header className="sticky top-0 z-30 bg-[color:var(--color-surface)] border-b border-[color:var(--color-border)]">
          <div className="flex items-center justify-between gap-4 px-4 sm:px-6 py-3">
            <div className="min-w-0 flex items-center gap-3">
              <Link
                href="/"
                aria-label="Về trang chủ levienlanhuong.com"
                className="md:hidden inline-flex focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[color:var(--color-focus-ring)] rounded"
              >
                <BrandLogo size="sm" />
              </Link>
              <p className="hidden md:block text-[15px] font-semibold text-[color:var(--color-primary)] truncate">
                {ROLE_LABEL[role]}
              </p>
            </div>
            <UserMenu displayName={displayName} role={role} email={email} />
          </div>
        </header>

        <main id="main" className="flex-1 min-w-0 px-4 sm:px-6 py-6 pb-24 md:pb-6">
          <div className="mx-auto w-full max-w-5xl">{children}</div>
        </main>
      </div>

      <BottomNav items={items} />
    </div>
  );
}
