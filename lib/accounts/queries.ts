/**
 * Queries liệt kê tài khoản cho admin.
 *
 * Profile đọc qua session client (RLS cho phép admin SELECT đủ). Email nằm
 * ở `auth.users` — schema `auth` KHÔNG được PostgREST expose (lỗi "Invalid
 * schema: auth"), nên đọc email qua Auth Admin API của service-role client
 * (`auth.admin.getUserById` / `auth.admin.listUsers`). Chỉ enrich email cho
 * các id mà session client (RLS) đã trả về → không lộ thêm hàng nào ngoài
 * quyền đọc profiles của người gọi. Route /admin/** đã gate admin ở layout.
 *
 * Fail-closed: lỗi Auth Admin API → ném `AccountQueryError` (trang hiển thị
 * lỗi), không âm thầm trả danh sách thiếu email.
 */
import "server-only";

import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import {
  ACCOUNT_DEFAULT_PAGE_SIZE,
  ACCOUNT_MAX_PAGE_SIZE,
  type AccountFilter,
  type AccountRole,
  type AccountRoleCounts,
  type AccountRow,
} from "./types";

export class AccountQueryError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "AccountQueryError";
  }
}

const UUID_RE = /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/;

export function isAccountId(value: string | null | undefined): value is string {
  return typeof value === "string" && UUID_RE.test(value);
}

/** Auth Admin API: tối đa 1000/trang. */
const AUTH_LIST_PER_PAGE = 1000;
/** Chặn vòng lặp vô hạn khi duyệt auth users (50k user). */
const AUTH_LIST_MAX_PAGES = 50;
/** Dưới ngưỡng này dùng getUserById song song; trên → duyệt listUsers. */
const BY_ID_THRESHOLD = 50;
const BY_ID_CONCURRENCY = 10;
const EMAIL_SEARCH_MAX_IDS = 500;

const PROFILE_COLUMNS =
  "id, full_name, role, is_active, must_change_password, mfa_enrolled, created_at, updated_at";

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
  /** Số tài khoản theo vai trò, áp dụng bộ lọc trạng thái + tìm kiếm (bỏ qua vai trò). */
  roleCounts: AccountRoleCounts;
}

const EMPTY_COUNTS: AccountRoleCounts = { all: 0, student: 0, teacher: 0, admin: 0 };

function escapeIlike(value: string): string {
  return value.replace(/\\/g, "\\\\").replace(/%/g, "\\%").replace(/_/g, "\\_");
}

export async function listAccounts(filter: AccountFilter): Promise<AccountListPage> {
  const supabase = await createSupabaseServerClient();

  // Search có "@" → coi là email: resolve id qua Auth Admin API rồi áp
  // `in("id", …)` lên profiles. Không có "@" → ilike full_name.
  let searchIds: string[] | null = null;
  if (filter.search.includes("@")) {
    searchIds = await resolveIdsByEmailLike(filter.search);
    if (searchIds.length === 0) {
      return {
        items: [],
        total: 0,
        page: filter.page,
        pageSize: filter.pageSize,
        totalPages: 1,
        roleCounts: EMPTY_COUNTS,
      };
    }
  }

  const from = (filter.page - 1) * filter.pageSize;
  const to = from + filter.pageSize - 1;

  // Áp bộ lọc trạng thái + tìm kiếm (+ vai trò nếu khác "all").
  const filtered = (columns: string, head: boolean, role: AccountRole | "all") => {
    let q = supabase.from("profiles").select(columns, { count: "exact", head });
    if (role !== "all") q = q.eq("role", role);
    if (filter.status === "active") q = q.eq("is_active", true);
    else if (filter.status === "inactive") q = q.eq("is_active", false);
    if (searchIds) {
      q = q.in("id", searchIds);
    } else if (filter.search.length > 0) {
      q = q.ilike("full_name", `%${escapeIlike(filter.search)}%`);
    }
    return q;
  };

  const listQuery = filtered(PROFILE_COLUMNS, false, filter.role)
    .order("created_at", { ascending: false })
    .range(from, to);
  const countQuery = (role: AccountRole) => filtered("id", true, role);

  const [listRes, studentRes, teacherRes, adminRes] = await Promise.all([
    listQuery,
    countQuery("student"),
    countQuery("teacher"),
    countQuery("admin"),
  ]);

  if (listRes.error) throw new AccountQueryError(listRes.error.message);
  for (const res of [studentRes, teacherRes, adminRes]) {
    if (res.error) throw new AccountQueryError(res.error.message);
  }

  const roleCounts: AccountRoleCounts = {
    student: studentRes.count ?? 0,
    teacher: teacherRes.count ?? 0,
    admin: adminRes.count ?? 0,
    all: (studentRes.count ?? 0) + (teacherRes.count ?? 0) + (adminRes.count ?? 0),
  };

  const rows = (listRes.data ?? []) as unknown as Array<Omit<AccountRow, "email">>;
  const total = listRes.count ?? rows.length;
  const totalPages = Math.max(1, Math.ceil(total / filter.pageSize));

  if (rows.length === 0) {
    return {
      items: [],
      total,
      page: filter.page,
      pageSize: filter.pageSize,
      totalPages,
      roleCounts,
    };
  }

  const emailById = await fetchEmailsByIds(rows.map((r) => r.id));
  const items: AccountRow[] = rows.map((r) => ({ ...r, email: emailById.get(r.id) ?? null }));

  return { items, total, page: filter.page, pageSize: filter.pageSize, totalPages, roleCounts };
}

