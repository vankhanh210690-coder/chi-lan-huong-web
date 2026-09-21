"use server";

import { createSupabaseServerClient } from "@/lib/supabase/server";
import { buildSiteUrl, SiteOriginConfigError } from "@/lib/auth/site-origin";

export type ForgotState = {
  submitted: boolean;
  fieldErrors?: { email?: string };
  configError?: boolean;
};

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export async function requestPasswordReset(
  _prev: ForgotState,
  formData: FormData,
): Promise<ForgotState> {
  const email = String(formData.get("email") ?? "").trim();

  const fieldErrors: ForgotState["fieldErrors"] = {};
  if (!email) fieldErrors.email = "Vui lòng nhập email.";
  else if (!EMAIL_RE.test(email)) fieldErrors.email = "Địa chỉ email chưa hợp lệ.";
  if (fieldErrors.email) return { submitted: false, fieldErrors };

  let redirectTo: string;
  try {
    redirectTo = buildSiteUrl("/auth/callback?flow=recovery").toString();
  } catch (err) {
    if (err instanceof SiteOriginConfigError) {
      return { submitted: false, configError: true };
    }
    throw err;
  }

  // Không phân biệt tài khoản tồn tại/không tồn tại để tránh user enumeration.
  const supabase = await createSupabaseServerClient();
  await supabase.auth.resetPasswordForEmail(email, { redirectTo });

  return { submitted: true };
}
