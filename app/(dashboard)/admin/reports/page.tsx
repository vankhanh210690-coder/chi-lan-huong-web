import { ShellPage } from "@/components/shell/shell-page";

export default function AdminReportsPage() {
  return (
    <ShellPage
      title="Báo cáo vận hành"
      description="Báo cáo lượt AI, hiệu suất giáo viên và tình hình chung của hệ thống."
      purpose="Xuất Excel/PDF phục vụ tổng kết theo tuần, tháng."
      nextStep="Sẽ bàn giao ở sprint báo cáo vận hành."
    />
  );
}
