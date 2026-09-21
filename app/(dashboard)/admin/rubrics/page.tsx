import { ShellPage } from "@/components/shell/shell-page";

export default function AdminRubricsPage() {
  return (
    <ShellPage
      title="Rubric"
      description="Phiên bản rubric chấm bài đã được duyệt và đang áp dụng."
      purpose="Quản lý phiên bản rubric theo dạng bài; bài cũ giữ đúng phiên bản đã sử dụng."
      nextStep="Sẽ bàn giao ở sprint rubric."
    />
  );
}
