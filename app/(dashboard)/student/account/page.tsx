import { requireRole } from "@/lib/auth/require-session";
import { Card, CardHeader } from "@/components/ui/card";
import { PageHeader } from "@/components/ui/page-header";
import { SignOutButton } from "@/components/shell/sign-out-button";

export default async function StudentAccountPage() {
  const ctx = await requireRole(["student"], "/student/account");
  return (
    <>
      <PageHeader title="Tài khoản" description="Thông tin cá nhân và thao tác đăng xuất." />
      <div className="grid gap-4 md:grid-cols-2">
        <Card>
          <CardHeader
            title="Hồ sơ"
            description="Chỉ giáo viên có thể đổi họ tên, email và mật khẩu."
          />
          <dl className="grid grid-cols-1 gap-3 text-[14px]">
            <div>
              <dt className="text-[color:var(--color-text-muted)]">Họ và tên</dt>
              <dd className="mt-0.5 text-[color:var(--color-text-primary)] font-medium">
                {ctx.fullName}
              </dd>
            </div>
            <div>
              <dt className="text-[color:var(--color-text-muted)]">Email</dt>
              <dd className="mt-0.5 text-[color:var(--color-text-primary)] break-all">
                {ctx.user.email ?? "Chưa liên kết"}
              </dd>
            </div>
          </dl>
        </Card>
        <Card>
          <CardHeader title="Phiên đăng nhập" description="Đăng xuất khỏi thiết bị này." />
          <SignOutButton variant="primary" fullWidth />
        </Card>
      </div>
    </>
  );
}
