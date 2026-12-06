"use server";

/**
 * Server actions cho /admin/accounts.
 *
 * Quy ước:
 *  - Chỉ admin active mới gọi được (`requireAdmin()` qua session RPC).
 *  - Reset password / Tạo user dùng Admin Auth API (service_role); đặt lại
 *    flag `must_change_password=TRUE` → user phải đổi mật khẩu lần đăng nhập
 *    tiếp theo.
 *  - Khoá/mở khoá tài khoản gọi RPC `admin_update_profile_sensitive` (đã có,
 *    audit trail chuẩn). Đổi role cũng dùng RPC đó.
 *  - KHÔNG log mật khẩu vào console/audit. Trả về client qua state transient
 *    (user copy ngay, không persist).
 */

import { revalidatePath } from "next/cache";

import { getSessionContext } from "@/lib/auth/session-context";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { generateInitialPassword } from "@/lib/students/bulk-provision";

import type { AccountActionState, CreateAccountState } from "./types";

const UUID_RE = /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/;
const EMAIL_RE = /^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$/;
const FULL_NAME_MAX = 150;

function readString(fd: FormData, key: string): string {
  const v = fd.get(key);
  return typeof v === "string" ? v : "";
}

async function requireAdminOr(
  msg: string,
): Promise<{ ok: true; adminId: string } | { ok: false; state: AccountActionState }> {
  const ctx = await getSessionContext();
  if (ctx.status !== "active" || ctx.role !== "admin") {
    return { ok: false, state: { kind: "error", message: msg } };
  }
  return { ok: true, adminId: ctx.user.id };
}

/* -------------------------------------------------- reset password */

export async function resetAccountPasswordAction(
  _prev: AccountActionState,
  fd: FormData,
): Promise<AccountActionState> {
  const guard = await requireAdminOr("Chỉ quản trị viên active mới thực hiện được.");
  if (!guard.ok) return guard.state;

  const userId = readString(fd, "user_id").trim();
  if (!UUID_RE.test(userId)) {
    return { kind: "error", message: "Mã người dùng không hợp lệ." };
  }

  const admin = createSupabaseAdminClient();

  // Lấy email để trả cho UI hiển thị (admin copy cho user). Không log email.
  // Schema `auth` không được PostgREST expose → dùng Auth Admin API.
  const { data: authData, error: readErr } = await admin.auth.admin.getUserById(userId);
  if (readErr && readErr.status !== 404) {
    return { kind: "error", message: `Không đọc được tài khoản: ${readErr.message}` };
  }
  const authUser = readErr ? null : authData.user;
  if (!authUser?.email) {
    return { kind: "error", message: "Không tìm thấy tài khoản." };
  }

  const password = generateInitialPassword();

  const { error: updErr } = await admin.auth.admin.updateUserById(userId, {
    password,
    user_metadata: { must_change_password: true },
  });
  if (updErr) {
    return { kind: "error", message: `Đặt lại mật khẩu thất bại: ${updErr.message}` };
  }

  // Đồng bộ flag ở profiles để session gate bắt đổi ngay lần đăng nhập sau.
  await admin.from("profiles").update({ must_change_password: true }).eq("id", userId);

  // Ghi audit (SECURITY DEFINER RPC log_audit không cấp cho authenticated
  // → ghi thẳng bằng admin client bypass RLS).
  await admin.from("audit_logs").insert({
    actor_id: guard.adminId,
    action: "admin_reset_password",
    target_type: "profile",
    target_id: userId,
    meta: {}, // không log email/password
  });

  revalidatePath("/admin/accounts");

  return {
    kind: "success",
    message: "Đã đặt lại mật khẩu. Gửi mật khẩu một lần này cho người dùng qua kênh an toàn.",
    email: authUser.email as string,
    password,
  };
}

/* -------------------------------------------------- toggle active */

export async function toggleAccountActiveAction(
  _prev: AccountActionState,
  fd: FormData,
): Promise<AccountActionState> {
  const guard = await requireAdminOr("Chỉ quản trị viên active mới thực hiện được.");
  if (!guard.ok) return guard.state;

  const userId = readString(fd, "user_id").trim();
  const nextActiveRaw = readString(fd, "next_active").trim();
  if (!UUID_RE.test(userId)) {
    return { kind: "error", message: "Mã người dùng không hợp lệ." };
  }
  if (nextActiveRaw !== "true" && nextActiveRaw !== "false") {
    return { kind: "error", message: "Trạng thái không hợp lệ." };
  }
  if (userId === guard.adminId) {
    return { kind: "error", message: "Không thể tự khoá tài khoản của chính mình." };
  }
  const nextActive = nextActiveRaw === "true";

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.rpc("admin_update_profile_sensitive", {
    p_target_id: userId,
    p_new_role: null,
    p_new_active: nextActive,
    p_new_mfa: null,
  });
  if (error) {
    return { kind: "error", message: `Không cập nhật được: ${error.message}` };
  }

  revalidatePath("/admin/accounts");
  return {
    kind: "success",
    message: nextActive ? "Đã mở khoá tài khoản." : "Đã khoá tài khoản.",
  };
}

