import type { Metadata } from "next";
import Link from "next/link";

import { PageHeader } from "@/components/ui/page-header";
import { Button } from "@/components/ui/button";
import { Alert } from "@/components/ui/alert";
import { Card } from "@/components/ui/card";
import { StatusBadge } from "@/components/ui/status-badge";
import { EmptyState } from "@/components/ui/empty-state";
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
      <PageHeader
        title="Quản lý lớp"
        description="Xem, tạo và quản lý các lớp học trong hệ thống."
        actions={
          <Link href="/admin/classes/new">
            <Button variant="primary" size="md">
              + Tạo lớp mới
            </Button>
          </Link>
        }
      />

      <ClassesFilterBar defaultStatus={filter.status} defaultSearch={filter.search} />

      {loadError && (
        <Alert tone="danger" title="Không tải được danh sách lớp" className="mt-4">
          <p>{loadError}</p>
        </Alert>
      )}

      {!loadError &&
        page.items.length === 0 &&
        filter.search.length === 0 &&
        filter.status === "all" && (
          <div className="mt-4">
            <EmptyState
              title="Chưa có lớp nào"
              description="Nhấn nút bên trên để tạo lớp đầu tiên."
              action={
                <Link href="/admin/classes/new">
                  <Button variant="primary">Tạo lớp mới</Button>
                </Link>
              }
            />
          </div>
        )}

      {!loadError &&
        page.items.length === 0 &&
        (filter.search.length > 0 || filter.status !== "all") && (
          <div className="mt-4">
            <EmptyState
              title="Không có lớp phù hợp"
              description="Hãy điều chỉnh từ khoá tìm kiếm hoặc bộ lọc trạng thái."
            />
          </div>
        )}

      {!loadError && page.items.length > 0 && (
        <>
          <ClassesTable items={page.items} />
          <div className="mt-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
            <p className="text-[14px] text-[color:var(--color-text-muted)]">
              Tổng:{" "}
              <span className="font-medium text-[color:var(--color-text-primary)]">
                {page.total}
              </span>{" "}
              lớp
            </p>
            <Pagination page={page.page} totalPages={page.totalPages} />
          </div>
        </>
      )}
    </>
  );
}

function ClassesTable({ items }: { items: ClassListItem[] }) {
  return (
    <>
      {/* Desktop / tablet — bảng */}
      <Card padded={false} className="mt-4 hidden md:block overflow-x-auto">
        <table className="w-full text-[14px]">
          <thead className="text-left text-[13px] text-[color:var(--color-text-muted)] bg-[color:var(--color-bg)]">
            <tr>
              <th className="px-4 py-3 font-medium">Mã</th>
              <th className="px-4 py-3 font-medium">Tên lớp</th>
              <th className="px-4 py-3 font-medium">Trạng thái</th>
              <th className="px-4 py-3 font-medium">Giáo viên</th>
              <th className="px-4 py-3 font-medium">Học viên</th>
              <th className="px-4 py-3 font-medium">Ngày tạo</th>
              <th className="px-4 py-3 font-medium sr-only">Thao tác</th>
            </tr>
          </thead>
          <tbody>
            {items.map((item) => (
              <tr
                key={item.id}
                className="border-t border-[color:var(--color-border)] hover:bg-[color:var(--color-bg)]/40"
              >
                <td className="px-4 py-3 font-mono text-[13px]">{item.code}</td>
                <td className="px-4 py-3">
                  <Link
                    href={`/admin/classes/${item.id}`}
                    className="font-medium text-[color:var(--color-brand-navy)] hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[color:var(--color-focus-ring)] rounded"
                  >
                    {item.name}
                  </Link>
                </td>
                <td className="px-4 py-3">
                  <StatusBadge tone={item.status === "active" ? "success" : "neutral"}>
                    {labelClassStatus(item.status)}
                  </StatusBadge>
                </td>
                <td className="px-4 py-3">
                  {item.teacher_names.length === 0 ? (
                    <span className="text-[color:var(--color-text-muted)]">Chưa có</span>
                  ) : (
                    <span>{item.teacher_names.join(", ")}</span>
                  )}
                </td>
                <td className="px-4 py-3 tabular-nums">{item.active_student_count}</td>
                <td className="px-4 py-3 tabular-nums text-[13px] text-[color:var(--color-text-muted)]">
                  {formatDate(item.created_at)}
                </td>
                <td className="px-4 py-3 text-right">
                  <Link
                    href={`/admin/classes/${item.id}`}
                    className="text-[14px] font-medium text-[color:var(--color-brand-navy)] hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[color:var(--color-focus-ring)] rounded"
                  >
                    Xem →
                  </Link>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>

      {/* Mobile — card list */}
      <div className="mt-4 md:hidden flex flex-col gap-3">
        {items.map((item) => (
          <Card key={item.id} className="flex flex-col gap-2">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <Link
                  href={`/admin/classes/${item.id}`}
                  className="font-semibold text-[color:var(--color-brand-navy)] hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[color:var(--color-focus-ring)] rounded block truncate"
                >
                  {item.name}
                </Link>
                <p className="mt-0.5 font-mono text-[13px] text-[color:var(--color-text-muted)]">
                  {item.code}
                </p>
              </div>
              <StatusBadge tone={item.status === "active" ? "success" : "neutral"}>
                {labelClassStatus(item.status)}
              </StatusBadge>
            </div>
            <dl className="grid grid-cols-2 gap-2 text-[13px]">
              <div>
                <dt className="text-[color:var(--color-text-muted)]">Giáo viên</dt>
                <dd className="mt-0.5">
                  {item.teacher_names.length === 0 ? (
                    <span className="text-[color:var(--color-text-muted)]">Chưa có</span>
                  ) : (
                    item.teacher_names.join(", ")
                  )}
                </dd>
              </div>
              <div>
                <dt className="text-[color:var(--color-text-muted)]">Học viên</dt>
                <dd className="mt-0.5 tabular-nums">{item.active_student_count}</dd>
              </div>
              <div className="col-span-2">
                <dt className="text-[color:var(--color-text-muted)]">Ngày tạo</dt>
                <dd className="mt-0.5 tabular-nums">{formatDate(item.created_at)}</dd>
              </div>
            </dl>
          </Card>
        ))}
      </div>
    </>
  );
}
