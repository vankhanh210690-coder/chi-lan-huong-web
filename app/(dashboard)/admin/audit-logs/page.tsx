import type { Metadata } from "next";

import { AdminPageHeader } from "@/components/shell/admin-shell-v2";
import { Alert } from "@/components/ui/alert";
import { listAuditLogs, listDistinctActions, normalizeFilter } from "@/lib/audit-logs/queries";
import { labelAction, labelRole, labelTarget } from "@/lib/audit-logs/labels";
import type { AuditLogItem } from "@/lib/audit-logs/types";
import { AuditFilterBar } from "./_components/audit-filter-bar";
import { Pagination } from "./_components/pagination";

export const metadata: Metadata = {
  title: "Nhật ký",
  robots: { index: false, follow: false },
};

interface PageProps {
  searchParams: Promise<{
    action?: string;
    actor?: string;
    from?: string;
    to?: string;
    page?: string;
    page_size?: string;
  }>;
}

export default async function AdminAuditLogsPage({ searchParams }: PageProps) {
  const sp = await searchParams;
  const filter = normalizeFilter({
    action: sp.action,
    actor: sp.actor,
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
    filter.from.length > 0 ||
    filter.to.length > 0;

  return (
    <>
      <AdminPageHeader
        breadcrumb={<span>Nhật ký</span>}
        title="Nhật ký hệ thống"
        description="Theo dõi các thao tác quan trọng và thay đổi dữ liệu."
      />

      <section className="a-panel a-panel--pad">
        <AuditFilterBar
          actions={actions}
          defaultAction={filter.action}
          defaultActor={filter.actorSearch}
          defaultFrom={filter.from}
          defaultTo={filter.to}
        />

        {loadError && (
          <div className="mt-4">
            <Alert tone="danger" title="Không tải được nhật ký">
              <p>{loadError}</p>
            </Alert>
          </div>
        )}

        {!loadError && page.items.length === 0 && !hasFilter && (
          <div className="mt-4 rounded-[14px] border border-dashed p-6 text-center text-[color:var(--a-text-on-cream-muted)]"
               style={{ borderColor: "var(--a-border-cream)" }}>
            <p className="font-semibold text-[color:var(--a-text-on-cream)]">Chưa có sự kiện.</p>
            <p className="mt-1 text-[13px]">
              Khi có hành động quản trị đầu tiên, nhật ký sẽ hiển thị tại đây.
            </p>
          </div>
        )}

        {!loadError && page.items.length === 0 && hasFilter && (
          <div className="mt-4 rounded-[14px] border border-dashed p-6 text-center text-[color:var(--a-text-on-cream-muted)]"
               style={{ borderColor: "var(--a-border-cream)" }}>
            <p className="font-semibold text-[color:var(--a-text-on-cream)]">
              Không có kết quả phù hợp.
            </p>
            <p className="mt-1 text-[13px]">Điều chỉnh bộ lọc hoặc khoảng thời gian.</p>
          </div>
        )}

        {!loadError && page.items.length > 0 && (
          <>
            <AuditTable items={page.items} />
            <div className="mt-4 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <p className="text-[13px] text-[color:var(--a-text-on-cream-muted)]">
                Tổng:{" "}
                <span className="font-semibold text-[color:var(--a-text-on-cream)]">
                  {page.total}
                </span>{" "}
                bản ghi
              </p>
              <Pagination page={page.page} totalPages={page.totalPages} />
            </div>
          </>
        )}
      </section>
    </>
  );
}

function formatDateTime(iso: string): string {
  const d = new Date(iso);
  return new Intl.DateTimeFormat("vi-VN", {
    dateStyle: "short",
    timeStyle: "medium",
    timeZone: "Asia/Ho_Chi_Minh",
  }).format(d);
}

function summarizeMeta(meta: Record<string, unknown>): string {
  const keys = Object.keys(meta);
  if (keys.length === 0) return "";
  const parts: string[] = [];
  for (const key of keys.slice(0, 4)) {
    const v = meta[key];
    let str: string;
    if (v === null || v === undefined) str = "null";
    else if (typeof v === "object") str = JSON.stringify(v);
    else str = String(v);
    if (str.length > 60) str = str.slice(0, 57) + "…";
    parts.push(`${key}: ${str}`);
  }
  if (keys.length > 4) parts.push(`+${keys.length - 4}`);
  return parts.join(" · ");
}

function AuditTable({ items }: { items: AuditLogItem[] }) {
  return (
    <>
      <div className="mt-4 hidden md:block overflow-x-auto rounded-[14px] border"
           style={{ borderColor: "var(--a-border-cream)" }}>
        <table className="a-table">
          <thead>
            <tr>
              <th className="whitespace-nowrap">Thời điểm</th>
              <th>Người thực hiện</th>
              <th>Hành động</th>
              <th>Đối tượng</th>
              <th>Chi tiết</th>
            </tr>
          </thead>
          <tbody>
            {items.map((item) => (
              <tr key={item.id}>
                <td className="whitespace-nowrap tabular-nums text-[13px] text-[color:var(--a-text-on-cream-muted)]">
                  {formatDateTime(item.created_at)}
                </td>
                <td>
                  <div className="font-semibold">
                    {item.actor_name ?? (
                      <span className="text-[color:var(--a-text-on-cream-muted)]">
                        (Hệ thống / đã xoá)
                      </span>
                    )}
                  </div>
                  {item.actor_role && (
                    <div className="mt-1">
                      <span className="a-pill">{labelRole(item.actor_role)}</span>
                    </div>
                  )}
                </td>
                <td>
                  <div className="font-semibold">{labelAction(item.action)}</div>
                  <div className="mt-0.5 font-mono text-[12px] text-[color:var(--a-text-on-cream-muted)]">
                    {item.action}
                  </div>
                </td>
                <td>
                  <div>{labelTarget(item.target_type)}</div>
                  {item.target_id && (
                    <div className="mt-0.5 font-mono text-[12px] text-[color:var(--a-text-on-cream-muted)] break-all">
                      {item.target_id}
                    </div>
                  )}
                </td>
                <td className="max-w-[360px] break-words text-[13px] text-[color:var(--a-text-on-cream-muted)]">
                  {summarizeMeta(item.meta) || <span className="italic">—</span>}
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
              <div className="min-w-0 flex-1">
                <div className="font-semibold">{labelAction(item.action)}</div>
                <div className="mt-0.5 font-mono text-[12px] text-[color:var(--a-text-on-cream-muted)]">
                  {item.action}
                </div>
              </div>
              {item.actor_role && <span className="a-pill">{labelRole(item.actor_role)}</span>}
            </div>
            <dl className="mt-3 grid grid-cols-2 gap-2 text-[13px]">
              <div>
                <dt className="text-[color:var(--a-text-on-cream-muted)]">Người thực hiện</dt>
                <dd className="mt-0.5 font-semibold">
                  {item.actor_name ?? (
                    <span className="text-[color:var(--a-text-on-cream-muted)]">
                      (Hệ thống / đã xoá)
                    </span>
                  )}
                </dd>
              </div>
              <div>
                <dt className="text-[color:var(--a-text-on-cream-muted)]">Thời điểm</dt>
                <dd className="mt-0.5 tabular-nums">{formatDateTime(item.created_at)}</dd>
              </div>
              <div className="col-span-2">
                <dt className="text-[color:var(--a-text-on-cream-muted)]">Đối tượng</dt>
                <dd className="mt-0.5">
                  {labelTarget(item.target_type)}
                  {item.target_id && (
                    <span className="mt-0.5 block font-mono text-[12px] text-[color:var(--a-text-on-cream-muted)] break-all">
                      {item.target_id}
                    </span>
                  )}
                </dd>
              </div>
              {Object.keys(item.meta).length > 0 && (
                <div className="col-span-2">
                  <dt className="text-[color:var(--a-text-on-cream-muted)]">Chi tiết</dt>
                  <dd className="mt-0.5 break-words">{summarizeMeta(item.meta)}</dd>
                </div>
              )}
            </dl>
          </div>
        ))}
      </div>
    </>
  );
}
