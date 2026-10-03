"use server";

/**
 * Server actions cho học viên (S2C3 UI).
 *
 * Chỉ có 1 mutation: `recordLessonView` — gọi RPC `record_lesson_view` để
 * audit lượt xem VÀ nhận `source_url` cho user hiện tại. KHÔNG cho bất kỳ
 * user nào khác gọi thay (RPC tự lấy `auth.uid()`).
 *
 * Nguyên tắc bảo mật:
 *  - Guard: chỉ role `student` active mới đi tiếp. Admin/teacher có luồng
 *    riêng qua detail management (có `source_url`), không đi qua đây.
 *  - Không log `source_url` server-side.
 *  - `viewResult` chỉ tồn tại trong response client sau khi RPC ghi audit.
 */

import { revalidatePath } from "next/cache";

import { getSessionContext } from "@/lib/auth/session-context";
import { callRecordLessonView } from "@/lib/lessons/rpc";
import type { LessonActionState } from "@/lib/lessons/types";

const UUID_RE = /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/;

export async function recordLessonViewAction(lessonId: string): Promise<LessonActionState> {
  const ctx = await getSessionContext();
  if (ctx.status !== "active") {
    return {
      ok: false,
      kind: "denied",
      message: "Phiên đăng nhập không hợp lệ. Vui lòng đăng nhập lại.",
    };
  }
  // Codex vòng 2: `recordLessonView` CHỈ cho role `student`. Teacher/admin có
  // luồng quản lý riêng (`getLessonDetailForManagement`) không cần ghi lượt xem
  // thay học viên. RPC vẫn kiểm quyền nội bộ như lớp bảo vệ thứ hai (fail-closed).
  if (ctx.role !== "student") {
    return {
      ok: false,
      kind: "denied",
      message: "Chức năng ghi lượt xem bài giảng chỉ dành cho học viên.",
    };
  }

  if (typeof lessonId !== "string" || !UUID_RE.test(lessonId)) {
    return {
      ok: false,
      kind: "validation_error",
      message: "Mã bài giảng không hợp lệ.",
    };
  }

  const result = await callRecordLessonView(lessonId);
  if (!result.ok) {
    return {
      ok: false,
      kind: result.kind,
      message: result.message,
    };
  }

  revalidatePath("/student/lessons");
  return {
    ok: true,
    kind: "success",
    viewResult: result.data,
  };
}
