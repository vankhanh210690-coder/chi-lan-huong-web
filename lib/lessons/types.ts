/**
 * Kiểu dữ liệu chung cho module quản lý bài giảng (S2C3 platform).
 *
 * Nguyên tắc:
 *  - Chỉ định nghĩa shape read-only từ SELECT. Đường ghi đi qua 8 RPC S2C2 —
 *    không định nghĩa "input row" cho bảng để tránh lộ khả năng ghi trực tiếp.
 *  - Constants mirror rule server-side để UI validate sớm (title max, slug
 *    regex, URL length…), nhưng KHÔNG tin client — server-side vẫn RAISE nếu
 *    lệch.
 *  - KHÔNG expose `source_url` trong list học viên. `source_url` chỉ được cấp
 *    qua `record_lesson_view` (trả về sau khi audit ghi thành công).
 *  - KHÔNG có logic trình bày (format ngày, nhãn màu). Đó là trách nhiệm UI.
 *  - KHÔNG bao gồm trường tra cứu tên qua join (creator_name, grantor_name,
 *    student_name, class_name) vì RLS không đảm bảo mọi role SELECT được
 *    `profiles`/`classes` của người khác. Cần RPC đọc riêng ở vòng sau nếu
 *    UI muốn hiển thị tên cho teacher/student.
 */

/* ---------------------------------------------------------------- Enums */

export type LessonSkill = "writing" | "vocabulary" | "grammar" | "listening" | "reading";

/** MVP chỉ 1 giá trị (Q044 — external HTTPS link). */
export type LessonSourceType = "external_link";

export type LessonStatus = "active" | "archived";

/* ---------------------------------------------------------------- Rows */

/**
 * Row đầy đủ của bảng `lessons` khi SELECT trực tiếp.
 * `updated_at` dùng làm `expected_updated_at` cho `update_lesson` (optimistic
 * lock — nếu server-side đã đổi thì RPC RAISE `lock_not_available`).
 */
export interface LessonRow {
  id: string;
  title: string;
  slug: string;
  description: string | null;
  program: string | null;
  level: string | null;
  skill: LessonSkill;
  topic: string | null;
  order_no: number | null;
  source_type: LessonSourceType;
  source_url: string;
  is_public_warning: boolean;
  status: LessonStatus;
  archived_at: string | null;
  created_by: string;
  created_at: string;
  updated_at: string;
}

/**
 * Enriched row cho danh sách admin/teacher (management view).
 *
 * KHÔNG bao gồm `creator_name` — chỉ trả `created_by` UUID. Với admin dùng
 * bảng quản trị, phải join phía admin (RLS đã cho admin SELECT profiles);
 * với teacher, lesson chỉ do chính teacher tạo nên UI có thể hiển thị "Tôi".
 */
export interface LessonListItem extends LessonRow {
  active_class_permission_count: number;
  active_user_permission_count: number;
}

/**
 * Row rút gọn dành cho học viên. TUYỆT ĐỐI không có `source_url`, `slug`,
 * `created_by`, `updated_at`, `archived_at` — học viên không cần và không
 * nên có các trường này.
 *
 * Metadata URL-import (S2C3.12) nullable — tất cả cấp SELECT cho authenticated
 * qua mig 20261126120000.
 */
export interface LessonForStudent {
  id: string;
  title: string;
  description: string | null;
  program: string | null;
  level: string | null;
  skill: LessonSkill;
  topic: string | null;
  is_public_warning: boolean;
  created_at: string;
  // S2C3.12 metadata — optional (fixtures/mocks cũ không cần set), DB SELECT
  // luôn trả về (giá trị null nếu row cũ chưa import URL).
  exam_type?: "vstep" | "cefr" | "generic" | null;
  kind?: "practice" | "unit" | "result" | "generic" | null;
  task_number?: number | null;
  exam_date?: string | null;
  exam_class_code?: string | null;
  cefr_level?: "A1" | "A2" | "B1" | "B2" | "C1" | "C2" | null;
  unit_number?: number | null;
  student_code?: string | null;
  language_code?: "en" | "vi" | null;
}

export type LessonKindFilter = "all" | "practice" | "unit" | "result";

export const LESSON_KIND_FILTERS: readonly LessonKindFilter[] = [
  "all",
  "practice",
  "unit",
  "result",
];

