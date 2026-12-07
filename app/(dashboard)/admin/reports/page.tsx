import type { Metadata } from "next";
import type { ReactNode } from "react";
import Link from "next/link";

import { AdminPageHeader } from "@/components/shell/admin-shell-v2";
import { AdminIcon } from "@/components/shell/admin-icons";
import { Alert } from "@/components/ui/alert";
import { getActivityByDay, getReportOverview } from "@/lib/reports/queries";
import { KpiCard } from "../_components/admin-ui";
import { TimeChart, type ChartPoint } from "./_components/time-chart";

export const metadata: Metadata = {
  title: "Báo cáo vận hành",
  robots: { index: false, follow: false },
};

/**
 * Báo cáo vận hành (V3 theo mockup cô Hương).
 *
 *  - Khối AI / duyệt bài (Lượt AI, Bài đã duyệt, Thời gian duyệt, biểu đồ
 *    Lượt AI, Hiệu suất giáo viên): CHƯA có nguồn dữ liệu → "—" / trạng thái
 *    trống, bộ lọc khoá. Không bịa số.
 *  - "Tổng quan dữ liệu": số liệu THẬT từ `getReportOverview` +
 *    `getActivityByDay`. Nút xuất CSV trỏ tới route export thật.
 */
export default async function AdminReportsPage() {
  let overview;
  let activity;
  let loadError: string | null = null;
  try {
    [overview, activity] = await Promise.all([getReportOverview(), getActivityByDay(14)]);
  } catch (err) {
    loadError = err instanceof Error ? err.message : "Không tải được báo cáo.";
  }

  const weekAxis: ChartPoint[] = lastNDays(7).map((d) => ({ label: d.short, value: 0 }));

  return (
    <>
      <AdminPageHeader
        breadcrumb="Báo cáo"
        title="Báo cáo vận hành"
        description="Tổng hợp sử dụng AI và hoạt động giảng dạy"
      />

      <div className="flex flex-col gap-5 lg:gap-6">
        <ReportFilterPanel />

        {/* KPI AI / duyệt bài — chưa có nguồn dữ liệu */}
        <section aria-label="Chỉ số AI và duyệt bài" className="grid gap-3 md:grid-cols-3 lg:gap-5">
          <KpiCard icon="sparkles" label="Lượt AI sử dụng" />
          <KpiCard icon="clipboard-check" label="Bài đã duyệt" />
          <KpiCard icon="clock" label="Thời gian duyệt" />
        </section>

        <section className="a-panel a-panel--pad" aria-labelledby="h-ai-chart">
          <div className="mb-4 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <h2 id="h-ai-chart" className="a-panel__title !mb-0">
              Lượt AI theo thời gian
            </h2>
            <ul className="m-0 flex list-none flex-wrap gap-x-6 gap-y-1 p-0 text-[13px] sm:text-[15px]">
              <li className="flex items-center gap-2">
                <span
                  className="h-3.5 w-3.5 rounded-[3px] bg-[color:var(--a-plum-500)]"
                  aria-hidden="true"
                />
                Bài nhập trực tiếp
              </li>
              <li className="flex items-center gap-2">
                <span
                  className="h-3.5 w-3.5 rounded-[3px] bg-[color:var(--a-lav-300)]"
                  aria-hidden="true"
                />
                Bài viết tay
              </li>
            </ul>
          </div>
          <TimeChart
            points={weekAxis}
            ariaLabel="Biểu đồ lượt AI theo thời gian — chưa có dữ liệu"
          />
        </section>

        <section className="a-panel a-panel--pad" aria-labelledby="h-teacher-perf">
          <h2 id="h-teacher-perf" className="a-panel__title mb-4">
            Hiệu suất giáo viên
          </h2>
          <div className="a-table-wrap hidden md:block">
            <table className="a-table">
              <thead>
                <tr>
                  <th scope="col">Giáo viên</th>
                  <th scope="col">Bài được giao</th>
                  <th scope="col">Bài đã duyệt</th>
                  <th scope="col">Thời gian trung bình</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td colSpan={4}>
                    <TableEmpty />
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
          <div className="md:hidden">
            <TableEmpty />
          </div>
        </section>

        {/* Số liệu thật */}
        <section aria-labelledby="h-data-overview" className="mt-2">
          <h2 id="h-data-overview" className="a-section-title">
            Tổng quan dữ liệu
          </h2>

          {loadError && (
            <div className="a-panel a-panel--pad">
              <Alert tone="danger" title="Không tải được báo cáo">
                <p>{loadError}</p>
              </Alert>
            </div>
          )}

          {!loadError && overview && activity && (
            <div className="flex flex-col gap-5 lg:gap-6">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:gap-5 2xl:grid-cols-4">
                <KpiCard
                  icon="users"
                  label="Tài khoản"
                  value={fmt(overview.profiles.total)}
                  note={`${fmt(overview.profiles.student)} học viên · ${fmt(overview.profiles.teacher)} giáo viên · ${fmt(overview.profiles.admin)} quản trị`}
                />
                <KpiCard
                  icon="layers"
                  label="Lớp học"
                  value={fmt(overview.classes.total)}
                  note={`${fmt(overview.classes.active)} đang mở · ${fmt(overview.classes.archived)} đã lưu trữ`}
                />
                <KpiCard
                  icon="book"
                  label="Bài giảng"
                  value={fmt(overview.lessons.total)}
                  note={`${fmt(overview.lessons.active)} đang hoạt động · ${fmt(overview.lessons.archived)} đã lưu trữ`}
                />
                <KpiCard
                  icon="clock"
                  label="Hoạt động quản trị"
                  value={fmt(overview.audit.last7Days)}
                  note={`7 ngày qua · ${fmt(overview.audit.last30Days)} trong 30 ngày`}
                />
              </div>

              <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] lg:gap-6">
                <div className="a-panel a-panel--pad min-w-0">
                  <h3 className="a-panel__title">Hoạt động quản trị 14 ngày qua</h3>
                  <p className="a-panel__subtitle">Số sự kiện ghi trong nhật ký mỗi ngày.</p>
                  <TimeChart
                    points={activity.map((d) => ({
                      label: `${d.date.slice(8, 10)}/${d.date.slice(5, 7)}`,
                      title: `${d.date.slice(8, 10)}/${d.date.slice(5, 7)}: ${d.count} sự kiện`,
                      value: d.count,
                    }))}
                    ariaLabel="Biểu đồ số sự kiện nhật ký 14 ngày qua"
                    emptyMessage="Chưa có sự kiện nào trong 14 ngày qua"
                    emptyTicks={[5, 4, 3, 2, 1, 0]}
                  />
                </div>

                <div className="a-panel a-panel--pad">
                  <h3 className="a-panel__title">Trạng thái tài khoản</h3>
                  <p className="a-panel__subtitle">Đếm trên toàn bộ tài khoản.</p>
                  <dl className="a-kv text-[15px]">
                    <dt>Đang hoạt động</dt>
                    <dd className="tabular-nums">{fmt(overview.profiles.active)}</dd>
                    <dt>Đã khoá</dt>
                    <dd className="tabular-nums">{fmt(overview.profiles.inactive)}</dd>
                    <dt>Chưa đổi mật khẩu</dt>
                    <dd className="tabular-nums">{fmt(overview.profiles.pendingPasswordChange)}</dd>
                  </dl>
                  {overview.lessons.byCefr.length > 0 && (
                    <>
                      <div className="a-divider a-divider--gold" />
                      <h4 className="m-0 mb-2 text-[15px] font-semibold">Bài giảng theo CEFR</h4>
                      <p className="a-help mb-2">Chỉ tính bài đang hoạt động.</p>
                      <ul className="m-0 flex list-none flex-wrap gap-2 p-0">
                        {overview.lessons.byCefr.map((item) => (
                          <li key={item.level}>
                            <span className="a-pill">
                              {item.level}: <span className="ml-1 font-semibold">{item.count}</span>
                            </span>
                          </li>
                        ))}
                      </ul>
                    </>
                  )}
                </div>
              </div>
            </div>
          )}
        </section>
      </div>
    </>
  );
}

