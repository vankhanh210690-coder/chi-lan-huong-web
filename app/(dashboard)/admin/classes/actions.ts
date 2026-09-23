"use server";

/**
 * Server actions cho S2B2 — quản lý lớp (admin).
 *
 * Nguyên tắc:
 *  - Chỉ admin đang active mới gọi thành công. Kiểm tra ở tầng action bằng
 *    `requireAdminSession()`; RPC ở DB kiểm lại độc lập.
 *  - Không nhận `actor_id`/`created_by`/`timestamp` từ client. Không ghi
 *    trực tiếp bảng lớp/thành viên.
 *  - Sau mutation thành công, `revalidatePath()` để dữ liệu hiển thị mới.
 *  - Trả `ActionState` để form hiển thị lỗi/kết quả — không throw để tránh
 *    lộ chi tiết nội bộ ra UI.
 */

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { getSessionContext } from "@/lib/auth/session-context";
import {
  callAddStudent,
  callArchiveClass,
  callAssignTeacher,
  callCreateClass,
  callEndMembership,
  callUpdateClass,
  type UpdateClassPatch,
} from "@/lib/classes/rpc";

export type ActionState = {
  ok: boolean;
  message?: string;
  fieldErrors?: Record<string, string>;
  createdId?: string;
};

const UUID_RE = /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/;

const isUuid = (value: string): boolean => UUID_RE.test(value);

async function requireAdminSession(): Promise<{ ok: true } | ActionState> {
  const ctx = await getSessionContext();
  if (ctx.status !== "active" || ctx.role !== "admin") {
    return {
      ok: false,
      message: "Phiên đăng nhập không đủ quyền. Vui lòng đăng nhập lại bằng tài khoản quản trị.",
    };
  }
  return { ok: true };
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

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const isDateString = (value: string): boolean => DATE_RE.test(value);

/* -------------------------------------------------------------------------- */
/* create_class                                                                */
/* -------------------------------------------------------------------------- */

export async function createClassAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const guard = await requireAdminSession();
  if ("ok" in guard && guard.ok !== true) return guard as ActionState;

  const code = readString(fd, "code").trim();
  const name = readString(fd, "name").trim();
  const description = readOptionalString(fd, "description");
  const startRaw = readOptionalString(fd, "start_date");
  const endRaw = readOptionalString(fd, "end_date");

  const fieldErrors: Record<string, string> = {};
  if (code.length === 0) fieldErrors.code = "Vui lòng nhập mã lớp.";
  else if (code.length > 32) fieldErrors.code = "Mã lớp tối đa 32 ký tự.";
  if (name.length === 0) fieldErrors.name = "Vui lòng nhập tên lớp.";
  else if (name.length > 150) fieldErrors.name = "Tên lớp tối đa 150 ký tự.";
  if (description !== null && description.length > 2000) {
    fieldErrors.description = "Mô tả tối đa 2000 ký tự.";
  }
  if (startRaw !== null && !isDateString(startRaw)) {
    fieldErrors.start_date = "Ngày bắt đầu không hợp lệ (YYYY-MM-DD).";
  }
  if (endRaw !== null && !isDateString(endRaw)) {
    fieldErrors.end_date = "Ngày kết thúc không hợp lệ (YYYY-MM-DD).";
  }
  if (
    startRaw !== null &&
    endRaw !== null &&
    isDateString(startRaw) &&
    isDateString(endRaw) &&
    endRaw < startRaw
  ) {
    fieldErrors.end_date = "Ngày kết thúc phải sau hoặc bằng ngày bắt đầu.";
  }
  if (Object.keys(fieldErrors).length > 0) return { ok: false, fieldErrors };

  const result = await callCreateClass({
    code,
    name,
    description,
    start_date: startRaw,
    end_date: endRaw,
  });
  if (!result.ok) return { ok: false, message: result.message };

  revalidatePath("/admin/classes");
  redirect(`/admin/classes/${result.data}`);
}

/* -------------------------------------------------------------------------- */
/* update_class                                                                */
/* -------------------------------------------------------------------------- */

