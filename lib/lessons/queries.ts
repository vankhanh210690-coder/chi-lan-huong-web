/**
 * Query đọc dữ liệu bài giảng cho 3 vai trò (admin / teacher / student).
 *
 * Nguyên tắc bảo mật (Codex S2C3 vòng 2 mục I):
 *  - RLS bảo vệ HÀNG, không bảo vệ CỘT. Nếu 1 hàm SELECT `source_url` mà không
 *    guard role ở tầng application, student session gọi nhầm (UI reuse sai)
 *    vẫn có thể lấy `source_url` qua RLS `lessons_select_student_via_permission`
 *    (student thấy lesson active có LUP/LCP). Điều đó phá vỡ hợp đồng "student
 *    chỉ nhận URL qua record_lesson_view". Vì vậy MỌI hàm exported có thể trả
 *    `LessonRow` hoặc `source_url` PHẢI gọi `requireManagerSession()` TRƯỚC
 *    khi tạo Supabase client và trước mọi SELECT.
 *  - Vai trò được phép "management" = admin OR teacher, `status='active'`.
 *    anonymous/missing-profile/inactive/invalid-role/student đều bị chặn với
 *    LessonQueryError kind='denied'.
 *  - KHÔNG dùng service-role / admin client. Guard chỉ đọc session, không
 *    vượt RLS. RLS vẫn quyết định hàng nào management role được xem.
 *  - `getLessonListForStudent` KHÔNG trả `source_url`, `slug`, `created_by`,
 *    `updated_at`, `archived_at` — học viên chỉ nhận URL qua `record_lesson_view`.
 *  - Filter/sort chỉ trên allowlist. KHÔNG ghép SQL từ chuỗi client cung cấp.
 *  - Search escape 2 tầng: `escapeIlike` (SQL wildcard) + `wrapForOrValue`
 *    (PostgREST `.or()` quote).
 *  - KHÔNG log dữ liệu cá nhân, KHÔNG log `source_url`.
 */

import "server-only";

import { getSessionContext } from "@/lib/auth/session-context";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { mapPostgresError } from "./errors";
import {
  CATEGORY_PROGRAM_VALUE_MAX,
  CATEGORY_TOKEN_NULL,
  CATEGORY_TOKEN_PROGRAM_PREFIX,
  DEFAULT_PAGE_SIZE,
  LESSON_KIND_FILTERS,
  LESSON_SKILLS,
  LESSON_STATUSES,
  MAX_PAGE_SIZE,
  MAX_SEARCH_LEN,
  type LessonActionKind,
  type LessonCategoryFilter,
  type LessonClassPermissionRow,
  type LessonFieldName,
  type LessonForStudent,
  type LessonListFilter,
  type LessonListItem,
  type LessonRow,
  type LessonSkill,
  type LessonStatus,
  type LessonUserPermissionRow,
} from "./types";

/* -------------------------------------------------------- Error surface */

/**
 * Lỗi read-path có kind ổn định để UI phân loại mà không cần parse SQL:
 *  - `denied` : session không đủ quyền (chặn ở manager guard).
 *  - `not_found` : hàng không tồn tại hoặc RLS chặn (23503/P0002).
 *  - `conflict` : không dùng ở read-path, giữ chỗ contract chung.
 *  - `validation_error` : filter/tham số không hợp lệ.
 *  - `error` : GENERIC fallback không phân loại được.
 */
export type LessonQueryErrorKind = Exclude<LessonActionKind, "success">;

export class LessonQueryError extends Error {
  readonly kind: LessonQueryErrorKind;
  readonly fieldErrors?: Partial<Record<LessonFieldName, string>>;

  constructor(
    kind: LessonQueryErrorKind,
    message: string,
    fieldErrors?: Partial<Record<LessonFieldName, string>>,
  ) {
    super(message);
    this.name = "LessonQueryError";
    this.kind = kind;
    if (fieldErrors) this.fieldErrors = fieldErrors;
  }
}

function throwFromPostgres(err: unknown): never {
  const friendly = mapPostgresError(err);
  const kind: LessonQueryErrorKind = friendly.kind === "success" ? "error" : friendly.kind;
  throw new LessonQueryError(kind, friendly.message, friendly.fieldErrors);
}

/* -------------------------------------------------------- Manager guard */

