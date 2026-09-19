/**
 * Helper cập nhật session Supabase cho Next.js 16 Proxy.
 *
 * Vai trò:
 *  1. Đọc cookies từ NextRequest.
 *  2. Tạo Supabase server client với cookie jar tạm.
 *  3. Gọi `supabase.auth.getUser()` để verify JWT với Auth server, đồng thời
 *     kích hoạt refresh nếu access token hết hạn (Supabase SSR tự động
 *     ghi cookie mới qua `setAll`).
 *  4. Trả về NextResponse có gắn cookie đã cập nhật.
 *
 * KHÔNG log token/cookie/user (Codex S1A #4).
 *
 * Xem `docs/SECURITY.md` §12 và Next.js 16 proxy convention.
 */

import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

import { getSupabaseAnonKey, getSupabaseUrl } from "@/lib/env";

export async function updateSession(request: NextRequest): Promise<NextResponse> {
  let response = NextResponse.next({ request });

  const supabase = createServerClient(getSupabaseUrl(), getSupabaseAnonKey(), {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        for (const { name, value } of cookiesToSet) {
          request.cookies.set(name, value);
        }
        response = NextResponse.next({ request });
        for (const { name, value, options } of cookiesToSet) {
          response.cookies.set(name, value, options);
        }
      },
    },
  });

  // Verify JWT với Auth server (an toàn hơn getSession).
  // Bỏ qua giá trị trả về — chỉ cần side-effect refresh cookie.
  await supabase.auth.getUser();

  return response;
}
