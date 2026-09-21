import { Card, CardHeader } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { PageHeader } from "@/components/ui/page-header";

export default function TeacherOverviewPage() {
  return (
    <>
      <PageHeader
        title="Tổng quan"
        description="Các việc cần xử lý, lớp phụ trách và lượt AI của lớp."
      />
      <div className="grid gap-4 md:grid-cols-2">
        <Card>
          <CardHeader
            title="Bài chờ duyệt"
            description="Bài AI đã phân tích xong đang chờ giáo viên duyệt và trả kết quả."
          />
          <EmptyState
            title="Chưa có bài trong hàng chờ"
            description="Khi có bài mới, danh sách sẽ hiện ở đây."
          />
        </Card>
        <Card>
          <CardHeader title="Lớp phụ trách" description="Danh sách lớp giáo viên đang chủ nhiệm." />
          <EmptyState
            title="Chưa có lớp"
            description="Chức năng quản lý lớp sẽ được bàn giao ở sprint sau."
          />
        </Card>
      </div>
    </>
  );
}
