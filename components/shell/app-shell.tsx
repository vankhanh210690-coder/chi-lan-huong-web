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

const ROLE_HOME: Record<Role, string> = {
  student: "/student",
  teacher: "/teacher",
  admin: "/admin",
};

interface AppShellProps {
  /**
   * Role của KHÔNG GIAN hiện tại (student/teacher/admin). Nav items + title
   * hiển thị theo role này. KHÁC với `actualRole` khi admin preview.
   */
  role: Role;
  /**
   * Role thực sự của user đang đăng nhập. Nếu `actualRole !== role` →
   * admin đang preview không gian khác → hiển thị banner cảnh báo.
   */
  actualRole?: Role;
  displayName: string;
  email?: string;
  /**
   * Giữ prop cho tương thích chữ ký cũ (S1C/S2B2 truyền vào), nhưng hiển thị
   * dùng ảnh logo chính thức thay cho chuỗi text.
   */
  brand?: string;
  children: ReactNode;
}

export function AppShell({ role, actualRole, displayName, email, children }: AppShellProps) {
  const items = navForRole(role);
  const effectiveActualRole = actualRole ?? role;
  const isPreviewing = effectiveActualRole !== role;

  return (
    <div className="flex min-h-screen bg-[color:var(--color-canvas)]">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:bg-white focus:px-3 focus:py-2 focus:rounded"
      >
        Bỏ qua điều hướng
      </a>

      <Sidebar items={items} displayName={displayName} email={email} role={effectiveActualRole} />

      <div className="flex-1 flex flex-col min-w-0">
        {isPreviewing && (
          <div
            role="status"
            className="flex flex-wrap items-center gap-3 border-b px-4 py-2 sm:px-6"
            style={{
              background: "linear-gradient(90deg, #FEF3CD 0%, #FFE49A 100%)",
              borderBottomColor: "#F5A623",
              color: "#5C3A00",
            }}
          >
            <span className="text-[13px] font-semibold">👁 Chế độ xem {ROLE_LABEL[role]}</span>
            <span className="text-[12px]">
              Bạn đăng nhập <strong>{ROLE_LABEL[effectiveActualRole]}</strong> — data theo RLS của{" "}
              {effectiveActualRole}, không mô phỏng chính xác trải nghiệm.
            </span>
            <Link
              href={ROLE_HOME[effectiveActualRole]}
              className="ml-auto inline-flex min-h-[32px] items-center rounded-full bg-white/80 px-3 text-[12px] font-semibold text-[#5C3A00] hover:bg-white"
            >
              ← Về {ROLE_LABEL[effectiveActualRole]}
            </Link>
          </div>
        )}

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
            <UserMenu displayName={displayName} role={effectiveActualRole} email={email} />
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
