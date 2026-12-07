import type { Metadata } from "next";
import Link from "next/link";

import { AdminPageHeader } from "@/components/shell/admin-shell-v2";
import { AdminIcon } from "@/components/shell/admin-icons";
import { EmptyState, StatusPill } from "../_components/admin-ui";
import { listClasses, listMembershipsOfClass, normalizeFilter } from "@/lib/classes/queries";
import { labelClassStatus } from "@/lib/classes/format";
import type { ClassListItem, MembershipWithProfile } from "@/lib/classes/types";
import { ClassesFilterBar } from "./_components/classes-filter-bar";
import { Pagination } from "./_components/pagination";
import {
  ClassDetailPanel,
  parseClassDetailTab,
  type ClassDetailTab,
} from "./_components/class-detail-panel";

export const metadata: Metadata = {
  title: "Quản lý lớp",
  robots: { index: false, follow: false },
};

interface SearchParams {
  status?: string;
  search?: string;
  page?: string;
  page_size?: string;
  selected?: string;
  tab?: string;
}

interface PageProps {
  searchParams: Promise<SearchParams>;
}

/** Giữ các tham số lọc/phân trang hiện tại, chỉ thay lớp đang chọn + tab. */
function hrefWith(sp: SearchParams, next: { selected: string; tab?: ClassDetailTab }): string {
  const params = new URLSearchParams();
  if (sp.status) params.set("status", sp.status);
  if (sp.search) params.set("search", sp.search);
  if (sp.page) params.set("page", sp.page);
  if (sp.page_size) params.set("page_size", sp.page_size);
  params.set("selected", next.selected);
  if (next.tab && next.tab !== "info") params.set("tab", next.tab);
  return `/admin/classes?${params.toString()}`;
}

