/**
 * Supabase admin client (service_role key).
 *
 * BẮT BUỘC:
 *  - Chỉ được import trong module server-only (Server Components, Route
 *    Handlers, Server Actions, Edge Function). KHÔNG bao giờ trong file có
 *    directive "use client" hay trong module được bundle ra browser.
 *  - Không log key, không log token của user.
 *  - Bỏ qua session persistence (không có user session ở admin context).
 *
 * Guard `typeof window !== "undefined"` ném lỗi nếu vô tình bundle sang client.
 *
 * Xem `docs/SECURITY.md` §4.2, §12 (checklist PR).
 */

import "server-only";

import { createClient } from "@supabase/supabase-js";

import { getSupabaseServiceRoleKey, getSupabaseUrl } from "@/lib/env";

export function createSupabaseAdminClient() {
  if (typeof window !== "undefined") {
    throw new Error("Supabase admin client không được khởi tạo trong browser bundle.");
  }

  return createClient(getSupabaseUrl(), getSupabaseServiceRoleKey(), {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
      detectSessionInUrl: false,
    },
  });
}
