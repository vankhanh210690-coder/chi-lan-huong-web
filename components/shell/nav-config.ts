import type { Role } from "@/lib/auth/roles";
import { homeForRole as canonicalHomeForRole } from "@/lib/auth/redirect-role";

export interface NavItem {
  href: string;
  label: string;
  short: string;
  mobile: boolean;
}

export const STUDENT_NAV: NavItem[] = [
  { href: "/student", label: "Trang chủ", short: "Trang chủ", mobile: true },
  { href: "/student/assignments", label: "Bài tập", short: "Bài tập", mobile: true },
  { href: "/student/lessons", label: "Bài giảng", short: "Bài giảng", mobile: true },
  { href: "/student/progress", label: "Tiến bộ", short: "Tiến bộ", mobile: true },
  { href: "/student/account", label: "Tài khoản", short: "Tài khoản", mobile: true },
];

export const TEACHER_NAV: NavItem[] = [
  { href: "/teacher", label: "Tổng quan", short: "Tổng quan", mobile: true },
  { href: "/teacher/classes", label: "Lớp học", short: "Lớp", mobile: true },
  { href: "/teacher/assignments", label: "Bài tập", short: "Bài tập", mobile: true },
  { href: "/teacher/review", label: "Chờ duyệt", short: "Chờ duyệt", mobile: true },
  { href: "/teacher/question-bank", label: "Thư viện đề", short: "Thư viện", mobile: false },
  { href: "/teacher/lessons", label: "Bài giảng", short: "Bài giảng", mobile: true },
  { href: "/teacher/reports", label: "Báo cáo", short: "Báo cáo", mobile: false },
];

export const ADMIN_NAV: NavItem[] = [
  { href: "/admin", label: "Tổng quan", short: "Tổng quan", mobile: true },
  { href: "/admin/accounts", label: "Tài khoản", short: "Tài khoản", mobile: true },
  { href: "/admin/classes", label: "Lớp", short: "Lớp", mobile: true },
  { href: "/admin/lessons", label: "Bài giảng", short: "Bài giảng", mobile: true },
  { href: "/admin/ai-credits", label: "Lượt AI", short: "Lượt AI", mobile: true },
  { href: "/admin/review-routing", label: "Điều phối duyệt", short: "Điều phối", mobile: false },
  { href: "/admin/rubrics", label: "Rubric", short: "Rubric", mobile: false },
  { href: "/admin/reports", label: "Báo cáo", short: "Báo cáo", mobile: false },
  { href: "/admin/audit-logs", label: "Nhật ký", short: "Nhật ký", mobile: false },
  { href: "/admin/settings", label: "Cài đặt", short: "Cài đặt", mobile: false },
];

export function navForRole(role: Role): NavItem[] {
  switch (role) {
    case "student":
      return STUDENT_NAV;
    case "teacher":
      return TEACHER_NAV;
    case "admin":
      return ADMIN_NAV;
  }
}

/**
 * Re-export từ `lib/auth/redirect-role` để giữ 1 nguồn duy nhất
 * (Codex S1C vòng 2 — mục 6). Nav chỉ quyết định hiển thị; server guard
 * mới là lớp bảo vệ quyền truy cập cuối cùng.
 */
export const homeForRole = canonicalHomeForRole;
