/**
 * Route quản lý lớp (S2B2) chỉ được truy cập qua admin layout guard.
 *
 * Kiểm tĩnh: `app/(dashboard)/admin/layout.tsx` gọi `requireRole(["admin"], ...)`.
 * Điều đó bảo vệ toàn bộ subtree `admin/*` — student/teacher/anonymous đều bị
 * chuyển đúng nơi (đã có test hành vi ở `s1c-guard-behavior.test.ts`).
 *
 * Test này chống lỡ tay xoá guard hoặc mở allowlist cho role khác trong tương lai.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const LAYOUT = resolve(process.cwd(), "app/(dashboard)/admin/layout.tsx");

describe("admin layout guard — S2B2", () => {
  const content = readFileSync(LAYOUT, "utf8");

  it("gọi requireRole với allowlist chỉ có 'admin'", () => {
    expect(content).toMatch(/requireRole\(\s*\[\s*['"]admin['"]\s*\]/);
  });

  it("không có role khác trong allowlist", () => {
    // Chỉ chấp nhận 1 chuỗi role trong allowlist admin/layout — ["admin"]
    const match = content.match(/requireRole\(\s*\[([^\]]+)\]/);
    expect(match).not.toBeNull();
    const roles = match![1];
    expect(roles).not.toMatch(/teacher|student/);
  });
});
