"use server";

/**
 * Server actions cho S2C3 UI — quản lý bài giảng (admin/teacher).
 *
 * Nguyên tắc (Codex Platform Contract §6):
 *  - Guard 2 lớp: `requireManagerSession()` ở tầng action + guard/RLS ở DB.
 *  - KHÔNG nhận `actor_id`, `created_by`, `granted_by`, `updated_at` từ client.
 *  - Đường ghi DUY NHẤT qua wrapper `@/lib/lessons/rpc` → 8 RPC S2C2.
 *  - Sau mutation thành công: `revalidatePath()` để dữ liệu hiển thị mới.
 *  - Trả `LessonActionState` (có `kind` ổn định). KHÔNG throw ra client.
 */

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { getSessionContext } from "@/lib/auth/session-context";
import {
  callArchiveLesson,
  callCreateLesson,
  callGrantLessonToClass,
  callGrantLessonToStudent,
  callRevokeLessonFromClass,
  callRevokeLessonFromStudent,
  callUpdateLesson,
} from "@/lib/lessons/rpc";
import {
  LESSON_SKILLS,
  LESSON_SLUG_REGEX,
  LESSON_TITLE_MAX,
  LESSON_SLUG_MAX,
  LESSON_DESCRIPTION_MAX,
  LESSON_SOURCE_URL_MIN,
  LESSON_SOURCE_URL_MAX,
  type CreateLessonInput,
  type LessonActionState,
  type LessonSkill,
  type LessonUrlImportMetadata,
  type UpdateLessonPatch,
} from "@/lib/lessons/types";

const UUID_RE = /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/;

const isUuid = (value: string): boolean => UUID_RE.test(value);

/**
 * Codex vòng 2 mục 1 — chống drift + open redirect:
 *
 * Actions này dùng chung cho admin và teacher (không nhân bản logic). Sau
 * mutation cần điều hướng/revalidate ĐÚNG route của role đang gọi:
 *  - admin → /admin/lessons
 *  - teacher → /teacher/lessons
 *
 * Không nhận `basePath` từ FormData / URL query — chống open redirect
 * (attacker forge `basePath=/administrator` hoặc `/admin/lessons-evil`
 * hoặc external URL). basePath được suy ra DUY NHẤT từ session role qua
 * allowlist cứng (`pathForRole` ở file util `_internal/path-helpers.ts`).
 * Bất kỳ role khác `admin|teacher` (kể cả trạng thái "active" bất thường)
 * đều bị chặn bởi `requireManager()` trước đó.
 */
import { pathForRole, type ManagerRole } from "./_internal/path-helpers";

interface ManagerContext {
  role: ManagerRole;
  basePath: "/admin/lessons" | "/teacher/lessons";
}

type ManagerGuardResult =
  { ok: true; ctx: ManagerContext } | { ok: false; state: LessonActionState };

async function requireManager(): Promise<ManagerGuardResult> {
  const ctx = await getSessionContext();
  if (ctx.status !== "active") {
    return {
      ok: false,
      state: {
        ok: false,
        kind: "denied",
        message:
          "Phiên đăng nhập không hợp lệ. Vui lòng đăng nhập lại bằng tài khoản quản trị hoặc giáo viên.",
      },
    };
  }
  if (ctx.role !== "admin" && ctx.role !== "teacher") {
    return {
      ok: false,
      state: {
        ok: false,
        kind: "denied",
        message: "Chỉ quản trị viên hoặc giáo viên mới thao tác được.",
      },
    };
  }
  return { ok: true, ctx: { role: ctx.role, basePath: pathForRole(ctx.role) } };
}

function readString(fd: FormData, key: string): string {
  const v = fd.get(key);
  return typeof v === "string" ? v : "";
}

function readOptionalString(fd: FormData, key: string): string | null {
  const v = fd.get(key);
  if (typeof v !== "string") return null;
  const trimmed = v.trim();
  return trimmed.length === 0 ? null : trimmed;
}

function readOptionalInt(fd: FormData, key: string): number | null {
  const raw = readOptionalString(fd, key);
  if (raw === null) return null;
  const n = Number.parseInt(raw, 10);
  if (!Number.isFinite(n) || n < 0) return null;
  return n;
}

