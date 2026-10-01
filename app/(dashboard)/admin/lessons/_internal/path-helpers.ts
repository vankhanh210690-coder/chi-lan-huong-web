/**
 * Codex vòng 2 mục 1 — path helpers tách ra khỏi `"use server"` file.
 *
 * Next 16 cấm export hàm sync từ file có `"use server"`. Vì cần test allowlist
 * runtime (chứng minh không có prefix giả như `/administrator` hoặc URL
 * external), em tách ra file util pure. Không có "use server" ở đây.
 */

export type ManagerRole = "admin" | "teacher";

export const MANAGER_BASE_PATHS: Record<ManagerRole, "/admin/lessons" | "/teacher/lessons"> = {
  admin: "/admin/lessons",
  teacher: "/teacher/lessons",
};

/**
 * Allowlist cứng: role → basePath. Role không hợp lệ → undefined (TypeScript
 * union sẽ catch ở compile time; runtime check lại ở test để chứng minh
 * attacker không thể inject prefix giả).
 */
export function pathForRole(role: ManagerRole): "/admin/lessons" | "/teacher/lessons" {
  return MANAGER_BASE_PATHS[role];
}
