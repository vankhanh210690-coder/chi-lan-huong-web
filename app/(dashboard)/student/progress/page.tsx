import { ShellPage } from "@/components/shell/shell-page";

export default function StudentProgressPage() {
  return (
    <ShellPage
      title="Tiến bộ"
      description="Xu hướng điểm chính thức của em qua các bài đã được duyệt."
      purpose="Nhìn lại điểm bài cũ, xu hướng và các tiêu chí cần cải thiện."
      nextStep="Biểu đồ tiến bộ sẽ hiển thị khi có đủ dữ liệu bài đã duyệt."
    />
  );
}
