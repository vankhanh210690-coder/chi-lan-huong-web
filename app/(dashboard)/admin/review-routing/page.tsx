import type { Metadata } from "next";
import Link from "next/link";

import { AdminDraftNotice, AdminPageHeader } from "@/components/shell/admin-shell-v2";
import { AdminIcon, type AdminIconName } from "@/components/shell/admin-icons";
import { EmptyState, SearchField } from "../_components/admin-ui";

/**
 * Điều phối duyệt — THIẾT KẾ ĐỀ XUẤT (mockup cô Hương 06/12/2026).
 *
 * Module Nộp bài / Chấm bài chưa có, nên không có bài viết hay phân công
 * duyệt nào để hiển thị. Trang chỉ dựng bố cục: bộ lọc, tab trạng thái
 * (đều 0), bảng trống và panel "Chuyển người duyệt" — mọi điều khiển bị
 * vô hiệu hoá, không có server action.
 */

export const metadata: Metadata = {
  title: "Điều phối duyệt",
  robots: { index: false, follow: false },
};

type TabKey = "pending" | "in-review" | "done";

const TABS: { key: TabKey; label: string; empty: string }[] = [
  { key: "pending", label: "Chờ duyệt", empty: "Chưa có bài chờ duyệt" },
  { key: "in-review", label: "Đang duyệt", empty: "Chưa có bài đang duyệt" },
  { key: "done", label: "Đã hoàn tất", empty: "Chưa có bài đã hoàn tất" },
];

interface PageProps {
  searchParams: Promise<{ tab?: string }>;
}

export default async function AdminReviewRoutingPage({ searchParams }: PageProps) {
  const sp = await searchParams;
  const active = TABS.find((t) => t.key === sp.tab) ?? TABS[0];

  return (
    <>
      <AdminPageHeader
        breadcrumb="Điều phối duyệt"
        title="Điều phối duyệt"
        description="Phân công người duyệt phù hợp cho từng bài viết"
        notice={<AdminDraftNotice />}
      />

      <div className="flex flex-col gap-4 lg:gap-6">
        <section className="a-panel a-panel--pad" aria-label="Bộ lọc (chưa hoạt động)">
          <div className="grid grid-cols-1 gap-3 lg:grid-cols-[minmax(0,1fr)_minmax(0,0.95fr)_minmax(0,0.95fr)] lg:items-end lg:gap-5">
            <SearchField placeholder="Tìm bài hoặc học viên" disabled />
            <div>
              <label htmlFor="rr-filter-teacher" className="a-label">
                Giáo viên
              </label>
              <select
                id="rr-filter-teacher"
                className="a-field"
                disabled
                aria-disabled="true"
                defaultValue=""
              >
                <option value="">Tất cả giáo viên</option>
              </select>
            </div>
            <div>
              <label htmlFor="rr-filter-status" className="a-label">
                Trạng thái
              </label>
              <select
                id="rr-filter-status"
                className="a-field"
                disabled
                aria-disabled="true"
                defaultValue=""
              >
                <option value="">Tất cả trạng thái</option>
              </select>
            </div>
          </div>
        </section>

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(300px,0.9fr)] lg:items-start lg:gap-6">
          <div className="flex min-w-0 flex-col gap-4">
            <nav
              className="flex gap-1 overflow-x-auto border-b-2 lg:gap-2 border-[color:var(--a-gold)] pb-2"
              aria-label="Trạng thái duyệt"
            >
              {TABS.map((t) => {
                const selected = t.key === active.key;
                return (
                  <Link
                    key={t.key}
                    href={
                      t.key === "pending"
                        ? "/admin/review-routing"
                        : `/admin/review-routing?tab=${t.key}`
                    }
                    aria-current={selected ? "page" : undefined}
                    className={
                      "inline-flex min-h-[40px] shrink-0 items-center rounded-[10px] px-2.5 text-[13px] whitespace-nowrap no-underline lg:min-h-[44px] lg:px-6 lg:text-[17px] " +
                      (selected
                        ? "bg-[color:var(--a-lav-200)] font-bold text-[color:var(--a-plum-700)]"
                        : "font-medium text-[color:var(--a-text-on-plum)] hover:bg-white/10")
                    }
                  >
                    {t.label} (0)
                  </Link>
                );
              })}
            </nav>

            <section className="a-panel a-panel--pad" aria-label={`Danh sách: ${active.label}`}>
              {/* Desktop: bảng */}
              <div className="a-table-wrap hidden lg:block">
                <table className="a-table">
                  <thead>
                    <tr>
                      <th scope="col">Bài viết</th>
                      <th scope="col">Học viên</th>
                      <th scope="col">
                        Người duyệt
                        <br />
                        hiện tại
                      </th>
                      <th scope="col">Trạng thái</th>
                      <th scope="col">Thao tác</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr>
                      <td colSpan={5}>
                        <EmptyState
                          illustration="inbox"
                          title={active.empty}
                          description="Chưa kết nối module Nộp bài và Chấm bài."
                        />
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>

              {/* Mobile: danh sách thẻ */}
              <div className="lg:hidden">
                <EmptyState
                  compact
                  illustration="inbox"
                  title={active.empty}
                  description="Chưa kết nối module Nộp bài và Chấm bài."
                />
              </div>
            </section>
          </div>

          {/* Desktop: panel luôn hiện */}
          <section
            className="a-panel a-panel--pad hidden lg:block"
            aria-labelledby="rr-reassign-title-d"
          >
            <h2 id="rr-reassign-title-d" className="a-panel__title mb-4 whitespace-nowrap">
              Chuyển người duyệt
            </h2>
            <ReassignForm idPrefix="rr-d" />
          </section>

          {/* Mobile: accordion */}
          <details className="a-panel group lg:hidden">
            <summary className="flex cursor-pointer list-none items-center gap-3 px-4 py-4 [&::-webkit-details-marker]:hidden">
              <span className="transition-transform group-open:rotate-180" aria-hidden="true">
                <AdminIcon name="chevron-down" size={22} />
              </span>
              <span className="font-[family-name:var(--font-serif)] text-[18px] font-bold">
                Chuyển người duyệt
              </span>
            </summary>
            <div className="px-4 pb-5">
              <ReassignForm idPrefix="rr-m" />
            </div>
          </details>
        </div>
      </div>
    </>
  );
}