/**
 * Row LCP để hiển thị bảng phân quyền lớp cho 1 bài giảng.
 * KHÔNG có `class_code/class_name/grantor_name/active_student_count` — RLS
 * không đảm bảo teacher-creator SELECT được `classes`/`profiles` của lớp
 * mình không phụ trách. Admin/teacher-of-class có thể join thêm phía trên
 * nếu cần.
 */
export interface LessonClassPermissionRow {
  id: string;
  lesson_id: string;
  class_id: string;
  granted_by: string;
  granted_at: string;
}

/**
 * Row LUP để hiển thị bảng phân quyền cá nhân cho 1 bài giảng.
 * Không có `student_name/grantor_name` (RLS profiles giới hạn).
 */
export interface LessonUserPermissionRow {
  id: string;
  lesson_id: string;
  user_id: string;
  granted_by: string;
  granted_at: string;
}

/** Trả về từ RPC `record_lesson_view` — chứa URL để UI mở tab. */
export interface LessonViewResult {
  lesson_id: string;
  title: string;
  source_url: string;
  is_public_warning: boolean;
}

/* ---------------------------------------------------------------- Filters */

/**
 * Lọc theo `lessons.program` dưới dạng discriminated union (Codex S2C3.10 vòng 5).
 *
 * Vòng 3-4 dùng sentinel string (`"unassigned"` → `"__unassigned__"`) + slug;
 * vẫn có 2 lỗ hổng:
 *   - Slug lossy: `"A B"` + `"A-B"` + `"A_B"` cùng produce slug `"a-b"` → mất
 *     khả năng phân biệt program thực.
 *   - Sentinel string: với fallback dù hiếm, program literal `"__unassigned__"`
 *     vẫn có thể lọt sentinel branch.
 *
 * Vòng 5 chuyển sang discriminated union — 3 trạng thái tách bạch, không
 * dùng chung string key:
 *   - `{ kind: "none" }`   → không lọc program
 *   - `{ kind: "null" }`   → `program IS NULL` (hiển thị "Chưa phân loại")
 *   - `{ kind: "program", value }` → `program = <value>` so sánh **chính xác**
 *     theo giá trị thô, KHÔNG slug, KHÔNG decode lặp.
 *
 * URL token (xem `parseCategoryFilterToken` / `serializeCategoryFilterToken`):
 *   - thiếu/empty/whitespace            → `{ kind: "none" }`
 *   - `__null__`                         → `{ kind: "null" }`
 *   - `p:<value>` (1..120 ký tự value)   → `{ kind: "program", value }`
 *   - mọi token khác (unknown)           → `{ kind: "none" }` (fail-safe)
 *
 * Lưu ý: `"__unassigned__"`, `"unassigned"`, `"__null__"` LITERAL khi là
 * program thực KHÔNG lọt null branch — chúng phải vào qua token `p:…`.
 */
export type LessonCategoryFilter =
  { kind: "none" } | { kind: "null" } | { kind: "program"; value: string };

export interface LessonListFilter {
  status: LessonStatus | "all";
  skill: LessonSkill | "all";
  search: string;
  page: number;
  pageSize: number;
  category: LessonCategoryFilter;
  /** S2C3.12 — lọc theo vai trò bài giảng (URL-import metadata). */
  kind: LessonKindFilter;
}

/* ---------------------------------------------------------------- Category tokens */

/**
 * URL token cho `{ kind: "null" }` — `program IS NULL`.
 * Dùng double underscore `__null__` để không trùng program literal thường gặp.
 */
export const CATEGORY_TOKEN_NULL = "__null__";

/**
 * Prefix URL token cho `{ kind: "program", value }` — exact program match.
 * `p:` ngắn, dễ đọc URL. Mọi ký tự sau prefix (bao gồm `:`, `%`, `&`, `+`,
 * tiếng Việt) đều là một phần của value — KHÔNG decode lặp, KHÔNG slug.
 */
export const CATEGORY_TOKEN_PROGRAM_PREFIX = "p:";

/**
 * Max length cho `value` trong `p:<value>`. Khớp với `MAX_SEARCH_LEN` + 20
 * dự phòng cho program name dài. Value vượt → fallback `{ kind: "none" }`.
 */
export const CATEGORY_PROGRAM_VALUE_MAX = 120;

