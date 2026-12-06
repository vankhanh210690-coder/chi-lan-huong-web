import type { Metadata } from "next";

import { AdminIcon } from "@/components/shell/admin-icons";
import { AdminPageHeader } from "@/components/shell/admin-shell-v2";
import { EmptyState, InfoBar, PanelHead, StatusPill } from "@/components/shell/v3-ui";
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
 *
 * Giao diện V3: tiêu đề trên nền lụa tím; một panel kem "Danh sách lớp" chứa
 * thẻ lớp (mã lớp pill lavender · tên · trạng thái · ngày bắt đầu/kết thúc).
 * Mobile 1 cột, md 2 cột, xl 3 cột.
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
      <AdminPageHeader
        breadcrumb="Lớp học"
        title="Lớp của tôi"
        description="Những lớp em đang phụ trách. Danh sách tự lọc theo quyền."
      />

      <div className="flex flex-col gap-5 lg:gap-6">
        <section className="a-panel a-panel--pad" aria-labelledby="teacher-classes-title">
          <div id="teacher-classes-title">
            <PanelHead icon="cap">
              Danh sách lớp
              {!loadError && page.items.length > 0 && (
                <span className="a-pill a-pill--sm ml-2 align-middle tabular-nums">
                  {page.items.length}
                </span>
              )}
            </PanelHead>
          </div>

          {loadError && (
            <div role="alert" className="py-2">
              <p className="font-semibold text-[color:var(--a-danger)]">Không tải được danh sách</p>
              <p className="a-muted mt-1 text-[14px]">{loadError}</p>
            </div>
          )}

          {!loadError && page.items.length === 0 && (
            <EmptyState
              illustration="clipboard"
              title="Em chưa phụ trách lớp nào"
              description="Khi quản trị viên gán lớp, lớp sẽ hiện ở đây."
            />
          )}

          {!loadError && page.items.length > 0 && (
            <ul className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:gap-4 xl:grid-cols-3">
              {page.items.map((cls) => (
                <li key={cls.id} className="list-none">
                  <article className="a-card-item flex h-full flex-col gap-3 p-4!">
                    <div className="flex items-start gap-3">
                      <span className="a-tile-icon size-12!" aria-hidden="true">
                        <AdminIcon name="users" size={24} strokeWidth={1.6} />
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="a-pill a-pill--sm">{cls.code}</span>
                          <StatusPill tone={cls.status === "active" ? "ok" : "muted"}>
                            {cls.status === "active" ? "Đang hoạt động" : "Đã lưu trữ"}
                          </StatusPill>
                        </div>
                        <h3 className="mt-1.5 text-[16px] font-semibold leading-snug lg:text-[17px]">
                          {cls.name}
                        </h3>
                      </div>
                    </div>

                    {cls.description && (
                      <p className="a-muted line-clamp-3 text-[14px] leading-relaxed">
                        {cls.description}
                      </p>
                    )}

                    {(cls.start_date || cls.end_date) && (
                      <dl className="mt-auto grid grid-cols-2 gap-x-3 gap-y-1 border-t border-[color:var(--a-border-cream)] pt-3 text-[13px]">
                        {cls.start_date && (
                          <div className="min-w-0">
                            <dt className="a-muted flex items-center gap-1.5">
                              <AdminIcon name="calendar" size={14} />
                              Bắt đầu
                            </dt>
                            <dd className="mt-0.5 font-semibold tabular-nums">{cls.start_date}</dd>
                          </div>
                        )}
                        {cls.end_date && (
                          <div className="min-w-0">
                            <dt className="a-muted flex items-center gap-1.5">
                              <AdminIcon name="calendar" size={14} />
                              Kết thúc
                            </dt>
                            <dd className="mt-0.5 font-semibold tabular-nums">{cls.end_date}</dd>
                          </div>
                        )}
                      </dl>
                    )}
                  </article>
                </li>
              ))}
            </ul>
          )}
        </section>

        <InfoBar>
          Tạo lớp và thêm học viên do quản trị viên thực hiện. Liên hệ quản trị viên nếu thiếu lớp.
        </InfoBar>
      </div>
    </>
  );
}
