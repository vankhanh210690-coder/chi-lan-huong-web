import { ShellPage } from "@/components/shell/shell-page";

export default function AdminSettingsPage() {
  return (
    <ShellPage
      title="Cài đặt"
      description="Cấu hình vai trò, giáo trình, dạng bài, mẫu thông báo và ngưỡng cảnh báo."
      purpose="Điều chỉnh cấu hình vận hành chung của hệ thống."
      nextStep="Sẽ bàn giao ở sprint cài đặt hệ thống."
    />
  );
}
