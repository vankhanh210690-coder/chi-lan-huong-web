/**
 * Next.js 16 Proxy (thay thế middleware.ts).
 *
 * Thứ tự xử lý mỗi request:
 *   1. (Nếu `STAGING_PROTECTION_ENABLED=true`) HTTP Basic Authentication
 *      — chặn public truy cập trước khi Supabase chạm cookie/session.
 *      Mục tiêu: bảo vệ staging preview Vercel; production KHÔNG set
 *      biến này → bypass guard, hệ thống hoạt động như cũ.
 *   2. `updateSession(request)` — refresh session Supabase (verify JWT
 *      với Auth server + ghi cookie mới).
 *   3. (Nếu `STAGING_PROTECTION_ENABLED=true`) Thêm `X-Robots-Tag:
 *      noindex, nofollow, noarchive` lên response để tránh search engine
 *      index staging content.
 *
 * Đây LÀ tuyến phòng thủ đầu tiên. Mọi kiểm quyền cụ thể vẫn phải làm
 * trong Server Component / Server Action / Route Handler theo
 * docs/SECURITY.md §3.
 */

import { NextResponse, type NextRequest } from "next/server";

import {
  STAGING_ROBOTS_TAG,
  evaluateStagingProtection,
  isStagingProtectionEnabled,
} from "@/lib/security/staging-guard";
import { updateSession } from "@/lib/supabase/proxy";

export const proxy = async (request: NextRequest) => {
  const denial = evaluateStagingProtection(request.headers.get("authorization"));
  if (denial) {
    const res = new NextResponse(denial.body, { status: denial.status });
    for (const [name, value] of Object.entries(denial.headers)) {
      res.headers.set(name, value);
    }
    return res;
  }
  const response = await updateSession(request);
  // Khi staging guard bật, luôn stamp noindex lên response cho qua. Áp
  // dụng cho mọi content-type (HTML/JSON/API) để tránh crawler index
  // nhầm. Production (không set biến) sẽ không bị ảnh hưởng.
  if (isStagingProtectionEnabled()) {
    response.headers.set("X-Robots-Tag", STAGING_ROBOTS_TAG);
  }
  return response;
};

export const config = {
  matcher: [
    // Loại trừ static, image optimizer, favicon, sitemap, robots — mọi thứ
    // còn lại đều đi qua proxy.
    "/((?!_next/static|_next/image|favicon.ico|sitemap.xml|robots.txt).*)",
  ],
};
