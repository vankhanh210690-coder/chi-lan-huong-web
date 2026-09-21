import { Card, CardHeader } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { PageHeader } from "@/components/ui/page-header";

export default function StudentHomePage() {
  return (
    <>
      <PageHeader
        title="Trang chủ"
        description="Việc em cần làm sẽ xuất hiện tại đây khi giáo viên giao bài."
      />
      <div className="grid gap-4 md:grid-cols-2">
        <Card>
          <CardHeader
            title="Bài cần làm"
            description="Bài tập gần hạn hoặc đang dở sẽ hiện ở đây."
          />
          <EmptyState
            title="Chưa có bài nào cần làm"
            description="Khi giáo viên giao bài, em sẽ nhận được thông báo tại đây."
          />
        </Card>
        <Card>
          <CardHeader
            title="Kết quả mới"
            description="Chỉ hiện kết quả sau khi giáo viên đã kiểm tra và trả bài."
          />
          <EmptyState
            title="Chưa có kết quả mới"
            description="Kết quả sẽ xuất hiện sau khi giáo viên duyệt xong."
          />
        </Card>
      </div>
    </>
  );
}
