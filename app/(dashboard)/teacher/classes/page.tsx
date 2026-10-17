import type { Metadata } from "next";

import { Alert } from "@/components/ui/alert";
import { Card, CardHeader } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { PageHeader } from "@/components/ui/page-header";
import { StatusBadge } from "@/components/ui/status-badge";
import { listClasses, ClassQueryError } from "@/lib/classes/queries";

export const metadata: Metadata = {
  title: "Lớp của tôi",
  robots: { index: false, follow: false },
};

/**
 * Teacher Class UI (Codex S2C3.10 Bước 5).
 *
 * Thay placeholder ShellPage bằng danh sách thật — RLS `classes` tự lọc
 * về đúng class teacher đang teach (`classes_select_teacher` qua
 * `is_class_teacher(id)`). Không cần filter client.
 *
 * Vòng này chỉ hiển thị list read-only; CRUD (tạo lớp, thêm học viên) ở
 * `/admin/classes` phục vụ admin — teacher không có quyền.
 */
export default async function TeacherClassesPage() {
  let page;
  let loadError: string | null = null;
  try {
    page = await listClasses({ status: "active", search: "", page: 1, pageSize: 100 });
  } catch (err) {
    if (err instanceof ClassQueryError) loadError = err.message;
    else loadError = "Không tải được danh sách lớp.";
    page = { items: [], total: 0, page: 1, pageSize: 100, totalPages: 0 };
  }

  return (
    <>
      <PageHeader
        title="Lớp của tôi"
        description="Những lớp em đang phụ trách. Danh sách tự lọc theo quyền."
      />

      {loadError && (
        <Alert tone="danger" title="Không tải được danh sách" className="mt-4">
          <p>{loadError}</p>
        </Alert>
      )}

      {!loadError && page.items.length === 0 && (
        <div className="mt-6">
          <EmptyState
            title="Em chưa phụ trách lớp nào"
            description="Khi quản trị viên gán lớp, lớp sẽ hiện ở đây."
          />
        </div>
      )}

      {!loadError && page.items.length > 0 && (
        <ul className="mt-6 grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
          {page.items.map((cls) => (
            <li key={cls.id} className="list-none">
              <Card>
                <CardHeader
                  title={<span className="font-mono text-[18px]">{cls.code}</span>}
                  description={cls.name}
                  actions={
                    <StatusBadge tone={cls.status === "active" ? "success" : "neutral"}>
                      {cls.status === "active" ? "Đang hoạt động" : "Đã lưu trữ"}
                    </StatusBadge>
                  }
                />
                {cls.description && (
                  <p className="text-[14px] text-[color:var(--color-text-muted)]">
                    {cls.description}
                  </p>
                )}
                <dl className="mt-3 grid grid-cols-2 gap-x-3 gap-y-1 text-[13px]">
                  {cls.start_date && (
                    <>
                      <dt className="text-[color:var(--color-text-muted)]">Bắt đầu</dt>
                      <dd>{cls.start_date}</dd>
                    </>
                  )}
                  {cls.end_date && (
                    <>
                      <dt className="text-[color:var(--color-text-muted)]">Kết thúc</dt>
                      <dd>{cls.end_date}</dd>
                    </>
                  )}
                </dl>
              </Card>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
