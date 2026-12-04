import type { Metadata } from "next";
import Link from "next/link";

import { AdminPageHeader } from "@/components/shell/admin-shell-v2";
import { Alert } from "@/components/ui/alert";
import { getActivityByDay, getReportOverview } from "@/lib/reports/queries";

export const metadata: Metadata = {
  title: "Báo cáo vận hành",
  robots: { index: false, follow: false },
};

export default async function AdminReportsPage() {
  let overview;
  let activity;
  let loadError: string | null = null;
  try {
    [overview, activity] = await Promise.all([getReportOverview(), getActivityByDay(14)]);
  } catch (err) {
    loadError = err instanceof Error ? err.message : "Không tải được báo cáo.";
  }

  return (
    <>
      <AdminPageHeader
        breadcrumb={<span>Báo cáo</span>}
        title="Báo cáo vận hành"
        description="Tổng hợp tình hình tài khoản, lớp, bài giảng và hoạt động quản trị gần đây."
        actions={
          <>
            <Link href="/admin/reports/export/accounts" prefetch={false} className="a-btn a-btn--secondary">
              <DownloadIcon />
              Xuất tài khoản
            </Link>
            <Link href="/admin/reports/export/lessons" prefetch={false} className="a-btn a-btn--primary">
              <DownloadIcon />
              Xuất bài giảng
            </Link>
          </>
        }
      />

      {loadError && (
        <div className="a-panel a-panel--pad">
          <Alert tone="danger" title="Không tải được báo cáo">
            <p>{loadError}</p>
          </Alert>
        </div>
      )}

      {!loadError && overview && activity && (
        <div className="flex flex-col gap-5">
          <section aria-labelledby="h-accounts">
            <h2
              id="h-accounts"
              className="mb-3 font-[family-name:var(--font-serif)] text-[20px] font-semibold text-[color:var(--a-text-on-plum,#f3e9ff)]"
            >
              Tài khoản
            </h2>
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              <StatCard label="Tổng" value={overview.profiles.total} />
              <StatCard label="Học viên" value={overview.profiles.student} />
              <StatCard label="Giáo viên" value={overview.profiles.teacher} />
              <StatCard label="Quản trị" value={overview.profiles.admin} />
              <StatCard label="Đang hoạt động" value={overview.profiles.active} tone="ok" />
              <StatCard label="Đã khoá" value={overview.profiles.inactive} tone="danger" />
              <StatCard
                label="Chưa đổi mật khẩu"
                value={overview.profiles.pendingPasswordChange}
                tone="warn"
              />
            </div>
          </section>

          <section aria-labelledby="h-classes">
            <h2
              id="h-classes"
              className="mb-3 font-[family-name:var(--font-serif)] text-[20px] font-semibold text-[color:var(--a-text-on-plum,#f3e9ff)]"
            >
              Lớp học
            </h2>
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              <StatCard label="Tổng số lớp" value={overview.classes.total} />
              <StatCard label="Đang mở" value={overview.classes.active} tone="ok" />
              <StatCard label="Đã lưu trữ" value={overview.classes.archived} />
            </div>
          </section>

          <section aria-labelledby="h-lessons">
            <h2
              id="h-lessons"
              className="mb-3 font-[family-name:var(--font-serif)] text-[20px] font-semibold text-[color:var(--a-text-on-plum,#f3e9ff)]"
            >
              Bài giảng
            </h2>
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              <StatCard label="Tổng số bài" value={overview.lessons.total} />
              <StatCard label="Đang hoạt động" value={overview.lessons.active} tone="ok" />
              <StatCard label="Đã lưu trữ" value={overview.lessons.archived} />
            </div>
            {overview.lessons.byCefr.length > 0 && (
              <div className="a-panel a-panel--pad mt-3">
                <h3 className="a-panel__title">Phân bố theo CEFR</h3>
                <p className="a-panel__subtitle">Chỉ tính bài đang hoạt động.</p>
                <ul className="flex flex-wrap gap-2">
                  {overview.lessons.byCefr.map((item) => (
                    <li key={item.level}>
                      <span className="a-pill">
                        {item.level}: <span className="font-bold ml-1">{item.count}</span>
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </section>

          <section aria-labelledby="h-activity">
            <h2
              id="h-activity"
              className="mb-3 font-[family-name:var(--font-serif)] text-[20px] font-semibold text-[color:var(--a-text-on-plum,#f3e9ff)]"
            >
              Hoạt động quản trị
            </h2>
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              <StatCard label="7 ngày gần nhất" value={overview.audit.last7Days} />
              <StatCard label="30 ngày gần nhất" value={overview.audit.last30Days} />
            </div>
            <div className="a-panel a-panel--pad mt-3">
              <h3 className="a-panel__title">Hoạt động 14 ngày qua</h3>
              <p className="a-panel__subtitle">Số sự kiện audit mỗi ngày.</p>
              <ActivitySparkline data={activity} />
            </div>
          </section>
        </div>
      )}
    </>
  );
}

function StatCard({
  label,
  value,
  tone,
}: {
  label: string;
  value: number;
  tone?: "ok" | "warn" | "danger";
}) {
  const valueColor =
    tone === "ok"
      ? "var(--a-ok)"
      : tone === "warn"
        ? "var(--a-warn)"
        : tone === "danger"
          ? "var(--a-danger)"
          : "var(--a-text-on-cream)";
  return (
    <div className="a-panel">
      <div className="a-stat">
        <div className="a-stat__label">{label}</div>
        <div className="a-stat__value" style={{ color: valueColor }}>
          {value.toLocaleString("vi-VN")}
        </div>
      </div>
    </div>
  );
}

function ActivitySparkline({ data }: { data: Array<{ date: string; count: number }> }) {
  const max = Math.max(1, ...data.map((d) => d.count));
  return (
    <div className="flex items-end gap-1 h-32" role="img" aria-label="Biểu đồ hoạt động 14 ngày">
      {data.map((d) => {
        const pct = (d.count / max) * 100;
        const h = Math.max(4, pct);
        return (
          <div
            key={d.date}
            className="flex-1 flex flex-col items-center gap-1"
            title={`${d.date}: ${d.count} sự kiện`}
          >
            <div className="text-[11px] tabular-nums text-[color:var(--a-text-on-cream-muted)]">
              {d.count}
            </div>
            <div
              className="w-full rounded-t"
              style={{
                height: `${h}%`,
                background: "linear-gradient(180deg, #8a4ec8, #4e1d82)",
              }}
            />
            <div className="text-[10px] tabular-nums text-[color:var(--a-text-on-cream-muted)]">
              {d.date.slice(5)}
            </div>
          </div>
        );
      })}
    </div>
  );
}

function DownloadIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      className="h-4 w-4"
      aria-hidden="true"
    >
      <path d="M12 3v12" />
      <path d="M7 10l5 5 5-5" />
      <path d="M4 21h16" />
    </svg>
  );
}
