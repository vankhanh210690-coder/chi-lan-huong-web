import { ShellPage } from "@/components/shell/shell-page";

export default function AdminAuditLogsPage() {
  return (
    <ShellPage
      title="Nhật ký"
      description="Nhật ký các hành động quan trọng trong hệ thống."
      purpose="Xem người thực hiện, thời gian, hành động, đối tượng, trước-sau và lý do."
      nextStep="Sẽ bàn giao ở sprint sau khi có dữ liệu audit thực."
    />
  );
}