/* ---------------------------------------------------------------- Constants */

export const LESSON_TITLE_MAX = 200;
export const LESSON_SLUG_MAX = 120;
export const LESSON_SLUG_REGEX = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
export const LESSON_DESCRIPTION_MAX = 4000;
export const LESSON_SOURCE_URL_MIN = 12;
export const LESSON_SOURCE_URL_MAX = 2048;

export const LESSON_SKILLS: readonly LessonSkill[] = [
  "writing",
  "vocabulary",
  "grammar",
  "listening",
  "reading",
];

export const LESSON_STATUSES: readonly LessonStatus[] = ["active", "archived"];

export const DEFAULT_PAGE_SIZE = 20;
export const MAX_PAGE_SIZE = 50;
export const MAX_SEARCH_LEN = 100;

/* ---------------------------------------------------------------- ActionState */

/**
 * Loại kết quả ổn định để UI phân biệt — KHÔNG cần đọc/parsing nội dung lỗi
 * SQL thô. UI switch theo `kind` để chọn cách hiển thị (toast, inline error,
 * redirect, banner).
 */
export type LessonActionKind =
  "success" | "validation_error" | "denied" | "conflict" | "not_found" | "error";

/**
 * Tên trường form cho `fieldErrors` — mirror param RPC + input UI có thể có.
 * KHÔNG bao gồm `actor_id`, `created_by`, `granted_by`, `updated_at` — client
 * không được gán các trường này.
 */
export type LessonFieldName =
  | "title"
  | "slug"
  | "description"
  | "program"
  | "level"
  | "skill"
  | "topic"
  | "order_no"
  | "source_url"
  | "is_public_warning"
  | "lesson_id"
  | "class_id"
  | "student_id"
  | "expected_updated_at"
  | "patch";

export interface LessonActionState {
  ok: boolean;
  kind: LessonActionKind;
  message?: string;
  fieldErrors?: Partial<Record<LessonFieldName, string>>;
  createdId?: string;
  newUpdatedAt?: string;
  viewResult?: LessonViewResult;
}

/* ---------------------------------------------------------------- RPC result */

/**
 * Kết quả trả về từ 8 wrapper trong `rpc.ts`. Wrapper không throw để caller
 * (server action ở phiên UI) tự quyết cách điều hướng/hiển thị.
 */
export type RpcResult<T> =
  | { ok: true; kind: "success"; data: T }
  | {
      ok: false;
      kind: Exclude<LessonActionKind, "success">;
      message: string;
      fieldErrors?: Partial<Record<LessonFieldName, string>>;
    };

/* ---------------------------------------------------------------- Inputs */

/**
 * Metadata URL-import (S2C3.12). Tất cả nullable — RPC `create_lesson` cho
 * default NULL nếu client không gửi. Field server-side CHECK whitelist tại
 * migration 20261126120000.
 */
export interface LessonUrlImportMetadata {
  exam_type: "vstep" | "cefr" | "generic" | null;
  kind: "practice" | "unit" | "result" | "generic" | null;
  task_number: number | null;
  exam_date: string | null; // ISO YYYY-MM-DD
  exam_class_code: string | null;
  cefr_level: "A1" | "A2" | "B1" | "B2" | "C1" | "C2" | null;
  unit_number: number | null;
  student_code: string | null;
  language_code: "en" | "vi" | null;
}

/** Input cho `callCreateLesson`. Không có trường hệ thống. */
export interface CreateLessonInput {
  title: string;
  slug: string;
  description: string | null;
  program: string | null;
  level: string | null;
  skill: LessonSkill;
  topic: string | null;
  order_no: number | null;
  source_url: string;
  is_public_warning: boolean;
  /** Metadata URL-import (optional) — pass undefined/omit nếu không có. */
  metadata?: LessonUrlImportMetadata;
}

/**
 * Patch cho `callUpdateLesson`. Whitelist khớp `v_allowed` trong migration
 * 007 (dòng 453-454). KHÔNG cho `updated_at`, `archived_at`, `created_by`.
 */
export type UpdateLessonPatch = Partial<{
  title: string;
  description: string | null;
  program: string | null;
  level: string | null;
  skill: LessonSkill;
  topic: string | null;
  order_no: number | null;
  source_url: string;
  is_public_warning: boolean;
}>;