/**
 * Bộ lọc theo mockup. Backend báo cáo chưa hỗ trợ lọc theo kỳ / lớp / giáo
 * viên → các ô lọc bị khoá. Nút xuất CSV dùng route thật; PDF chưa có.
 */
function ReportFilterPanel() {
  return (
    <section className="a-panel px-4 py-4 sm:px-5" aria-label="Bộ lọc và xuất báo cáo">
      <div className="flex flex-col gap-4 xl:flex-row xl:flex-wrap xl:items-end">
        <fieldset
          disabled
          aria-describedby="report-filter-note"
          className="m-0 flex min-w-0 flex-col gap-3 border-0 p-0 sm:flex-row sm:flex-wrap sm:items-end"
        >
          <legend className="sr-only">Bộ lọc báo cáo (chưa khả dụng)</legend>
          <div className="a-segment w-full sm:w-auto" role="group" aria-label="Chu kỳ">
            <button type="button" aria-pressed="true" className="flex-1 cursor-not-allowed">
              Tuần
            </button>
            <button type="button" aria-pressed="false" className="flex-1 cursor-not-allowed">
              Tháng
            </button>
          </div>
          <FilterField id="rp-from" label="Từ ngày" width="sm:w-[160px]">
            <input id="rp-from" type="date" className="a-field" />
          </FilterField>
          <FilterField id="rp-to" label="Đến ngày" width="sm:w-[160px]">
            <input id="rp-to" type="date" className="a-field" />
          </FilterField>
          <FilterField id="rp-class" label="Lớp" width="sm:w-[170px]">
            <select id="rp-class" className="a-field" defaultValue="">
              <option value="">Tất cả lớp</option>
            </select>
          </FilterField>
          <FilterField id="rp-teacher" label="Giáo viên" width="sm:w-[190px]">
            <select id="rp-teacher" className="a-field" defaultValue="">
              <option value="">Tất cả giáo viên</option>
            </select>
          </FilterField>
        </fieldset>

        <div className="flex flex-wrap gap-2 xl:ml-auto">
          <Link
            href="/admin/reports/export/accounts"
            prefetch={false}
            className="a-btn a-btn--primary flex-1 sm:flex-none"
          >
            <AdminIcon name="download" size={18} />
            Xuất CSV tài khoản
          </Link>
          <Link
            href="/admin/reports/export/lessons"
            prefetch={false}
            className="a-btn a-btn--primary flex-1 sm:flex-none"
          >
            <AdminIcon name="download" size={18} />
            Xuất CSV bài giảng
          </Link>
          <button
            type="button"
            className="a-btn a-btn--primary flex-1 sm:flex-none"
            disabled
            title="Chưa hỗ trợ xuất PDF"
          >
            <AdminIcon name="download" size={18} />
            Xuất PDF
          </button>
        </div>
      </div>
      <p id="report-filter-note" className="a-help mt-3 mb-0">
        Bộ lọc kỳ, lớp, giáo viên và xuất PDF sẽ dùng được khi có dữ liệu AI và duyệt bài. File CSV
        xuất toàn bộ tài khoản / bài giảng hiện có.
      </p>
    </section>
  );
}

