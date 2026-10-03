"use server";

/**
 * Server actions picker candidates (S2C3.5 UI integration).
 *
 * Thay cho việc UI nhập UUID lớp/học viên, picker dialog gọi 2 action này
 * khi user gõ tìm kiếm. Mỗi action:
 *  - Validate role admin|teacher active (chống student / anonymous gọi API).
 *  - Trim input, chặn control char trước khi vào wrapper (wrapper cũng
 *    kiểm lại — defense in depth).
 *  - Map `LessonQueryError` -> message tiếng Việt thân thiện.
 *  - Trả JSON tối thiểu (không rò stack, SQL, schema).
 *
 * Dùng chung cho admin + teacher — session role quyết định scope qua
 * `requireManagerSession()` trong wrapper (admin thấy tất cả; teacher chỉ
 * class mình teach + student thuộc class đó).
 */

import { getSessionContext } from "@/lib/auth/session-context";
import {
  normalizeClassCandidateFilter,
  normalizeStudentCandidateFilter,
  searchClassCandidatesForLesson,
  searchStudentsInManagerScope,
  type LessonClassCandidate,
  type LessonStudentCandidate,
} from "@/lib/lessons/candidates";
import { LessonQueryError } from "@/lib/lessons/queries";

export type ClassCandidateResult =
  { ok: true; items: LessonClassCandidate[] } | { ok: false; message: string };

export type StudentCandidateResult =
  { ok: true; items: LessonStudentCandidate[] } | { ok: false; message: string };

const GENERIC_SEARCH_ERROR = "Không tìm được danh sách. Vui lòng thử lại hoặc tải lại trang.";

async function ensureManager(): Promise<string | null> {
  const ctx = await getSessionContext();
  if (ctx.status !== "active") {
    return "Phiên đăng nhập không hợp lệ. Vui lòng đăng nhập lại.";
  }
  if (ctx.role !== "admin" && ctx.role !== "teacher") {
    return "Chỉ quản trị viên hoặc giáo viên mới dùng được bộ chọn.";
  }
  return null;
}

export async function searchLessonClassCandidatesAction(input: {
  search: string;
}): Promise<ClassCandidateResult> {
  const err = await ensureManager();
  if (err) return { ok: false, message: err };

  try {
    const filter = normalizeClassCandidateFilter({ search: input.search });
    const items = await searchClassCandidatesForLesson(filter);
    return { ok: true, items };
  } catch (e) {
    if (e instanceof LessonQueryError) {
      return { ok: false, message: e.message };
    }
    return { ok: false, message: GENERIC_SEARCH_ERROR };
  }
}

export async function searchLessonStudentCandidatesAction(input: {
  search: string;
  classId: string | null;
}): Promise<StudentCandidateResult> {
  const err = await ensureManager();
  if (err) return { ok: false, message: err };

  try {
    const filter = normalizeStudentCandidateFilter({
      search: input.search,
      classId: input.classId,
    });
    const items = await searchStudentsInManagerScope(filter);
    return { ok: true, items };
  } catch (e) {
    if (e instanceof LessonQueryError) {
      return { ok: false, message: e.message };
    }
    return { ok: false, message: GENERIC_SEARCH_ERROR };
  }
}
