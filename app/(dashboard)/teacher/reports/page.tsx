import { ShellPage } from "@/components/shell/shell-page";

export default function TeacherReportsPage() {
  return (
    <ShellPage
      title="Báo cáo"
      description="Báo cáo tiến bộ học viên và tình hình lớp."
      purpose="Xuất báo cáo PDF cho từng học viên và Excel cho lớp."
      nextStep="Sẽ bàn giao ở sprint báo cáo."
    />
  );
}
