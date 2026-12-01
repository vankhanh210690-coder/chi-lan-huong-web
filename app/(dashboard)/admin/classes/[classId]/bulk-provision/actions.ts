"use server";

/**
 * Server action: bulk provisioning học viên vào 1 lớp.
 *
 * Luồng xử lý mỗi dòng (per-row best-effort, 1 dòng fail không chặn 41 dòng khác):
 *   1. Tạo auth user qua Supabase Auth Admin API (service_role) — email + password
 *      + email_confirm=true + user_metadata {full_name, must_change_password}.
 *   2. Trigger `tg_handle_new_auth_user` tự tạo profile với role='student', is_active=TRUE.
 *   3. Gọi RPC `add_student(class_id, student_id, student_code?)` qua user session
 *      → audit trail dùng admin's auth.uid() làm actor.
 *
 * Nguyên tắc:
 *   - Chỉ admin active mới gọi được.
 *   - KHÔNG log mật khẩu / email vào console/audit.
 *   - Mật khẩu chỉ trả về client ở response của action này — màn kế tiếp
 *     phải in/copy ngay, không persist server-side.
 *   - Flag `must_change_password` lưu trong user_metadata; Day3-02 sẽ dùng để
 *     ép đổi mật khẩu lần đăng nhập đầu.
 */

import { getSessionContext } from "@/lib/auth/session-context";
import { callAddStudent } from "@/lib/classes/rpc";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import {
  generateInitialPassword,
  parseRosterText,
  type ProvisionedRow,
  type RosterParseError,
} from "@/lib/students/bulk-provision";

const UUID_RE = /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/;

export type BulkProvisionState =
  | { kind: "idle" }
  | {
      kind: "denied";
      message: string;
    }
  | {
      kind: "validation_error";
      message: string;
      errors: RosterParseError[];
    }
  | {
      kind: "success";
      message: string;
      classId: string;
      rows: ProvisionedRow[];
      successCount: number;
      failureCount: number;
    };

export const INITIAL_BULK_STATE: BulkProvisionState = { kind: "idle" };

/* --------------------------------------------------- helpers */

function readString(fd: FormData, key: string): string {
  const v = fd.get(key);
  return typeof v === "string" ? v : "";
}

async function requireAdmin(): Promise<
  { ok: true } | { ok: false; state: Extract<BulkProvisionState, { kind: "denied" }> }
> {
  const ctx = await getSessionContext();
  if (ctx.status !== "active" || ctx.role !== "admin") {
    return {
      ok: false,
      state: {
        kind: "denied",
        message:
          "Chỉ quản trị viên active mới có thể cấp phát hàng loạt học viên. Vui lòng đăng nhập bằng tài khoản admin.",
      },
    };
  }
  return { ok: true };
}

/* --------------------------------------------------- action */

export async function bulkProvisionStudentsAction(
  _prev: BulkProvisionState,
  fd: FormData,
): Promise<BulkProvisionState> {
  const guard = await requireAdmin();
  if (!guard.ok) return guard.state;

  const classId = readString(fd, "class_id").trim();
  const rosterRaw = readString(fd, "roster");

  if (!UUID_RE.test(classId)) {
    return {
      kind: "validation_error",
      message: "Mã lớp không hợp lệ.",
      errors: [],
    };
  }

  const { rows, errors } = parseRosterText(rosterRaw);
  if (rows.length === 0) {
    return {
      kind: "validation_error",
      message: "Không có dòng hợp lệ trong danh sách. Kiểm tra lại format.",
      errors,
    };
  }

  const admin = createSupabaseAdminClient();
  const results: ProvisionedRow[] = [];

  for (const row of rows) {
    const password = generateInitialPassword();

    const { data: created, error: createErr } = await admin.auth.admin.createUser({
      email: row.email,
      password,
      email_confirm: true,
      user_metadata: {
        full_name: row.full_name,
        must_change_password: true,
      },
    });

    if (createErr || !created?.user) {
      // Phân loại: email trùng vs khác.
      const msg = createErr?.message ?? "Không rõ lỗi";
      const isDup = /already registered|duplicate|has been registered|unique/i.test(msg);
      results.push({
        full_name: row.full_name,
        email: row.email,
        password,
        student_code: row.student_code,
        status: isDup ? "duplicate_email" : "auth_error",
        error_message: msg,
      });
      continue;
    }

    const userId = created.user.id;

    // S2C3.12 — set must_change_password=TRUE trên profile (trigger tạo profile
    // với default FALSE). Admin client bypass RLS để UPDATE. Không fail hard
    // nếu UPDATE lỗi — đã có user_metadata flag fallback.
    await admin.from("profiles").update({ must_change_password: true }).eq("id", userId);

    // Gọi add_student qua user session (callAddStudent dùng
    // createSupabaseServerClient) → auth.uid() = admin's uid, _require_admin() pass.
    const membership = await callAddStudent(classId, userId, row.student_code);
    if (!membership.ok) {
      results.push({
        full_name: row.full_name,
        email: row.email,
        password,
        student_code: row.student_code,
        status: "membership_error",
        error_message: membership.message,
      });
      continue;
    }

    results.push({
      full_name: row.full_name,
      email: row.email,
      password,
      student_code: row.student_code,
      status: "success",
    });
  }

  const successCount = results.filter((r) => r.status === "success").length;
  const failureCount = results.length - successCount;

  return {
    kind: "success",
    message: `Hoàn tất: ${successCount} thành công, ${failureCount} thất bại.`,
    classId,
    rows: results,
    successCount,
    failureCount,
  };
}
