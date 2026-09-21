import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";

/**
 * Đăng xuất phía server (Codex S1C vòng 2 — mục 7).
 * Trả JSON `{ ok: true }` khi thành công, `{ ok: false }` với 502 khi lỗi.
 * KHÔNG lộ chi tiết lỗi Supabase cho client.
 */
export async function POST() {
  try {
    const supabase = await createSupabaseServerClient();
    const { error } = await supabase.auth.signOut();
    if (error) {
      return NextResponse.json({ ok: false }, { status: 502 });
    }
    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ ok: false }, { status: 502 });
  }
}
