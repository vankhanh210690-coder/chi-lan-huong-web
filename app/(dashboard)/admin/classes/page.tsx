import { ShellPage } from "@/components/shell/shell-page";

export default function AdminClassesPage() {
  return (
    <ShellPage
      title="Lớp"
      description="Toàn bộ lớp trong hệ thống."
      purpose="Xem giáo viên phụ trách, số lượt AI theo lớp và trạng thái tồn đọng."
      nextStep="Sẽ bàn giao ở sprint quản lý lớp."
    />
  );
}