export async function updateClassAction(
  classId: string,
  _prev: ActionState,
  fd: FormData,
): Promise<ActionState> {
  const guard = await requireAdminSession();
  if ("ok" in guard && guard.ok !== true) return guard as ActionState;
  if (!isUuid(classId)) return { ok: false, message: "Mã lớp không hợp lệ." };

  const patch: UpdateClassPatch = {};
  const fieldErrors: Record<string, string> = {};

  const hasName = fd.has("name");
  if (hasName) {
    const nameRaw = readString(fd, "name");
    const name = nameRaw.trim();
    if (name.length === 0) fieldErrors.name = "Tên lớp không được để trống.";
    else if (name.length > 150) fieldErrors.name = "Tên lớp tối đa 150 ký tự.";
    else patch.name = name;
  }

  const hasDesc = fd.has("description");
  if (hasDesc) {
    const raw = readString(fd, "description");
    if (raw.length === 0) {
      patch.description = null;
    } else if (raw.length > 2000) {
      fieldErrors.description = "Mô tả tối đa 2000 ký tự.";
    } else {
      patch.description = raw;
    }
  }

  const hasStart = fd.has("start_date");
  if (hasStart) {
    const raw = readString(fd, "start_date").trim();
    if (raw.length === 0) patch.start_date = null;
    else if (!isDateString(raw)) fieldErrors.start_date = "Ngày bắt đầu không hợp lệ (YYYY-MM-DD).";
    else patch.start_date = raw;
  }

  const hasEnd = fd.has("end_date");
  if (hasEnd) {
    const raw = readString(fd, "end_date").trim();
    if (raw.length === 0) patch.end_date = null;
    else if (!isDateString(raw)) fieldErrors.end_date = "Ngày kết thúc không hợp lệ (YYYY-MM-DD).";
    else patch.end_date = raw;
  }

  if (
    patch.start_date &&
    patch.end_date &&
    typeof patch.start_date === "string" &&
    typeof patch.end_date === "string" &&
    patch.end_date < patch.start_date
  ) {
    fieldErrors.end_date = "Ngày kết thúc phải sau hoặc bằng ngày bắt đầu.";
  }

  if (Object.keys(fieldErrors).length > 0) return { ok: false, fieldErrors };
  if (Object.keys(patch).length === 0) {
    return { ok: true, message: "Không có thay đổi nào để lưu." };
  }

  const result = await callUpdateClass(classId, patch);
  if (!result.ok) return { ok: false, message: result.message };

  revalidatePath("/admin/classes");
  revalidatePath(`/admin/classes/${classId}`);
  redirect(`/admin/classes/${classId}?updated=1`);
}

/* -------------------------------------------------------------------------- */
/* archive_class                                                               */
/* -------------------------------------------------------------------------- */

export async function archiveClassAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const guard = await requireAdminSession();
  if ("ok" in guard && guard.ok !== true) return guard as ActionState;

  const classId = readString(fd, "class_id");
  if (!isUuid(classId)) return { ok: false, message: "Mã lớp không hợp lệ." };

  const result = await callArchiveClass(classId);
  if (!result.ok) return { ok: false, message: result.message };

  revalidatePath("/admin/classes");
  revalidatePath(`/admin/classes/${classId}`);
  return { ok: true, message: "Đã lưu trữ lớp." };
}

/* -------------------------------------------------------------------------- */
/* assign_teacher                                                              */
/* -------------------------------------------------------------------------- */

export async function assignTeacherAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const guard = await requireAdminSession();
  if ("ok" in guard && guard.ok !== true) return guard as ActionState;

  const classId = readString(fd, "class_id");
  const teacherId = readString(fd, "teacher_id");
  if (!isUuid(classId)) return { ok: false, message: "Mã lớp không hợp lệ." };
  if (!isUuid(teacherId)) {
    return { ok: false, fieldErrors: { teacher_id: "Vui lòng chọn giáo viên." } };
  }

  const result = await callAssignTeacher(classId, teacherId);
  if (!result.ok) return { ok: false, message: result.message };

  revalidatePath("/admin/classes");
  revalidatePath(`/admin/classes/${classId}`);
  return { ok: true, message: "Đã phân công giáo viên." };
}

/* -------------------------------------------------------------------------- */
/* add_student                                                                 */
/* -------------------------------------------------------------------------- */

export async function addStudentAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const guard = await requireAdminSession();
  if ("ok" in guard && guard.ok !== true) return guard as ActionState;

  const classId = readString(fd, "class_id");
  const studentId = readString(fd, "student_id");
  if (!isUuid(classId)) return { ok: false, message: "Mã lớp không hợp lệ." };
  if (!isUuid(studentId)) {
    return { ok: false, fieldErrors: { student_id: "Vui lòng chọn học viên." } };
  }

  const result = await callAddStudent(classId, studentId);
  if (!result.ok) return { ok: false, message: result.message };

  revalidatePath("/admin/classes");
  revalidatePath(`/admin/classes/${classId}`);
  return { ok: true, message: "Đã thêm học viên vào lớp." };
}

/* -------------------------------------------------------------------------- */
/* end_membership                                                              */
/* -------------------------------------------------------------------------- */

export async function endMembershipAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const guard = await requireAdminSession();
  if ("ok" in guard && guard.ok !== true) return guard as ActionState;

  const membershipId = readString(fd, "membership_id");
  const classId = readString(fd, "class_id");
  if (!isUuid(membershipId)) return { ok: false, message: "Mã phân công không hợp lệ." };

  const result = await callEndMembership(membershipId);
  if (!result.ok) return { ok: false, message: result.message };

  revalidatePath("/admin/classes");
  if (isUuid(classId)) revalidatePath(`/admin/classes/${classId}`);
  return { ok: true, message: "Đã kết thúc tham gia của thành viên này." };
}
