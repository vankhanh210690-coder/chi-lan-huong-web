/**
 * Supabase client cho Server Components / Route Handlers / Server Actions.
 *
 * Dùng cookie jar của Next.js. Không import service-role key.
 * Xác thực người dùng LUÔN qua `supabase.auth.getUser()` (verify JWT với
 * Auth server) — KHÔNG dùng `getSession()` làm nguồn xác thực cuối vì
 * `getSession()` chỉ đọc cookie thô không revalidate.
 */

import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";

import { getSupabaseAnonKey, getSupabaseUrl } from "@/lib/env";

export async function createSupabaseServerClient() {
  const cookieStore = await cookies();

  return createServerClient(getSupabaseUrl(), getSupabaseAnonKey(), {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        try {
          for (const { name, value, options } of cookiesToSet) {
            cookieStore.set(name, value, options);
          }
        } catch {
          // Được gọi từ Server Component: cookies() không cho set — bỏ qua.
          // Việc refresh cookies đã được xử lý ở proxy.ts (root).
        }
      },
    },
  });
}
