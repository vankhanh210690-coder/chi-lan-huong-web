import type { Metadata } from "next";
import { SignOutButton } from "@/components/shell/sign-out-button";
import { StatusShell } from "@/components/status/status-shell";

export const metadata: Metadata = {
  title: "Vai trò chưa hợp lệ",
  robots: { index: false, follow: false },
};

export default function InvalidRolePage() {
  return (
    <StatusShell
      eyebrow="Vai trò"
      title="Vai trò tài khoản chưa được cấu hình đúng"
      tone="danger"
      description={
        <p>Vui lòng liên hệ quản trị viên để được cấu hình vai trò phù hợp cho tài khoản.</p>
      }
      actions={<SignOutButton variant="primary" label="Đăng xuất" />}
    />
  );
}
