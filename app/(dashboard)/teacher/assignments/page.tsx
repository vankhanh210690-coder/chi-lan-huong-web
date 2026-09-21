import { ShellPage } from "@/components/shell/shell-page";

export default function TeacherAssignmentsPage() {
  return (
    <ShellPage
      title="Bài tập"
      description="Bài tập đã giao cho các lớp mà giáo viên phụ trách."
      purpose="Tạo bài mới, theo dõi trạng thái nộp bài và thu hồi khi cần."
      nextStep="Sẽ bàn giao ở sprint giao bài."
    />
  );
}
