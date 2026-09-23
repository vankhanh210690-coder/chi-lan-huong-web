/**
 * Query đọc dữ liệu lớp/membership/profile cho quản trị viên.
 *
 * TẤT CẢ dùng `createSupabaseServerClient()` (session cookie của admin) —
 * RLS trên `classes`/`class_memberships`/`profiles` cho phép admin xem đủ.
 * KHÔNG dùng service-role cho đường đọc thường xuyên (docs/SECURITY.md §3.1g).
 * KHÔNG bao giờ đọc theo tham số role/user_id do client tự khai — RLS xác định.
 */

import "server-only";

import { createSupabaseServerClient } from "@/lib/supabase/server";
import { mapPostgresError } from "./errors";
import {
  DEFAULT_PAGE_SIZE,
  MAX_PAGE_SIZE,
  MAX_CANDIDATE_RESULTS,
  MAX_EXCLUDE_IDS,
  type ClassListFilter,
  type ClassListItem,
  type ClassRow,
  type MembershipRow,
  type MembershipWithProfile,
  type ProfileCandidate,
  type ProfileRole,
} from "./types";

export class ClassQueryError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ClassQueryError";
  }
}

/**
 * Chuẩn hoá filter từ URL query → giá trị dùng được cho query.
 *  - `status` chỉ chấp nhận 'active'|'archived'|'all'; giá trị lạ → 'all'.
 *  - `search` cắt <= 100 ký tự, btrim.
 *  - `page` >= 1; page_size trong [1, MAX_PAGE_SIZE].
 */
export function normalizeFilter(input: {
  status?: string | null;
  search?: string | null;
  page?: string | null;
  page_size?: string | null;
}): ClassListFilter {
  const rawStatus = input.status ?? "all";
  const status: ClassListFilter["status"] =
    rawStatus === "active" || rawStatus === "archived" ? rawStatus : "all";

  const search = (input.search ?? "").trim().slice(0, 100);

  const pageNum = Number.parseInt(input.page ?? "1", 10);
  const page = Number.isFinite(pageNum) && pageNum >= 1 ? pageNum : 1;

  const sizeNum = Number.parseInt(input.page_size ?? String(DEFAULT_PAGE_SIZE), 10);
  const pageSize =
    Number.isFinite(sizeNum) && sizeNum >= 1 && sizeNum <= MAX_PAGE_SIZE
      ? sizeNum
      : DEFAULT_PAGE_SIZE;

  return { status, search, page, pageSize };
}

/**
 * Escape wildcard cho SQL `ilike` — chặn `%` và `_` do người dùng gõ tạo
 * ra chuỗi tìm quá rộng. Backslash cũng phải escape để `\%` mới có nghĩa
 * "literal %".
 *
 * Đây là escape TẦNG SQL (Postgres ilike), tách bạch với escape cho tầng
 * PostgREST (xem `wrapForOrValue`).
 */
export function escapeIlike(value: string): string {
  return value.replace(/\\/g, "\\\\").replace(/%/g, "\\%").replace(/_/g, "\\_");
}

/**
 * Wrap 1 giá trị (đã escape ilike) vào cú pháp `.or()` của PostgREST.
 *
 * PostgREST phân tách các điều kiện trong `or=(...)` bằng dấu phẩy. Nếu
 * chuỗi giá trị có `,`, `(`, `)`, `.`, `:` hoặc dấu cách, cần wrap trong
 * `"..."`. Bên trong quotes, `"` và `\` phải escape bằng `\`.
 *
 * Ví dụ:
 *   - `foo` → `"foo"`.
 *   - `a,b`  → `"a,b"`.
 *   - `a"b`  → `"a\"b"`.
 *   - `50\%` (đã escape ilike từ `50%`) → `"50\\%"`.
 *
 * @see https://postgrest.org/en/stable/api.html#operators (Quoting operators)
 */
