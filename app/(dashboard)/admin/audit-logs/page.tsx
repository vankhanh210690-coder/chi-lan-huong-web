import type { Metadata } from "next";
import Link from "next/link";

import { AdminPageHeader } from "@/components/shell/admin-shell-v2";
import { AdminIcon } from "@/components/shell/admin-icons";
import { Alert } from "@/components/ui/alert";
import { listAuditLogs, listDistinctActions, normalizeFilter } from "@/lib/audit-logs/queries";
import { labelAction } from "@/lib/audit-logs/labels";
import type { AuditLogItem } from "@/lib/audit-logs/types";
import { EmptyState } from "../_components/admin-ui";
import { AuditFilterBar } from "./_components/audit-filter-bar";
import { Pagination } from "./_components/pagination";
import { EventChanges, EventFacts, actorDisplay } from "./_components/event-detail";
import { objectLabel, reasonOf, splitDateTime, summaryOf, todayVN } from "./_components/format";

export const metadata: Metadata = {
  title: "Nhật ký",
  robots: { index: false, follow: false },
};

type SearchParams = {
  action?: string;
  actor?: string;
  role?: string;
  from?: string;
  to?: string;
  page?: string;
  page_size?: string;
  selected?: string;
};

interface PageProps {
  searchParams: Promise<SearchParams>;
}

const PARAM_KEYS = ["action", "actor", "role", "from", "to", "page", "page_size"] as const;

/** Href giữ nguyên bộ lọc + trang, đổi `selected`. */
function hrefWithSelected(sp: SearchParams, selected: string | null): string {
  const params = new URLSearchParams();
  for (const k of PARAM_KEYS) {
    const v = sp[k];
    if (typeof v === "string" && v.length > 0) params.set(k, v);
  }
  if (selected) params.set("selected", selected);
  const qs = params.toString();
  return `/admin/audit-logs${qs ? `?${qs}` : ""}`;
}

export default async function AdminAuditLogsPage({ searchParams }: PageProps) {
  const sp = await searchParams;
  const filter = normalizeFilter({
    action: sp.action,
    actor: sp.actor,
    role: sp.role,
    from: sp.from,
    to: sp.to,
    page: sp.page,
    page_size: sp.page_size,
  });

  let page;
  let actions: string[] = [];
  let loadError: string | null = null;
  try {
    [page, actions] = await Promise.all([listAuditLogs(filter), listDistinctActions()]);
  } catch (err) {
    loadError = err instanceof Error ? err.message : "Không tải được nhật ký.";
    page = { items: [], total: 0, page: filter.page, pageSize: filter.pageSize, totalPages: 1 };
  }

  const hasFilter =
    filter.action.length > 0 ||
    filter.actorSearch.length > 0 ||
    filter.actorRole.length > 0 ||
    filter.from.length > 0 ||
    filter.to.length > 0;

  const selectedId = typeof sp.selected === "string" ? sp.selected : "";
  const selected = page.items.find((i) => i.id === selectedId) ?? null;
  const closeHref = hrefWithSelected(sp, null);

  return (
    <>
      <AdminPageHeader
        showSite
        breadcrumb="Nhật ký"
        title="Nhật ký hệ thống"
        description="Theo dõi các thao tác quan trọng và thay đổi dữ liệu"
      />

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_380px] xl:items-start xl:gap-6">
        <div className="flex min-w-0 flex-col gap-5 xl:gap-6">
          <section className="a-panel a-panel--pad" aria-label="Bộ lọc nhật ký">
            <AuditFilterBar
              actions={actions}
              defaultAction={filter.action}
              defaultActor={filter.actorSearch}
              defaultRole={filter.actorRole}
              defaultFrom={filter.from}
              defaultTo={filter.to}
              today={todayVN()}
            />
          </section>

          {/* lg → xl: panel chi tiết nằm trên bảng (chưa đủ chỗ cho 2 cột). */}
          {selected && (
            <div className="hidden lg:block xl:hidden">
              <DetailPanel item={selected} closeHref={closeHref} idPrefix="md" />
            </div>
          )}

          <section className="a-panel a-panel--pad" aria-label="Danh sách sự kiện">
            {loadError && (
              <Alert tone="danger" title="Không tải được nhật ký">
                <p>{loadError}</p>
              </Alert>
            )}

            {!loadError && page.items.length === 0 && (
              <EmptyState
                illustration="clipboard"
                compact
                title={hasFilter ? "Không có kết quả phù hợp" : "Chưa có sự kiện"}
                description={
                  hasFilter
                    ? "Điều chỉnh bộ lọc hoặc khoảng thời gian."
                    : "Khi có hành động quản trị đầu tiên, nhật ký sẽ hiển thị tại đây."
                }
              />
            )}

            {!loadError && page.items.length > 0 && (
              <>
                <AuditTable items={page.items} selectedId={selected?.id ?? null} sp={sp} />
                <AuditTimeline items={page.items} selectedId={selected?.id ?? null} />
                <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <p className="m-0 text-[14px] text-[color:var(--a-text-on-cream-muted)]">
                    Tổng:{" "}
                    <span className="font-semibold text-[color:var(--a-text-on-cream)]">
                      {page.total.toLocaleString("vi-VN")}
                    </span>{" "}
                    sự kiện
                  </p>
                  <Pagination page={page.page} totalPages={page.totalPages} />
                </div>
              </>
            )}
          </section>
        </div>

        <div className="hidden xl:sticky xl:top-6 xl:block">
          {selected ? (
            <DetailPanel item={selected} closeHref={closeHref} idPrefix="xl" />
          ) : (
            <section className="a-panel a-panel--pad" aria-labelledby="h-detail-empty">
              <h2 id="h-detail-empty" className="a-panel__title">
                Chi tiết sự kiện
              </h2>
              <div className="a-divider" />
              <EmptyState
                illustration="inbox"
                compact
                title="Chưa chọn sự kiện"
                description="Chọn một dòng trong bảng để xem chi tiết."
              />
            </section>
          )}
        </div>
      </div>
    </>
  );
}

