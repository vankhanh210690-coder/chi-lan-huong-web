import type { Metadata } from "next";
import Link from "next/link";

import { EmptyState, StatusPill } from "../_components/admin-ui";
import { AdminIcon, type AdminIconName } from "@/components/shell/admin-icons";
import { AdminPageHeader } from "@/components/shell/admin-shell-v2";
import { getSessionContext } from "@/lib/auth/session-context";
import {
  getAccountById,
  isAccountId,
  labelRole,
  listAccounts,
  normalizeFilter,
  type AccountListPage,
} from "@/lib/accounts/queries";
import type { AccountFilter, AccountRole, AccountRow } from "@/lib/accounts/types";
import { AccountDetailPanel } from "./_components/account-detail-panel";
import { AccountRowActions } from "./_components/account-row-actions";
import { AccountsFilterBar } from "./_components/accounts-filter-bar";
import { CreateAccountDialog } from "./_components/create-account-dialog";
import { Pagination } from "./_components/pagination";

export const metadata: Metadata = {
  title: "Tài khoản",
  robots: { index: false, follow: false },
};

interface SearchParams {
  role?: string;
  status?: string;
  search?: string;
  page?: string;
  page_size?: string;
  selected?: string;
}

interface PageProps {
  searchParams: Promise<SearchParams>;
}

const DETAIL_ANCHOR = "chi-tiet-tai-khoan";
const NO_NAME = "(Chưa đặt tên)";

const ROLE_TABS: Array<{ key: AccountFilter["role"]; label: string }> = [
  { key: "all", label: "Tất cả" },
  { key: "teacher", label: "Giáo viên" },
  { key: "student", label: "Học viên" },
  { key: "admin", label: "Quản trị" },
];

const ROLE_ICON: Record<AccountRole, AdminIconName> = {
  student: "cap",
  teacher: "user",
  admin: "shield-check",
};

