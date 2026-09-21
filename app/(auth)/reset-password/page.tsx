import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { Alert } from "@/components/ui/alert";
import { Card } from "@/components/ui/card";
import { getSessionContext } from "@/lib/auth/session-context";
import { ResetForm } from "./reset-form";

export const metadata: Metadata = {
  title: "Đặt lại mật khẩu",
  robots: { index: false, follow: false },
};

/**
 * Codex S1C vòng 2 — mục 5:
 * Trang này là chức năng đặt / đổi mật khẩu cho phiên đã xác thực. Có thể
 * đến đây theo hai cách:
 *   1. Từ liên kết đặt lại mật khẩu (Supabase Auth). Callback đổi code lấy
 *      session, rồi chuyển sang trang này.
 *   2. Từ phiên đăng nhập bình thường (khi mở URL trực tiếp).
 * Server KHÔNG tuyên bố phân biệt "recovery-only" nếu Supabase không cung
 * cấp bằng chứng đáng tin cậy. Chỉ yêu cầu điều kiện chung: user đã có
 * session hợp lệ và tài khoản đang hoạt động.
 */
export default async function ResetPasswordPage() {
  const ctx = await getSessionContext();

  if (ctx.status === "anonymous") {
    return (
      <Card padded className="flex flex-col gap-4">
        <Alert tone="warning" title="Chưa có phiên đăng nhập">
          Vui lòng gửi lại yêu cầu đặt lại mật khẩu từ trang đăng nhập. Liên kết trong email chỉ có
          hiệu lực trong một khoảng thời gian nhất định.
        </Alert>
        <a
          href="/forgot-password"
          className="text-[14px] font-medium text-[color:var(--color-brand-navy)] hover:underline"
        >
          Gửi lại liên kết
        </a>
      </Card>
    );
  }

  if (ctx.status === "inactive") redirect("/account-inactive");
  if (ctx.status === "missing-profile") redirect("/missing-profile");
  if (ctx.status === "invalid-role") redirect("/invalid-role");

  return <ResetForm />;
}