/**
 * Chỉ cho phép session `active` với role `admin` hoặc `teacher` đi tiếp.
 * Mọi trạng thái khác (anonymous / missing-profile / inactive / invalid-role /
 * active-student) đều throw LessonQueryError kind='denied' — TRƯỚC khi tạo
 * Supabase client và trước mọi SELECT. Đảm bảo student không thể đi qua đây
 * dù RLS có cho SELECT hàng lesson active hay không.
 *
 * Không nhận role/user_id từ tham số client. Không redirect ở data-access.
 */
async function requireManagerSession(): Promise<void> {
  const ctx = await getSessionContext();
  if (ctx.status !== "active") {
    throw new LessonQueryError(
      "denied",
      "Phiên đăng nhập không đủ quyền. Vui lòng đăng nhập lại bằng tài khoản quản trị hoặc giáo viên.",
    );
  }
  if (ctx.role !== "admin" && ctx.role !== "teacher") {
    throw new LessonQueryError(
      "denied",
      "Chỉ quản trị viên hoặc giáo viên mới xem được dữ liệu quản lý bài giảng.",
    );
  }
}

/* -------------------------------------------------------- Normalize */

/**
 * Chuẩn hoá filter từ URL query. Giá trị lạ → default an toàn:
 *  - `status` chỉ chấp nhận 'active'|'archived'|'all' → default 'all'.
 *  - `skill` chỉ chấp nhận 5 giá trị trong LESSON_SKILLS hoặc 'all' → default 'all'.
 *  - `search` btrim, cắt <= MAX_SEARCH_LEN.
 *  - `page` >= 1 (default 1).
 *  - `pageSize` ∈ [1, MAX_PAGE_SIZE] (default DEFAULT_PAGE_SIZE).
 */
/**
 * Parse một URL token (giá trị thô từ `searchParams.category`) thành
 * `LessonCategoryFilter` discriminated union (Codex vòng 5).
 *
 * Hợp đồng:
 *  - `null` / `undefined` / `""` / toàn whitespace → `{ kind: "none" }`
 *  - `"__null__"` (= `CATEGORY_TOKEN_NULL`) → `{ kind: "null" }`
 *  - `"p:<value>"` với `1 ≤ value.length ≤ CATEGORY_PROGRAM_VALUE_MAX` →
 *    `{ kind: "program", value }`. Value giữ **nguyên bản** mọi ký tự
 *    (`:`, `%`, `&`, `+`, tiếng Việt) sau khi strip prefix.
 *  - `"p:"` empty value sau prefix → `{ kind: "none" }` fallback
 *  - `"p:<quá dài>"` (>120 ký tự) → `{ kind: "none" }` fallback
 *  - Mọi token khác (`"unassigned"`, `"__unassigned__"`, slug cũ…) →
 *    `{ kind: "none" }` fallback — fail-safe.
 *
 * KHÔNG decode URI (Next.js `searchParams` đã decode cho mình). KHÔNG trim
 * value sau prefix (user có thể cố ý có space trong program name).
 */
export function parseCategoryFilterToken(token: string | null | undefined): LessonCategoryFilter {
  if (token === null || token === undefined) return { kind: "none" };
  // Trim CHỈ outer whitespace của token toàn phần — không trim value sau prefix.
  const outer = token.trim();
  if (outer.length === 0) return { kind: "none" };
  if (outer === CATEGORY_TOKEN_NULL) return { kind: "null" };
  if (outer.startsWith(CATEGORY_TOKEN_PROGRAM_PREFIX)) {
    const value = outer.slice(CATEGORY_TOKEN_PROGRAM_PREFIX.length);
    if (value.length === 0 || value.length > CATEGORY_PROGRAM_VALUE_MAX) {
      return { kind: "none" };
    }
    return { kind: "program", value };
  }
  return { kind: "none" };
}

/**
 * Ngược của `parseCategoryFilterToken` — build URL token từ filter.
 * `{ kind: "none" }` → `null` (caller không set `?category=` param).
 */
export function serializeCategoryFilterToken(filter: LessonCategoryFilter): string | null {
  switch (filter.kind) {
    case "none":
      return null;
    case "null":
      return CATEGORY_TOKEN_NULL;
    case "program":
      return `${CATEGORY_TOKEN_PROGRAM_PREFIX}${filter.value}`;
  }
}