/* -------------------------------------------------- change role */

export async function changeAccountRoleAction(
  _prev: AccountActionState,
  fd: FormData,
): Promise<AccountActionState> {
  const guard = await requireAdminOr("Chỉ quản trị viên active mới thực hiện được.");
  if (!guard.ok) return guard.state;

  const userId = readString(fd, "user_id").trim();
  const newRole = readString(fd, "new_role").trim();
  if (!UUID_RE.test(userId)) {
    return { kind: "error", message: "Mã người dùng không hợp lệ." };
  }
  if (newRole !== "student" && newRole !== "teacher" && newRole !== "admin") {
    return { kind: "error", message: "Vai trò không hợp lệ." };
  }
  if (userId === guard.adminId && newRole !== "admin") {
    return { kind: "error", message: "Không thể tự hạ quyền tài khoản admin của chính mình." };
  }

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.rpc("admin_update_profile_sensitive", {
    p_target_id: userId,
    p_new_role: newRole,
    p_new_active: null,
    p_new_mfa: null,
  });
  if (error) {
    return { kind: "error", message: `Không đổi được vai trò: ${error.message}` };
  }

  revalidatePath("/admin/accounts");
  return { kind: "success", message: "Đã cập nhật vai trò." };
}

/* -------------------------------------------------- create account */

export async function createAccountAction(
  _prev: CreateAccountState,
  fd: FormData,
): Promise<CreateAccountState> {
  const ctx = await getSessionContext();
  if (ctx.status !== "active" || ctx.role !== "admin") {
    return {
      kind: "error",
      message: "Chỉ quản trị viên active mới tạo được tài khoản.",
    };
  }

  const fullName = readString(fd, "full_name").trim();
  const email = readString(fd, "email").trim().toLowerCase();
  const role = readString(fd, "role").trim() as "student" | "teacher" | "admin";

  const fieldErrors: Record<string, string> = {};
  if (fullName.length === 0 || fullName.length > FULL_NAME_MAX) {
    fieldErrors.full_name = `Họ tên 1-${FULL_NAME_MAX} ký tự.`;
  }
  if (!EMAIL_RE.test(email)) {
    fieldErrors.email = "Email không hợp lệ.";
  }
  if (role !== "student" && role !== "teacher" && role !== "admin") {
    fieldErrors.role = "Vai trò không hợp lệ.";
  }
  if (Object.keys(fieldErrors).length > 0) {
    return { kind: "error", message: "Dữ liệu chưa hợp lệ.", fieldErrors };
  }

  const admin = createSupabaseAdminClient();
  const password = generateInitialPassword();

  const { data: created, error: createErr } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: {
      full_name: fullName,
      must_change_password: true,
    },
  });

  if (createErr || !created?.user) {
    const msg = createErr?.message ?? "Không rõ lỗi";
    const isDup = /already registered|duplicate|has been registered|unique/i.test(msg);
    return {
      kind: "error",
      message: isDup ? "Email đã được đăng ký." : `Tạo tài khoản thất bại: ${msg}`,
      fieldErrors: isDup ? { email: "Email đã tồn tại." } : undefined,
    };
  }

  const userId = created.user.id;

  // Trigger tạo profile với default role=student; nếu khác → UPDATE qua admin client.
  // Đồng bộ full_name + must_change_password.
  await admin
    .from("profiles")
    .update({
      full_name: fullName,
      must_change_password: true,
    })
    .eq("id", userId);

  if (role !== "student") {
    const supabase = await createSupabaseServerClient();
    const { error: roleErr } = await supabase.rpc("admin_update_profile_sensitive", {
      p_target_id: userId,
      p_new_role: role,
      p_new_active: null,
      p_new_mfa: null,
    });
    if (roleErr) {
      return {
        kind: "error",
        message: `Tạo xong nhưng không đặt được vai trò: ${roleErr.message}`,
      };
    }
  }

  await admin.from("audit_logs").insert({
    actor_id: ctx.user.id,
    action: "admin_create_account",
    target_type: "profile",
    target_id: userId,
    meta: { role }, // không log email
  });

  revalidatePath("/admin/accounts");

  return {
    kind: "success",
    message: "Tạo tài khoản thành công. Gửi mật khẩu một lần này cho người dùng qua kênh an toàn.",
    email,
    password,
    fullName,
    role,
  };
}
