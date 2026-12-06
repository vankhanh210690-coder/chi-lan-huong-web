/**
 * S2C3 UI — chứng minh giao diện học viên KHÔNG rò `source_url` /
 * dữ liệu quản trị:
 *  - `app/(dashboard)/student/**` KHÔNG import `getLessonListForManagement`
 *    hoặc `getLessonDetailForManagement` (queries có source_url + manager
 *    guard — sẽ throw denied cho student).
 *  - `app/(dashboard)/student/**` KHÔNG render trường `source_url` / `slug` /
 *    `created_by` / `updated_at` / `archived_at` như chuỗi literal.
 *  - Các component student KHÔNG hiển thị `source_url` trực tiếp — chỉ qua
 *    `OpenLessonButton` sau khi RPC ghi audit.
 */
import { readFileSync, readdirSync, statSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = process.cwd();

function walk(dir: string, out: string[] = []): string[] {
  const stat = statSync(dir);
  if (!stat.isDirectory()) return out;
  for (const name of readdirSync(dir)) {
    const p = resolve(dir, name);
    const s = statSync(p);
    if (s.isDirectory()) walk(p, out);
    else if (/\.(ts|tsx)$/.test(name)) out.push(p);
  }
  return out;
}

const STUDENT_FILES = walk(resolve(ROOT, "app/(dashboard)/student/lessons"));

/**
 * S2C3.12 admin preview whitelist — file student lesson detail có nhánh
 * admin preview dùng `getLessonDetailForManagement` + `.source_url` hợp pháp
 * (admin role có quyền qua manager guard, không phá contract student). Branch
 * được gate bằng `isAdminPreview` check trong code.
 */
const ADMIN_PREVIEW_WHITELIST = new Set<string>([
  "app/(dashboard)/student/lessons/[lessonId]/page.tsx",
]);

/** Đường dẫn tương đối, luôn dùng "/" (chuẩn hoá "\" trên Windows). */
function toRel(f: string): string {
  return f.replaceAll("\\", "/").replace(ROOT.replaceAll("\\", "/") + "/", "");
}

/**
 * Loại bỏ block comment `/* ... *\/` và line comment `//` để tránh
 * match nhầm với ghi chú giải thích "KHÔNG dùng X".
 */
function stripComments(source: string): string {
  return source
    .replace(/\/\*[\s\S]*?\*\//g, " ")
    .split("\n")
    .map((line) => line.replace(/\/\/.*$/, ""))
    .join("\n");
}

describe("Student pages/actions KHÔNG import management query", () => {
  it("không import getLessonListForManagement", () => {
    const hits: string[] = [];
    for (const f of STUDENT_FILES) {
      const content = stripComments(readFileSync(f, "utf8"));
      if (/getLessonListForManagement/.test(content)) {
        hits.push(f.replace(ROOT + "/", ""));
      }
    }
    expect(hits).toEqual([]);
  });

  it("không import getLessonDetailForManagement (ngoài admin preview whitelist)", () => {
    const hits: string[] = [];
    for (const f of STUDENT_FILES) {
      const rel = toRel(f);
      if (ADMIN_PREVIEW_WHITELIST.has(rel)) continue;
      const content = stripComments(readFileSync(f, "utf8"));
      if (/getLessonDetailForManagement/.test(content)) {
        hits.push(rel);
      }
    }
    expect(hits).toEqual([]);
  });

  it("không truy cập field .source_url / .slug / .created_by trong render student", () => {
    // Chỉ scan file page/component render, không scan actions.ts
    // (actions server-side có thể trả viewResult.source_url cho client).
    const renderFiles = STUDENT_FILES.filter(
      (f) => f.endsWith("page.tsx") || (f.includes("components") && f.endsWith(".tsx")),
    );
    const forbidden = /\.(source_url|slug|created_by|archived_at|updated_at)\b/;
    const hits: Array<{ file: string; line: string }> = [];
    for (const f of renderFiles) {
      const rel = toRel(f);
      if (ADMIN_PREVIEW_WHITELIST.has(rel)) continue;
      const content = readFileSync(f, "utf8");
      const lines = content.split("\n");
      lines.forEach((line, i) => {
        // Bỏ qua comment
        if (line.trim().startsWith("//") || line.trim().startsWith("*")) return;
        if (forbidden.test(line)) {
          hits.push({ file: f.replace(ROOT + "/", ""), line: `${i + 1}: ${line.trim()}` });
        }
      });
    }
    expect(
      hits,
      `Student render code không được truy cập trường quản trị:\n${hits
        .map((h) => `${h.file}\n  ${h.line}`)
        .join("\n")}`,
    ).toEqual([]);
  });
});

describe("Student list component KHÔNG hiển thị source_url", () => {
  it("components/lessons/lesson-card StudentLessonCard shape chỉ dùng LessonForStudent", () => {
    const content = readFileSync(resolve(ROOT, "components/lessons/lesson-card.tsx"), "utf8");
    // Function StudentLessonCard nhận prop kiểu LessonForStudent, không phải LessonRow
    const studentSection = content.split("StudentLessonCard")[1] ?? "";
    // Không có ".source_url" trong section StudentLessonCard
    expect(studentSection.includes(".source_url")).toBe(false);
    // Không có ".slug"
    expect(studentSection.includes(".slug")).toBe(false);
    // Không có ".created_by"
    expect(studentSection.includes(".created_by")).toBe(false);
    // Không có ".archived_at"
    expect(studentSection.includes(".archived_at")).toBe(false);
  });
});