function DetailPanel({
  item,
  closeHref,
  idPrefix,
}: {
  item: AuditLogItem;
  closeHref: string;
  idPrefix: string;
}) {
  const hid = `h-detail-${idPrefix}`;
  return (
    <section className="a-panel a-panel--pad" aria-labelledby={hid}>
      <div className="flex items-center justify-between gap-3">
        <h2 id={hid} className="a-panel__title !mb-0">
          Chi tiết sự kiện
        </h2>
        <Link
          href={closeHref}
          scroll={false}
          className="a-icon-btn a-icon-btn--bare"
          aria-label="Đóng chi tiết sự kiện"
        >
          <AdminIcon name="x" size={22} />
        </Link>
      </div>
      <div className="a-divider" />
      <div className="mb-1">
        <span className="a-pill">{labelAction(item.action)}</span>
      </div>
      <div className="mt-4">
        <EventFacts item={item} />
      </div>
      <div className="a-divider" />
      <h3 className="m-0 mb-3 text-[18px] font-semibold">Thay đổi dữ liệu</h3>
      <EventChanges item={item} />
    </section>
  );
}

function AuditTable({
  items,
  selectedId,
  sp,
}: {
  items: AuditLogItem[];
  selectedId: string | null;
  sp: SearchParams;
}) {
  return (
    <div className="a-table-wrap hidden lg:block">
      <table className="a-table">
        <thead>
          <tr>
            <th scope="col">Thời gian</th>
            <th scope="col">Người thực hiện</th>
            <th scope="col">Hành động</th>
            <th scope="col">Đối tượng</th>
            <th scope="col">Chi tiết</th>
          </tr>
        </thead>
        <tbody>
          {items.map((item) => {
            const isSel = item.id === selectedId;
            const { date, time } = splitDateTime(item.created_at);
            const summary = summaryOf(item);
            return (
              <tr key={item.id} aria-selected={isSel} className="relative">
                <td className="whitespace-nowrap align-top tabular-nums">
                  <Link
                    href={hrefWithSelected(sp, item.id)}
                    scroll={false}
                    aria-current={isSel ? "true" : undefined}
                    className="text-inherit no-underline after:absolute after:inset-0 after:content-[''] focus-visible:outline-2 focus-visible:outline-[color:var(--a-plum-400)]"
                  >
                    {date}
                    <br />
                    {time}
                    <span className="sr-only"> — xem chi tiết sự kiện</span>
                  </Link>
                </td>
                <td className="align-top">{actorDisplay(item)}</td>
                <td className="align-top">
                  <span className="a-pill !whitespace-normal">{labelAction(item.action)}</span>
                </td>
                <td className="align-top">{objectLabel(item)}</td>
                <td className="max-w-[300px] align-top text-[14px] break-words">
                  {summary || <span className="a-muted">—</span>}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

/** Mobile: timeline, mỗi mục mở rộng xem Lý do + Thay đổi dữ liệu. */
function AuditTimeline({
  items,
  selectedId,
}: {
  items: AuditLogItem[];
  selectedId: string | null;
}) {
  return (
    <ol className="relative m-0 flex list-none flex-col gap-3 p-0 pl-7 lg:hidden">
      <span
        aria-hidden="true"
        className="absolute top-3 bottom-3 left-[9px] w-px bg-[color:var(--a-lav-300)]"
      />
      {items.map((item, idx) => {
        const { date, time } = splitDateTime(item.created_at);
        const open = selectedId ? item.id === selectedId : idx === 0;
        const reason = reasonOf(item);
        return (
          <li key={item.id} className="relative">
            <span
              aria-hidden="true"
              className="absolute top-4 -left-7 h-[18px] w-[18px] rounded-full border-2 border-[color:var(--a-plum-400)] bg-white"
            />
            <details className="a-card-item group" open={open}>
              <summary className="flex cursor-pointer list-none items-start gap-2 [&::-webkit-details-marker]:hidden">
                <div className="min-w-0 flex-1">
                  <div className="text-[13px] tabular-nums">
                    {date} {time}
                  </div>
                  <span className="a-pill mt-1 !whitespace-normal">{labelAction(item.action)}</span>
                  <div className="mt-1 text-[14px]">{actorDisplay(item)}</div>
                  <div className="text-[14px]">{objectLabel(item)}</div>
                </div>
                <span className="mt-1 transition-transform group-open:rotate-180">
                  <AdminIcon name="chevron-down" size={20} />
                </span>
                <span className="sr-only">Mở / thu gọn chi tiết</span>
              </summary>
              <div className="mt-3 flex flex-col gap-3 border-t border-[color:var(--a-border-lav)] pt-3">
                <div>
                  <div className="text-[13px] font-semibold">Lý do</div>
                  <p className="m-0 text-[13px]">
                    {reason ?? <span className="a-muted">Không ghi lý do</span>}
                  </p>
                </div>
                <div>
                  <div className="mb-1.5 text-[13px] font-semibold">Thay đổi dữ liệu</div>
                  <EventChanges item={item} compact />
                </div>
              </div>
            </details>
          </li>
        );
      })}
    </ol>
  );
}
