import { ShellPage } from "@/components/shell/shell-page";

export default function TeacherClassesPage() {
  return (
    <ShellPage
      title="Lớp học"
      description="Danh sách lớp giáo viên đang phụ trách."
      purpose="Tạo lớp, thêm học viên, theo dõi tiến bộ và cấu hình lớp."
      nextStep="Sẽ bàn giao ở sprint quản lý lớp."
    />
  );
}
