"use client";

/**
 * Cấu hình khung giao diện V3 theo từng không gian (admin · giáo viên ·
 * học viên). Ba không gian dùng chung một bộ shell (sidebar lụa tím, top bar
 * mobile, header trang kem/tím) — chỉ khác nhãn, trang chủ và nhóm danh mục.
 *
 * Context để `AdminPageHeader` (dùng ở mọi trang) biết breadcrumb gốc là
 * "Quản trị", "Giáo viên" hay "Học viên" mà không phải truyền prop.
 */

import { createContext, useContext, type ReactNode } from "react";

import type { Role } from "@/lib/auth/roles";

export interface ShellConfig {
  role: Role;
  /** Trang tổng quan của không gian. */
  homeHref: string;
  /** Gốc breadcrumb ("Quản trị / Tài khoản"). */
  rootLabel: string;
  /** Tên không gian (banner xem thử, aria-label). */
  spaceLabel: string;
  /** Dòng phụ dưới tên trong thẻ người dùng. */
  userRoleLabel: string;
  /** Nhóm danh mục theo thứ tự hiển thị; mục không thuộc nhóm nào → "Khác". */
  navGroups: { label: string; hrefs: string[] }[];
}

export const SHELL_CONFIG: Record<Role, ShellConfig> = {
  admin: {
    role: "admin",
    homeHref: "/admin",
    rootLabel: "Quản trị",
    spaceLabel: "Không gian quản trị",
    userRoleLabel: "Quản trị hệ thống",
    navGroups: [
      { label: "Bắt đầu", hrefs: ["/admin"] },
      { label: "Người dùng", hrefs: ["/admin/accounts", "/admin/classes"] },
      {
        label: "Học & chấm bài",
        hrefs: ["/admin/lessons", "/admin/ai-credits", "/admin/review-routing", "/admin/rubrics"],
      },
      { label: "Hệ thống", hrefs: ["/admin/reports", "/admin/audit-logs", "/admin/settings"] },
    ],
  },
  teacher: {
    role: "teacher",
    homeHref: "/teacher",
    rootLabel: "Giáo viên",
    spaceLabel: "Không gian giáo viên",
    userRoleLabel: "Giáo viên",
    navGroups: [
      { label: "Bắt đầu", hrefs: ["/teacher"] },
      {
        label: "Giảng dạy",
        hrefs: ["/teacher/classes", "/teacher/lessons", "/teacher/question-bank"],
      },
      { label: "Bài tập & chấm", hrefs: ["/teacher/assignments", "/teacher/review"] },
      { label: "Theo dõi", hrefs: ["/teacher/reports"] },
    ],
  },
  student: {
    role: "student",
    homeHref: "/student",
    rootLabel: "Học viên",
    spaceLabel: "Không gian học viên",
    userRoleLabel: "Học viên",
    navGroups: [
      { label: "Bắt đầu", hrefs: ["/student"] },
      {
        label: "Học tập",
        hrefs: ["/student/lessons", "/student/assignments", "/student/progress"],
      },
      { label: "Cá nhân", hrefs: ["/student/account"] },
    ],
  },
};

const ShellConfigContext = createContext<ShellConfig>(SHELL_CONFIG.admin);

export function ShellConfigProvider({ role, children }: { role: Role; children: ReactNode }) {
  return (
    <ShellConfigContext.Provider value={SHELL_CONFIG[role]}>{children}</ShellConfigContext.Provider>
  );
}

export function useShellConfig(): ShellConfig {
  return useContext(ShellConfigContext);
}

export function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}
