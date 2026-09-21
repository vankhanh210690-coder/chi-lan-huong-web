import { ShellPage } from "@/components/shell/shell-page";

export default function AdminAccountsPage() {
  return (
    <ShellPage
      title="Tài khoản"
      description="Quản lý tài khoản giáo viên và học viên."
      purpose="Tạo tài khoản, đặt lại mật khẩu, khoá tài khoản và nhập danh sách từ Excel."
      nextStep="Sẽ bàn giao ở sprint quản trị tài khoản."
    />
  );
}
