"use server";

import { redirect } from "next/navigation";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getSessionContext } from "@/lib/auth/session-context";
import { homeForRole } from "@/lib/auth/redirect-role";

export type ResetState = {
  ok: boolean;
  message?: string;
  fieldErrors?: {
    password?: string;
    confirm?: string;
  };
};

const MIN_LEN = 10;

export async function updatePassword(_prev: ResetState, formData: FormData): Promise<ResetState> {
  const password = String(formData.get("password") ?? "");
  const confirm = String(formData.get("confirm") ?? "");

  const fieldErrors: ResetState["fieldErrors"] = {};
  if (password.length < MIN_LEN) fieldErrors.password = `Mật khẩu tối thiểu ${MIN_LEN} ký tự.`;
  if (password !== confirm) fieldErrors.confirm = "Hai lần nhập chưa khớp.";
  if (Object.keys(fieldErrors).length > 0) return { ok: false, fieldErrors };

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.auth.updateUser({ password });

  if (error) {
    return {
      ok: false,
      message:
        "Không thể cập nhật mật khẩu. Liên kết có thể đã hết hiệu lực. Vui lòng thử lại từ đầu.",
    };
  }

  // S2C3.12 — clear flag must_change_password nếu đang TRUE (bulk-provision).
  // Idempotent — gọi khi flag đã FALSE không raise, không ảnh hưởng flow forgot-password.
  await supabase.rpc("set_my_password_changed");

  const ctx = await getSessionContext();
  if (ctx.status === "active") {
    redirect(homeForRole(ctx.role));
  }
  if (ctx.status === "inactive") redirect("/account-inactive");
  if (ctx.status === "missing-profile") redirect("/missing-profile");
  if (ctx.status === "invalid-role") redirect("/invalid-role");
  redirect("/login");
}
