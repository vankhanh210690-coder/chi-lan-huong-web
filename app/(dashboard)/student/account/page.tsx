import { requireRole } from "@/lib/auth/require-session";
import { AdminPageHeader } from "@/components/shell/admin-shell-v2";
import { PanelHead } from "@/components/shell/v3-ui";
import { SignOutButton } from "@/components/shell/sign-out-button";

export default async function StudentAccountPage() {
  const ctx = await requireRole(["student"], "/student/account");
  return (
    <>
      <AdminPageHeader
        breadcrumb="Tài khoản"
        title="Tài khoản"
        description="Thông tin cá nhân và thao tác đăng xuất."
      />
      <div className="grid gap-4 md:grid-cols-2 lg:gap-6">
        <section className="a-panel a-panel--pad" aria-labelledby="h-profile">
          <div id="h-profile">
            <PanelHead icon="user">Hồ sơ</PanelHead>
          </div>
          <p className="a-muted mb-4 text-[14px]">
            Chỉ giáo viên có thể đổi họ tên, email và mật khẩu.
          </p>
          <dl className="a-kv">
            <dt>Họ và tên</dt>
            <dd>{ctx.fullName}</dd>
            <dt>Email</dt>
            <dd className="break-all">{ctx.user.email ?? "Chưa liên kết"}</dd>
          </dl>
        </section>
        <section className="a-panel a-panel--pad" aria-labelledby="h-session">
          <div id="h-session">
            <PanelHead icon="log-out">Phiên đăng nhập</PanelHead>
          </div>
          <p className="a-muted mb-4 text-[14px]">Đăng xuất khỏi thiết bị này.</p>
          <SignOutButton variant="primary" fullWidth />
        </section>
      </div>
    </>
  );
}
