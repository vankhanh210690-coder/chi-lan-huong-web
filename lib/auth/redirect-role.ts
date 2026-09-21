import type { Role } from "./roles";

const ROLE_HOME: Record<Role, string> = {
  student: "/student",
  teacher: "/teacher",
  admin: "/admin",
};

export function homeForRole(role: Role): string {
  return ROLE_HOME[role];
}

/**
 * Kiểm một pathname có nằm trong khu vực của role hay không.
 * (Codex S1C vòng 4 — chỉ dùng `homeForRole()` làm nguồn duy nhất; xoá
 * `ROLE_PREFIXES` cũ vì trùng lặp với `ROLE_HOME`.)
 *
 * Nguyên tắc:
 *  - Tách query và hash trước khi kiểm để tránh false positive.
 *  - Route công khai `/` vẫn được phép cho mọi role.
 *  - Chấp nhận khi `pathname === home` hoặc `pathname.startsWith(home + "/")`
 *    — chặn prefix bug (`/student-evil`, `/administrator`, …).
 */
export function canAccessRoute(role: Role, pathname: string): boolean {
  if (typeof pathname !== "string" || pathname.length === 0) return false;

  // Tách query + hash trước khi so sánh path.
  const hashIdx = pathname.indexOf("#");
  const queryIdx = pathname.indexOf("?");
  const cuts = [hashIdx, queryIdx].filter((i) => i !== -1);
  const pathEnd = cuts.length === 0 ? pathname.length : Math.min(...cuts);
  const p = pathname.slice(0, pathEnd);

  if (p === "/" || p === "") return true;

  const home = homeForRole(role);
  return p === home || p.startsWith(`${home}/`);
}
