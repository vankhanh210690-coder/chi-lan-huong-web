import { NextResponse } from "next/server";
import { getSessionContext } from "@/lib/auth/session-context";
import { createSupabaseServerClient } from "@/lib/supabase/server";

/**
 * CSV export danh sách bài giảng. Bao gồm source_url — chỉ admin tải được.
 */
export async function GET() {
  const ctx = await getSessionContext();
  if (ctx.status !== "active" || ctx.role !== "admin") {
    return new NextResponse("Chỉ admin được xuất.", { status: 403 });
  }

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("lessons")
    .select(
      "id, title, slug, program, level, skill, cefr_level, exam_type, kind, status, source_url, created_at",
    )
    .order("created_at", { ascending: false })
    .limit(10000);

  if (error) {
    return new NextResponse(`Lỗi: ${error.message}`, { status: 500 });
  }

  const header = [
    "ID",
    "Tiêu đề",
    "Slug",
    "Chương trình",
    "Cấp độ",
    "Kỹ năng",
    "CEFR",
    "Kỳ thi",
    "Loại",
    "Trạng thái",
    "URL nguồn",
    "Ngày tạo",
  ];

  const rows: string[][] = (data ?? []).map((row) => [
    row.id as string,
    (row.title as string) ?? "",
    (row.slug as string) ?? "",
    (row.program as string) ?? "",
    (row.level as string) ?? "",
    (row.skill as string) ?? "",
    (row.cefr_level as string) ?? "",
    (row.exam_type as string) ?? "",
    (row.kind as string) ?? "",
    (row.status as string) ?? "",
    (row.source_url as string) ?? "",
    new Date(row.created_at as string).toISOString(),
  ]);

  const csv = toCsv([header, ...rows]);
  const filename = `lessons-${new Date().toISOString().slice(0, 10)}.csv`;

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
