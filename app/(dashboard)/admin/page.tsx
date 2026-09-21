import { Card, CardHeader } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { PageHeader } from "@/components/ui/page-header";

export default function AdminOverviewPage() {
  return (
    <>
      <PageHeader
        title="Tổng quan hệ thống"
        description="Cảnh báo vận hành, tình trạng tài khoản, lượt AI và nhật ký."
      />
      <div className="grid gap-4 md:grid-cols-2">
        <Card>
          <CardHeader
            title="Cảnh báo vận hành"
            description="Các sự việc cần quản trị viên xem xét."
          />
          <EmptyState
            title="Chưa có cảnh báo"
            description="Khi hệ thống phát hiện bất thường, cảnh báo sẽ hiện ở đây."
          />
        </Card>
        <Card>
          <CardHeader
            title="Việc cần xử lý"
            description="Tài khoản mới cần duyệt, yêu cầu xoá dữ liệu, và các thao tác chờ."
          />
          <EmptyState
            title="Chưa có việc chờ xử lý"
            description="Danh sách sẽ cập nhật khi có sự kiện mới."
          />
        </Card>
      </div>
    </>
  );
}
