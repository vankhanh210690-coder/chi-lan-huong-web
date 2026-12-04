/**
 * Queries liệt kê tài khoản cho admin.
 *
 * Profile đọc qua session client (RLS cho phép admin SELECT đủ). Email nằm
 * ở `auth.users` — không có RLS exposure cho `authenticated`, nên dùng
 * admin client để enrich email cho các id trong trang hiện tại. Admin client
 * không rộng — chỉ cho /admin/accounts.
 */
import "server-only";

import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import {
  ACCOUNT_DEFAULT_PAGE_SIZE,
  ACCOUNT_MAX_PAGE_SIZE,
  type AccountFilter,
  type AccountRole,
  type AccountRow,
} from "./types";

export class AccountQueryError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "AccountQueryError";
  }
}

export function normalizeFilter(input: {
  role?: string | null;
  status?: string | null;
  search?: string | null;
  page?: string | null;
  page_size?: string | null;
}): AccountFilter {
  const rawRole = (input.role ?? "all").trim();
  const role: AccountFilter["role"] =
    rawRole === "student" || rawRole === "teacher" || rawRole === "admin" ? rawRole : "all";

  const rawStatus = (input.status ?? "all").trim();
  const status: AccountFilter["status"] =
    rawStatus === "active" || rawStatus === "inactive" ? rawStatus : "all";

  const search = (input.search ?? "").trim().slice(0, 100);

  const pageNum = Number.parseInt(input.page ?? "1", 10);
  const page = Number.isFinite(pageNum) && pageNum >= 1 ? pageNum : 1;

  const sizeNum = Number.parseInt(input.page_size ?? String(ACCOUNT_DEFAULT_PAGE_SIZE), 10);
  const pageSize =
    Number.isFinite(sizeNum) && sizeNum >= 1 && sizeNum <= ACCOUNT_MAX_PAGE_SIZE
      ? sizeNum
      : ACCOUNT_DEFAULT_PAGE_SIZE;

  return { role, status, search, page, pageSize };
}

export interface AccountListPage {
  items: AccountRow[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

function escapeIlike(value: string): string {
  return value.replace(/\\/g, "\\\\").replace(/%/g, "\\%").replace(/_/g, "\\_");
}

export async function listAccounts(filter: AccountFilter): Promise<AccountListPage> {
  const supabase = await createSupabaseServerClient();

  // Nếu search có vẻ là email prefix, resolve id từ auth.users (admin client)
  // rồi áp dụng `in("id", …)` lên profiles. Nếu không phải email → ilike full_name.
  let searchIds: string[] | null = null;
  if (filter.search.length > 0) {
    if (filter.search.includes("@")) {
      const ids = await resolveIdsByEmailLike(filter.search);
      if (ids.length === 0) {
        return {
          items: [],
          total: 0,
          page: filter.page,
          pageSize: filter.pageSize,
          totalPages: 1,
        };
      }
      searchIds = ids;
    }
  }

  let query = supabase
    .from("profiles")
    .select(
      "id, full_name, role, is_active, must_change_password, mfa_enrolled, created_at, updated_at",
      { count: "exact" },
    );

  if (filter.role !== "all") {
    query = query.eq("role", filter.role);
  }
  if (filter.status === "active") {
    query = query.eq("is_active", true);
  } else if (filter.status === "inactive") {
    query = query.eq("is_active", false);
  }
  if (searchIds) {
    query = query.in("id", searchIds);
  } else if (filter.search.length > 0) {
    const pattern = `%${escapeIlike(filter.search)}%`;
    query = query.ilike("full_name", pattern);
  }

  const from = (filter.page - 1) * filter.pageSize;
  const to = from + filter.pageSize - 1;

  const { data, error, count } = await query
    .order("created_at", { ascending: false })
    .range(from, to);

  if (error) throw new AccountQueryError(error.message);

  const rows = (data ?? []) as Array<Omit<AccountRow, "email">>;
  const total = count ?? rows.length;
  const totalPages = Math.max(1, Math.ceil(total / filter.pageSize));

  if (rows.length === 0) {
    return { items: [], total, page: filter.page, pageSize: filter.pageSize, totalPages };
  }

  const emailById = await fetchEmailsByIds(rows.map((r) => r.id));
  const items: AccountRow[] = rows.map((r) => ({ ...r, email: emailById.get(r.id) ?? null }));

  return { items, total, page: filter.page, pageSize: filter.pageSize, totalPages };
}

/**
 * Enrich email từ auth.users cho các id hiển thị trong trang hiện tại.
 * Dùng admin client vì auth.users không thuộc schema public.
 */
async function fetchEmailsByIds(ids: string[]): Promise<Map<string, string>> {
  if (ids.length === 0) return new Map();
  const admin = createSupabaseAdminClient();
  const { data, error } = await admin.schema("auth").from("users").select("id, email").in("id", ids);
  if (error) throw new AccountQueryError(`Không đọc được email: ${error.message}`);
  const map = new Map<string, string>();
  for (const row of data ?? []) {
    if (row.email) map.set(row.id as string, row.email as string);
  }
  return map;
}

async function resolveIdsByEmailLike(search: string): Promise<string[]> {
  const admin = createSupabaseAdminClient();
  const pattern = `%${escapeIlike(search)}%`;
  const { data, error } = await admin
    .schema("auth")
    .from("users")
    .select("id")
    .ilike("email", pattern)
    .limit(500);
  if (error) throw new AccountQueryError(`Không tìm email: ${error.message}`);
  return (data ?? []).map((r) => r.id as string);
}

export async function getAccountById(id: string): Promise<AccountRow | null> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("profiles")
    .select(
      "id, full_name, role, is_active, must_change_password, mfa_enrolled, created_at, updated_at",
    )
    .eq("id", id)
    .maybeSingle();
  if (error) throw new AccountQueryError(error.message);
  if (!data) return null;
  const emailById = await fetchEmailsByIds([data.id as string]);
  return { ...(data as Omit<AccountRow, "email">), email: emailById.get(data.id as string) ?? null };
}

export function labelRole(role: AccountRole | string): string {
  const map: Record<string, string> = {
    admin: "Quản trị",
    teacher: "Giáo viên",
    student: "Học viên",
  };
  return map[role] ?? role;
}
