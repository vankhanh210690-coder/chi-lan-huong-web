import { ShellPage } from "@/components/shell/shell-page";

export default function StudentAssignmentsPage() {
  return (
    <ShellPage
      title="Bài tập"
      description="Danh sách bài giáo viên đã giao cho em."
      purpose="Xem, mở và nộp bài theo trạng thái Cần làm, Đang viết, Chờ giáo viên, Có kết quả."
      nextStep="Sẽ mở khi sprint viết bài hoàn tất."
    />
  );
}
