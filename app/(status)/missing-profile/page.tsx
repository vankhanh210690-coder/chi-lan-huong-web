import type { Metadata } from "next";
import { SignOutButton } from "@/components/shell/sign-out-button";
import { StatusShell } from "@/components/status/status-shell";

export const metadata: Metadata = {
  title: "Thiếu hồ sơ",
  robots: { index: false, follow: false },
};

export default function MissingProfilePage() {
  return (
    <StatusShell
      eyebrow="Hồ sơ chưa sẵn sàng"
      title="Chúng tôi chưa tìm thấy hồ sơ của em"
      tone="warning"
      description={
        <p>
          Tài khoản đã đăng nhập nhưng chưa có hồ sơ tương ứng. Vui lòng liên hệ giáo viên hoặc quản
          trị viên để được khởi tạo hồ sơ.
        </p>
      }
      actions={<SignOutButton variant="primary" label="Đăng xuất" />}
    />
  );
}
