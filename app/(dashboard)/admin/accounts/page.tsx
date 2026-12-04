import type { Metadata } from "next";

import { AdminPageHeader } from "@/components/shell/admin-shell-v2";
import { Alert } from "@/components/ui/alert";
import { getSessionContext } from "@/lib/auth/session-context";
import { labelRole, listAccounts, normalizeFilter } from "@/lib/accounts/queries";
import type { AccountRow } from "@/lib/accounts/types";
import { AccountsFilterBar } from "./_components/accounts-filter-bar";
import { AccountRowActions } from "./_components/account-row-actions";
import { CreateAccountDialog } from "./_components/create-account-dialog";
import { Pagination } from "./_components/pagination";

export const metadata: Metadata = {
  title: "Tài khoản",
  robots: { index: false, follow: false },
};

interface PageProps {
  searchParams: Promise<{
    role?: string;
    status?: string;
    search?: string;
    page?: string;
    page_size?: string;
  }>;
}

export default async function AdminAccountsPage({ searchParams }: PageProps) {
  const sp = await searchParams;
  const filter = normalizeFilter({
    role: sp.role,
    status: sp.status,
    search: sp.search,
    page: sp.page,
    page_size: sp.page_size,
  });

  const ctx = await getSessionContext();
  const selfId = ctx.status === "active" ? ctx.user.id : "";

  let page;
  let loadError: string | null = null;
  try {
    page = await listAccounts(filter);
  } catch (err) {
    loadError = err instanceof Error ? err.message : "Không tải được danh sách tài khoản.";
    page = { items: [], total: 0, page: filter.page, pageSize: filter.pageSize, totalPages: 1 };
  }

  const hasFilter = filter.role !== "all" || filter.status !== "all" || filter.search.length > 0;

  return (
    <>
      <AdminPageHeader
        breadcrumb={<span>Tài khoản</span>}
        title="Quản lý tài khoản"
        description="Giáo viên và học viên trong cùng một không gian."
        actions={<CreateAccountDialog />}
      />

      <section className="a-panel a-panel--pad">
        <AccountsFilterBar
          defaultRole={filter.role}
          defaultStatus={filter.status}
          defaultSearch={filter.search}
        />

        {loadError && (
          <div className="mt-4">
            <Alert tone="danger" title="Không tải được danh sách">
              <p>{loadError}</p>
            </Alert>
          </div>
        )}

        {!loadError && page.items.length === 0 && !hasFilter && (
          <div className="mt-4 rounded-[14px] border border-dashed p-6 text-center text-[color:var(--a-text-on-cream-muted)]"
               style={{ borderColor: "var(--a-border-cream)" }}>
            <p className="font-semibold text-[color:var(--a-text-on-cream)]">
              Chưa có tài khoản.
            </p>
            <p className="mt-1 text-[13px]">
              Nhấn nút Tạo tài khoản ở phía trên hoặc dùng cấp phát hàng loạt từ trang chi tiết lớp.
            </p>
          </div>
        )}

        {!loadError && page.items.length === 0 && hasFilter && (
          <div className="mt-4 rounded-[14px] border border-dashed p-6 text-center text-[color:var(--a-text-on-cream-muted)]"
               style={{ borderColor: "var(--a-border-cream)" }}>
            <p className="font-semibold text-[color:var(--a-text-on-cream)]">
              Không có kết quả phù hợp.
            </p>
            <p className="mt-1 text-[13px]">Điều chỉnh bộ lọc hoặc từ khoá tìm kiếm.</p>
          </div>
        )}

        {!loadError && page.items.length > 0 && (
          <>
            <AccountsTable items={page.items} selfId={selfId} />
            <div className="mt-4 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <p className="text-[13px] text-[color:var(--a-text-on-cream-muted)]">
                Tổng:{" "}
                <span className="font-semibold text-[color:var(--a-text-on-cream)]">
                  {page.total}
                </span>{" "}
                tài khoản
              </p>
              <Pagination page={page.page} totalPages={page.totalPages} />
            </div>
          </>
        )}
      </section>
    </>
  );
}

function formatDate(iso: string): string {
  const d = new Date(iso);
  return new Intl.DateTimeFormat("vi-VN", {
    dateStyle: "short",
    timeZone: "Asia/Ho_Chi_Minh",
  }).format(d);
}

