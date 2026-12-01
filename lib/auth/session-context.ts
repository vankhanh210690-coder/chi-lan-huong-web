/**
 * Server-only helper: xác định trạng thái session hiện tại và (nếu login) đọc
 * profile bằng Supabase Admin client — vượt RLS để phân biệt được tài khoản
 * đang bị khoá (`is_active = false`) với tài khoản thiếu hồ sơ.
 *
 * Nguyên tắc (Codex S1C vòng 2 — mục 1):
 *  - LUÔN xác minh phiên bằng `supabase.auth.getUser()` (server client).
 *  - Chỉ sau khi user đã được Auth server xác minh, dùng Admin client để
 *    `SELECT id, role, is_active, full_name FROM profiles WHERE id = user.id`.
 *    UUID lấy đúng từ `getUser()` — KHÔNG nhận từ URL, form, cookie hay
 *    tham số client.
 *  - Service role key ở lại module server-only (guard `"server-only"` +
 *    `typeof window` trong `lib/supabase/admin.ts`).
 *  - Phân biệt rõ 4 trạng thái:
 *      - `anonymous`       : chưa đăng nhập
 *      - `missing-profile` : có user Auth nhưng KHÔNG có profile row
 *      - `inactive`        : có profile và `is_active = false`
 *      - `active`          : profile hợp lệ, role thuộc enum
 *      - `invalid-role`    : profile tồn tại, `is_active=true`, nhưng role
 *                             không thuộc {student,teacher,admin}
 *  - Lỗi database/network KHÔNG được nhận nhầm thành `missing-profile`.
 *    Trong trường hợp lỗi, ném `SessionContextError` để error boundary xử lý;
 *    KHÔNG hiển thị chi tiết cho người dùng.
 */

import "server-only";

import type { User } from "@supabase/supabase-js";

import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { getCurrentUser } from "@/lib/auth/current-user";
import type { Role } from "./roles";

const ROLES = new Set<Role>(["student", "teacher", "admin"]);

export type SessionStatus =
  "anonymous" | "missing-profile" | "inactive" | "invalid-role" | "active";

/**
 * Alias cũ giữ để tương thích với require-session (`signed-out` = `anonymous`).
 * Không dùng ở code mới.
 */
export type LegacySessionStatus =
  "signed-out" | "missing-profile" | "inactive" | "invalid-role" | "ok";

export interface ActiveSession {
  status: "active";
  user: User;
  role: Role;
  fullName: string;
  isActive: true;
  /**
   * S2C3.12 — flag ép đổi mật khẩu lần đầu. Khi TRUE, UI (require-role) sẽ
   * redirect về `/reset-password` trước khi cho vào route khác (trừ bản thân
   * `/reset-password` + `/logout`).
   */
  mustChangePassword: boolean;
}

export interface NonActiveSession {
  status: Exclude<SessionStatus, "active">;
  user: User | null;
}

export type SessionContext = ActiveSession | NonActiveSession;

/**
 * Lỗi an toàn cho error boundary — không chứa chi tiết nội bộ.
 */
export class SessionContextError extends Error {
  readonly reason: "profile_query_failed";
  constructor(reason: "profile_query_failed" = "profile_query_failed") {
    super("Không thể xác định trạng thái tài khoản.");
    this.name = "SessionContextError";
    this.reason = reason;
  }
}

interface ProfileRow {
  id: string;
  role: string | null;
  is_active: boolean | null;
  full_name: string | null;
  must_change_password?: boolean | null;
}

const isRole = (value: unknown): value is Role =>
  typeof value === "string" && ROLES.has(value as Role);

/**
 * Cho phép override cả `getCurrentUser` lẫn `createSupabaseAdminClient` để test.
 * Trong runtime, dùng mặc định — chỉ test bơm implementation.
 *
 * `createAdmin` được khai báo lỏng để test có thể pass một mock nhỏ; runtime
 * luôn dùng `createSupabaseAdminClient` thật.
 */
export interface Deps {
  getUser: typeof getCurrentUser;
  createAdmin: () => unknown;
}

const defaultDeps: Deps = {
  getUser: getCurrentUser,
  createAdmin: createSupabaseAdminClient,
};

interface AdminClientLike {
  from(table: string): {
    select(cols: string): {
      eq(
        col: string,
        value: string,
      ): {
        maybeSingle<T = ProfileRow>(): Promise<{
          data: T | null;
          error: { message: string } | null;
          status?: number;
        }>;
      };
    };
  };
}

export async function getSessionContext(deps: Deps = defaultDeps): Promise<SessionContext> {
  // (1) Verify phiên với Supabase Auth server. Nếu không có user Auth
  //     hợp lệ, coi như anonymous — KHÔNG chạm database.
  const user = await deps.getUser();
  if (!user) return { status: "anonymous", user: null };

  // (2) Đọc profile bằng Admin client — bypass RLS. UUID lấy đúng từ
  //     `user.id` do Auth server trả về; không nhận từ input người dùng.
  const admin = deps.createAdmin() as AdminClientLike;
  const { data, error, status } = await admin
    .from("profiles")
    .select("id, role, is_active, full_name, must_change_password")
    .eq("id", user.id)
    .maybeSingle<ProfileRow>();

  if (error) {
    // Không nhận nhầm lỗi hạ tầng thành "missing-profile".
    // 406 (Not Acceptable) từ PostgREST khi `maybeSingle` có > 1 dòng — với
    // FK PK trên `profiles.id` không thể xảy ra, nhưng nếu có thì đây là bất
    // thường và cần throw để error boundary xử lý.
    void status;
    throw new SessionContextError("profile_query_failed");
  }

  if (!data) {
    return { status: "missing-profile", user };
  }

  if (data.is_active !== true) {
    return { status: "inactive", user };
  }

  if (!isRole(data.role)) {
    return { status: "invalid-role", user };
  }

  return {
    status: "active",
    user,
    role: data.role,
    fullName: data.full_name ?? user.email ?? "Người dùng",
    isActive: true,
    mustChangePassword: data.must_change_password === true,
  };
}

/**
 * Chuyển `SessionContext` sang định dạng cũ `LegacySessionStatus` để các
 * consumer chưa migrate (require-session) dùng tiếp mà không đổi hành vi.
 */
export function toLegacyStatus(ctx: SessionContext): LegacySessionStatus {
  switch (ctx.status) {
    case "anonymous":
      return "signed-out";
    case "active":
      return "ok";
    default:
      return ctx.status;
  }
}