function readCheckbox(fd: FormData, key: string): boolean {
  return fd.get(key) === "true";
}

/**
 * Đọc 9 field metadata URL-import từ FormData. Chỉ trả về object khi có ít
 * nhất 1 field non-null — ngược lại trả `undefined` để RPC bỏ qua toàn bộ
 * metadata (giữ hành vi tạo bài thủ công cũ).
 *
 * KHÔNG validate enum ở đây — DB CHECK (mig 20261126120000) sẽ RAISE nếu sai.
 * Server action chỉ sanitize text + coerce empty string → null.
 */
function readLessonMetadata(fd: FormData): LessonUrlImportMetadata | undefined {
  const examType = readOptionalString(fd, "meta_exam_type");
  const kind = readOptionalString(fd, "meta_kind");
  const taskNumber = readOptionalInt(fd, "meta_task_number");
  const examDate = readOptionalString(fd, "meta_exam_date");
  const examClassCode = readOptionalString(fd, "meta_exam_class_code");
  const cefrLevel = readOptionalString(fd, "meta_cefr_level");
  const unitNumber = readOptionalInt(fd, "meta_unit_number");
  const studentCode = readOptionalString(fd, "meta_student_code");
  const languageCode = readOptionalString(fd, "meta_language_code");

  const anyProvided =
    examType ||
    kind ||
    taskNumber !== null ||
    examDate ||
    examClassCode ||
    cefrLevel ||
    unitNumber !== null ||
    studentCode ||
    languageCode;

  if (!anyProvided) return undefined;

  return {
    exam_type: (examType as LessonUrlImportMetadata["exam_type"]) ?? null,
    kind: (kind as LessonUrlImportMetadata["kind"]) ?? null,
    task_number: taskNumber,
    exam_date: examDate,
    exam_class_code: examClassCode,
    cefr_level: (cefrLevel as LessonUrlImportMetadata["cefr_level"]) ?? null,
    unit_number: unitNumber,
    student_code: studentCode,
    language_code: (languageCode as LessonUrlImportMetadata["language_code"]) ?? null,
  };
}

function validateInput(input: {
  title: string;
  slug: string;
  skill: string;
  source_url: string;
  description: string | null;
}): Partial<Record<string, string>> {
  const errors: Partial<Record<string, string>> = {};
  if (input.title.length === 0) errors.title = "Vui lòng nhập tiêu đề.";
  else if (input.title.length > LESSON_TITLE_MAX)
    errors.title = `Tiêu đề tối đa ${LESSON_TITLE_MAX} ký tự.`;

  if (input.slug.length === 0) errors.slug = "Vui lòng nhập slug.";
  else if (input.slug.length > LESSON_SLUG_MAX)
    errors.slug = `Slug tối đa ${LESSON_SLUG_MAX} ký tự.`;
  else if (!LESSON_SLUG_REGEX.test(input.slug))
    errors.slug =
      "Slug chỉ chứa chữ thường, số và dấu gạch nối. Không bắt đầu/kết thúc bằng dấu gạch.";

  if (!(LESSON_SKILLS as readonly string[]).includes(input.skill))
    errors.skill = "Vui lòng chọn 1 trong 5 kỹ năng.";

  if (input.source_url.length < LESSON_SOURCE_URL_MIN)
    errors.source_url = `Đường dẫn phải có ít nhất ${LESSON_SOURCE_URL_MIN} ký tự.`;
  else if (input.source_url.length > LESSON_SOURCE_URL_MAX)
    errors.source_url = `Đường dẫn tối đa ${LESSON_SOURCE_URL_MAX} ký tự.`;
  else if (!input.source_url.startsWith("https://")) errors.source_url = "Chỉ chấp nhận HTTPS.";

  if (input.description && input.description.length > LESSON_DESCRIPTION_MAX)
    errors.description = `Mô tả tối đa ${LESSON_DESCRIPTION_MAX} ký tự.`;

  return errors;
}

/* -------------------------------------------------------- create_lesson */