function ReassignForm({ idPrefix }: { idPrefix: string }) {
  return (
    <div className="flex flex-col gap-4">
      <div>
        <div className="a-label" id={`${idPrefix}-selected-label`}>
          Bài được chọn
        </div>
        <ReadonlyBox
          icon="file-text"
          tone="lav"
          labelledBy={`${idPrefix}-selected-label`}
          text="Chưa chọn bài"
        />
      </div>

      <div>
        <div className="a-label" id={`${idPrefix}-current-label`}>
          Người duyệt hiện tại
        </div>
        <ReadonlyBox icon="user" tone="muted" labelledBy={`${idPrefix}-current-label`} text="—" />
      </div>

      <div>
        <label htmlFor={`${idPrefix}-new`} className="a-label">
          Người duyệt mới
        </label>
        <div className="relative">
          <span
            className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-[color:var(--a-text-on-cream-muted)]"
            aria-hidden="true"
          >
            <AdminIcon name="user" size={18} />
          </span>
          <select
            id={`${idPrefix}-new`}
            className="a-field"
            style={{ paddingLeft: 42 }}
            disabled
            aria-disabled="true"
            defaultValue=""
          >
            <option value="">Chọn giáo viên</option>
          </select>
        </div>
      </div>

      <div>
        <label htmlFor={`${idPrefix}-reason`} className="a-label">
          Lý do chuyển <span className="a-req">*</span>
        </label>
        <textarea
          id={`${idPrefix}-reason`}
          className="a-field"
          placeholder="Nhập lý do chuyển người duyệt..."
          disabled
          aria-disabled="true"
        />
      </div>

      <p className="flex items-center gap-2 text-[14px] text-[color:var(--a-text-on-cream-muted)]">
        <AdminIcon name="info" size={18} />
        <span>Thay đổi được ghi vào nhật ký.</span>
      </p>

      <button
        type="button"
        className="a-btn a-btn--primary a-btn--lg a-btn--block"
        disabled
        aria-disabled="true"
        title="Chức năng chưa triển khai"
      >
        Xác nhận chuyển
      </button>
    </div>
  );
}

function ReadonlyBox({
  icon,
  tone,
  text,
  labelledBy,
}: {
  icon: AdminIconName;
  tone: "lav" | "muted";
  text: string;
  labelledBy: string;
}) {
  return (
    <div
      role="group"
      aria-labelledby={labelledBy}
      className={
        "flex min-h-[44px] items-center gap-3 rounded-[10px] border px-3.5 py-2.5 text-[15px] " +
        (tone === "lav"
          ? "border-[color:var(--a-lav-300)] bg-[color:var(--a-lav-100)]"
          : "border-[color:var(--a-border-lav)] bg-[color:var(--a-muted-bg)]")
      }
    >
      <span className="text-[color:var(--a-plum-600)]" aria-hidden="true">
        <AdminIcon name={icon} size={20} />
      </span>
      <span className="text-[color:var(--a-text-on-cream-muted)]">{text}</span>
    </div>
  );
}