export function normalizeLessonFilter(input: {
  status?: string | null;
  skill?: string | null;
  search?: string | null;
  page?: string | null;
  page_size?: string | null;
  category?: string | null;
  kind?: string | null;
}): LessonListFilter {
  const rawStatus = input.status ?? "all";
  const status: LessonListFilter["status"] = (LESSON_STATUSES as readonly string[]).includes(
    rawStatus,
  )
    ? (rawStatus as LessonStatus)
    : "all";

  const rawSkill = input.skill ?? "all";
  const skill: LessonListFilter["skill"] = (LESSON_SKILLS as readonly string[]).includes(rawSkill)
    ? (rawSkill as LessonSkill)
    : "all";

  const search = (input.search ?? "").trim().slice(0, MAX_SEARCH_LEN);

  const pageNum = Number.parseInt(input.page ?? "1", 10);
  const page = Number.isFinite(pageNum) && pageNum >= 1 ? pageNum : 1;

  const sizeNum = Number.parseInt(input.page_size ?? String(DEFAULT_PAGE_SIZE), 10);
  const pageSize =
    Number.isFinite(sizeNum) && sizeNum >= 1 && sizeNum <= MAX_PAGE_SIZE
      ? sizeNum
      : DEFAULT_PAGE_SIZE;

  const category: LessonListFilter["category"] = parseCategoryFilterToken(input.category);

  const rawKind = input.kind ?? "all";
  const kind: LessonListFilter["kind"] = (LESSON_KIND_FILTERS as readonly string[]).includes(
    rawKind,
  )
    ? (rawKind as LessonListFilter["kind"])
    : "all";

  return { status, skill, search, page, pageSize, category, kind };
}

/* -------------------------------------------------------- Escape */

/**
 * Escape wildcard cho SQL ilike (Postgres). Chặn `%`, `_`, `\` do user gõ.
 */
export function escapeIlike(value: string): string {
  return value.replace(/\\/g, "\\\\").replace(/%/g, "\\%").replace(/_/g, "\\_");
}

/**
 * Wrap giá trị (đã escape ilike) vào cú pháp `.or()` của PostgREST.
 * Bên trong quotes, `"` và `\` phải escape bằng `\`.
 */
