/**
 * S2C3 UI — assert đủ route được tạo cho 3 vai trò.
 */
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = process.cwd();

const REQUIRED_ROUTES = [
  // Admin
  "app/(dashboard)/admin/lessons/page.tsx",
  "app/(dashboard)/admin/lessons/new/page.tsx",
  "app/(dashboard)/admin/lessons/[lessonId]/page.tsx",
  "app/(dashboard)/admin/lessons/[lessonId]/edit/page.tsx",
  "app/(dashboard)/admin/lessons/actions.ts",
  // Teacher
  "app/(dashboard)/teacher/lessons/page.tsx",
  "app/(dashboard)/teacher/lessons/new/page.tsx",
  "app/(dashboard)/teacher/lessons/[lessonId]/page.tsx",
  "app/(dashboard)/teacher/lessons/[lessonId]/edit/page.tsx",
  "app/(dashboard)/teacher/lessons/actions.ts",
  // Student
  "app/(dashboard)/student/lessons/page.tsx",
  "app/(dashboard)/student/lessons/[lessonId]/page.tsx",
  "app/(dashboard)/student/lessons/actions.ts",
];

const REQUIRED_COMPONENTS = [
  "components/lessons/lesson-card.tsx",
  "components/lessons/lesson-form.tsx",
  "components/lessons/lessons-filter-bar.tsx",
  "components/lessons/lesson-permissions-panel.tsx",
  "components/lessons/confirm-action-button.tsx",
  "components/lessons/open-lesson-button.tsx",
  "components/lessons/grant-permission-form.tsx",
  "components/lessons/pagination.tsx",
  "components/lessons/format.ts",
];

describe("S2C3 UI — routes tồn tại", () => {
  for (const path of REQUIRED_ROUTES) {
    it(`route ${path} tồn tại`, () => {
      expect(existsSync(resolve(ROOT, path)), `Missing: ${path}`).toBe(true);
    });
  }
});

describe("S2C3 UI — components tồn tại", () => {
  for (const path of REQUIRED_COMPONENTS) {
    it(`component ${path} tồn tại`, () => {
      expect(existsSync(resolve(ROOT, path)), `Missing: ${path}`).toBe(true);
    });
  }
});
