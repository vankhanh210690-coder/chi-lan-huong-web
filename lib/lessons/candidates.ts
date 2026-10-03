/**
 * Picker candidate queries cho giao diện cấp bài giảng (Codex S2C3.5 vòng 1).
 *
 * Thay thế việc UI yêu cầu paste UUID bằng picker tìm kiếm:
 *  - CLASS: tái sử dụng RLS `classes` qua wrapper mỏng.
 *  - STUDENT: dùng RPC `search_lesson_student_candidates` (migration 008)
 *    vì RLS `profiles` chỉ cho admin + own, teacher không SELECT được
 *    profile của student trong lớp mình.
 *
 * Server-only — không expose cho client bundle. UI tiếp cận qua server
 * action riêng (phiên UI sẽ xây).
 */

import "server-only";

import { createSupabaseServerClient } from "@/lib/supabase/server";
import { mapPostgresError } from "./errors";
import { LessonQueryError, type LessonQueryErrorKind } from "./queries";

/* -------------------------------------------------------- Types */

export interface LessonClassCandidate {
  id: string;
  code: string;
  name: string;
}

export interface LessonStudentCandidate {
  student_id: string;
  display_name: string;
  class_ids: string[];
  class_codes: string[];
}

export interface LessonClassCandidateFilter {
  search: string;
  limit: number;
}

export interface LessonStudentCandidateFilter {
  search: string;
  classId: string | null;
  limit: number;
}

/* -------------------------------------------------------- Constants */

export const CANDIDATE_SEARCH_MAX_LEN = 100;
export const CANDIDATE_LIMIT_DEFAULT = 20;
export const CANDIDATE_LIMIT_MAX = 50;

const UUID_RE = /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/;

/* -------------------------------------------------------- Normalize */

/**
 * Normalize filter từ UI/URL. Chặn control char + hard cap.
 */
function normalizeSearch(raw: string | null | undefined): string {
  if (typeof raw !== "string") return "";
  // Chặn control char ngay trước trim.
  if (/[\u0000-\u001F\u007F]/.test(raw)) {
    throw new LessonQueryError("validation_error", "Từ khóa tìm kiếm chứa ký tự không hợp lệ.");
  }
  const trimmed = raw.trim();
  if (trimmed.length > CANDIDATE_SEARCH_MAX_LEN) {
    return trimmed.slice(0, CANDIDATE_SEARCH_MAX_LEN);
  }
  return trimmed;
}

function normalizeLimit(raw: number | null | undefined): number {
  const n =
    typeof raw === "number" && Number.isFinite(raw) ? Math.floor(raw) : CANDIDATE_LIMIT_DEFAULT;
  if (n < 1) return 1;
  if (n > CANDIDATE_LIMIT_MAX) return CANDIDATE_LIMIT_MAX;
  return n;
}

function normalizeClassId(raw: string | null | undefined): string | null {
  if (typeof raw !== "string" || raw.length === 0) return null;
  if (!UUID_RE.test(raw)) {
    throw new LessonQueryError("validation_error", "Mã lớp không hợp lệ.", {
      class_id: "UUID không đúng định dạng.",
    });
  }
  return raw;
}

export function normalizeClassCandidateFilter(input: {
  search?: string | null;
  limit?: number | null;
}): LessonClassCandidateFilter {
  return {
    search: normalizeSearch(input.search),
    limit: normalizeLimit(input.limit),
  };
}

export function normalizeStudentCandidateFilter(input: {
  search?: string | null;
  classId?: string | null;
  limit?: number | null;
}): LessonStudentCandidateFilter {
  return {
    search: normalizeSearch(input.search),
    classId: normalizeClassId(input.classId),
    limit: normalizeLimit(input.limit),
  };
}

/* -------------------------------------------------------- Escape utils */

/**
 * Escape wildcard cho SQL ILIKE phía TypeScript (dùng cho class picker
 * — gọi trực tiếp PostgREST). Khớp logic migration 008
 * `_escape_ilike_literal`.
 */
export function escapeIlikeLiteral(value: string): string {
  return value.replace(/\\/g, "\\\\").replace(/%/g, "\\%").replace(/_/g, "\\_");
}

/**
 * Wrap giá trị (đã escape ILIKE) vào cú pháp `.or()` của PostgREST.
 */