export function wrapForOrValue(value: string): string {
  const escaped = value.replace(/\\/g, "\\\\").replace(/"/g, '\\"');
  return `"${escaped}"`;
}

/**
 * Build chuỗi `.or(...)` cho tìm theo code OR name.
 *
 * Escape kép:
 *  1. `escapeIlike`: chống `%` và `_` do người dùng gõ mở rộng wildcard.
 *  2. `wrapForOrValue`: chống `,`, `(`, `)`, `"`, `\` phá cú pháp `.or()`
 *     của PostgREST.
 *
 * Kết quả cho search `foo,(bar)"baz"`:
 *   `code.ilike."%foo,(bar)\"baz\"%",name.ilike."%foo,(bar)\"baz\"%"`
 */
export function buildSearchOrFilter(search: string): string {
  const escaped = escapeIlike(search);
  const wrapped = wrapForOrValue(`%${escaped}%`);
  return `code.ilike.${wrapped},name.ilike.${wrapped}`;
}

export interface ClassListPage {
  items: ClassListItem[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

/**
 * Danh sách lớp có phân trang, kèm số học viên active và tên các giáo viên
 * đang active. Vì RLS đã cho admin đọc đủ, chúng ta làm aggregate trong app
 * bằng 2 truy vấn — đơn giản, không cần view mới.
 */
export async function listClasses(filter: ClassListFilter): Promise<ClassListPage> {
  const supabase = await createSupabaseServerClient();

  let baseQuery = supabase
    .from("classes")
    .select(
      "id, code, name, description, status, start_date, end_date, created_at, updated_at, created_by",
      {
        count: "exact",
      },
    );

  if (filter.status !== "all") {
    baseQuery = baseQuery.eq("status", filter.status);
  }

  if (filter.search) {
    baseQuery = baseQuery.or(buildSearchOrFilter(filter.search));
  }

  const from = (filter.page - 1) * filter.pageSize;
  const to = from + filter.pageSize - 1;

  const { data, error, count } = await baseQuery
    .order("created_at", { ascending: false })
    .range(from, to);

  if (error) throw new ClassQueryError(mapPostgresError(error));

  const rows = (data ?? []) as ClassRow[];
  const total = count ?? rows.length;
  const totalPages = Math.max(1, Math.ceil(total / filter.pageSize));

  if (rows.length === 0) {
    return { items: [], total, page: filter.page, pageSize: filter.pageSize, totalPages };
  }

  const classIds = rows.map((r) => r.id);

  const { data: memberships, error: memErr } = await supabase
    .from("class_memberships")
    .select("class_id, user_id, membership_role, status")
    .in("class_id", classIds)
    .eq("status", "active");

  if (memErr) throw new ClassQueryError(mapPostgresError(memErr));

  const memRows = (memberships ?? []) as Array<{
    class_id: string;
    user_id: string;
    membership_role: "teacher" | "student";
    status: "active" | "inactive";
  }>;

  const teacherUserIds = Array.from(
    new Set(memRows.filter((m) => m.membership_role === "teacher").map((m) => m.user_id)),
  );

  let teacherNameById = new Map<string, string>();
  if (teacherUserIds.length > 0) {
    const { data: teacherProfiles, error: profErr } = await supabase
      .from("profiles")
      .select("id, full_name")
      .in("id", teacherUserIds);
    if (profErr) throw new ClassQueryError(mapPostgresError(profErr));
    teacherNameById = new Map(
      (teacherProfiles ?? []).map((p) => [
        p.id as string,
        typeof p.full_name === "string" && p.full_name.length > 0 ? p.full_name : "(Chưa đặt tên)",
      ]),
    );
  }

  const items: ClassListItem[] = rows.map((row) => {
    const membersOfClass = memRows.filter((m) => m.class_id === row.id);
    const teacherNames = membersOfClass
      .filter((m) => m.membership_role === "teacher")
      .map((m) => teacherNameById.get(m.user_id) ?? "(Không xác định)")
      .slice(0, 5);
    const active_student_count = membersOfClass.filter(
      (m) => m.membership_role === "student",
    ).length;
    return { ...row, teacher_names: teacherNames, active_student_count };
  });

  return { items, total, page: filter.page, pageSize: filter.pageSize, totalPages };
}

/**
 * Lấy chi tiết 1 lớp. Trả null nếu không tìm thấy hoặc RLS không cho phép.
 */
export async function getClassById(id: string): Promise<ClassRow | null> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("classes")
    .select(
      "id, code, name, description, status, start_date, end_date, created_at, updated_at, created_by",
    )
    .eq("id", id)
    .maybeSingle();
  if (error) throw new ClassQueryError(mapPostgresError(error));
  return (data as ClassRow | null) ?? null;
}

/**
 * Lấy toàn bộ membership của lớp (active + inactive). Kèm full_name/role
 * của profile để hiển thị. Không lộ email — chỉ full_name.
 */
export async function listMembershipsOfClass(classId: string): Promise<MembershipWithProfile[]> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("class_memberships")
    .select("id, class_id, user_id, membership_role, status, joined_at, ended_at, created_at")
    .eq("class_id", classId)
    .order("status", { ascending: true }) // active < inactive alphabet
    .order("joined_at", { ascending: false });
  if (error) throw new ClassQueryError(mapPostgresError(error));

  const rows = (data ?? []) as MembershipRow[];
  if (rows.length === 0) return [];

  const userIds = Array.from(new Set(rows.map((r) => r.user_id)));

  const { data: profiles, error: profErr } = await supabase
    .from("profiles")
    .select("id, full_name, role, is_active")
    .in("id", userIds);
  if (profErr) throw new ClassQueryError(mapPostgresError(profErr));

  const profileById = new Map<string, { full_name: string; role: string; is_active: boolean }>(
    (profiles ?? []).map((p) => [
      p.id as string,
      {
        full_name:
          typeof p.full_name === "string" && p.full_name.length > 0
            ? p.full_name
            : "(Chưa đặt tên)",
        role: (p.role as string) ?? "",
        is_active: p.is_active === true,
      },
    ]),
  );

  return rows.map((row) => {
    const p = profileById.get(row.user_id) ?? {
      full_name: "(Không xác định)",
      role: "",
      is_active: false,
    };
    return {
      ...row,
      full_name: p.full_name,
      profile_role: p.role,
      profile_is_active: p.is_active,
    };
  });
}

const UUID_STRICT_RE =
  /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/;

/**
 * Ánh xạ danh sách UUID → chuỗi cho PostgREST `.in("id", "(...)")`.
 * Chỉ nhận UUID hợp lệ (chống injection ký tự lạ vào URL). Không quote —
 * PostgREST không cần quote UUID vì trong bảng chữ cái UUID không có ký tự
 * đặc biệt của URL parser.
 */
function toInList(ids: readonly string[]): string {
  const safe: string[] = [];
  for (const id of ids) {
    if (UUID_STRICT_RE.test(id)) safe.push(id);
  }
  return `(${safe.join(",")})`;
}

/**
 * Tìm ứng viên theo role. Chỉ trả tài khoản active, loại người đã có
 * membership active trong lớp (tránh chọn trùng). Search theo full_name.
 * Giới hạn tối đa MAX_CANDIDATE_RESULTS — không bao giờ tải hết database.
 *
 * **Fix Codex vòng 2 mục I:** exclude membership active được đẩy xuống
 * Postgres bằng `.not("id", "in", (...))` TRƯỚC khi `.limit()` — bảo đảm
 * dù 25 người đầu bảng đều đã trong lớp, ứng viên hợp lệ tiếp theo vẫn
 * xuất hiện trong kết quả (thay vì bị cắt trước và filter sau).
 *
 * Bảo hiểm URL length: giới hạn `MAX_EXCLUDE_IDS` UUID; nếu vượt, ném lỗi
 * kiểm soát → đề xuất Codex duyệt RPC đọc mới thay vì tự tạo migration
 * hoặc dùng service-role bypass.
 */
export async function searchCandidates(args: {
  classId: string;
  role: Extract<ProfileRole, "teacher" | "student">;
  search: string;
}): Promise<ProfileCandidate[]> {
  const supabase = await createSupabaseServerClient();

  const { data: activeMems, error: memErr } = await supabase
    .from("class_memberships")
    .select("user_id")
    .eq("class_id", args.classId)
    .eq("status", "active");
  if (memErr) throw new ClassQueryError(mapPostgresError(memErr));

  const excludedIds = Array.from(
    new Set(((activeMems ?? []) as Array<{ user_id: string }>).map((m) => m.user_id)),
  );

  if (excludedIds.length > MAX_EXCLUDE_IDS) {
    // Không tự lách bằng service-role hoặc migration mới — báo lỗi lên UI
    // và chờ Codex duyệt một RPC đọc tối thiểu (ví dụ
    // `search_candidates_for_class(class_id, role, search)`).
    throw new ClassQueryError(
      "Lớp có quá nhiều thành viên đang hoạt động để tra cứu ứng viên bằng đường đọc hiện tại. Vui lòng liên hệ đội kỹ thuật để bổ sung một API đọc chuyên dụng.",
    );
  }

  let q = supabase
    .from("profiles")
    .select("id, full_name, role, is_active")
    .eq("role", args.role)
    .eq("is_active", true);

  if (excludedIds.length > 0) {
    q = q.not("id", "in", toInList(excludedIds));
  }

  const search = args.search.trim().slice(0, 100);
  if (search.length > 0) {
    q = q.ilike("full_name", `%${escapeIlike(search)}%`);
  }

  const { data, error } = await q
    .order("full_name", { ascending: true })
    .limit(MAX_CANDIDATE_RESULTS);
  if (error) throw new ClassQueryError(mapPostgresError(error));

  const rows = (data ?? []) as Array<{
    id: string;
    full_name: string | null;
    role: string | null;
    is_active: boolean | null;
  }>;

  return rows.map((row) => ({
    id: row.id,
    full_name:
      typeof row.full_name === "string" && row.full_name.length > 0
        ? row.full_name
        : "(Chưa đặt tên)",
    role: (row.role as ProfileRole) ?? "student",
    is_active: row.is_active === true,
  }));
}
