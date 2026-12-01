/**
 * Wrapper cho 8 RPC quản lý bài giảng (S2C2 migration 007).
 *
 * TẤT CẢ dùng `createSupabaseServerClient()` để `auth.uid()` trong RPC là
 * UUID người dùng đang đăng nhập (session cookie). KHÔNG dùng service-role /
 * admin client — audit sẽ mất `actor_id` thực (`docs/SECURITY.md` §3.1g).
 *
 * Mỗi hàm trả `RpcResult<T>` (chưa throw) để caller (server action ở phiên
 * UI) tự quyết cách điều hướng và hiển thị. Kết quả có `kind` thuộc
 * `LessonActionKind` để UI switch nhanh mà không đọc SQL thô.
 *
 * Bằng chứng param + return type: đọc trực tiếp trong migration 007
 * `supabase/migrations/20260924120000_lesson_management_rpcs.sql` — bảng
 * signature ở đầu file (dòng 370-1015).
 */

import "server-only";

import { createSupabaseServerClient } from "@/lib/supabase/server";
import { mapPostgresError, mapUnknownError } from "./errors";
import type { CreateLessonInput, LessonViewResult, RpcResult, UpdateLessonPatch } from "./types";

/* -------------------------------------------------------- Helpers */

/**
 * Ghép output của `mapPostgresError` vào shape `RpcResult<T>` kiểu "fail".
 * Đảm bảo TS narrow đúng — TS không thể tự infer nếu chỉ trải object.
 */
function fail(
  friendly: ReturnType<typeof mapPostgresError>,
): Extract<RpcResult<never>, { ok: false }> {
  return {
    ok: false,
    kind: friendly.kind === "success" ? "error" : friendly.kind,
    message: friendly.message,
    ...(friendly.fieldErrors ? { fieldErrors: friendly.fieldErrors } : {}),
  };
}

/* -------------------------------------------------------- 1. create_lesson */

export async function callCreateLesson(input: CreateLessonInput): Promise<RpcResult<string>> {
  try {
    const supabase = await createSupabaseServerClient();
    const meta = input.metadata ?? null;
    const { data, error } = await supabase.rpc("create_lesson", {
      p_title: input.title,
      p_slug: input.slug,
      p_description: input.description,
      p_program: input.program,
      p_level: input.level,
      p_skill: input.skill,
      p_topic: input.topic,
      p_order_no: input.order_no,
      p_source_url: input.source_url,
      p_is_public_warning: input.is_public_warning,
      p_exam_type: meta?.exam_type ?? null,
      p_kind: meta?.kind ?? null,
      p_task_number: meta?.task_number ?? null,
      p_exam_date: meta?.exam_date ?? null,
      p_exam_class_code: meta?.exam_class_code ?? null,
      p_cefr_level: meta?.cefr_level ?? null,
      p_unit_number: meta?.unit_number ?? null,
      p_student_code: meta?.student_code ?? null,
      p_language_code: meta?.language_code ?? null,
    });
    if (error) return fail(mapPostgresError(error));
    if (typeof data !== "string") {
      return {
        ok: false,
        kind: "error",
        message: "Không nhận được mã bài giảng mới. Vui lòng thử lại.",
      };
    }
    return { ok: true, kind: "success", data };
  } catch (err) {
    return fail(mapUnknownError(err));
  }
}

/* -------------------------------------------------------- 2. update_lesson */

export async function callUpdateLesson(
  lessonId: string,
  expectedUpdatedAt: string,
  patch: UpdateLessonPatch,
): Promise<RpcResult<string>> {
  try {
    const supabase = await createSupabaseServerClient();
    const { data, error } = await supabase.rpc("update_lesson", {
      p_lesson_id: lessonId,
      p_expected_updated_at: expectedUpdatedAt,
      p_patch: patch as Record<string, unknown>,
    });
    if (error) return fail(mapPostgresError(error));
    if (typeof data !== "string") {
      return {
        ok: false,
        kind: "error",
        message: "Không nhận được phiên bản mới của bài giảng. Vui lòng thử lại.",
      };
    }
    return { ok: true, kind: "success", data };
  } catch (err) {
    return fail(mapUnknownError(err));
  }
}

/* -------------------------------------------------------- 3. archive_lesson */

export async function callArchiveLesson(lessonId: string): Promise<RpcResult<string>> {
  try {
    const supabase = await createSupabaseServerClient();
    const { data, error } = await supabase.rpc("archive_lesson", {
      p_lesson_id: lessonId,
    });
    if (error) return fail(mapPostgresError(error));
    if (typeof data !== "string") {
      return {
        ok: false,
        kind: "error",
        message: "Không nhận được xác nhận lưu trữ. Vui lòng thử lại.",
      };
    }
    return { ok: true, kind: "success", data };
  } catch (err) {
    return fail(mapUnknownError(err));
  }
}

/* -------------------------------------------------------- 4. grant_lesson_to_class */

export async function callGrantLessonToClass(
  lessonId: string,
  classId: string,
): Promise<RpcResult<string>> {
  try {
    const supabase = await createSupabaseServerClient();
    const { data, error } = await supabase.rpc("grant_lesson_to_class", {
      p_lesson_id: lessonId,
      p_class_id: classId,
    });
    if (error) return fail(mapPostgresError(error));
    if (typeof data !== "string") {
      return {
        ok: false,
        kind: "error",
        message: "Không nhận được mã phân quyền lớp. Vui lòng thử lại.",
      };
    }
    return { ok: true, kind: "success", data };
  } catch (err) {
    return fail(mapUnknownError(err));
  }
}

