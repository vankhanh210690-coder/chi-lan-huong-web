import type { Metadata } from "next";
import Link from "next/link";

import { AdminPageHeader } from "@/components/shell/admin-shell-v2";
import { Alert } from "@/components/ui/alert";
import { listClasses, normalizeFilter } from "@/lib/classes/queries";
import { formatDate, labelClassStatus } from "@/lib/classes/format";
import type { ClassListItem } from "@/lib/classes/types";
import { ClassesFilterBar } from "./_components/classes-filter-bar";
import { Pagination } from "./_components/pagination";

export const metadata: Metadata = {
  title: "Quản lý lớp",
  robots: { index: false, follow: false },
};

interface PageProps {
  searchParams: Promise<{
    status?: string;
    search?: string;
    page?: string;
    page_size?: string;
  }>;
}

export default async function AdminClassesPage({ searchParams }: PageProps) {
  const sp = await searchParams;
  const filter = normalizeFilter({
    status: sp.status,
    search: sp.search,
    page: sp.page,
    page_size: sp.page_size,
  });

  let page;
  let loadError: string | null = null;
  try {
    page = await listClasses(filter);
  } catch (err) {
    loadError = err instanceof Error ? err.message : "Không tải được danh sách lớp.";
    page = { items: [], total: 0, page: filter.page, pageSize: filter.pageSize, totalPages: 1 };
  }

  return (
    <>
      <AdminPageHeader
        breadcrumb={<span>Lớp</span>}
        title="Quản lý lớp"
        description="Theo dõi và vận hành các lớp đang giảng dạy."
        actions={
          <Link href="/admin/classes/new" className="a-btn a-btn--primary">
            + Tạo lớp mới
          </Link>
        }
      />

      <section className="a-panel a-panel--pad">
        <ClassesFilterBar defaultStatus={filter.status} defaultSearch={filter.search} />

        {loadError && (
          <div className="mt-4">
            <Alert tone="danger" title="Không tải được danh sách lớp">
              <p>{loadError}</p>
            </Alert>
          </div>
        )}

        {!loadError &&
          page.items.length === 0 &&
          filter.search.length === 0 &&
          filter.status === "all" && (
            <div className="mt-4 rounded-[14px] border border-dashed p-6 text-center"
                 style={{ borderColor: "var(--a-border-cream)", color: "var(--a-text-on-cream-muted)" }}>
              <p className="font-semibold text-[color:var(--a-text-on-cream)]">Chưa có lớp nào.</p>
              <p className="mt-1 text-[13px]">Nhấn Tạo lớp mới để bắt đầu.</p>
              <div className="mt-3">
                <Link href="/admin/classes/new" className="a-btn a-btn--primary">
                  Tạo lớp mới
                </Link>
              </div>
            </div>
          )}

        {!loadError &&
          page.items.length === 0 &&
          (filter.search.length > 0 || filter.status !== "all") && (
            <div className="mt-4 rounded-[14px] border border-dashed p-6 text-center"
                 style={{ borderColor: "var(--a-border-cream)", color: "var(--a-text-on-cream-muted)" }}>
              <p className="font-semibold text-[color:var(--a-text-on-cream)]">
                Không có lớp phù hợp.
              </p>
              <p className="mt-1 text-[13px]">Điều chỉnh từ khoá hoặc trạng thái.</p>
            </div>
          )}

        {!loadError && page.items.length > 0 && (
          <>
            <ClassesTable items={page.items} />
            <div className="mt-4 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <p className="text-[13px] text-[color:var(--a-text-on-cream-muted)]">
                Tổng:{" "}
                <span className="font-semibold text-[color:var(--a-text-on-cream)]">
                  {page.total}
                </span>{" "}
                lớp
              </p>
              <Pagination page={page.page} totalPages={page.totalPages} />
            </div>
          </>
        )}
      </section>
    </>
  );
}

function ClassesTable({ items }: { items: ClassListItem[] }) {
  return (
    <>
      <div className="mt-4 hidden md:block overflow-x-auto rounded-[14px] border"
           style={{ borderColor: "var(--a-border-cream)" }}>
        <table className="a-table">
          <thead>
            <tr>
              <th>Mã</th>
              <th>Tên lớp</th>
              <th>Trạng thái</th>
              <th>Giáo viên</th>
              <th>Học viên</th>
              <th>Ngày tạo</th>
              <th className="sr-only">Thao tác</th>
            </tr>
          </thead>
          <tbody>
            {items.map((item) => (
              <tr key={item.id}>
                <td className="font-mono text-[13px]">{item.code}</td>
                <td>
                  <Link href={`/admin/classes/${item.id}`} className="a-link font-semibold">
                    {item.name}
                  </Link>
                </td>
                <td>
                  <span className={item.status === "active" ? "a-pill a-pill--ok" : "a-pill"}>
                    {labelClassStatus(item.status)}
                  </span>
                </td>
                <td>
                  {item.teacher_names.length === 0 ? (
                    <span className="text-[color:var(--a-text-on-cream-muted)]">Chưa có</span>
                  ) : (
                    <span>{item.teacher_names.join(", ")}</span>
                  )}
                </td>
                <td className="tabular-nums">{item.active_student_count}</td>
                <td className="tabular-nums text-[13px] text-[color:var(--a-text-on-cream-muted)]">
                  {formatDate(item.created_at)}
                </td>
                <td className="text-right">
                  <Link href={`/admin/classes/${item.id}`} className="a-link text-[14px] font-semibold">
                    Xem →
                  </Link>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="mt-4 flex flex-col gap-3 md:hidden">
        {items.map((item) => (
          <div key={item.id} className="a-panel a-panel--pad">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <Link
                  href={`/admin/classes/${item.id}`}
                  className="a-link block truncate font-semibold"
                >
                  {item.name}
                </Link>
                <p className="mt-0.5 font-mono text-[13px] text-[color:var(--a-text-on-cream-muted)]">
                  {item.code}
                </p>
              </div>
              <span className={item.status === "active" ? "a-pill a-pill--ok" : "a-pill"}>
                {labelClassStatus(item.status)}
              </span>
            </div>
            <dl className="mt-2 grid grid-cols-2 gap-2 text-[13px]">
              <div>
                <dt className="text-[color:var(--a-text-on-cream-muted)]">Giáo viên</dt>
                <dd className="mt-0.5">
                  {item.teacher_names.length === 0 ? (
                    <span className="text-[color:var(--a-text-on-cream-muted)]">Chưa có</span>
                  ) : (
                    item.teacher_names.join(", ")
                  )}
                </dd>
              </div>
              <div>
                <dt className="text-[color:var(--a-text-on-cream-muted)]">Học viên</dt>
                <dd className="mt-0.5 tabular-nums">{item.active_student_count}</dd>
              </div>
              <div className="col-span-2">
                <dt className="text-[color:var(--a-text-on-cream-muted)]">Ngày tạo</dt>
                <dd className="mt-0.5 tabular-nums">{formatDate(item.created_at)}</dd>
              </div>
            </dl>
          </div>
        ))}
      </div>
    </>
  );
}