export function wrapForOrValue(value: string): string {
  const escaped = value.replace(/\\/g, "\\\\").replace(/"/g, '\\"');
  return `"${escaped}"`;
}

/**
 * Build chuỗi `.or(...)` search theo title HOẶC slug.
 */
export function buildLessonSearchFilter(search: string): string {
  const escaped = escapeIlike(search);
  const wrapped = wrapForOrValue(`%${escaped}%`);
  return `title.ilike.${wrapped},slug.ilike.${wrapped}`;
}

/* -------------------------------------------------------- Pagination */

export interface LessonListPage<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

interface RangeSlice {
  from: number;
  to: number;
}

function pageRange(page: number, pageSize: number): RangeSlice {
  const from = (page - 1) * pageSize;
  const to = from + pageSize - 1;
  return { from, to };
}

function computeTotalPages(total: number, pageSize: number): number {
  if (total <= 0) return 0;
  return Math.max(1, Math.ceil(total / pageSize));
}

/* -------------------------------------------------------- SELECT column sets */

/**
 * KHÔNG SELECT `source_url` / `slug` / `created_by` / `updated_at` /
 * `archived_at` cho học viên. `record_lesson_view` là đường duy nhất cấp
 * `source_url` cho vai trò student. Test `s2c3-lessons-query-authorization`
 * assert danh sách cột này không chứa các trường trên.
 */
export const LESSON_COLUMNS_FOR_STUDENT =
  "id, title, description, program, level, skill, topic, is_public_warning, created_at, " +
  // S2C3.12 metadata — mig 20261126120000 cấp column grants, Phase 2 S2C3.11
  // vẫn chặn source_url. An toàn hiển thị cho học viên.
  "exam_type, kind, task_number, exam_date, exam_class_code, cefr_level, unit_number, student_code, language_code";

/** Cột đầy đủ dùng cho management view — CHỈ callers có manager guard. */
export const LESSON_COLUMNS_FULL =
  "id, title, slug, description, program, level, skill, topic, order_no, source_type, source_url, is_public_warning, status, archived_at, created_by, created_at, updated_at" as const;

/* -------------------------------------------------------- Management list */

/**
 * Danh sách bài giảng cho management (admin/teacher active). RLS filter:
 * admin thấy tất cả; teacher thấy lesson mình tạo. Hàm này SELECT
 * `source_url` → BẮT BUỘC gọi `requireManagerSession()` TRƯỚC.
 */
export async function getLessonListForManagement(
  filter: LessonListFilter,
): Promise<LessonListPage<LessonListItem>> {
  await requireManagerSession();

  const supabase = await createSupabaseServerClient();
  const { from } = pageRange(filter.page, filter.pageSize);

  // S2C3.11 hardening: direct SELECT trên public.lessons bị REVOKE cho
  // authenticated. Dữ liệu quản lý (gồm source_url/slug/created_by) đọc qua
  // SECURITY DEFINER RPC `get_lessons_for_management` — RPC tự check active +
  // role ∈ (admin, teacher) + scope (admin all; teacher own) + SET search_path.
  const { data, error } = await supabase.rpc("get_lessons_for_management", {
    p_status: filter.status,
    p_skill: filter.skill,
    p_search: filter.search || null,
    p_category_null: filter.category.kind === "null",
    p_category_program: filter.category.kind === "program" ? filter.category.value : null,
    p_limit: filter.pageSize,
    p_offset: from,
  });

  if (error) throwFromPostgres(error);

  // RPC trả thêm cột `total_count` (window COUNT(*) OVER()). Tách ra khỏi
  // row shape để chuẩn hoá về LessonRow + total pagination.
  const raw = (data ?? []) as Array<LessonRow & { total_count: number }>;
  const count = raw.length > 0 ? Number(raw[0].total_count) : 0;
  const rows: LessonRow[] = raw.map((r) => {
    // Drop total_count (window agg) khỏi row trước khi narrow về LessonRow.
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    const { total_count, ...rest } = r;
    return rest as LessonRow;
  });
  if (rows.length === 0) {
    return {
      items: [],
      total: count ?? 0,
      page: filter.page,
      pageSize: filter.pageSize,
      totalPages: computeTotalPages(count ?? 0, filter.pageSize),
    };
  }

  const lessonIds = rows.map((r) => r.id);
  // Không cần guard lại — countActive* dùng cùng session client vừa tạo,
  // và caller đã qua manager guard. Chỉ 2 count query đọc thêm.
  const [lcpCounts, lupCounts] = await Promise.all([
    countActiveLcpForLessons(supabase, lessonIds),
    countActiveLupForLessons(supabase, lessonIds),
  ]);

  const items: LessonListItem[] = rows.map((row) => ({
    ...row,
    active_class_permission_count: lcpCounts.get(row.id) ?? 0,
    active_user_permission_count: lupCounts.get(row.id) ?? 0,
  }));

  return {
    items,
    total: count ?? items.length,
    page: filter.page,
    pageSize: filter.pageSize,
    totalPages: computeTotalPages(count ?? items.length, filter.pageSize),
  };
}

type ServerSupabase = Awaited<ReturnType<typeof createSupabaseServerClient>>;

async function countActiveLcpForLessons(
  supabase: ServerSupabase,
  lessonIds: string[],
): Promise<Map<string, number>> {
  const { data, error } = await supabase
    .from("lesson_class_permissions")
    .select("lesson_id")
    .in("lesson_id", lessonIds)
    .is("revoked_at", null);
  if (error) throwFromPostgres(error);

  const map = new Map<string, number>();
  for (const row of (data ?? []) as Array<{ lesson_id: string }>) {
    map.set(row.lesson_id, (map.get(row.lesson_id) ?? 0) + 1);
  }
  return map;
}

async function countActiveLupForLessons(
  supabase: ServerSupabase,
  lessonIds: string[],
): Promise<Map<string, number>> {
  const { data, error } = await supabase
    .from("lesson_user_permissions")
    .select("lesson_id")
    .in("lesson_id", lessonIds)
    .is("revoked_at", null);
  if (error) throwFromPostgres(error);

  const map = new Map<string, number>();
  for (const row of (data ?? []) as Array<{ lesson_id: string }>) {
    map.set(row.lesson_id, (map.get(row.lesson_id) ?? 0) + 1);
  }
  return map;
}

/* -------------------------------------------------------- Student list */

/**
 * Danh sách bài giảng học viên có quyền xem. RLS (migration 006 policy
 * `lessons_select_student_via_permission`) đã tự filter theo `auth.uid()`.
 *
 * KHÔNG SELECT `source_url` — học viên chỉ nhận URL qua `record_lesson_view`.
 * Không có manager guard — hàm này DÀNH cho student (và cả admin/teacher đọc
 * ở góc nhìn học viên nếu cần, nhưng RLS sẽ vẫn quyết định hàng nào).
 * `filter.status` bị bỏ qua (RLS mặc định active).
 */
export async function getLessonListForStudent(
  filter: LessonListFilter,
): Promise<LessonListPage<LessonForStudent>> {
  const supabase = await createSupabaseServerClient();
  const { from, to } = pageRange(filter.page, filter.pageSize);

  // S2C3.11 hardening: đọc trực tiếp `public.lessons` nhưng chỉ với 11 cột
  // an toàn (column grant tới `authenticated`). REVOKE SELECT toàn bảng khỏi
  // authenticated nên `.select("source_url")` sẽ bị DENIED ở DB. RLS gốc
  // tiếp tục filter hàng (student thấy LCP/LUP permitted).
  let base = supabase.from("lessons").select(LESSON_COLUMNS_FOR_STUDENT, { count: "exact" });

  if (filter.skill !== "all") {
    base = base.eq("skill", filter.skill);
  }
  if (filter.kind !== "all") {
    base = base.eq("kind", filter.kind);
  }
  switch (filter.category.kind) {
    case "null":
      base = base.is("program", null);
      break;
    case "program":
      base = base.eq("program", filter.category.value);
      break;
    case "none":
      // không áp bất kỳ filter nào trên cột program
      break;
  }
  if (filter.search) {
    base = base.or(buildLessonSearchFilter(filter.search));
  }

  const { data, error, count } = await base
    .order("created_at", { ascending: false })
    .order("id", { ascending: false })
    .range(from, to);

  if (error) throwFromPostgres(error);

  const items = (data ?? []) as unknown as LessonForStudent[];
  return {
    items,
    total: count ?? items.length,
    page: filter.page,
    pageSize: filter.pageSize,
    totalPages: computeTotalPages(count ?? items.length, filter.pageSize),
  };
}

/* -------------------------------------------------------- Detail (management) */

/**
 * Chi tiết 1 bài giảng cho admin/teacher (creator). Trả `LessonRow` đầy đủ
 * (bao gồm `source_url`) → BẮT BUỘC gọi `requireManagerSession()` TRƯỚC.
 *
 * Không dùng cho student. Codex vòng 2 mục I.3: đổi tên từ `getLessonDetail`
 * để tránh UI import nhầm ở vai trò không quản lý.
 */
export async function getLessonDetailForManagement(lessonId: string): Promise<LessonRow | null> {
  await requireManagerSession();

  const supabase = await createSupabaseServerClient();
  // S2C3.11 hardening: direct SELECT trên public.lessons bị REVOKE cho
  // authenticated. Dùng SECURITY DEFINER RPC `get_lesson_for_management` —
  // RPC check active + role ∈ (admin, teacher) + admin all/teacher own.
  const { data, error } = await supabase.rpc("get_lesson_for_management", {
    p_lesson_id: lessonId,
  });
  if (error) throwFromPostgres(error);
  const rows = (data ?? []) as LessonRow[];
  return rows.length > 0 ? rows[0] : null;
}

/* -------------------------------------------------------- LCP / LUP for a lesson */

/**
 * LCP active của 1 bài giảng. RLS filter theo policy `lcp_select_*`. Không
 * có `source_url` nên không cần manager guard — student trong lớp vẫn có
 * quyền xem LCP của mình để hiểu vì sao thấy được bài giảng.
 *
 * KHÔNG kèm `class_code`, `class_name`, `grantor_name` — teacher-creator có
 * thể cấp LCP cho lớp mình không phụ trách, khi đó `classes` không SELECT
 * được qua session client. UI muốn tên lớp phải hỏi RPC đọc riêng ở vòng
 * sau hoặc admin dashboard tự join.
 */
export async function getLessonClassPermissions(
  lessonId: string,
): Promise<LessonClassPermissionRow[]> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("lesson_class_permissions")
    .select("id, lesson_id, class_id, granted_by, granted_at")
    .eq("lesson_id", lessonId)
    .is("revoked_at", null)
    .order("granted_at", { ascending: false })
    .order("id", { ascending: false });
  if (error) throwFromPostgres(error);
  return (data ?? []) as LessonClassPermissionRow[];
}

/**
 * LUP active của 1 bài giảng. RLS tương tự LCP. Không có `source_url`.
 */
export async function getLessonUserPermissions(
  lessonId: string,
): Promise<LessonUserPermissionRow[]> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("lesson_user_permissions")
    .select("id, lesson_id, user_id, granted_by, granted_at")
    .eq("lesson_id", lessonId)
    .is("revoked_at", null)
    .order("granted_at", { ascending: false })
    .order("id", { ascending: false });
  if (error) throwFromPostgres(error);
  return (data ?? []) as LessonUserPermissionRow[];
}
