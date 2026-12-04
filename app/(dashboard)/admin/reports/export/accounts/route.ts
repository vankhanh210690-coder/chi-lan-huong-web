import { NextResponse } from "next/server";
import { getSessionContext } from "@/lib/auth/session-context";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

/**
 * CSV export danh sách tài khoản cho admin. BOM UTF-8 để Excel VN mở chuẩn.
 * KHÔNG xuất mật khẩu, không xuất trường mfa.
 */
export async function GET() {
  const ctx = await getSessionContext();
  if (ctx.status !== "active" || ctx.role !== "admin") {
    return new NextResponse("Chỉ admin được xuất.", { status: 403 });
  }

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("profiles")
    .select("id, full_name, role, is_active, must_change_password, created_at")
    .order("created_at", { ascending: false })
    .limit(10000);

  if (error) {
    return new NextResponse(`Lỗi: ${error.message}`, { status: 500 });
  }

  const ids = (data ?? []).map((r) => r.id as string);
  const emailById = new Map<string, string>();
  if (ids.length > 0) {
    const admin = createSupabaseAdminClient();
    const { data: emails } = await admin
      .schema("auth")
      .from("users")
      .select("id, email")
      .in("id", ids);
    for (const r of emails ?? []) {
      if (r.email) emailById.set(r.id as string, r.email as string);
    }
  }

  const header = [
    "ID",
    "Họ tên",
    "Email",
    "Vai trò",
    "Trạng thái",
    "Đổi mật khẩu lần đầu",
    "Ngày tạo",
  ];

  const roleLabel = (r: string): string =>
    r === "admin" ? "Quản trị" : r === "teacher" ? "Giáo viên" : "Học viên";

  const rows: string[][] = (data ?? []).map((row) => [
    row.id as string,
    (row.full_name as string) ?? "",
    emailById.get(row.id as string) ?? "",
    roleLabel(row.role as string),
    (row.is_active as boolean) ? "Đang hoạt động" : "Đã khoá",
    (row.must_change_password as boolean) ? "Chưa đổi" : "Đã đổi",
    new Date(row.created_at as string).toISOString(),
  ]);

  const csv = toCsv([header, ...rows]);
  const filename = `accounts-${new Date().toISOString().slice(0, 10)}.csv`;

  return new NextResponse("﻿" + csv, {
    status: 200,
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${filename}"`,
      "Cache-Control": "no-store",
    },
  });
}

function toCsv(rows: string[][]): string {
  return rows.map((r) => r.map(csvCell).join(",")).join("\r\n");
}

function csvCell(value: string): string {
  const needsQuote = /[",\r\n]/.test(value);
  const escaped = value.replace(/"/g, '""');
  return needsQuote ? `"${escaped}"` : escaped;
}
