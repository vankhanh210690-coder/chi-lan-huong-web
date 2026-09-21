import { ShellPage } from "@/components/shell/shell-page";

export default function StudentLessonsPage() {
  return (
    <ShellPage
      title="Bài giảng"
      description="Bài giảng do giáo viên gợi ý hoặc phù hợp với lớp của em."
      purpose="Tìm và học đúng nội dung. Đánh dấu bài đã học sau khi hoàn thành."
      nextStep="Danh mục bài giảng sẽ được kết nối ở sprint sau."
    />
  );
}