export async function createLessonAction(
  _prev: LessonActionState,
  fd: FormData,
): Promise<LessonActionState> {
  const guard = await requireManager();
  if (!guard.ok) return guard.state;

  const title = readString(fd, "title").trim();
  const slug = readString(fd, "slug").trim().toLowerCase();
  const skill = readString(fd, "skill").trim();
  const source_url = readString(fd, "source_url").trim();
  const description = readOptionalString(fd, "description");

  const fieldErrors = validateInput({ title, slug, skill, source_url, description });
  if (Object.keys(fieldErrors).length > 0) {
    return {
      ok: false,
      kind: "validation_error",
      message: "Vui lòng kiểm tra các trường được đánh dấu.",
      fieldErrors,
    };
  }

  const metadata = readLessonMetadata(fd);
  const input: CreateLessonInput = {
    title,
    slug,
    description,
    program: readOptionalString(fd, "program"),
    level: readOptionalString(fd, "level"),
    skill: skill as LessonSkill,
    topic: readOptionalString(fd, "topic"),
    order_no: readOptionalInt(fd, "order_no"),
    source_url,
    is_public_warning: readCheckbox(fd, "is_public_warning"),
    ...(metadata ? { metadata } : {}),
  };

  const result = await callCreateLesson(input);
  if (!result.ok) {
    return {
      ok: false,
      kind: result.kind,
      message: result.message,
      fieldErrors: result.fieldErrors,
    };
  }

  // Revalidate cả 2 route quản lý (RLS filter, admin thấy tất cả, teacher thấy
  // lesson mình tạo). Redirect DUY NHẤT theo role của caller — allowlist cứng
  // qua pathForRole; không nhận URL từ client.
  revalidatePath("/admin/lessons");
  revalidatePath("/teacher/lessons");
  redirect(`${guard.ctx.basePath}/${result.data}`);
}

/* -------------------------------------------------------- update_lesson */

export async function updateLessonAction(
  lessonId: string,
  _prev: LessonActionState,
  fd: FormData,
): Promise<LessonActionState> {
  const guard = await requireManager();
  if (!guard.ok) return guard.state;

  if (!isUuid(lessonId)) {
    return { ok: false, kind: "validation_error", message: "Mã bài giảng không hợp lệ." };
  }

  const expectedUpdatedAt = readString(fd, "expected_updated_at");
  if (!expectedUpdatedAt) {
    return {
      ok: false,
      kind: "conflict",
      message: "Thiếu phiên bản. Vui lòng tải lại trang và thử lại.",
    };
  }

  const title = readString(fd, "title").trim();
  const skill = readString(fd, "skill").trim();
  const source_url = readString(fd, "source_url").trim();
  const description = readOptionalString(fd, "description");
  const slug = readString(fd, "slug").trim().toLowerCase();

  const fieldErrors = validateInput({ title, slug, skill, source_url, description });
  if (Object.keys(fieldErrors).length > 0) {
    return {
      ok: false,
      kind: "validation_error",
      message: "Vui lòng kiểm tra các trường được đánh dấu.",
      fieldErrors,
    };
  }

  // Whitelist patch — KHÔNG đưa slug/updated_at vào patch (slug immutable qua RPC).
  const patch: UpdateLessonPatch = {
    title,
    description,
    program: readOptionalString(fd, "program"),
    level: readOptionalString(fd, "level"),
    skill: skill as LessonSkill,
    topic: readOptionalString(fd, "topic"),
    order_no: readOptionalInt(fd, "order_no"),
    source_url,
    is_public_warning: readCheckbox(fd, "is_public_warning"),
  };

  const result = await callUpdateLesson(lessonId, expectedUpdatedAt, patch);
  if (!result.ok) {
    return {
      ok: false,
      kind: result.kind,
      message: result.message,
      fieldErrors: result.fieldErrors,
    };
  }

  revalidatePath("/admin/lessons");
  revalidatePath("/teacher/lessons");
  revalidatePath(`/admin/lessons/${lessonId}`);
  revalidatePath(`/teacher/lessons/${lessonId}`);
  return {
    ok: true,
    kind: "success",
    message: "Đã lưu thay đổi.",
    newUpdatedAt: result.data,
  };
}

/* -------------------------------------------------------- archive_lesson */

