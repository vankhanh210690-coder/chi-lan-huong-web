import type { Metadata } from "next";
import Link from "next/link";

import { AdminPageHeader } from "@/components/shell/admin-shell-v2";
import { getReportOverview } from "@/lib/reports/queries";

export const metadata: Metadata = {
  title: "Tổng quan",
  robots: { index: false, follow: false },
};

export default async function AdminOverviewPage() {
  let overview;
  let loadError: string | null = null;
  try {
    overview = await getReportOverview();
  } catch (err) {
    loadError = err instanceof Error ? err.message : "Không tải được dữ liệu.";
  }

  const alerts = overview ? buildAlerts(overview) : [];
  const todos = overview ? buildTodos(overview) : [];

  return (
    <>
      <AdminPageHeader
        title="Tổng quan hệ thống"
        description="Những việc cần quan tâm hôm nay"
      />

      {loadError && (
        <div className="a-panel a-panel--pad">
          <p className="text-[color:var(--a-danger,#a93140)]">{loadError}</p>
        </div>
      )}

      {!loadError && overview && (
        <>
          <div className="grid gap-4 sm:grid-cols-2">
            <section className="a-panel a-panel--pad" aria-labelledby="h-alerts">
              <div className="flex items-start gap-3">
                <AlertIcon />
                <div className="min-w-0 flex-1">
                  <h2 id="h-alerts" className="a-panel__title">
                    Cảnh báo vận hành
                  </h2>
                  <p className="a-panel__subtitle">
                    Các điểm cần admin xem ngay để giữ hệ thống chạy mượt.
                  </p>
                  {alerts.length === 0 ? (
                    <div className="mt-2 text-[14px] text-[color:var(--a-text-on-cream-muted)]">
                      Chưa có cảnh báo — hệ thống đang vận hành tốt.
                    </div>
                  ) : (
                    <ul className="mt-2 flex flex-col gap-2">
                      {alerts.map((a) => (
                        <li key={a.key} className="flex items-start gap-2 text-[14px]">
                          <span className="a-pill a-pill--warn mt-0.5">!</span>
                          <div>
                            <div className="font-semibold">{a.title}</div>
                            <div className="text-[13px] text-[color:var(--a-text-on-cream-muted)]">
                              {a.description}
                            </div>
                          </div>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>
            </section>

            <section className="a-panel a-panel--pad" aria-labelledby="h-todos">
              <div className="flex items-start gap-3">
                <TodoIcon />
                <div className="min-w-0 flex-1">
                  <h2 id="h-todos" className="a-panel__title">
                    Việc cần xử lý
                  </h2>
                  <p className="a-panel__subtitle">
                    Danh sách công việc gợi ý dựa trên trạng thái hệ thống.
                  </p>
                  {todos.length === 0 ? (
                    <div className="mt-2 text-[14px] text-[color:var(--a-text-on-cream-muted)]">
                      Chưa có việc chờ xử lý.
                    </div>
                  ) : (
                    <ul className="mt-2 flex flex-col gap-2">
                      {todos.map((t) => (
                        <li key={t.key} className="flex items-start gap-2 text-[14px]">
                          <span className="a-pill mt-0.5">→</span>
                          <div>
                            <div className="font-semibold">
                              <Link href={t.href} className="a-link">
                                {t.title}
                              </Link>
                            </div>
                            <div className="text-[13px] text-[color:var(--a-text-on-cream-muted)]">
                              {t.description}
                            </div>
                          </div>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>
            </section>
          </div>

          <section className="mt-5" aria-labelledby="h-quick">
            <h2
              id="h-quick"
              className="mb-3 font-[family-name:var(--font-serif)] text-[22px] font-semibold text-[color:var(--a-text-on-plum,#f3e9ff)]"
            >
              Truy cập nhanh
            </h2>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <QuickLink href="/admin/classes" label="Quản lý lớp" />
              <QuickLink href="/admin/lessons" label="Thư viện bài giảng" />
              <QuickLink href="/admin/accounts" label="Tài khoản" />
              <QuickLink href="/admin/audit-logs" label="Nhật ký" />
            </div>
          </section>
        </>
      )}
    </>
  );
}

function QuickLink({ href, label }: { href: string; label: string }) {
  return (
    <Link href={href} className="a-panel a-panel--pad transition hover:brightness-105">
      <div className="flex items-center gap-3">
        <span className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-[color:var(--a-plum-700,#3b1663)] text-white">
          →
        </span>
        <span className="font-semibold text-[14px] text-[color:var(--a-text-on-cream)]">
          {label}
        </span>
      </div>
    </Link>
  );
}

function AlertIcon() {
  return (
    <div
      aria-hidden="true"
      className="flex h-10 w-10 flex-none items-center justify-center rounded-full"
      style={{ background: "#efe0bf", color: "#8a4f0f" }}
    >
      <svg
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth={1.8}
        strokeLinecap="round"
        strokeLinejoin="round"
        className="h-5 w-5"
      >
        <path d="M12 3l9 16H3L12 3z" />
        <path d="M12 10v4M12 17v.5" />
      </svg>
    </div>
  );
}

function TodoIcon() {
  return (
    <div
      aria-hidden="true"
      className="flex h-10 w-10 flex-none items-center justify-center rounded-full"
      style={{ background: "#e0cfef", color: "#542080" }}
    >
      <svg
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth={1.8}
        strokeLinecap="round"
        strokeLinejoin="round"
        className="h-5 w-5"
      >
        <path d="M9 11l2 2 4-4" />
        <rect x="4" y="4" width="16" height="16" rx="2" />
      </svg>
    </div>
  );
}

interface AlertItem {
  key: string;
  title: string;
  description: string;
}

function buildAlerts(
  o: Awaited<ReturnType<typeof getReportOverview>>,
): AlertItem[] {
  const list: AlertItem[] = [];
  if (o.profiles.pendingPasswordChange > 0) {
    list.push({
      key: "pw",
      title: `${o.profiles.pendingPasswordChange} tài khoản chưa đổi mật khẩu lần đầu`,
      description: "Người dùng cần được nhắc đổi mật khẩu khi đăng nhập lần tiếp.",
    });
  }
  if (o.profiles.inactive > 0) {
    list.push({
      key: "locked",
      title: `${o.profiles.inactive} tài khoản đang bị khoá`,
      description: "Xem danh sách Tài khoản để mở khoá hoặc dọn dẹp.",
    });
  }
  if (o.lessons.total === 0) {
    list.push({
      key: "no-lessons",
      title: "Thư viện bài giảng đang trống",
      description: "Thêm bài giảng đầu tiên hoặc nhập hàng loạt URL.",
    });
  }
  return list;
}

interface TodoItem extends AlertItem {
  href: string;
}

function buildTodos(o: Awaited<ReturnType<typeof getReportOverview>>): TodoItem[] {
  const list: TodoItem[] = [];
  if (o.classes.total === 0) {
    list.push({
      key: "no-class",
      title: "Tạo lớp đầu tiên",
      description: "Vào Quản lý lớp để tạo lớp, sau đó cấp phát học viên.",
      href: "/admin/classes/new",
    });
  }
  if (o.profiles.student === 0) {
    list.push({
      key: "no-students",
      title: "Chưa có học viên",
      description: "Mở trang chi tiết lớp → Cấp phát để nhập danh sách.",
      href: "/admin/classes",
    });
  }
  if (o.audit.last7Days === 0) {
    list.push({
      key: "no-activity",
      title: "Chưa có hoạt động 7 ngày qua",
      description: "Giáo viên và học viên có thể chưa vào hệ thống gần đây.",
      href: "/admin/audit-logs",
    });
  }
  return list;
}
