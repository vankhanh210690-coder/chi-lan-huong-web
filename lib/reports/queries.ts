/**
 * Tổng hợp số liệu vận hành cho trang /admin/reports.
 * Dùng session client (RLS admin). KHÔNG dùng service role.
 */
import "server-only";

import { createSupabaseServerClient } from "@/lib/supabase/server";

export interface ReportOverview {
  profiles: {
    total: number;
    student: number;
    teacher: number;
    admin: number;
    active: number;
    inactive: number;
    pendingPasswordChange: number;
  };
  classes: {
    total: number;
    active: number;
    archived: number;
  };
  lessons: {
    total: number;
    active: number;
    archived: number;
    byCefr: Array<{ level: string; count: number }>;
  };
  audit: {
    last7Days: number;
    last30Days: number;
  };
}

/**
 * Đếm an toàn: dùng `id` thay cho `*` — bảng `lessons` có column-level grant
 * sau S2C3.11 phase 2, `*` sẽ bung ra cả cột bị REVOKE (source_url, slug,
 * created_by…) khiến PostgREST trả permission error không rõ message.
 */
async function countBy(
  supabase: Awaited<ReturnType<typeof createSupabaseServerClient>>,
  table: string,
  filters: Array<[string, string, unknown]> = [],
): Promise<number> {
  let q = supabase.from(table).select("id", { count: "exact", head: true });
  for (const [col, op, val] of filters) {
    if (op === "eq") q = q.eq(col, val as string | number | boolean);
    else if (op === "gte") q = q.gte(col, val as string);
    else if (op === "lte") q = q.lte(col, val as string);
  }
  const { count, error } = await q;
  if (error) {
    const msg = error.message || error.code || "unknown";
    throw new Error(`Đếm ${table} lỗi: ${msg}`);
  }
  return count ?? 0;
}

async function tryCount(
  supabase: Awaited<ReturnType<typeof createSupabaseServerClient>>,
  table: string,
  filters: Array<[string, string, unknown]> = [],
): Promise<number> {
  try {
    return await countBy(supabase, table, filters);
  } catch {
    return 0;
  }
}

export async function getReportOverview(): Promise<ReportOverview> {
  const supabase = await createSupabaseServerClient();

  const now = new Date();
  const d7 = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000).toISOString();
  const d30 = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000).toISOString();

  const [
    pTotal,
    pStudent,
    pTeacher,
    pAdmin,
    pActive,
    pInactive,
    pPendingPw,
    cTotal,
    cActive,
    cArchived,
    lTotal,
    lActive,
    lArchived,
    audit7,
    audit30,
  ] = await Promise.all([
    tryCount(supabase, "profiles"),
    tryCount(supabase, "profiles", [["role", "eq", "student"]]),
    tryCount(supabase, "profiles", [["role", "eq", "teacher"]]),
    tryCount(supabase, "profiles", [["role", "eq", "admin"]]),
    tryCount(supabase, "profiles", [["is_active", "eq", true]]),
    tryCount(supabase, "profiles", [["is_active", "eq", false]]),
    tryCount(supabase, "profiles", [["must_change_password", "eq", true]]),
    tryCount(supabase, "classes"),
    tryCount(supabase, "classes", [["status", "eq", "active"]]),
    tryCount(supabase, "classes", [["status", "eq", "archived"]]),
    tryCount(supabase, "lessons"),
    tryCount(supabase, "lessons", [["status", "eq", "active"]]),
    tryCount(supabase, "lessons", [["status", "eq", "archived"]]),
    tryCount(supabase, "audit_logs", [["created_at", "gte", d7]]),
    tryCount(supabase, "audit_logs", [["created_at", "gte", d30]]),
  ]);

  // CEFR breakdown — lấy toàn bộ cefr_level của lessons active (dataset nhỏ).
  // Soft-fail: nếu grant/RLS chặn, trả mảng rỗng chứ không phá cả dashboard.
  let byCefr: Array<{ level: string; count: number }> = [];
  try {
    const { data: cefrRows } = await supabase
      .from("lessons")
      .select("cefr_level")
      .eq("status", "active")
      .limit(5000);
    const cefrMap = new Map<string, number>();
    for (const row of cefrRows ?? []) {
      const lv = (row.cefr_level as string | null) ?? "Chưa phân";
      cefrMap.set(lv, (cefrMap.get(lv) ?? 0) + 1);
    }
    byCefr = Array.from(cefrMap.entries())
      .map(([level, count]) => ({ level, count }))
      .sort((a, b) => a.level.localeCompare(b.level));
  } catch {
    byCefr = [];
  }

  return {
    profiles: {
      total: pTotal,
      student: pStudent,
      teacher: pTeacher,
      admin: pAdmin,
      active: pActive,
      inactive: pInactive,
      pendingPasswordChange: pPendingPw,
    },
    classes: { total: cTotal, active: cActive, archived: cArchived },
    lessons: { total: lTotal, active: lActive, archived: lArchived, byCefr },
    audit: { last7Days: audit7, last30Days: audit30 },
  };
}

export interface ActivityByDay {
  date: string;
  count: number;
}

/**
 * Hoạt động audit theo ngày trong N ngày gần nhất. Trả về mảng padded với
 * count=0 cho ngày không có event.
 */
export async function getActivityByDay(days: number): Promise<ActivityByDay[]> {
  const supabase = await createSupabaseServerClient();
  const from = new Date();
  from.setUTCHours(0, 0, 0, 0);
  from.setUTCDate(from.getUTCDate() - (days - 1));
  const fromIso = from.toISOString();

  const { data, error } = await supabase
    .from("audit_logs")
    .select("created_at")
    .gte("created_at", fromIso)
    .limit(10000);
  if (error) throw new Error(`Activity query lỗi: ${error.message}`);

  const buckets = new Map<string, number>();
  for (const row of data ?? []) {
    const d = new Date(row.created_at as string);
    const key = d.toISOString().slice(0, 10);
    buckets.set(key, (buckets.get(key) ?? 0) + 1);
  }

  const result: ActivityByDay[] = [];
  for (let i = 0; i < days; i += 1) {
    const d = new Date(from.getTime() + i * 24 * 60 * 60 * 1000);
    const key = d.toISOString().slice(0, 10);
    result.push({ date: key, count: buckets.get(key) ?? 0 });
  }
  return result;
}
