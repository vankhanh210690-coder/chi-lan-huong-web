import { AdminPageHeader } from "@/components/shell/admin-shell-v2";
import { EmptyState, InfoBar, PanelHead, QuickLink } from "@/components/shell/v3-ui";

export default function StudentHomePage() {
  return (
    <>
      <AdminPageHeader
        breadcrumb="Trang chủ"
        title="Trang chủ"
        description="Việc em cần làm sẽ xuất hiện tại đây khi giáo viên giao bài."
      />

      <div className="flex flex-col gap-6 lg:gap-7">
        <div className="grid gap-4 md:grid-cols-2 lg:gap-6">
          <section className="a-panel a-panel--pad" aria-labelledby="h-todo">
            <div id="h-todo">
              <PanelHead icon="file-text">Bài cần làm</PanelHead>
            </div>
            <EmptyState
              illustration="clipboard"
              title="Chưa có bài nào cần làm"
              description="Khi giáo viên giao bài, em sẽ nhận được thông báo tại đây."
            />
          </section>

          <section className="a-panel a-panel--pad" aria-labelledby="h-results">
            <div id="h-results">
              <PanelHead icon="award">Kết quả mới</PanelHead>
            </div>
            <EmptyState
              illustration="chart"
              title="Chưa có kết quả mới"
              description="Chỉ hiện kết quả sau khi giáo viên đã kiểm tra và trả bài."
            />
          </section>
        </div>

        <section aria-labelledby="h-quick">
          <h2 id="h-quick" className="a-section-title">
            Truy cập nhanh
          </h2>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4 lg:gap-4">
            <QuickLink href="/student/lessons" icon="book" label="Thư viện bài giảng" />
            <QuickLink href="/student/assignments" icon="file-text" label="Bài tập" />
            <QuickLink href="/student/progress" icon="chart" label="Tiến bộ" />
            <QuickLink href="/student/account" icon="user" label="Tài khoản" />
          </div>
        </section>

        <InfoBar>Bài tập và kết quả chỉ hiện sau khi giáo viên giao bài hoặc trả bài.</InfoBar>
      </div>
    </>
  );
}
