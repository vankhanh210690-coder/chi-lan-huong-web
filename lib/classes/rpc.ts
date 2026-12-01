/**
 * Wrapper cho 6 RPC quản lý lớp (S2B1).
 *
 * TẤT CẢ dùng `createSupabaseServerClient()` để `auth.uid()` trong RPC là
 * UUID của admin đang đăng nhập. KHÔNG dùng `createSupabaseAdminClient()`
 * (service-role) làm đường ghi — audit sẽ mất `actor_id` thực (SECURITY §3.1g).
 *
 * Mỗi hàm trả `{ ok: true, data }` hoặc `{ ok: false, message }`. Không ném
 * để caller (server action) có thể quyết định điều hướng/hiển thị.
 */

import "server-only";

import { createSupabaseServerClient } from "@/lib/supabase/server";
import { mapPostgresError, mapUnknownError } from "./errors";

export type RpcResult<T> = { ok: true; data: T } | { ok: false; message: string };

interface CreateClassInput {
  code: string;
  name: string;
  description: string | null;
  start_date: string | null;
  end_date: string | null;
}

export async function callCreateClass(input: CreateClassInput): Promise<RpcResult<string>> {
  try {
    const supabase = await createSupabaseServerClient();
    const { data, error } = await supabase.rpc("create_class", {
      p_code: input.code,
      p_name: input.name,
      p_description: input.description,
      p_start_date: input.start_date,
      p_end_date: input.end_date,
    });
    if (error) return { ok: false, message: mapPostgresError(error) };
    if (typeof data !== "string") {
      return { ok: false, message: "Không nhận được mã lớp mới. Vui lòng thử lại." };
    }
    return { ok: true, data };
  } catch (err) {
    return { ok: false, message: mapUnknownError(err) };
  }
}

export type UpdateClassPatch = Partial<{
  name: string;
  description: string | null;
  start_date: string | null;
  end_date: string | null;
}>;

export async function callUpdateClass(
  classId: string,
  patch: UpdateClassPatch,
): Promise<RpcResult<null>> {
  try {
    const supabase = await createSupabaseServerClient();
    const { error } = await supabase.rpc("update_class", {
      p_class_id: classId,
      p_patch: patch as Record<string, unknown>,
    });
    if (error) return { ok: false, message: mapPostgresError(error) };
    return { ok: true, data: null };
  } catch (err) {
    return { ok: false, message: mapUnknownError(err) };
  }
}

export async function callArchiveClass(classId: string): Promise<RpcResult<null>> {
  try {
    const supabase = await createSupabaseServerClient();
    const { error } = await supabase.rpc("archive_class", { p_class_id: classId });
    if (error) return { ok: false, message: mapPostgresError(error) };
    return { ok: true, data: null };
  } catch (err) {
    return { ok: false, message: mapUnknownError(err) };
  }
}

export async function callAssignTeacher(
  classId: string,
  teacherId: string,
): Promise<RpcResult<string>> {
  try {
    const supabase = await createSupabaseServerClient();
    const { data, error } = await supabase.rpc("assign_teacher", {
      p_class_id: classId,
      p_teacher_id: teacherId,
    });
    if (error) return { ok: false, message: mapPostgresError(error) };
    if (typeof data !== "string") {
      return { ok: false, message: "Không nhận được kết quả phân công. Vui lòng thử lại." };
    }
    return { ok: true, data };
  } catch (err) {
    return { ok: false, message: mapUnknownError(err) };
  }
}

export async function callAddStudent(
  classId: string,
  studentId: string,
  studentCode?: string | null,
): Promise<RpcResult<string>> {
  try {
    const supabase = await createSupabaseServerClient();
    const { data, error } = await supabase.rpc("add_student", {
      p_class_id: classId,
      p_student_id: studentId,
      p_student_code: studentCode ?? null,
    });
    if (error) return { ok: false, message: mapPostgresError(error) };
    if (typeof data !== "string") {
      return { ok: false, message: "Không nhận được kết quả thêm học viên. Vui lòng thử lại." };
    }
    return { ok: true, data };
  } catch (err) {
    return { ok: false, message: mapUnknownError(err) };
  }
}

export async function callEndMembership(membershipId: string): Promise<RpcResult<string>> {
  try {
    const supabase = await createSupabaseServerClient();
    const { data, error } = await supabase.rpc("end_membership", {
      p_membership_id: membershipId,
    });
    if (error) return { ok: false, message: mapPostgresError(error) };
    if (typeof data !== "string") {
      return {
        ok: false,
        message: "Không nhận được kết quả kết thúc thành viên. Vui lòng thử lại.",
      };
    }
    return { ok: true, data };
  } catch (err) {
    return { ok: false, message: mapUnknownError(err) };
  }
}
