import type { Role } from "@/lib/auth/roles";
import { SignOutButton } from "./sign-out-button";

const ROLE_LABEL: Record<Role, string> = {
  student: "Học viên",
  teacher: "Giáo viên",
  admin: "Quản trị viên",
};

interface UserMenuProps {
  displayName: string;
  role: Role;
  email?: string;
}

export function UserMenu({ displayName, role, email }: UserMenuProps) {
  const roleAndEmail = email ? `${ROLE_LABEL[role]} · ${email}` : ROLE_LABEL[role];
  return (
    <div className="flex items-center gap-3">
      <div className="hidden sm:flex flex-col items-end min-w-0">
        <p
          className="text-[14px] font-medium text-[color:var(--color-text-primary)] truncate max-w-[180px]"
          title={displayName}
        >
          {displayName}
        </p>
        {/*
         * Tooltip `title` (QA S2C3.9 Codex flag): khi email bị `truncate`
         * (quá 180px), native browser tooltip hiển thị full `roleAndEmail`
         * khi hover. Hỗ trợ copy email bằng cách click chuột phải nếu cần.
         */}
        <p
          className="text-[12px] text-[color:var(--color-text-muted)] truncate max-w-[180px]"
          title={roleAndEmail}
        >
          {roleAndEmail}
        </p>
      </div>
      <SignOutButton variant="secondary" label="Đăng xuất" />
    </div>
  );
}
