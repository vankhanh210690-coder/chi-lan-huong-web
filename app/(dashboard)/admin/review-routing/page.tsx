import { AdminPageHeader } from "@/components/shell/admin-shell-v2";
import { ComingSoonPanel } from "../_components/coming-soon-panel";

export default function AdminReviewRoutingPage() {
  return (
    <>
      <AdminPageHeader
        breadcrumb={<span>Điều phối duyệt</span>}
        title="Điều phối duyệt"
        description="Chuyển bài giữa các giáo viên khi cần điều phối."
      />
      <ComingSoonPanel
        purpose="Xem người duyệt hiện tại, chuyển sang người mới và ghi rõ lý do vào nhật ký."
        waitingFor="Module Nộp bài và Chấm bài. Khi học viên nộp bài, hệ thống sẽ phân công duyệt cho giáo viên phụ trách; màn này cho admin chuyển sang người khác kèm lý do."
      />
    </>
  );
}
