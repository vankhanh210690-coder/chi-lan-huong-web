/**
 * Queries đọc audit_logs cho admin. RLS đã giới hạn chỉ admin SELECT.
 * KHÔNG dùng service role.
 */
import "server-only";

import { createSupabaseServerClient } from "@/lib/supabase/server";
import {
  AUDIT_ACTOR_ROLE_FILTERS,
  AUDIT_LOG_DEFAULT_PAGE_SIZE,
  AUDIT_LOG_MAX_PAGE_SIZE,
  type AuditActorRoleFilter,
  type AuditLogFilter,
  type AuditLogItem,
  type AuditLogRow,
} from "./types";

export class AuditLogQueryError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "AuditLogQueryError";
  }
}

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

export function normalizeFilter(input: {
  action?: string | null;
  actor?: string | null;
  role?: string | null;
  from?: string | null;
  to?: string | null;
  page?: string | null;
  page_size?: string | null;
}): AuditLogFilter {
  const action = (input.action ?? "").trim().slice(0, 64);
  const actorSearch = (input.actor ?? "").trim().slice(0, 100);
  const roleRaw = (input.role ?? "").trim();
  const actorRole: AuditActorRoleFilter = (AUDIT_ACTOR_ROLE_FILTERS as readonly string[]).includes(
    roleRaw,
  )
    ? (roleRaw as AuditActorRoleFilter)
    : "";
  const from = input.from && ISO_DATE.test(input.from) ? input.from : "";
  const to = input.to && ISO_DATE.test(input.to) ? input.to : "";

  const pageNum = Number.parseInt(input.page ?? "1", 10);
  const page = Number.isFinite(pageNum) && pageNum >= 1 ? pageNum : 1;

  const sizeNum = Number.parseInt(input.page_size ?? String(AUDIT_LOG_DEFAULT_PAGE_SIZE), 10);
  const pageSize =
    Number.isFinite(sizeNum) && sizeNum >= 1 && sizeNum <= AUDIT_LOG_MAX_PAGE_SIZE
      ? sizeNum
      : AUDIT_LOG_DEFAULT_PAGE_SIZE;

  return { action, actorSearch, actorRole, from, to, page, pageSize };
}

export interface AuditLogListPage {
  items: AuditLogItem[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

/**
 * Tìm actor_id theo tên (full_name) hoặc email prefix. Giới hạn 500 match
 * để tránh IN (…) quá rộng. Nếu không tìm thấy → trả mảng rỗng (sẽ cho kết
 * quả rỗng khi áp dụng filter).
 */
async function resolveActorIds(search: string): Promise<string[]> {
  if (search.length === 0) return [];
  const supabase = await createSupabaseServerClient();
  const escaped = search.replace(/\\/g, "\\\\").replace(/%/g, "\\%").replace(/_/g, "\\_");
  const pattern = `%${escaped}%`;
  const { data, error } = await supabase
    .from("profiles")
    .select("id")
    .or(
      `full_name.ilike."${pattern.replace(/"/g, '\\"')}",email.ilike."${pattern.replace(/"/g, '\\"')}"`,
    )
    .limit(500);
  if (error) throw new AuditLogQueryError(error.message);
  return (data ?? []).map((r) => r.id as string);
}

export async function listAuditLogs(filter: AuditLogFilter): Promise<AuditLogListPage> {
  const supabase = await createSupabaseServerClient();

  // Lọc theo vai trò: inner-join profiles qua FK actor_id (không dựng IN
  // list — số học viên có thể vượt giới hạn 500 id).
  const roleJoin = filter.actorRole !== "" && filter.actorRole !== "system";
  const columns =
    "id, actor_id, action, target_type, target_id, meta, created_at" +
    (roleJoin ? ", actor:profiles!inner(role)" : "");

  let query = supabase.from("audit_logs").select(columns, { count: "exact" });

  if (filter.action) {
    query = query.eq("action", filter.action);
  }

  if (roleJoin) {
    query = query.eq("actor.role", filter.actorRole);
  }

  if (filter.actorRole === "system") {
    // Hệ thống / tài khoản đã xoá: actor_id NULL → không thể khớp tên.
    if (filter.actorSearch) {
      return { items: [], total: 0, page: filter.page, pageSize: filter.pageSize, totalPages: 1 };
    }
    query = query.is("actor_id", null);
  } else if (filter.actorSearch) {
    const actorIds = await resolveActorIds(filter.actorSearch);
    if (actorIds.length === 0) {
      return {
        items: [],
        total: 0,
        page: filter.page,
        pageSize: filter.pageSize,
        totalPages: 1,
      };
    }
    query = query.in("actor_id", actorIds);
  }

  if (filter.from) {
    query = query.gte("created_at", `${filter.from}T00:00:00+07:00`);
  }
  if (filter.to) {
    // `to` là ngày bao hàm → cộng 1 ngày lên để < cuối ngày đó.
    const next = addDays(filter.to, 1);
    query = query.lt("created_at", `${next}T00:00:00+07:00`);
  }

  const from = (filter.page - 1) * filter.pageSize;
  const to = from + filter.pageSize - 1;

  const { data, error, count } = await query
    .order("created_at", { ascending: false })
    .range(from, to);

  if (error) throw new AuditLogQueryError(error.message);

  const rows = (data ?? []) as unknown as AuditLogRow[];
  const total = count ?? rows.length;
  const totalPages = Math.max(1, Math.ceil(total / filter.pageSize));

  if (rows.length === 0) {
    return { items: [], total, page: filter.page, pageSize: filter.pageSize, totalPages };
  }

  const actorIds = Array.from(
    new Set(rows.map((r) => r.actor_id).filter((id): id is string => id !== null)),
  );

  const actorById = new Map<string, { full_name: string; role: string }>();
  if (actorIds.length > 0) {
    const { data: profs, error: profErr } = await supabase
      .from("profiles")
      .select("id, full_name, role")
      .in("id", actorIds);
    if (profErr) throw new AuditLogQueryError(profErr.message);
    for (const p of profs ?? []) {
      actorById.set(p.id as string, {
        full_name: (p.full_name as string) || "(Chưa đặt tên)",
        role: (p.role as string) || "",
      });
    }
  }

  const items: AuditLogItem[] = rows.map((row) => {
    const prof = row.actor_id ? actorById.get(row.actor_id) : undefined;
    return {
      id: row.id,
      actor_id: row.actor_id,
      action: row.action,
      target_type: row.target_type,
      target_id: row.target_id,
      meta: row.meta ?? {},
      created_at: row.created_at,
      actor_name: prof?.full_name ?? null,
      actor_role: prof?.role ?? null,
    };
  });

  return { items, total, page: filter.page, pageSize: filter.pageSize, totalPages };
}

/**
 * Danh sách action codes có trong DB (distinct). Dùng để render dropdown
 * filter. Giới hạn 200 — đủ cho hệ hiện tại (hiện ~15 action codes).
 */
export async function listDistinctActions(): Promise<string[]> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("audit_logs")
    .select("action")
    .order("action", { ascending: true })
    .limit(2000);
  if (error) throw new AuditLogQueryError(error.message);
  const set = new Set<string>();
  for (const row of data ?? []) {
    const a = row.action as string;
    if (a) set.add(a);
  }
  return Array.from(set).sort();
}

function addDays(dateStr: string, days: number): string {
  const d = new Date(`${dateStr}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}
