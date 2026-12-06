import type { ReactNode } from "react";
import Link from "next/link";
import type { Role } from "@/lib/auth/roles";
import { BottomNav } from "./bottom-nav";
import { ShellFrame } from "./admin-shell-v2";
import { navForRole } from "./nav-config";

/*
 * AppShell — khung không gian học viên / giáo viên. Dùng chung bộ khung V3
 * với admin (`ShellFrame`): sidebar lụa tím, top bar + drawer mobile, header
 * trang. Thêm 2 thứ riêng của người dùng:
 *  - Banner "Chế độ xem" khi admin xem thử không gian khác.
 *  - Thanh điều hướng đáy trên mobile (học viên dùng điện thoại nhiều).
 */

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

const ROLE_SHORT: Record<Role, string> = {
  student: "Học viên",
  teacher: "Giáo viên",
  admin: "Quản trị hệ thống",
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
    <ShellFrame
      role={role}
      displayName={displayName}
      email={email}
      userRoleLabel={ROLE_SHORT[effectiveActualRole]}
      mainId="main"
      skipLink={
        <a
          href="#main"
          className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:bg-white focus:px-3 focus:py-2 focus:rounded"
        >
          Bỏ qua điều hướng
        </a>
      }
      banner={
        isPreviewing ? (
          <div role="status" className="admin-v2__preview">
            <span className="text-[13px] font-semibold">Chế độ xem {ROLE_LABEL[role]}</span>
            <span className="text-[13px]">
              Bạn đăng nhập <strong>{ROLE_LABEL[effectiveActualRole]}</strong> — data theo RLS của{" "}
              {effectiveActualRole}, không mô phỏng chính xác trải nghiệm.
            </span>
            <Link href={ROLE_HOME[effectiveActualRole]} className="admin-v2__preview-back">
              ← Về {ROLE_LABEL[effectiveActualRole]}
            </Link>
          </div>
        ) : null
      }
      extra={<BottomNav items={items} />}
    >
      {children}
    </ShellFrame>
  );
}
