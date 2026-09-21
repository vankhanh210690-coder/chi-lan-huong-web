import { ShellPage } from "@/components/shell/shell-page";

export default function TeacherReviewPage() {
  return (
    <ShellPage
      title="Chờ duyệt"
      description="Hàng chờ bài học viên đã nộp, chờ giáo viên kiểm tra và trả kết quả."
      purpose="Xem bản phân tích hỗ trợ, chỉnh sửa và duyệt kết quả trước khi trả cho học viên."
      nextStep="Sẽ bàn giao ở sprint duyệt bài."
    />
  );
}
