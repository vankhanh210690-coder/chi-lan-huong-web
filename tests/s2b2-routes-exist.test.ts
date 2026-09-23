/**
 * Đảm bảo mọi route S2B2 tồn tại (danh sách, tạo, chi tiết, sửa).
 * Bổ sung cho tests/s1c-shell-routes.test.ts.
 */
import { describe, it, expect } from "vitest";
import { existsSync } from "node:fs";
import { resolve } from "node:path";

const APP = resolve(process.cwd(), "app");

const ROUTES = [
  "(dashboard)/admin/classes/page.tsx",
  "(dashboard)/admin/classes/new/page.tsx",
  "(dashboard)/admin/classes/[classId]/page.tsx",
  "(dashboard)/admin/classes/[classId]/edit/page.tsx",
];

const ACTIONS = [
  "(dashboard)/admin/classes/actions.ts",
  "(dashboard)/admin/classes/candidate-actions.ts",
];

const COMPONENTS = [
  "(dashboard)/admin/classes/_components/classes-filter-bar.tsx",
  "(dashboard)/admin/classes/_components/pagination.tsx",
  "(dashboard)/admin/classes/_components/candidate-picker.tsx",
  "(dashboard)/admin/classes/_components/confirm-action-button.tsx",
  "(dashboard)/admin/classes/new/create-class-form.tsx",
  "(dashboard)/admin/classes/[classId]/edit/edit-class-form.tsx",
];

describe("S2B2 route files tồn tại", () => {
  it.each(ROUTES)("có %s", (r) => {
    expect(existsSync(resolve(APP, r)), `Thiếu ${r}`).toBe(true);
  });
});

describe("S2B2 server actions tồn tại", () => {
  it.each(ACTIONS)("có %s", (a) => {
    expect(existsSync(resolve(APP, a)), `Thiếu ${a}`).toBe(true);
  });
});

describe("S2B2 components tồn tại", () => {
  it.each(COMPONENTS)("có %s", (c) => {
    expect(existsSync(resolve(APP, c)), `Thiếu ${c}`).toBe(true);
  });
});