export async function archiveLessonAction(lessonId: string): Promise<LessonActionState> {
  const guard = await requireManager();
  if (!guard.ok) return guard.state;

  if (!isUuid(lessonId)) {
    return { ok: false, kind: "validation_error", message: "Mã bài giảng không hợp lệ." };
  }

  const result = await callArchiveLesson(lessonId);
  if (!result.ok) {
    return { ok: false, kind: result.kind, message: result.message };
  }

  revalidatePath("/admin/lessons");
  revalidatePath("/teacher/lessons");
  revalidatePath(`/admin/lessons/${lessonId}`);
  revalidatePath(`/teacher/lessons/${lessonId}`);
  return { ok: true, kind: "success", message: "Đã lưu trữ bài giảng." };
}

/* -------------------------------------------------------- grant_lesson_to_class */

export async function grantLessonToClassAction(
  _prev: LessonActionState,
  fd: FormData,
): Promise<LessonActionState> {
  const guard = await requireManager();
  if (!guard.ok) return guard.state;

  const lessonId = readString(fd, "lesson_id");
  const classId = readString(fd, "class_id").trim();

  if (!isUuid(lessonId))
    return { ok: false, kind: "validation_error", message: "Mã bài giảng không hợp lệ." };
  if (!isUuid(classId))
    return {
      ok: false,
      kind: "validation_error",
      message: "Mã lớp không hợp lệ.",
      fieldErrors: { class_id: "UUID không đúng định dạng." },
    };

  const result = await callGrantLessonToClass(lessonId, classId);
  if (!result.ok) {
    return {
      ok: false,
      kind: result.kind,
      message: result.message,
      fieldErrors: result.fieldErrors,
    };
  }

  revalidatePath(`/admin/lessons/${lessonId}`);
  revalidatePath(`/teacher/lessons/${lessonId}`);
  return { ok: true, kind: "success", createdId: result.data };
}

/* -------------------------------------------------------- revoke_lesson_from_class */

export async function revokeLessonFromClassAction(
  lessonId: string,
  classId: string,
): Promise<LessonActionState> {
  const guard = await requireManager();
  if (!guard.ok) return guard.state;

  if (!isUuid(lessonId) || !isUuid(classId))
    return { ok: false, kind: "validation_error", message: "Mã không hợp lệ." };

  const result = await callRevokeLessonFromClass(lessonId, classId);
  if (!result.ok) {
    return { ok: false, kind: result.kind, message: result.message };
  }

  revalidatePath(`/admin/lessons/${lessonId}`);
  revalidatePath(`/teacher/lessons/${lessonId}`);
  return { ok: true, kind: "success" };
}

/* -------------------------------------------------------- grant_lesson_to_student */

export async function grantLessonToStudentAction(
  _prev: LessonActionState,
  fd: FormData,
): Promise<LessonActionState> {
  const guard = await requireManager();
  if (!guard.ok) return guard.state;

  const lessonId = readString(fd, "lesson_id");
  const studentId = readString(fd, "student_id").trim();

  if (!isUuid(lessonId))
    return { ok: false, kind: "validation_error", message: "Mã bài giảng không hợp lệ." };
  if (!isUuid(studentId))
    return {
      ok: false,
      kind: "validation_error",
      message: "Mã học viên không hợp lệ.",
      fieldErrors: { student_id: "UUID không đúng định dạng." },
    };

  const result = await callGrantLessonToStudent(lessonId, studentId);
  if (!result.ok) {
    return {
      ok: false,
      kind: result.kind,
      message: result.message,
      fieldErrors: result.fieldErrors,
    };
  }

  revalidatePath(`/admin/lessons/${lessonId}`);
  revalidatePath(`/teacher/lessons/${lessonId}`);
  return { ok: true, kind: "success", createdId: result.data };
}

/* -------------------------------------------------------- revoke_lesson_from_student */

export async function revokeLessonFromStudentAction(
  lessonId: string,
  studentId: string,
): Promise<LessonActionState> {
  const guard = await requireManager();
  if (!guard.ok) return guard.state;

  if (!isUuid(lessonId) || !isUuid(studentId))
    return { ok: false, kind: "validation_error", message: "Mã không hợp lệ." };

  const result = await callRevokeLessonFromStudent(lessonId, studentId);
  if (!result.ok) {
    return { ok: false, kind: result.kind, message: result.message };
  }

  revalidatePath(`/admin/lessons/${lessonId}`);
  revalidatePath(`/teacher/lessons/${lessonId}`);
  return { ok: true, kind: "success" };
}
