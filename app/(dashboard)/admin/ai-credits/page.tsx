import type { Metadata } from "next";
import Link from "next/link";

import { AdminDraftNotice, AdminPageHeader } from "@/components/shell/admin-shell-v2";
import { AdminIcon } from "@/components/shell/admin-icons";
import { listClasses } from "@/lib/classes/queries";
import { MAX_PAGE_SIZE, type ClassListItem } from "@/lib/classes/types";
import { EmptyState, KpiCard, SearchField } from "../_components/admin-ui";

/**
 * Lượt AI — THIẾT KẾ ĐỀ XUẤT (mockup cô Hương 06/12/2026).
 *
 * Chưa có sổ cái lượt AI / cổng AI chấm bài, nên trang chỉ dựng bố cục:
 *  - KPI hiển thị "—" + "Chưa kết nối dữ liệu".
 *  - Bảng "Phân bổ theo lớp" liệt kê lớp THẬT (đang hoạt động) với số dư "—".
 *  - Mọi ô lọc, nút "Phân bổ lượt" và form phân bổ đều bị vô hiệu hoá;
 *    không có server action nào.
 */

export const metadata: Metadata = {
  title: "Lượt AI",
  robots: { index: false, follow: false },
};

const CREDIT_TYPES = ["Bài nhập trực tiếp", "Bài viết tay"] as const;

type TabKey = "balance" | "history";

interface PageProps {
  searchParams: Promise<{ tab?: string }>;
}

export default async function AdminAiCreditsPage({ searchParams }: PageProps) {
  const sp = await searchParams;
  const tab: TabKey = sp.tab === "history" ? "history" : "balance";

  let classes: ClassListItem[] = [];
  let totalClasses = 0;
  let loadError: string | null = null;
  if (tab === "balance") {
    try {
      const page = await listClasses({
        status: "active",
        search: "",
        page: 1,
        pageSize: MAX_PAGE_SIZE,
      });
      classes = page.items;
      totalClasses = page.total;
    } catch (err) {
      loadError = err instanceof Error ? err.message : "Không tải được danh sách lớp.";
    }
  }

  return (
    <>
      <AdminPageHeader
        breadcrumb="Lượt AI"
        title="Quản lý lượt AI"
        description="Phân bổ và theo dõi lượt phân tích bài viết"
        notice={<AdminDraftNotice />}
      />

      <div className="flex flex-col gap-4 lg:gap-6">
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:gap-6">
          <KpiCard icon="keyboard" label="Bài nhập trực tiếp" note="Chưa kết nối dữ liệu" />
          <KpiCard icon="pen" label="Bài viết tay" note="Chưa kết nối dữ liệu" />
        </div>

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(300px,1fr)] lg:items-start lg:gap-6">
          <section className="a-panel a-panel--pad" aria-labelledby="h-by-class">
            <h2 id="h-by-class" className="a-panel__title a-panel__title--lg">
              Phân bổ theo lớp
            </h2>

            <nav className="a-tabs a-tabs--soft a-tabs--rule mt-3 mb-4" aria-label="Chế độ xem">
              <Link
                href="/admin/ai-credits"
                className="a-tab"
                aria-current={tab === "balance" ? "page" : undefined}
              >
                Số dư theo lớp
              </Link>
              <Link
                href="/admin/ai-credits?tab=history"
                className="a-tab"
                aria-current={tab === "history" ? "page" : undefined}
              >
                Lịch sử giao dịch
              </Link>
            </nav>

            <div
              className="mb-4 grid gap-3 lg:grid-cols-3"
              role="group"
              aria-label="Bộ lọc (chưa hoạt động)"
            >
              <SearchField placeholder="Tìm lớp..." label="Tìm lớp" disabled />
              <label className="block">
                <span className="sr-only">Loại lượt</span>
                <select className="a-field" disabled aria-disabled="true" defaultValue="">
                  <option value="">Tất cả loại lượt</option>
                </select>
              </label>
              <label className="relative block">
                <span className="sr-only">Thời gian</span>
                <span
                  className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-[color:var(--a-text-on-cream-muted)]"
                  aria-hidden="true"
                >
                  <AdminIcon name="calendar" size={18} />
                </span>
                <select
                  className="a-field"
                  style={{ paddingLeft: 42 }}
                  disabled
                  aria-disabled="true"
                  defaultValue=""
                >
                  <option value="">Tất cả thời gian</option>
                </select>
              </label>
            </div>

            {tab === "balance" ? (
              <BalanceView classes={classes} total={totalClasses} loadError={loadError} />
            ) : (
              <HistoryView />
            )}
          </section>

          <AllocateForm />
        </div>
      </div>
    </>
  );
}

/* ---------------------------------------------------------------- Số dư */

