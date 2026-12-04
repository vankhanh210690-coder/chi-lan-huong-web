import { AdminPageHeader } from "@/components/shell/admin-shell-v2";
import { ComingSoonPanel } from "../_components/coming-soon-panel";

export default function AdminAiCreditsPage() {
  return (
    <>
      <AdminPageHeader
        breadcrumb={<span>Lượt AI</span>}
        title="Quản lý lượt AI"
        description="Phân bổ và theo dõi hai loại lượt phân tích: bài nhập trực tiếp và bài viết tay."
      />
      <ComingSoonPanel
        purpose="Cộng, phân bổ và theo dõi giao dịch lượt AI của các lớp."
        waitingFor="Tích hợp cổng AI chấm bài. Khi sẵn, mỗi lớp có hai hạn mức riêng (bài typed và bài scan), admin cấp thêm theo gói, giao dịch cộng/trừ hiển thị dưới dạng sổ cái."
      />
    </>
  );
}