/**
 * Đọc email cho danh sách id qua Auth Admin API (service role, server-only).
 * Id không còn trong Auth (404) → bỏ qua (UI hiển thị "—"); lỗi khác → ném.
 */
export async function fetchEmailsByIds(ids: readonly string[]): Promise<Map<string, string>> {
  const map = new Map<string, string>();
  const unique = [...new Set(ids)];
  if (unique.length === 0) return map;

  const admin = createSupabaseAdminClient();

  if (unique.length <= BY_ID_THRESHOLD) {
    for (let i = 0; i < unique.length; i += BY_ID_CONCURRENCY) {
      const chunk = unique.slice(i, i + BY_ID_CONCURRENCY);
      const results = await Promise.all(chunk.map((id) => admin.auth.admin.getUserById(id)));
      results.forEach(({ data, error }, idx) => {
        if (error) {
          if (error.status === 404) return;
          throw new AccountQueryError(`Không đọc được email: ${error.message}`);
        }
        if (data.user?.email) map.set(chunk[idx], data.user.email);
      });
    }
    return map;
  }

  const wanted = new Set(unique);
  for (let page = 1; page <= AUTH_LIST_MAX_PAGES; page += 1) {
    const { data, error } = await admin.auth.admin.listUsers({
      page,
      perPage: AUTH_LIST_PER_PAGE,
    });
    if (error) throw new AccountQueryError(`Không đọc được email: ${error.message}`);
    for (const u of data.users) {
      if (u.email && wanted.has(u.id)) map.set(u.id, u.email);
    }
    if (map.size >= wanted.size || !data.nextPage || data.users.length < AUTH_LIST_PER_PAGE) {
      break;
    }
  }
  return map;
}

/** Tìm id theo email chứa chuỗi (không phân biệt hoa thường). */
async function resolveIdsByEmailLike(search: string): Promise<string[]> {
  const needle = search.toLowerCase();
  const admin = createSupabaseAdminClient();
  const ids: string[] = [];
  for (let page = 1; page <= AUTH_LIST_MAX_PAGES; page += 1) {
    const { data, error } = await admin.auth.admin.listUsers({
      page,
      perPage: AUTH_LIST_PER_PAGE,
    });
    if (error) throw new AccountQueryError(`Không tìm được theo email: ${error.message}`);
    for (const u of data.users) {
      if (u.email && u.email.toLowerCase().includes(needle)) {
        ids.push(u.id);
        if (ids.length >= EMAIL_SEARCH_MAX_IDS) return ids;
      }
    }
    if (!data.nextPage || data.users.length < AUTH_LIST_PER_PAGE) break;
  }
  return ids;
}

export async function getAccountById(id: string): Promise<AccountRow | null> {
  if (!isAccountId(id)) return null;
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("profiles")
    .select(PROFILE_COLUMNS)
    .eq("id", id)
    .maybeSingle();
  if (error) throw new AccountQueryError(error.message);
  if (!data) return null;
  const row = data as Omit<AccountRow, "email">;
  const emailById = await fetchEmailsByIds([row.id]);
  return { ...row, email: emailById.get(row.id) ?? null };
}

export function labelRole(role: AccountRole | string): string {
  const map: Record<string, string> = {
    admin: "Quản trị",
    teacher: "Giáo viên",
    student: "Học viên",
  };
  return map[role] ?? role;
}
