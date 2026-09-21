/**
 * Xử lý callback từ Supabase Auth (magic link, password recovery, email verify).
 *
 * Supabase gửi user tới URL callback với `code` query param. Chỉ khi
 * `exchangeCodeForSession(code)` thành công mới thiết lập session và chuyển
 * hướng.
 *
 * - `flow=recovery` + exchange thành công → `/reset-password`.
 * - `flow` khác + exchange thành công → dashboard đúng vai trò (`next` được
 *   validate qua `safeRedirectForRole`).
 * - Thiếu `code`, exchange lỗi, hoặc `flow=recovery` không kèm code hợp lệ
 *   → `/login?error=callback`.
 *
 * Origin dùng để build URL là `getSiteOrigin()` — không tin origin từ
 * request URL (Codex S1C vòng 2 — mục 4).
 *
 * KHÔNG log code, token, cookie, email.
 */

import { NextResponse, type NextRequest } from "next/server";

import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getSessionContext } from "@/lib/auth/session-context";
import { homeForRole } from "@/lib/auth/redirect-role";
import { safeRedirectForRole } from "@/lib/auth/safe-redirect";
import { buildSiteUrl } from "@/lib/auth/site-origin";

export async function GET(request: NextRequest) {
  const url = new URL(request.url);
  const code = url.searchParams.get("code");
  const flow = url.searchParams.get("flow");
  const nextRaw = url.searchParams.get("next");

  // Thiếu code — không tạo được phiên. `flow=recovery` không có code cũng
  // không được ưu tiên vượt qua kiểm tra.
  if (!code) {
    return NextResponse.redirect(buildSiteUrl("/login?error=callback"));
  }

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.auth.exchangeCodeForSession(code);
  if (error) {
    return NextResponse.redirect(buildSiteUrl("/login?error=callback"));
  }

  if (flow === "recovery") {
    return NextResponse.redirect(buildSiteUrl("/reset-password"));
  }

  const ctx = await getSessionContext();
  if (ctx.status === "active") {
    const target = safeRedirectForRole(nextRaw, ctx.role, homeForRole(ctx.role));
    return NextResponse.redirect(buildSiteUrl(target));
  }
  if (ctx.status === "inactive") {
    return NextResponse.redirect(buildSiteUrl("/account-inactive"));
  }
  if (ctx.status === "missing-profile") {
    return NextResponse.redirect(buildSiteUrl("/missing-profile"));
  }
  if (ctx.status === "invalid-role") {
    return NextResponse.redirect(buildSiteUrl("/invalid-role"));
  }
  return NextResponse.redirect(buildSiteUrl("/login"));
}
