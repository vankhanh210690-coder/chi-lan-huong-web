/**
 * Đảm bảo mọi route shell S1C tồn tại (21 route theo Codex mục VIII).
 */
import { describe, it, expect } from "vitest";
import { existsSync } from "node:fs";
import { resolve } from "node:path";

const APP = resolve(process.cwd(), "app");

const ROUTES = [
  "(dashboard)/student/page.tsx",
  "(dashboard)/student/assignments/page.tsx",
  "(dashboard)/student/lessons/page.tsx",
  "(dashboard)/student/progress/page.tsx",
  "(dashboard)/student/account/page.tsx",
  "(dashboard)/teacher/page.tsx",
  "(dashboard)/teacher/classes/page.tsx",
  "(dashboard)/teacher/assignments/page.tsx",
  "(dashboard)/teacher/review/page.tsx",
  "(dashboard)/teacher/question-bank/page.tsx",
  "(dashboard)/teacher/lessons/page.tsx",
  "(dashboard)/teacher/reports/page.tsx",
  "(dashboard)/admin/page.tsx",
  "(dashboard)/admin/accounts/page.tsx",
  "(dashboard)/admin/classes/page.tsx",
  "(dashboard)/admin/ai-credits/page.tsx",
  "(dashboard)/admin/review-routing/page.tsx",
  "(dashboard)/admin/rubrics/page.tsx",
  "(dashboard)/admin/reports/page.tsx",
  "(dashboard)/admin/audit-logs/page.tsx",
  "(dashboard)/admin/settings/page.tsx",
];

const LAYOUTS = [
  "(dashboard)/student/layout.tsx",
  "(dashboard)/teacher/layout.tsx",
  "(dashboard)/admin/layout.tsx",
];

const AUTH_ROUTES = [
  "(auth)/layout.tsx",
  "(auth)/login/page.tsx",
  "(auth)/forgot-password/page.tsx",
  "(auth)/reset-password/page.tsx",
];

const STATUS_ROUTES = [
  "(status)/unauthorized/page.tsx",
  "(status)/account-inactive/page.tsx",
  "(status)/missing-profile/page.tsx",
  "(status)/invalid-role/page.tsx",
];

describe("Shell routes S1C tồn tại đủ", () => {
  it.each(ROUTES)("có %s", (r) => {
    expect(existsSync(resolve(APP, r)), `Thiếu ${r}`).toBe(true);
  });
});

describe("Dashboard layouts (guard role) tồn tại", () => {
  it.each(LAYOUTS)("có %s", (l) => {
    expect(existsSync(resolve(APP, l)), `Thiếu ${l}`).toBe(true);
  });
});

describe("Auth routes tồn tại", () => {
  it.each(AUTH_ROUTES)("có %s", (a) => {
    expect(existsSync(resolve(APP, a)), `Thiếu ${a}`).toBe(true);
  });
});

describe("Status routes tồn tại", () => {
  it.each(STATUS_ROUTES)("có %s", (s) => {
    expect(existsSync(resolve(APP, s)), `Thiếu ${s}`).toBe(true);
  });
});

describe("Auth callback + sign-out route tồn tại", () => {
  it("app/auth/callback/route.ts", () => {
    expect(existsSync(resolve(APP, "auth/callback/route.ts"))).toBe(true);
  });
  it("app/api/auth/sign-out/route.ts", () => {
    expect(existsSync(resolve(APP, "api/auth/sign-out/route.ts"))).toBe(true);
  });
});
