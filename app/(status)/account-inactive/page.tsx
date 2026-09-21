import type { Metadata } from "next";
import { SignOutButton } from "@/components/shell/sign-out-button";
import { StatusShell } from "@/components/status/status-shell";

export const metadata: Metadata = {
  title: "Tài khoản đã bị khoá",
  robots: { index: false, follow: false },
};

export default function AccountInactivePage() {
  return (
    <StatusShell
      eyebrow="Tài khoản"
      title="Tài khoản của em đang bị khoá"
      tone="warning"
      description={
        <p>
          Vui lòng liên hệ giáo viên hoặc quản trị viên để được hỗ trợ mở khoá. Toàn bộ dữ liệu của
          em vẫn được bảo toàn.
        </p>
      }
      actions={<SignOutButton variant="primary" label="Đăng xuất" />}
    />
  );
}