/** Dựng URL /admin/accounts giữ các tham số lọc hiện có. */
function accountsHref(sp: SearchParams, patch: Partial<Record<keyof SearchParams, string | null>>) {
  const params = new URLSearchParams();
  const merged: Partial<Record<keyof SearchParams, string | null | undefined>> = {
    ...sp,
    ...patch,
  };
  for (const key of ["role", "status", "search", "page", "page_size", "selected"] as const) {
    const v = merged[key];
    if (typeof v === "string" && v.length > 0) params.set(key, v);
  }
  const qs = params.toString();
  return `/admin/accounts${qs ? `?${qs}` : ""}`;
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

  let page: AccountListPage;
  let loadError: string | null = null;
  try {
    page = await listAccounts(filter);
  } catch (err) {
    loadError = err instanceof Error ? err.message : "Không tải được danh sách tài khoản.";
    page = {
      items: [],
      total: 0,
      page: filter.page,
      pageSize: filter.pageSize,
      totalPages: 1,
      roleCounts: { all: 0, student: 0, teacher: 0, admin: 0 },
    };
  }

  // Tài khoản đang xem: ?selected=<uuid>; "none" = đóng panel; mặc định dòng đầu.
  let selected: AccountRow | null = null;
  if (!loadError && sp.selected !== "none") {
    if (isAccountId(sp.selected)) {
      selected = page.items.find((i) => i.id === sp.selected) ?? null;
      if (!selected) {
        try {
          selected = await getAccountById(sp.selected);
        } catch {
          selected = null;
        }
      }
    } else {
      selected = page.items[0] ?? null;
    }
  }

  const hasFilter = filter.role !== "all" || filter.status !== "all" || filter.search.length > 0;
  const closeHref = accountsHref(sp, { selected: "none" });
  const selectHref = (id: string) => accountsHref(sp, { selected: id });

  return (
    <>
      <AdminPageHeader
        breadcrumb="Tài khoản"
        title="Quản lý tài khoản"
        description="Giáo viên và học viên trong cùng một không gian"
      />

      <div className="mb-5 grid grid-cols-2 gap-3 sm:flex sm:flex-wrap">
        <CreateAccountDialog />
        <button
          type="button"
          className="a-btn a-btn--secondary w-full sm:w-auto"
          aria-disabled="true"
          title="Sắp có"
        >
          <AdminIcon name="upload" size={20} />
          Nhập Excel
          <span className="sr-only">(sắp có)</span>
        </button>
      </div>

      <div
        className={
          selected ? "grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(300px,340px)]" : ""
        }
      >
        <section className="a-panel a-panel--pad min-w-0" aria-label="Danh sách tài khoản">
          <AccountsFilterBar
            key={`${filter.role}-${filter.status}`}
            defaultRole={filter.role}
            defaultStatus={filter.status}
            defaultSearch={filter.search}
          />

          <nav className="a-tabs a-tabs--soft a-tabs--rule mt-4" aria-label="Lọc theo vai trò">
            {ROLE_TABS.map((tab) => {
              const active = filter.role === tab.key;
              return (
                <Link
                  key={tab.key}
                  href={accountsHref(sp, {
                    role: tab.key === "all" ? null : tab.key,
                    page: null,
                    selected: null,
                  })}
                  className="a-tab max-sm:px-3! max-sm:text-[14px]!"
                  aria-current={active ? "true" : undefined}
                >
                  {tab.label} ({page.roleCounts[tab.key]})
                </Link>
              );
            })}
          </nav>

          {loadError && (
            <div
              role="alert"
              className="mt-4 flex items-start gap-3 rounded-[12px] border px-4 py-3 text-[14px]"
              style={{
                background: "var(--a-danger-bg)",
                borderColor: "rgba(192, 57, 43, 0.35)",
                color: "var(--a-danger)",
              }}
            >
              <AdminIcon name="alert" size={22} />
              <div>
                <p className="font-bold">Không tải được danh sách</p>
                <p className="mt-0.5">{loadError}</p>
              </div>
            </div>
          )}

          {!loadError && page.items.length === 0 && (
            <div className="mt-4">
              {hasFilter ? (
                <EmptyState
                  illustration="inbox"
                  compact
                  title="Không có kết quả phù hợp"
                  description="Điều chỉnh bộ lọc hoặc từ khóa tìm kiếm."
                />
              ) : (
                <EmptyState
                  illustration="inbox"
                  compact
                  title="Chưa có tài khoản"
                  description="Nhấn “Tạo tài khoản” ở phía trên hoặc dùng cấp phát hàng loạt từ trang chi tiết lớp."
                />
              )}
            </div>
          )}

          {!loadError && page.items.length > 0 && (
            <>
              <AccountsTable
                items={page.items}
                selfId={selfId}
                selectedId={selected?.id ?? null}
                selectHref={selectHref}
              />
              <AccountsCards
                items={page.items}
                selfId={selfId}
                selectedId={selected?.id ?? null}
                selectHref={selectHref}
              />
              <div className="mt-4 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                <p className="a-muted text-[14px]">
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

          {selected && (
            <details
              open
              id={`${DETAIL_ANCHOR}-mobile`}
              className="a-card-item group mt-4 scroll-mt-4 lg:hidden"
            >
              <summary className="flex cursor-pointer list-none items-center justify-between gap-3 py-1 [&::-webkit-details-marker]:hidden">
                <h2 className="m-0 font-[family-name:var(--font-serif)] text-[18px] font-bold">
                  Chi tiết tài khoản
                </h2>
                <span className="transition-transform group-open:rotate-180" aria-hidden="true">
                  <AdminIcon name="chevron-down" size={20} />
                </span>
              </summary>
              <div className="mt-3">
                <DetailMeta account={selected} />
                <AccountDetailPanel
                  key={selected.id}
                  layout="compact"
                  userId={selected.id}
                  fullName={selected.full_name || NO_NAME}
                  email={selected.email}
                  role={selected.role}
                  isActive={selected.is_active}
                  isSelf={selected.id === selfId}
                />
              </div>
            </details>
          )}
        </section>

        {selected && (
          <aside
            id={DETAIL_ANCHOR}
            className="a-panel a-panel--pad hidden lg:block xl:sticky xl:top-6"
            aria-labelledby={`${DETAIL_ANCHOR}-title`}
          >
            <div className="mb-4 flex items-start justify-between gap-3">
              <h2 id={`${DETAIL_ANCHOR}-title`} className="a-panel__title">
                Chi tiết tài khoản
              </h2>
              <Link
                href={closeHref}
                scroll={false}
                className="a-icon-btn a-icon-btn--bare -mr-2 shrink-0"
                aria-label="Đóng chi tiết tài khoản"
              >
                <AdminIcon name="x" size={22} />
              </Link>
            </div>
            <DetailMeta account={selected} />
            <AccountDetailPanel
              key={selected.id}
              layout="side"
              userId={selected.id}
              fullName={selected.full_name || NO_NAME}
              email={selected.email}
              role={selected.role}
              isActive={selected.is_active}
              isSelf={selected.id === selfId}
            />
          </aside>
        )}
      </div>
    </>
  );
}

/* ------------------------------------------------------------------ helpers */

function formatDate(iso: string): string {
  return new Intl.DateTimeFormat("vi-VN", {
    dateStyle: "short",
    timeZone: "Asia/Ho_Chi_Minh",
  }).format(new Date(iso));
}

function RolePill({ role }: { role: AccountRole }) {
  return (
    <span className={role === "admin" ? "a-pill a-pill--gold" : "a-pill"}>{labelRole(role)}</span>
  );
}

function ActivePill({ active }: { active: boolean }) {
  return (
    <StatusPill tone={active ? "ok" : "danger"}>{active ? "Hoạt động" : "Đã khóa"}</StatusPill>
  );
}

function SelfBadge() {
  return (
    <span className="ml-2 inline-block rounded-full border border-[color:var(--a-border-lav)] bg-white px-2 align-middle text-[11px] font-semibold text-[color:var(--a-text-on-cream-muted)]">
      Bạn
    </span>
  );
}

function AccountAvatar({ role }: { role: AccountRole }) {
  return (
    <span className="a-avatar" aria-hidden="true">
      <AdminIcon name={ROLE_ICON[role]} size={20} />
    </span>
  );
}

function DetailMeta({ account }: { account: AccountRow }) {
  return (
    <div className="mb-4 flex flex-wrap items-center gap-2 text-[13px]">
      <ActivePill active={account.is_active} />
      {account.must_change_password && (
        <span className="a-pill a-pill--warn">Chưa đổi mật khẩu</span>
      )}
      <span className="a-muted tabular-nums">Tạo ngày {formatDate(account.created_at)}</span>
    </div>
  );
}

interface ListProps {
  items: AccountRow[];
  selfId: string;
  selectedId: string | null;
  selectHref: (id: string) => string;
}

function AccountsTable({ items, selfId, selectedId, selectHref }: ListProps) {
  return (
    <div className="a-table-wrap mt-4 hidden lg:block">
      <table className="a-table">
        <thead>
          <tr>
            <th scope="col">Tài khoản</th>
            <th scope="col">Vai trò</th>
            <th scope="col">Trạng thái</th>
            <th scope="col" className="w-[1%] text-right">
              Thao tác
            </th>
          </tr>
        </thead>
        <tbody>
          {items.map((item) => {
            const isSelf = item.id === selfId;
            const isSelected = item.id === selectedId;
            const name = item.full_name || NO_NAME;
            return (
              <tr key={item.id} aria-selected={isSelected ? true : undefined}>
                <td>
                  <div className="flex items-center gap-3">
                    <AccountAvatar role={item.role} />
                    <div className="min-w-0">
                      <div className="a-cell-strong">
                        {name}
                        {isSelf && <SelfBadge />}
                        {isSelected && <span className="sr-only"> (đang xem chi tiết)</span>}
                      </div>
                      <div className="a-cell-sub break-all">{item.email ?? "—"}</div>
                      {item.must_change_password && (
                        <span className="a-pill a-pill--warn mt-1 px-2! py-0.5! text-[12px]!">
                          Chưa đổi mật khẩu
                        </span>
                      )}
                    </div>
                  </div>
                </td>
                <td>
                  <RolePill role={item.role} />
                </td>
                <td>
                  <ActivePill active={item.is_active} />
                </td>
                <td>
                  <div className="flex items-center justify-end gap-1.5">
                    <Link
                      href={selectHref(item.id)}
                      scroll={false}
                      className="a-icon-btn"
                      aria-label={`Xem và sửa ${name}`}
                      title="Xem chi tiết"
                    >
                      <AdminIcon name="pencil" size={18} />
                    </Link>
                    <AccountRowActions
                      userId={item.id}
                      fullName={name}
                      email={item.email}
                      role={item.role}
                      isActive={item.is_active}
                      isSelf={isSelf}
                    />
                  </div>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function AccountsCards({ items, selfId, selectedId, selectHref }: ListProps) {
  return (
    <ul className="mt-4 flex list-none flex-col gap-2.5 p-0 lg:hidden">
      {items.map((item) => {
        const isSelf = item.id === selfId;
        const isSelected = item.id === selectedId;
        const name = item.full_name || NO_NAME;
        return (
          <li
            key={item.id}
            className="a-card-item flex items-start gap-3"
            aria-current={isSelected ? "true" : undefined}
          >
            <AccountAvatar role={item.role} />
            <div className="min-w-0 flex-1">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="font-bold leading-snug">
                    {name}
                    {isSelf && <SelfBadge />}
                  </div>
                  <div className="a-muted truncate text-[13px]" title={item.email ?? undefined}>
                    {item.email ?? "—"}
                  </div>
                </div>
                <span className="shrink-0">
                  <ActivePill active={item.is_active} />
                </span>
              </div>
              <div className="mt-2 flex items-center justify-between gap-2">
                <div className="flex min-w-0 flex-wrap gap-1.5">
                  <RolePill role={item.role} />
                  {item.must_change_password && (
                    <span className="a-pill a-pill--warn">Chưa đổi mật khẩu</span>
                  )}
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  <Link
                    href={`${selectHref(item.id)}#${DETAIL_ANCHOR}-mobile`}
                    className="a-icon-btn"
                    aria-label={`Xem và sửa ${name}`}
                  >
                    <AdminIcon name="pencil" size={18} />
                  </Link>
                  <AccountRowActions
                    userId={item.id}
                    fullName={name}
                    email={item.email}
                    role={item.role}
                    isActive={item.is_active}
                    isSelf={isSelf}
                  />
                </div>
              </div>
            </div>
          </li>
        );
      })}
    </ul>
  );
}
