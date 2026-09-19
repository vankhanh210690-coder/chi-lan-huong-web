/**
 * Đọc user hiện tại ở server. Dùng `getUser()` để verify JWT với Auth server —
 * KHÔNG dùng `getSession()` làm nguồn xác thực cuối (Supabase docs khuyến
 * cáo: getSession không revalidate cookie).
 *
 * Trả về `null` nếu chưa đăng nhập; ném lỗi cấu hình nếu env thiếu.
 * Không log user object, không log token.
 */

import "server-only";

import type { User } from "@supabase/supabase-js";

import { createSupabaseServerClient } from "@/lib/supabase/server";

export async function getCurrentUser(): Promise<User | null> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.auth.getUser();

  if (error) {
    // JWT không hợp lệ / đã hết hạn → coi như chưa đăng nhập.
    return null;
  }

  return data.user;
}