export default async function AdminClassesPage({ searchParams }: PageProps) {
  const sp = await searchParams;
  const filter = normalizeFilter({
    status: sp.status,
    search: sp.search,
    page: sp.page,
    page_size: sp.page_size,
  });
  const tab = parseClassDetailTab(sp.tab);

  let page;
  let loadError: string | null = null;
  try {
    page = await listClasses(filter);
  } catch (err) {
    loadError = err instanceof Error ? err.message : "Không tải được danh sách lớp.";
    page = { items: [], total: 0, page: filter.page, pageSize: filter.pageSize, totalPages: 1 };
  }

  // Lớp đang chọn: theo `?selected=`, mặc định lớp đầu tiên của trang.
  const selected: ClassListItem | null =
    page.items.find((c) => c.id === sp.selected) ?? page.items[0] ?? null;

  let memberships: MembershipWithProfile[] = [];
  let membersError: string | null = null;
  if (selected) {
    try {
      memberships = await listMembershipsOfClass(selected.id);
    } catch (err) {
      membersError =
        err instanceof Error ? err.message : "Không tải được danh sách thành viên của lớp.";
    }
  }

  const isFiltered = filter.search.length > 0 || filter.status !== "all";

  return (
    <>
      <AdminPageHeader
        breadcrumb="Lớp"
        title="Quản lý lớp"
        description="Theo dõi lớp học và phân công giảng dạy"
      />

      <div className="mb-5 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <Link
          href="/admin/classes/new"
          className="a-btn a-btn--primary order-first lg:order-last lg:min-h-[50px]! lg:px-6! lg:text-[17px]!"
        >
          <AdminIcon name="plus" size={20} />
          Tạo lớp mới
        </Link>
        <div className="min-w-0 lg:flex-1">
          <ClassesFilterBar defaultStatus={filter.status} defaultSearch={filter.search} />
        </div>
      </div>

      <div className="flex flex-col gap-5 lg:gap-6">
        <section className="a-panel p-3 lg:p-4" aria-label="Danh sách lớp">
          {loadError && (
            <div role="alert" className="px-2 py-3">
              <p className="font-semibold text-[color:var(--a-danger)]">
                Không tải được danh sách lớp
              </p>
              <p className="mt-1 text-[14px] text-[color:var(--a-text-on-cream-muted)]">
                {loadError}
              </p>
            </div>
          )}

          {!loadError && page.items.length === 0 && !isFiltered && (
            <div className="py-4">
              <EmptyState
                illustration="clipboard"
                title="Chưa có lớp nào."
                description="Nhấn Tạo lớp mới để bắt đầu."
              />
              <div className="mt-3 flex justify-center">
                <Link href="/admin/classes/new" className="a-btn a-btn--primary">
                  <AdminIcon name="plus" size={18} />
                  Tạo lớp mới
                </Link>
              </div>
            </div>
          )}

          {!loadError && page.items.length === 0 && isFiltered && (
            <div className="py-4">
              <EmptyState
                illustration="clipboard"
                title="Không có lớp phù hợp."
                description="Điều chỉnh từ khoá hoặc trạng thái."
                compact
              />
            </div>
          )}

          {!loadError && page.items.length > 0 && (
            <>
              <ClassesTable items={page.items} selectedId={selected?.id ?? null} sp={sp} />
              <div className="mt-3 flex flex-col gap-2 px-1 sm:flex-row sm:items-center sm:justify-between">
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

        {selected && (
          <ClassDetailPanel
            cls={selected}
            memberships={memberships}
            membersError={membersError}
            detailHref={`/admin/classes/${selected.id}`}
            tab={tab}
            tabHrefs={{
              info: hrefWith(sp, { selected: selected.id, tab: "info" }),
              teachers: hrefWith(sp, { selected: selected.id, tab: "teachers" }),
              students: hrefWith(sp, { selected: selected.id, tab: "students" }),
            }}
          />
        )}
      </div>
    </>
  );
}

function ClassStatusPill({ status }: { status: ClassListItem["status"] }) {
  return (
    <StatusPill tone={status === "active" ? "ok" : "muted"}>{labelClassStatus(status)}</StatusPill>
  );
}

function teacherText(item: ClassListItem): string | null {
  return item.teacher_names.length === 0 ? null : item.teacher_names.join(", ");
}

function ClassesTable({
  items,
  selectedId,
  sp,
}: {
  items: ClassListItem[];
  selectedId: string | null;
  sp: SearchParams;
}) {
  return (
    <>
      {/* Desktop (≥ lg): bảng */}
      <div className="a-table-wrap hidden lg:block">
        <table className="a-table">
          <caption className="sr-only">
            Danh sách lớp — chọn tên lớp để xem chi tiết bên dưới
          </caption>
          <thead>
            <tr>
              <th scope="col">Mã lớp</th>
              <th scope="col">Tên lớp</th>
              <th scope="col">Trạng thái</th>
              <th scope="col">Giáo viên</th>
              <th scope="col" className="text-center!">
                Học viên
              </th>
              <th scope="col" className="text-center!">
                Thao tác
              </th>
            </tr>
          </thead>
          <tbody>
            {items.map((item) => {
              const isSelected = item.id === selectedId;
              const teachers = teacherText(item);
              return (
                <tr key={item.id} aria-selected={isSelected}>
                  <td className="whitespace-nowrap">{item.code}</td>
                  <td>
                    <Link
                      href={hrefWith(sp, { selected: item.id })}
                      scroll={false}
                      className="a-cell-strong hover:text-[color:var(--a-plum-500)] hover:underline"
                      aria-current={isSelected ? "true" : undefined}
                    >
                      {item.name}
                    </Link>
                  </td>
                  <td>
                    <ClassStatusPill status={item.status} />
                  </td>
                  <td>{teachers ?? <span className="a-muted">Chưa có</span>}</td>
                  <td className="text-center tabular-nums">{item.active_student_count}</td>
                  <td>
                    <div className="flex items-center justify-center gap-2">
                      <Link
                        href={`/admin/classes/${item.id}/edit`}
                        className="a-icon-btn"
                        aria-label={`Sửa lớp ${item.name}`}
                        title="Sửa thông tin"
                      >
                        <AdminIcon name="pencil" size={18} />
                      </Link>
                      <Link
                        href={`/admin/classes/${item.id}`}
                        className="a-icon-btn"
                        aria-label={`Mở trang chi tiết lớp ${item.name}`}
                        title="Mở trang chi tiết"
                      >
                        <AdminIcon name="more" size={18} />
                      </Link>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Mobile / tablet (< lg): danh sách thẻ */}
      <ul className="flex flex-col gap-2 lg:hidden" aria-label="Danh sách lớp">
        {items.map((item) => {
          const isSelected = item.id === selectedId;
          const teachers = teacherText(item);
          return (
            <li key={item.id}>
              <Link
                href={hrefWith(sp, { selected: item.id })}
                scroll={false}
                className="a-card-item flex items-center gap-2"
                aria-current={isSelected ? "true" : undefined}
              >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                    <span className="font-semibold">{item.name}</span>
                    <span className="a-pill px-2! py-0.5! text-[12px]!">{item.code}</span>
                    <ClassStatusPill status={item.status} />
                  </div>
                  <p className="mt-1 text-[13px] text-[color:var(--a-text-on-cream-muted)]">
                    GV: {teachers ?? "Chưa có"} <span aria-hidden="true">·</span> HV:{" "}
                    <span className="tabular-nums">{item.active_student_count}</span>
                  </p>
                </div>
                <AdminIcon name="chevron-right" size={20} />
              </Link>
            </li>
          );
        })}
      </ul>
    </>
  );
}
