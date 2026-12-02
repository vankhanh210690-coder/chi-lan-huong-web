/**
 * Server-only route guard cho các trang bảo vệ theo vai trò.
 *
 * `requireRole(allowed, pathname)` trả `ActiveSession` khi mọi điều kiện đạt,
 * hoặc `redirect(...)` sang trang trạng thái an toàn:
 *  - `anonymous`       → `/login?next=<pathname mã hoá>`.
 *  - `missing-profile` → `/missing-profile`.
 *  - `inactive`        → `/account-inactive`.
 *  - `invalid-role`    → `/invalid-role`.
 *  - `active` nhưng role không nằm trong `allowed` → `/unauthorized`.
 *
 * `SessionContextError` được ném ra để error boundary global xử lý — KHÔNG
 * hiển thị chi tiết cho người dùng cuối.
 */

import "server-only";

import { redirect } from "next/navigation";

import type { Role } from "./roles";
import { getSessionContext, type ActiveSession } from "./session-context";

const STATUS_PATH = {
  "missing-profile": "/missing-profile",
  inactive: "/account-inactive",
  "invalid-role": "/invalid-role",
} as const;

function encodeNext(pathname: string): string {
  const safe = pathname.startsWith("/") && !pathname.startsWith("//") ? pathname : "/";
  return encodeURIComponent(safe);
}

export async function requireRole(
  allowed: readonly Role[],
  pathname: string,
): Promise<ActiveSession> {
  const ctx = await getSessionContext();

  switch (ctx.status) {
    case "anonymous":
      redirect(`/login?next=${encodeNext(pathname)}`);
    case "missing-profile":
      redirect(STATUS_PATH["missing-profile"]);
    case "inactive":
      redirect(STATUS_PATH.inactive);
    case "invalid-role":
      redirect(STATUS_PATH["invalid-role"]);
    case "active": {
      // S2C3.12 preview — admin được phép xem không gian khác (student/
      // teacher) để kiểm tra giao diện/UX trước khi deploy. Data vẫn theo
      // RLS: admin thấy tất cả, không giả lập trải nghiệm thực của student.
      // Non-admin role khác không được cross-space.
      const isAllowed = allowed.includes(ctx.role);
      const isAdminPreview = ctx.role === "admin" && !isAllowed;
      if (!isAllowed && !isAdminPreview) {
        redirect("/unauthorized");
      }
      // Ép đổi mật khẩu lần đầu. `/reset-password` + `/logout` tự
      // bypass gate (chúng không gọi requireRole hoặc gọi với role bất kỳ).
      if (ctx.mustChangePassword && pathname !== "/reset-password") {
        redirect("/reset-password");
      }
      return ctx;
    }
  }
}
