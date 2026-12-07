import type { Metadata } from "next";
import type { ReactNode } from "react";

import { AdminDraftNotice, AdminPageHeader } from "@/components/shell/admin-shell-v2";
import { AdminIcon } from "@/components/shell/admin-icons";
import { EmptyState, InfoBar, StatusPill } from "../_components/admin-ui";

/**
 * Rubric chấm bài — THIẾT KẾ ĐỀ XUẤT (mockup cô Hương 06/12/2026).
 *
 * Chưa có bảng rubric / module Chấm bài. Trang dựng bố cục đề xuất:
 *  - Bộ lọc Chương trình / Bài làm (radio, vô hiệu hoá).
 *  - Danh sách phiên bản + lịch sử phiên bản: trạng thái trống.
 *  - Bảng tiêu chí: 4 tiêu chí CÔNG KHAI của IELTS Writing, trọng số
 *    "25% (minh họa)" — chỉ để minh họa bố cục, không phải rubric đã duyệt.
 *  - Nút thao tác vô hiệu hoá, không có server action.
 */

export const metadata: Metadata = {
  title: "Rubric chấm bài",
  robots: { index: false, follow: false },
};

/** Tiêu chí công khai của IELTS Writing — mô tả theo mockup, trọng số minh họa. */
const SAMPLE_CRITERIA = [
  {
    name: "Task Achievement",
    description:
      "Đáp ứng yêu cầu đề bài, nêu bật các đặc điểm chính của biểu đồ/bảng/sơ đồ; thông tin chính xác, phù hợp.",
  },
  {
    name: "Coherence & Cohesion",
    description:
      "Tổ chức bài viết mạch lạc, có cấu trúc rõ ràng; sử dụng liên kết câu và đoạn hợp lý.",
  },
  {
    name: "Lexical Resource",
    description:
      "Sử dụng vốn từ đa dạng và phù hợp với ngữ cảnh; có thể dùng một số cụm từ học thuật liên quan.",
  },
  {
    name: "Grammatical Range & Accuracy",
    description: "Sử dụng đa dạng cấu trúc ngữ pháp và câu; hạn chế lỗi và đảm bảo tính chính xác.",
  },
] as const;

const SAMPLE_WEIGHT = "25%";

export default function AdminRubricsPage() {
  return (
    <>
      <AdminPageHeader
        breadcrumb="Rubric"
        title="Rubric chấm bài"
        description="Quản lý tiêu chí và phiên bản chấm bài"
        notice={<AdminDraftNotice inline={false} />}
      />

      <div className="flex flex-col gap-4 lg:gap-6">
        <FilterBar />

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(260px,0.62fr)_minmax(0,1fr)] lg:items-start lg:gap-5">
          <VersionList />
          <RubricDetail />
        </div>
      </div>
    </>
  );
}

/* ---------------------------------------------------------------- Bộ lọc */

function FilterBar() {
  return (
    <section
      className="a-panel px-4 py-3 lg:px-6 lg:py-4"
      aria-label="Chọn chương trình và bài làm (chưa hoạt động)"
    >
      <div className="flex flex-col gap-2 lg:flex-row lg:items-center lg:gap-0">
        <RadioGroup
          legend="Chương trình"
          name="rubric-program"
          options={["IELTS", "VSTEP"]}
          checked="IELTS"
        />
        <span
          className="mx-8 hidden h-8 w-px bg-[color:var(--a-border-cream)] lg:block"
          aria-hidden="true"
        />
        <RadioGroup
          legend="Bài làm"
          name="rubric-task"
          options={["Task 1", "Task 2"]}
          checked="Task 1"
        />
      </div>
    </section>
  );
}