function wrapForOrValue(value: string): string {
  const escaped = value.replace(/\\/g, "\\\\").replace(/"/g, '\\"');
  return `"${escaped}"`;
}

/* -------------------------------------------------------- Manager guard */

async function requireManagerSession(): Promise<void> {
  const { getSessionContext } = await import("@/lib/auth/session-context");
  const ctx = await getSessionContext();
  if (ctx.status !== "active") {
    throw new LessonQueryError("denied", "Phiên đăng nhập không đủ quyền. Vui lòng đăng nhập lại.");
  }
  if (ctx.role !== "admin" && ctx.role !== "teacher") {
    throw new LessonQueryError("denied", "Chỉ quản trị viên hoặc giáo viên mới dùng được picker.");
  }
}

/* -------------------------------------------------------- Class candidates */

/**
 * Tái sử dụng RLS `classes` (migration 004):
 *  - Admin: xem tất cả class (policy `classes_select_admin`).
 *  - Teacher: chỉ class mình phụ trách active (policy `classes_select_teacher`
 *    qua `is_class_teacher(id)`).
 *
 * KHÔNG trả `description`, `start_date`, `end_date`, `created_by` — chỉ
 * `id`, `code`, `name` đủ cho picker UI.
 *
 * Filter mặc định `status = 'active'` (lớp archived không được cấp lesson).
 *
 * Codex vòng 1 quyết định: KHÔNG tạo RPC class mới. RLS classes đã đủ.
 */
export async function searchClassCandidatesForLesson(
  filter: LessonClassCandidateFilter,
): Promise<LessonClassCandidate[]> {
  await requireManagerSession();

  const supabase = await createSupabaseServerClient();

  let query = supabase.from("classes").select("id, code, name").eq("status", "active");

  if (filter.search.length > 0) {
    const escaped = escapeIlikeLiteral(filter.search);
    const wrapped = wrapForOrValue(`%${escaped}%`);
    query = query.or(`code.ilike.${wrapped},name.ilike.${wrapped}`);
  }

  const { data, error } = await query
    .order("code", { ascending: true })
    .order("id", { ascending: true })
    .limit(filter.limit);

  if (error) {
    const friendly = mapPostgresError(error);
    const kind: LessonQueryErrorKind = friendly.kind === "success" ? "error" : friendly.kind;
    throw new LessonQueryError(kind, friendly.message, friendly.fieldErrors);
  }

  // Codex vòng 2 mục 4: runtime validation thay vì cast thẳng. Row sai
  // shape bị loại hoàn toàn.
  const rows = Array.isArray(data) ? data : [];
  const result: LessonClassCandidate[] = [];
  for (const row of rows) {
    if (!row || typeof row !== "object") continue;
    const r = row as Record<string, unknown>;
    if (typeof r.id !== "string" || !UUID_RE.test(r.id)) continue;
    if (typeof r.code !== "string" || r.code.length === 0 || r.code.length > 128) continue;
    if (typeof r.name !== "string" || r.name.length === 0 || r.name.length > 256) continue;
    result.push({ id: r.id, code: r.code, name: r.name });
  }
  return result;
}

/* -------------------------------------------------------- Student candidates */

/**
 * Gọi RPC `search_lesson_student_candidates` (migration 008). RPC tự kiểm:
 *  - auth.uid() + active + role ∈ {admin, teacher}.
 *  - Teacher scope: student thuộc ≥ 1 class active mình teach active.
 *  - Nếu `classId` truyền và caller là teacher, verify is_class_teacher.
 *  - Escape wildcard trong `_escape_ilike_literal`.
 *  - DISTINCT student_id. Order ổn định (display_name, id).
 *  - Limit cap [1, 50].
 *
 * Trả tối thiểu: student_id, display_name, class_ids, class_codes.
 * KHÔNG trả email, phone, consent, role.
 */
export async function searchStudentsInManagerScope(
  filter: LessonStudentCandidateFilter,
): Promise<LessonStudentCandidate[]> {
  await requireManagerSession();

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.rpc("search_lesson_student_candidates", {
    p_search: filter.search,
    p_class_id: filter.classId,
    p_limit: filter.limit,
  });

  if (error) {
    const friendly = mapPostgresError(error);
    const kind: LessonQueryErrorKind = friendly.kind === "success" ? "error" : friendly.kind;
    throw new LessonQueryError(kind, friendly.message, friendly.fieldErrors);
  }

  // Codex vòng 2 mục 4: strict row validation. Nếu bất kỳ check sai, loại
  // TOÀN BỘ row — không giữ phần tử partial để tránh làm lệch quan hệ
  // class_id ↔ class_code.
  const rows = Array.isArray(data) ? data : [];
  const result: LessonStudentCandidate[] = [];
  for (const row of rows) {
    if (!row || typeof row !== "object") continue;
    const r = row as Record<string, unknown>;

    if (typeof r.student_id !== "string" || !UUID_RE.test(r.student_id)) continue;
    if (
      typeof r.display_name !== "string" ||
      r.display_name.length === 0 ||
      r.display_name.length > 256
    )
      continue;
    if (!Array.isArray(r.class_ids)) continue;
    if (!Array.isArray(r.class_codes)) continue;
    if (r.class_ids.length !== r.class_codes.length) continue;

    // Verify MỌI phần tử UUID + string hợp lệ. Nếu bất kỳ phần tử sai,
    // bỏ cả row (không filter phần tử — giữ invariant class_id[i] ↔
    // class_code[i]).
    let allValidIds = true;
    for (const x of r.class_ids) {
      if (typeof x !== "string" || !UUID_RE.test(x)) {
        allValidIds = false;
        break;
      }
    }
    if (!allValidIds) continue;

    let allValidCodes = true;
    for (const x of r.class_codes) {
      if (typeof x !== "string" || x.length === 0 || x.length > 128) {
        allValidCodes = false;
        break;
      }
    }
    if (!allValidCodes) continue;

    result.push({
      student_id: r.student_id,
      display_name: r.display_name,
      class_ids: r.class_ids as string[],
      class_codes: r.class_codes as string[],
    });
  }

  return result;
}
