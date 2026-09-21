import { describe, it, expect } from "vitest";
import {
  STUDENT_NAV,
  TEACHER_NAV,
  ADMIN_NAV,
  navForRole,
  homeForRole,
} from "@/components/shell/nav-config";

describe("Nav config — mobile bottom nav ≤ 5 mục", () => {
  it("student mobile có 5 mục", () => {
    expect(STUDENT_NAV.filter((i) => i.mobile).length).toBe(5);
  });
  it("teacher mobile ≤ 5 mục", () => {
    expect(TEACHER_NAV.filter((i) => i.mobile).length).toBeLessThanOrEqual(5);
  });
  it("admin mobile ≤ 5 mục", () => {
    expect(ADMIN_NAV.filter((i) => i.mobile).length).toBeLessThanOrEqual(5);
  });
});

describe("Nav config — mọi item có label và href hợp lệ", () => {
  const all = [...STUDENT_NAV, ...TEACHER_NAV, ...ADMIN_NAV];
  it.each(all)("$href có label + short", (item) => {
    expect(item.label.length).toBeGreaterThan(0);
    expect(item.short.length).toBeGreaterThan(0);
    expect(item.href.startsWith("/")).toBe(true);
    expect(item.href.startsWith("//")).toBe(false);
  });
});

describe("Nav config — bao phủ đủ route S1C theo Codex", () => {
  it("student có 5 route: trang chủ + assignments + lessons + progress + account", () => {
    const hrefs = STUDENT_NAV.map((i) => i.href);
    expect(hrefs).toEqual([
      "/student",
      "/student/assignments",
      "/student/lessons",
      "/student/progress",
      "/student/account",
    ]);
  });
  it("teacher có 7 route theo đặc tả", () => {
    const hrefs = TEACHER_NAV.map((i) => i.href);
    expect(hrefs).toEqual([
      "/teacher",
      "/teacher/classes",
      "/teacher/assignments",
      "/teacher/review",
      "/teacher/question-bank",
      "/teacher/lessons",
      "/teacher/reports",
    ]);
  });
  it("admin có 9 route theo đặc tả", () => {
    const hrefs = ADMIN_NAV.map((i) => i.href);
    expect(hrefs).toEqual([
      "/admin",
      "/admin/accounts",
      "/admin/classes",
      "/admin/ai-credits",
      "/admin/review-routing",
      "/admin/rubrics",
      "/admin/reports",
      "/admin/audit-logs",
      "/admin/settings",
    ]);
  });
});

describe("Nav config — navForRole trả đúng danh sách", () => {
  it("navForRole('student') === STUDENT_NAV", () => {
    expect(navForRole("student")).toBe(STUDENT_NAV);
  });
  it("navForRole('teacher') === TEACHER_NAV", () => {
    expect(navForRole("teacher")).toBe(TEACHER_NAV);
  });
  it("navForRole('admin') === ADMIN_NAV", () => {
    expect(navForRole("admin")).toBe(ADMIN_NAV);
  });
});

describe("homeForRole (nav-config export) — điểm bắt đầu của mỗi role", () => {
  it("student → /student", () => {
    expect(homeForRole("student")).toBe("/student");
  });
  it("teacher → /teacher", () => {
    expect(homeForRole("teacher")).toBe("/teacher");
  });
  it("admin → /admin", () => {
    expect(homeForRole("admin")).toBe("/admin");
  });
});
