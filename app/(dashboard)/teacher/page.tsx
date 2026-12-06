import { AdminPageHeader } from "@/components/shell/admin-shell-v2";
import { EmptyState, InfoBar, PanelHead, QuickLink } from "@/components/shell/v3-ui";

export default function TeacherOverviewPage() {
  return (
    <>
      <AdminPageHeader
        breadcrumb="Tổng quan"
        title="Tổng quan"
        description="Các việc cần xử lý, lớp phụ trách và lượt AI của lớp."
      />

      <div className="flex flex-col gap-6 lg:gap-7">
        <div className="grid gap-4 md:grid-cols-2 lg:gap-6">
          <section className="a-panel a-panel--pad" aria-labelledby="h-review">
            <div id="h-review">
              <PanelHead icon="clipboard-check">Bài chờ duyệt</PanelHead>
            </div>
            <EmptyState
              illustration="inbox"
              title="Chưa có bài trong hàng chờ"
              description="Bài AI đã phân tích xong sẽ hiện ở đây để giáo viên duyệt và trả kết quả."
            />
          </section>

          <section className="a-panel a-panel--pad" aria-labelledby="h-classes">
            <div id="h-classes">
              <PanelHead icon="cap">Lớp phụ trách</PanelHead>
            </div>
            <EmptyState
              illustration="book"
              title="Chưa có lớp"
              description="Danh sách lớp giáo viên đang chủ nhiệm sẽ hiện ở đây."
            />
          </section>
        </div>

        <section aria-labelledby="h-quick">
          <h2 id="h-quick" className="a-section-title">
            Truy cập nhanh
          </h2>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4 lg:gap-4">
            <QuickLink href="/teacher/lessons" icon="book" label="Thư viện bài giảng" />
            <QuickLink href="/teacher/classes" icon="cap" label="Lớp học" />
            <QuickLink href="/teacher/review" icon="clipboard-check" label="Chờ duyệt" />
            <QuickLink href="/teacher/reports" icon="chart" label="Báo cáo" />
          </div>
        </section>

        <InfoBar>Dữ liệu được cập nhật mỗi lần tải lại trang.</InfoBar>
      </div>
    </>
  );
}
