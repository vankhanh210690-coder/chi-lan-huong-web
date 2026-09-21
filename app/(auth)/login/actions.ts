"use server";

import { redirect } from "next/navigation";

import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getSessionContext } from "@/lib/auth/session-context";
import { homeForRole } from "@/lib/auth/redirect-role";
import { safeRedirectForRole } from "@/lib/auth/safe-redirect";

export type LoginState = {
  ok: boolean;
  message?: string;
  fieldErrors?: {
    email?: string;
    password?: string;
  };
};

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export async function signInAction(_prev: LoginState, formData: FormData): Promise<LoginState> {
  const email = String(formData.get("email") ?? "").trim();
  const password = String(formData.get("password") ?? "");
  const nextRaw = String(formData.get("next") ?? "");

  const fieldErrors: LoginState["fieldErrors"] = {};
  if (!email) fieldErrors.email = "Vui lòng nhập email.";
  else if (!EMAIL_RE.test(email)) fieldErrors.email = "Địa chỉ email chưa hợp lệ.";
  if (!password) fieldErrors.password = "Vui lòng nhập mật khẩu.";
  if (Object.keys(fieldErrors).length > 0) {
    return { ok: false, fieldErrors };
  }

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.auth.signInWithPassword({ email, password });

  if (error) {
    return {
      ok: false,
      message: "Thông tin đăng nhập chưa đúng. Vui lòng kiểm tra lại.",
    };
  }

  // Sau đăng nhập, xác định role qua server-side profile lookup.
  // `next` chỉ được chấp nhận nếu trỏ đúng khu vực của role hiện tại.
  const ctx = await getSessionContext();
  if (ctx.status !== "active") {
    // Missing profile / inactive / invalid-role — chuyển tương ứng.
    switch (ctx.status) {
      case "inactive":
        redirect("/account-inactive");
      case "missing-profile":
        redirect("/missing-profile");
      case "invalid-role":
        redirect("/invalid-role");
      default:
        redirect("/login");
    }
  }

  const target = safeRedirectForRole(nextRaw || null, ctx.role, homeForRole(ctx.role));
  redirect(target);
}