function AccountsTable({ items, selfId }: { items: AccountRow[]; selfId: string }) {
  return (
    <>
      <div className="mt-4 hidden md:block overflow-x-auto rounded-[14px] border"
           style={{ borderColor: "var(--a-border-cream)" }}>
        <table className="a-table">
          <thead>
            <tr>
              <th>Tài khoản</th>
              <th>Vai trò</th>
              <th>Trạng thái</th>
              <th className="whitespace-nowrap">Ngày tạo</th>
              <th className="text-right">Thao tác</th>
            </tr>
          </thead>
          <tbody>
            {items.map((item) => {
              const isSelf = item.id === selfId;
              return (
                <tr key={item.id}>
                  <td>
                    <div className="font-semibold">
                      {item.full_name || "(Chưa đặt tên)"}
                      {isSelf && (
                        <span className="ml-2 inline-block rounded-full border px-2 text-[11px] text-[color:var(--a-text-on-cream-muted)]"
                              style={{ borderColor: "var(--a-border-cream)" }}>
                          Bạn
                        </span>
                      )}
                    </div>
                    <div className="mt-0.5 text-[12px] text-[color:var(--a-text-on-cream-muted)] break-all">
                      {item.email ?? "—"}
                    </div>
                    {item.must_change_password && (
                      <div className="mt-1">
                        <span className="a-pill a-pill--warn">Chưa đổi mật khẩu</span>
                      </div>
                    )}
                  </td>
                  <td>
                    <span className={item.role === "admin" ? "a-pill a-pill--gold" : "a-pill"}>
                      {labelRole(item.role)}
                    </span>
                  </td>
                  <td>
                    <span className={item.is_active ? "a-pill a-pill--ok" : "a-pill a-pill--danger"}>
                      {item.is_active ? "Đang hoạt động" : "Đã khoá"}
                    </span>
                  </td>
                  <td className="tabular-nums text-[13px] text-[color:var(--a-text-on-cream-muted)] whitespace-nowrap">
                    {formatDate(item.created_at)}
                  </td>
                  <td className="text-right">
                    <AccountRowActions
                      userId={item.id}
                      fullName={item.full_name || "(Chưa đặt tên)"}
                      email={item.email}
                      role={item.role}
                      isActive={item.is_active}
                      isSelf={isSelf}
                    />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <div className="mt-4 flex flex-col gap-3 md:hidden">
        {items.map((item) => {
          const isSelf = item.id === selfId;
          return (
            <div key={item.id} className="a-panel a-panel--pad">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0 flex-1">
                  <div className="font-semibold truncate">
                    {item.full_name || "(Chưa đặt tên)"}
                    {isSelf && (
                      <span className="ml-2 inline-block rounded-full border px-2 text-[11px] text-[color:var(--a-text-on-cream-muted)]"
                            style={{ borderColor: "var(--a-border-cream)" }}>
                        Bạn
                      </span>
                    )}
                  </div>
                  <div className="mt-0.5 text-[12px] text-[color:var(--a-text-on-cream-muted)] break-all">
                    {item.email ?? "—"}
                  </div>
                </div>
                <span className={item.is_active ? "a-pill a-pill--ok" : "a-pill a-pill--danger"}>
                  {item.is_active ? "Hoạt động" : "Khoá"}
                </span>
              </div>
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <span className={item.role === "admin" ? "a-pill a-pill--gold" : "a-pill"}>
                  {labelRole(item.role)}
                </span>
                <span className="text-[12px] text-[color:var(--a-text-on-cream-muted)] tabular-nums">
                  {formatDate(item.created_at)}
                </span>
                {item.must_change_password && (
                  <span className="a-pill a-pill--warn">Chưa đổi mật khẩu</span>
                )}
              </div>
              <div className="mt-3">
                <AccountRowActions
                  userId={item.id}
                  fullName={item.full_name || "(Chưa đặt tên)"}
                  email={item.email}
                  role={item.role}
                  isActive={item.is_active}
                  isSelf={isSelf}
                />
              </div>
            </div>
          );
        })}
      </div>
    </>
  );
}