function BalanceView({
  classes,
  total,
  loadError,
}: {
  classes: ClassListItem[];
  total: number;
  loadError: string | null;
}) {
  const emptyMessage = loadError
    ? `Không tải được danh sách lớp: ${loadError}`
    : "Chưa có lớp đang hoạt động.";

  return (
    <>
      {/* Desktop: bảng */}
      <div className="a-table-wrap hidden lg:block">
        <table className="a-table">
          <thead>
            <tr>
              <th scope="col">Lớp</th>
              <th scope="col">Loại lượt</th>
              <th scope="col">Số dư</th>
              <th scope="col" className="text-center">
                Thao tác
              </th>
            </tr>
          </thead>
          <tbody>
            {classes.length === 0 ? (
              <tr>
                <td colSpan={4}>
                  <EmptyState compact illustration="clipboard" title={emptyMessage} />
                </td>
              </tr>
            ) : (
              classes.map((c) => (
                <tr key={c.id}>
                  <td>
                    <div className="a-cell-strong">{c.name}</div>
                    <div className="a-cell-sub">{c.code}</div>
                  </td>
                  <td className="whitespace-nowrap">
                    {CREDIT_TYPES.map((t) => (
                      <div key={t}>{t}</div>
                    ))}
                  </td>
                  <td title="Chưa kết nối dữ liệu">
                    {CREDIT_TYPES.map((t) => (
                      <div key={t}>
                        <span aria-hidden="true">—</span>
                        <span className="sr-only">Chưa kết nối dữ liệu</span>
                      </div>
                    ))}
                  </td>
                  <td className="text-center">
                    <AllocateButton />
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* Mobile: thẻ */}
      <ul className="flex flex-col gap-2 lg:hidden">
        {classes.length === 0 ? (
          <li className="a-card-item">
            <EmptyState compact title={emptyMessage} />
          </li>
        ) : (
          classes.map((c) => (
            <li key={c.id} className="a-card-item flex items-center justify-between gap-3">
              <div className="min-w-0 text-[14px]">
                <div className="font-semibold break-words">{c.name}</div>
                <div className="a-muted text-[13px]">{CREDIT_TYPES.join(" · ")}</div>
                <div className="a-muted text-[13px]">Số dư: —</div>
              </div>
              <AllocateButton />
            </li>
          ))
        )}
      </ul>

      {total > classes.length && (
        <p className="a-help mt-3">
          Đang hiển thị {classes.length}/{total} lớp đang hoạt động.
        </p>
      )}
    </>
  );
}

function AllocateButton() {
  return (
    <button
      type="button"
      className="a-btn a-btn--primary a-btn--sm"
      disabled
      aria-disabled="true"
      title="Chức năng chưa triển khai"
    >
      Phân bổ lượt
    </button>
  );
}

/* ---------------------------------------------------------------- Lịch sử */

function HistoryView() {
  return (
    <div className="a-table-wrap">
      <table className="a-table">
        <thead>
          <tr>
            <th scope="col">Thời gian</th>
            <th scope="col">Lớp</th>
            <th scope="col">Loại lượt</th>
            <th scope="col">Thay đổi</th>
            <th scope="col">Lý do</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td colSpan={5}>
              <EmptyState
                compact
                illustration="inbox"
                title="Chưa có giao dịch"
                description="Chưa kết nối sổ cái lượt AI."
              />
            </td>
          </tr>
        </tbody>
      </table>
    </div>
  );
}

/* ---------------------------------------------------------------- Form */

function AllocateForm() {
  return (
    <section className="a-panel a-panel--pad" aria-labelledby="h-allocate">
      <h2 id="h-allocate" className="a-panel__title a-panel__title--lg mb-4">
        Phân bổ lượt
      </h2>

      <div className="flex flex-col gap-4">
        <div>
          <label htmlFor="alloc-class" className="a-label">
            Lớp <span className="a-req">*</span>
          </label>
          <select
            id="alloc-class"
            className="a-field"
            disabled
            aria-disabled="true"
            defaultValue=""
          >
            <option value="">Chọn lớp</option>
          </select>
        </div>
        <div>
          <label htmlFor="alloc-type" className="a-label">
            Loại lượt <span className="a-req">*</span>
          </label>
          <select id="alloc-type" className="a-field" disabled aria-disabled="true" defaultValue="">
            <option value="">Chọn loại lượt</option>
          </select>
        </div>
        <div>
          <label htmlFor="alloc-amount" className="a-label">
            Số lượt <span className="a-req">*</span>
          </label>
          <input
            id="alloc-amount"
            type="number"
            inputMode="numeric"
            className="a-field"
            placeholder="Nhập số lượt"
            disabled
            aria-disabled="true"
          />
        </div>
        <div>
          <label htmlFor="alloc-reason" className="a-label">
            Lý do <span className="a-req">*</span>
          </label>
          <textarea
            id="alloc-reason"
            className="a-field"
            placeholder="Nhập lý do phân bổ..."
            disabled
            aria-disabled="true"
          />
        </div>

        <button
          type="button"
          className="a-btn a-btn--primary a-btn--lg a-btn--block"
          disabled
          aria-disabled="true"
          aria-describedby="alloc-note"
        >
          Xác nhận phân bổ
        </button>
        <p id="alloc-note" className="a-help -mt-1 text-center">
          Chức năng chưa triển khai — cần kết nối cổng AI chấm bài.
        </p>
      </div>
    </section>
  );
}
