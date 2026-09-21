import { ShellPage } from "@/components/shell/shell-page";

export default function TeacherLessonsPage() {
  return (
    <ShellPage
      title="Bài giảng"
      description="Quản lý bài giảng được gán cho các lớp giáo viên phụ trách."
      purpose="Thêm liên kết bài giảng, gán quyền lớp và theo dõi tình trạng đường dẫn."
      nextStep="Sẽ bàn giao ở sprint bài giảng."
    />
  );
}
