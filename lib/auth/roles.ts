/**
 * Kiểm tra role của user hiện tại.
 *
 * Nguyên tắc (Codex S1A #4, docs/SECURITY.md §3):
 *  - KHÔNG tin role gửi từ client (JWT payload hoặc header).
 *  - Đọc role từ bảng `profiles` qua Supabase server client — kiểm chứng ở DB.
 *  - Role helper phía DB dùng SECURITY DEFINER + lock search_path (xem
 *    migration 001) — không truy vấn đệ quy trực tiếp trong RLS.
 *  - Không log user id, không log role của user khác.
 */

import "server-only";

import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getCurrentUser } from "@/lib/auth/current-user";

export type Role = "student" | "teacher" | "admin";

const ROLES = new Set<Role>(["student", "teacher", "admin"]);

const isRole = (value: unknown): value is Role =>
  typeof value === "string" && ROLES.has(value as Role);

export async function getCurrentRole(): Promise<Role | null> {
  const user = await getCurrentUser();
  if (!user) return null;

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("profiles")
    .select("role")
    .eq("id", user.id)
    .maybeSingle();

  if (error || !data) return null;
  return isRole(data.role) ? data.role : null;
}

export async function requireRole(...allowed: readonly Role[]): Promise<Role> {
  const role = await getCurrentRole();
  if (!role || !allowed.includes(role)) {
    throw new Error("Không đủ quyền truy cập.");
  }
  return role;
}

export async function isAdmin(): Promise<boolean> {
  return (await getCurrentRole()) === "admin";
}
