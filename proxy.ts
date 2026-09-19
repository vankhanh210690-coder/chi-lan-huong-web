/**
 * Next.js 16 Proxy (thay thế middleware.ts).
 *
 * Refresh session Supabase trước khi request được xử lý. Đây LÀ tuyến phòng
 * thủ đầu tiên — mọi kiểm quyền cụ thể vẫn phải làm trong Server Component /
 * Server Action / Route Handler theo docs/SECURITY.md §3.
 */

import type { NextRequest } from "next/server";

import { updateSession } from "@/lib/supabase/proxy";

export const proxy = async (request: NextRequest) => updateSession(request);

export const config = {
  matcher: [
    // Loại trừ static, image optimizer, favicon, sitemap, robots — mọi thứ
    // còn lại đều đi qua proxy.
    "/((?!_next/static|_next/image|favicon.ico|sitemap.xml|robots.txt).*)",
  ],
};
