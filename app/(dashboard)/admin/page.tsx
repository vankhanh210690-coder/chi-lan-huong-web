import type { Metadata } from "next";
import Link from "next/link";

import { AdminPageHeader } from "@/components/shell/admin-shell-v2";
import { AdminIcon } from "@/components/shell/admin-icons";
import { EmptyState, InfoBar, PanelHead, QuickLink } from "./_components/admin-ui";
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
        breadcrumb="Tổng quan"
        title="Tổng quan hệ thống"
        description="Những việc cần quan tâm hôm nay"
      />

      {loadError && (
        <div className="a-panel a-panel--pad">
          <p className="text-[color:var(--a-danger)]">{loadError}</p>
        </div>
      )}

      {!loadError && overview && (
        <div className="flex flex-col gap-6 lg:gap-7">
          <div className="grid gap-4 md:grid-cols-2 lg:gap-6">
            <section className="a-panel a-panel--pad" aria-labelledby="h-alerts">
              <div id="h-alerts">
                <PanelHead icon="shield-check">Cảnh báo vận hành</PanelHead>
              </div>
              {alerts.length === 0 ? (
                <EmptyState
                  illustration="shield"
                  title="Chưa có cảnh báo"
                  description="Các cảnh báo sẽ xuất hiện tại đây."
                />
              ) : (
                <ul className="flex flex-col gap-3">
                  {alerts.map((a) => (
                    <li
                      key={a.key}
                      className="flex items-start gap-3 rounded-xl border border-[color:var(--a-border-cream)] bg-white/70 p-3"
                    >
                      <span className="mt-0.5 text-[color:var(--a-warn)]">
                        <AdminIcon name="alert" size={22} />
                      </span>
                      <div>
                        <div className="text-[16px] font-semibold">{a.title}</div>
                        <div className="text-[14px] text-[color:var(--a-text-on-cream-muted)]">
                          {a.description}
                        </div>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <section className="a-panel a-panel--pad" aria-labelledby="h-todos">
              <div id="h-todos">
                <PanelHead icon="inbox">Việc cần xử lý</PanelHead>
              </div>
              {todos.length === 0 ? (
                <EmptyState
                  illustration="inbox"
                  title="Chưa có việc chờ xử lý"
                  description="Các việc cần xử lý sẽ xuất hiện tại đây."
                />
              ) : (
                <ul className="flex flex-col gap-3">
                  {todos.map((t) => (
                    <li key={t.key}>
                      <Link
                        href={t.href}
                        className="flex items-start gap-3 rounded-xl border border-[color:var(--a-border-cream)] bg-white/70 p-3 hover:bg-white"
                      >
                        <span className="mt-0.5 text-[color:var(--a-plum-500)]">
                          <AdminIcon name="arrow-right" size={22} />
                        </span>
                        <div>
                          <div className="text-[16px] font-semibold">{t.title}</div>
                          <div className="text-[14px] text-[color:var(--a-text-on-cream-muted)]">
                            {t.description}
                          </div>
                        </div>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>

          <section aria-labelledby="h-quick">
            <h2 id="h-quick" className="a-section-title">
              Truy cập nhanh
            </h2>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4 lg:gap-4">
              <QuickLink href="/admin/classes" icon="users" label="Quản lý lớp" />
              <QuickLink href="/admin/lessons" icon="book" label="Thư viện bài giảng" />
              <QuickLink href="/admin/accounts" icon="user" label="Tài khoản" />
              <QuickLink href="/admin/audit-logs" icon="clock" label="Nhật ký" />
            </div>
          </section>

          <InfoBar>Dữ liệu vận hành được cập nhật mỗi lần tải lại trang.</InfoBar>
        </div>
      )}
    </>
  );
}

interface AlertItem {
  key: string;
  title: string;
  description: string;
}

function buildAlerts(o: Awaited<ReturnType<typeof getReportOverview>>): AlertItem[] {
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