function FilterField({
  id,
  label,
  width,
  children,
}: {
  id: string;
  label: string;
  /** Lớp Tailwind độ rộng — đặt ở wrapper vì `.a-field` luôn width: 100%. */
  width: string;
  children: ReactNode;
}) {
  return (
    <div className={`flex w-full items-center gap-3 sm:block ${width}`}>
      <label
        htmlFor={id}
        className="w-[78px] shrink-0 text-[13px] font-semibold sm:mb-1 sm:block sm:w-auto"
      >
        {label}
      </label>
      {children}
    </div>
  );
}

function TableEmpty() {
  return (
    <div className="flex flex-col items-center gap-2 py-6 text-center text-[color:var(--a-text-on-cream-muted)]">
      <AdminIcon name="clipboard-check" size={30} strokeWidth={1.5} />
      <span className="text-[15px]">Chưa có dữ liệu để hiển thị</span>
    </div>
  );
}

function fmt(n: number): string {
  return n.toLocaleString("vi-VN");
}

/** N ngày gần nhất (giờ Việt Nam), cũ → mới, nhãn "dd/MM". */
function lastNDays(n: number): Array<{ short: string }> {
  const fmtDay = new Intl.DateTimeFormat("en-GB", {
    day: "2-digit",
    month: "2-digit",
    timeZone: "Asia/Ho_Chi_Minh",
  });
  const now = Date.now();
  const out: Array<{ short: string }> = [];
  for (let i = n - 1; i >= 0; i -= 1) {
    out.push({ short: fmtDay.format(new Date(now - i * 24 * 60 * 60 * 1000)) });
  }
  return out;
}