function RadioGroup({
  legend,
  name,
  options,
  checked,
}: {
  legend: string;
  name: string;
  options: string[];
  checked: string;
}) {
  return (
    <fieldset disabled className="m-0 flex min-w-0 items-center border-0 p-0">
      <legend className="float-left w-[96px] shrink-0 text-[14px] font-semibold lg:w-auto lg:pr-10 lg:text-[16px]">
        {legend}
      </legend>
      <div className="flex flex-1 gap-6 lg:gap-12">
        {options.map((opt) => (
          <label
            key={opt}
            className="inline-flex min-w-[88px] cursor-not-allowed items-center gap-2.5 text-[14px] lg:text-[16px]"
          >
            <input
              type="radio"
              name={name}
              value={opt}
              defaultChecked={opt === checked}
              disabled
              className="a-check"
            />
            {opt}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

/* ---------------------------------------------------------------- Danh sách phiên bản */

function VersionList() {
  return (
    <section className="a-panel a-panel--pad" aria-labelledby="h-rubric-versions">
      <h2
        id="h-rubric-versions"
        className="a-panel__title border-b border-[color:var(--a-border-cream)] pb-3 text-[color:var(--a-plum-700)]"
      >
        Danh sách phiên bản rubric
      </h2>
      <div className="mt-3">
        <EmptyState
          compact
          illustration="clipboard"
          title="Chưa có phiên bản rubric"
          description="Phiên bản sẽ xuất hiện khi module Chấm bài được triển khai."
        />
      </div>
    </section>
  );
}

/* ---------------------------------------------------------------- Chi tiết */

function RubricDetail() {
  return (
    <section className="a-panel a-panel--pad" aria-labelledby="h-rubric-detail">
      <div className="flex flex-wrap items-center gap-3">
        <h2 id="h-rubric-detail" className="a-panel__title a-panel__title--lg m-0">
          IELTS Writing Task 1
        </h2>
        <span className="a-pill">Bản đề xuất</span>
      </div>

      <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-[13px] lg:text-[14px]">
        <StatusPill tone="muted">Chưa áp dụng</StatusPill>
        <span
          className="hidden h-4 w-px bg-[color:var(--a-border-cream)] sm:block"
          aria-hidden="true"
        />
        <span>Cập nhật: —</span>
        <span
          className="hidden h-4 w-px bg-[color:var(--a-border-cream)] sm:block"
          aria-hidden="true"
        />
        <span>Áp dụng cho: IELTS – Writing – Task 1</span>
      </div>

      {/* Bảng tiêu chí */}
      <SubHeading id="h-rubric-criteria">Bảng tiêu chí chấm bài</SubHeading>
      <p className="a-help mb-2">
        Mẫu minh họa: 4 tiêu chí công khai của IELTS Writing; trọng số chỉ để minh họa bố cục.
      </p>

      <div className="a-table-wrap hidden lg:block">
        <table className="a-table" aria-labelledby="h-rubric-criteria">
          <thead>
            <tr>
              <th scope="col">Tiêu chí</th>
              <th scope="col">Mô tả</th>
              <th scope="col" className="text-center">
                Trọng số
              </th>
            </tr>
          </thead>
          <tbody>
            {SAMPLE_CRITERIA.map((c) => (
              <tr key={c.name}>
                <th
                  scope="row"
                  className="w-[170px] border-b border-[color:var(--a-border-lav)] py-3 pl-[18px] text-left align-middle font-semibold [tr:last-child>&]:border-b-0"
                >
                  {c.name}
                </th>
                <td className="text-[14px]">{c.description}</td>
                <td className="text-center text-[14px] whitespace-nowrap">
                  <div className="font-semibold">{SAMPLE_WEIGHT}</div>
                  <div className="a-cell-sub">(minh họa)</div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <ul className="flex flex-col gap-2 lg:hidden" aria-labelledby="h-rubric-criteria">
        {SAMPLE_CRITERIA.map((c) => (
          <li key={c.name}>
            <details className="a-card-item group">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-3 text-[14px] font-semibold [&::-webkit-details-marker]:hidden">
                <span>
                  {c.name} ({SAMPLE_WEIGHT} minh họa)
                </span>
                <span className="transition-transform group-open:rotate-180" aria-hidden="true">
                  <AdminIcon name="chevron-down" size={18} />
                </span>
              </summary>
              <p className="mt-2 text-[13px] text-[color:var(--a-text-on-cream-muted)]">
                {c.description}
              </p>
            </details>
          </li>
        ))}
      </ul>

      {/* Lịch sử + Thao tác */}
      <div className="mt-2 grid gap-4 lg:grid-cols-[minmax(0,1.4fr)_auto_minmax(0,1fr)] lg:gap-5">
        <div className="min-w-0">
          <SubHeading id="h-rubric-history">Lịch sử phiên bản</SubHeading>
          <p className="a-card-item text-[14px] text-[color:var(--a-text-on-cream-muted)] lg:hidden">
            Chưa có phiên bản nào được lưu.
          </p>
          <div className="a-table-wrap hidden lg:block">
            <table className="a-table" aria-labelledby="h-rubric-history">
              <thead>
                <tr>
                  <th scope="col">Phiên bản</th>
                  <th scope="col">Trạng thái</th>
                  <th scope="col">Thời gian</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td
                    colSpan={3}
                    className="text-center text-[14px] text-[color:var(--a-text-on-cream-muted)]"
                  >
                    Chưa có phiên bản nào được lưu.
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>

        <span
          className="hidden w-px bg-[color:var(--a-border-cream)] lg:block"
          aria-hidden="true"
        />

        <div>
          <SubHeading id="h-rubric-actions" className="hidden lg:block">
            Thao tác
          </SubHeading>
          <div className="flex flex-col gap-3" role="group" aria-labelledby="h-rubric-actions">
            <button
              type="button"
              className="a-btn a-btn--primary a-btn--block"
              disabled
              aria-disabled="true"
              title="Chức năng chưa triển khai"
            >
              <AdminIcon name="plus" size={20} />
              Tạo phiên bản mới
            </button>
            <button
              type="button"
              className="a-btn a-btn--secondary a-btn--block"
              disabled
              aria-disabled="true"
              title="Chức năng chưa triển khai"
            >
              <AdminIcon name="eye" size={20} />
              Xem chi tiết
            </button>
          </div>
        </div>
      </div>

      <div className="mt-5">
        <InfoBar tone="lav">
          <strong className="font-semibold">
            Bài đã chấm giữ nguyên phiên bản rubric đã sử dụng.
          </strong>{" "}
          Không ghi đè hoặc thay đổi điểm của các bài đã chấm trong lịch sử.
        </InfoBar>
      </div>
    </section>
  );
}

function SubHeading({
  id,
  children,
  className = "",
}: {
  id: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <h3
      id={id}
      className={`mt-5 mb-2 text-[16px] font-semibold text-[color:var(--a-plum-600)] lg:text-[18px] ${className}`}
    >
      {children}
    </h3>
  );
}