/* -------------------------------------------------------- 5. revoke_lesson_from_class */

/**
 * Trả `data: string | null` — `null` khi không có permission active (no-op
 * idempotent, không lỗi). UI nên coi cả 2 trường hợp là "ok success" và tự
 * refresh danh sách.
 */
export async function callRevokeLessonFromClass(
  lessonId: string,
  classId: string,
): Promise<RpcResult<string | null>> {
  try {
    const supabase = await createSupabaseServerClient();
    const { data, error } = await supabase.rpc("revoke_lesson_from_class", {
      p_lesson_id: lessonId,
      p_class_id: classId,
    });
    if (error) return fail(mapPostgresError(error));
    if (data !== null && typeof data !== "string") {
      return {
        ok: false,
        kind: "error",
        message: "Kết quả thu hồi không đúng định dạng. Vui lòng thử lại.",
      };
    }
    return { ok: true, kind: "success", data };
  } catch (err) {
    return fail(mapUnknownError(err));
  }
}

/* -------------------------------------------------------- 6. grant_lesson_to_student */

export async function callGrantLessonToStudent(
  lessonId: string,
  studentId: string,
): Promise<RpcResult<string>> {
  try {
    const supabase = await createSupabaseServerClient();
    const { data, error } = await supabase.rpc("grant_lesson_to_student", {
      p_lesson_id: lessonId,
      p_student_id: studentId,
    });
    if (error) return fail(mapPostgresError(error));
    if (typeof data !== "string") {
      return {
        ok: false,
        kind: "error",
        message: "Không nhận được mã phân quyền học viên. Vui lòng thử lại.",
      };
    }
    return { ok: true, kind: "success", data };
  } catch (err) {
    return fail(mapUnknownError(err));
  }
}

/* -------------------------------------------------------- 7. revoke_lesson_from_student */

export async function callRevokeLessonFromStudent(
  lessonId: string,
  studentId: string,
): Promise<RpcResult<string | null>> {
  try {
    const supabase = await createSupabaseServerClient();
    const { data, error } = await supabase.rpc("revoke_lesson_from_student", {
      p_lesson_id: lessonId,
      p_student_id: studentId,
    });
    if (error) return fail(mapPostgresError(error));
    if (data !== null && typeof data !== "string") {
      return {
        ok: false,
        kind: "error",
        message: "Kết quả thu hồi không đúng định dạng. Vui lòng thử lại.",
      };
    }
    return { ok: true, kind: "success", data };
  } catch (err) {
    return fail(mapUnknownError(err));
  }
}

/* -------------------------------------------------------- 8. record_lesson_view */

/**
 * Parse strict cho shape 1 row trả về từ RPC `record_lesson_view`.
 *
 * Codex vòng 2 mục V:
 *  - KHÔNG `Boolean(x)` cho `is_public_warning` vì `Boolean("false") === true`,
 *    `Boolean(0) === false`... driver có thể serialize sai kiểu; chỉ chấp
 *    nhận `typeof === "boolean"` để không suy diễn.
 *  - `lesson_id`, `title`, `source_url` phải là string không rỗng.
 *  - Shape sai → trả kind="error" an toàn, KHÔNG cố gắng "hồi phục" bằng
 *    ép kiểu.
 *  - KHÔNG log `source_url`. KHÔNG tự mở URL.
 */
function parseViewResult(row: unknown): LessonViewResult | null {
  if (!row || typeof row !== "object") return null;
  const r = row as Record<string, unknown>;
  if (typeof r.lesson_id !== "string" || r.lesson_id.length === 0) return null;
  if (typeof r.title !== "string" || r.title.length === 0) return null;
  if (typeof r.source_url !== "string" || r.source_url.length === 0) return null;
  if (typeof r.is_public_warning !== "boolean") return null;
  return {
    lesson_id: r.lesson_id,
    title: r.title,
    source_url: r.source_url,
    is_public_warning: r.is_public_warning,
  };
}

/**
 * RPC duy nhất trả `source_url` cho học viên. Trả TABLE 1 row từ Postgres,
 * supabase-js coi như `LessonViewResult[]` — wrapper lấy phần tử đầu.
 */
export async function callRecordLessonView(lessonId: string): Promise<RpcResult<LessonViewResult>> {
  try {
    const supabase = await createSupabaseServerClient();
    const { data, error } = await supabase.rpc("record_lesson_view", {
      p_lesson_id: lessonId,
    });
    if (error) return fail(mapPostgresError(error));

    const row = Array.isArray(data) ? data[0] : data;
    if (row === undefined || row === null) {
      return {
        ok: false,
        kind: "error",
        message: "Không nhận được thông tin bài giảng để mở. Vui lòng thử lại.",
      };
    }
    const parsed = parseViewResult(row);
    if (!parsed) {
      return {
        ok: false,
        kind: "error",
        message: "Không nhận được thông tin bài giảng hợp lệ. Vui lòng thử lại.",
      };
    }
    return { ok: true, kind: "success", data: parsed };
  } catch (err) {
    return fail(mapUnknownError(err));
  }
}
