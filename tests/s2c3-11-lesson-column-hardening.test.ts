/**
 * S2C3.11 — Lesson column hardening (migration 20261020120000) regression tests.
 *
 * Phạm vi:
 *  - Mọi `.from("lessons")` trong src (lib/ + app/ + components/) phải được
 *    chuyển sang `.from("lessons_safe")` hoặc `.from("lessons_management")`.
 *  - Migration mới PHẢI tồn tại ở `supabase/migrations/` với các yếu tố:
 *    REVOKE SELECT ON public.lessons FROM authenticated;
 *    CREATE VIEW public.lessons_safe (security_invoker=true);
 *    CREATE VIEW public.lessons_management (security_invoker=true + WHERE guard);
 *    GRANT SELECT ON ... TO authenticated.
 *  - View `lessons_safe` KHÔNG được chứa cột nhạy cảm `source_url`, `slug`,
 *    `created_by`, `updated_at`, `archived_at`, `source_type` trong SELECT list.
 *  - View `lessons_management` phải có WHERE guard (admin OR creator) — không
 *    phụ thuộc riêng RLS.
 *  - `getLibraryViewForCurrentUser` đếm `source_url_present` thay cho
 *    `source_url` (không đọc URL thật ở lớp library view).
 *
 * KHÔNG chạy query thật trên DB — assertion ở mức source + schema SQL.
 */
import { readFileSync, readdirSync, statSync } from "node:fs";
import { resolve } from "node:path";

import { describe, expect, it } from "vitest";

const ROOT = process.cwd();

function walk(dir: string, out: string[] = []): string[] {
  try {
    for (const name of readdirSync(dir)) {
      const p = resolve(dir, name);
      const s = statSync(p);
      if (s.isDirectory()) walk(p, out);
      else if (/\.(ts|tsx)$/.test(name)) out.push(p);
    }
  } catch {
    // directory không tồn tại — bỏ qua
  }
  return out;
}

function stripComments(source: string): string {
  return source
    .replace(/\/\*[\s\S]*?\*\//g, " ")
    .split("\n")
    .map((line) => line.replace(/\/\/.*$/, ""))
    .join("\n");
}

const SRC_DIRS = ["lib", "app", "components"].map((d) => resolve(ROOT, d));
const SRC_FILES = SRC_DIRS.flatMap((d) => walk(d));

describe("Lesson column hardening — source code không còn `.from('lessons')`", () => {
  it("không file source nào gọi .from('lessons') trực tiếp (phải dùng view mới)", () => {
    const offenders: Array<{ file: string; line: number; snippet: string }> = [];
    const pattern = /\.from\(\s*["'`]lessons["'`]\s*\)/g;
    for (const f of SRC_FILES) {
      const raw = readFileSync(f, "utf8");
      const stripped = stripComments(raw);
      let m: RegExpExecArray | null;
      while ((m = pattern.exec(stripped)) !== null) {
        const lineNo = stripped.slice(0, m.index).split("\n").length;
        offenders.push({
          file: f.replace(ROOT + "/", ""),
          line: lineNo,
          snippet: stripped.split("\n")[lineNo - 1]?.trim().slice(0, 120) ?? "",
        });
      }
    }
    expect(offenders).toEqual([]);
  });

  it("có ít nhất 1 nơi gọi .from('lessons_safe')", () => {
    const found = SRC_FILES.some((f) =>
      /\.from\(\s*["'`]lessons_safe["'`]\s*\)/.test(readFileSync(f, "utf8")),
    );
    expect(found).toBe(true);
  });

  it("có ít nhất 1 nơi gọi .from('lessons_management')", () => {
    const found = SRC_FILES.some((f) =>
      /\.from\(\s*["'`]lessons_management["'`]\s*\)/.test(readFileSync(f, "utf8")),
    );
    expect(found).toBe(true);
  });
});

describe("Lesson column hardening — library view KHÔNG select source_url thật", () => {
  const libPath = resolve(ROOT, "lib/library/queries.ts");
  const src = readFileSync(libPath, "utf8");

  it("lib/library/queries.ts KHÔNG select('source_url')", () => {
    expect(/\.select\([^)]*["']source_url["'][^)]*\)/.test(src)).toBe(false);
  });

  it("lib/library/queries.ts có select('source_url_present') (boolean)", () => {
    expect(/\.select\([^)]*source_url_present[^)]*\)/.test(src)).toBe(true);
  });
});

describe("Lesson column hardening — migration 20261020120000 đúng shape", () => {
  const migPath = resolve(
    ROOT,
    "supabase/migrations/20261020120000_lesson_column_hardening.sql",
  );
  const sql = readFileSync(migPath, "utf8");

  it("REVOKE SELECT ON public.lessons FROM authenticated", () => {
    expect(
      /REVOKE\s+SELECT\s+ON\s+public\.lessons\s+FROM\s+authenticated/i.test(sql),
    ).toBe(true);
  });

  it("CREATE VIEW public.lessons_safe WITH (security_invoker = true)", () => {
    const re =
      /CREATE\s+VIEW\s+public\.lessons_safe[\s\S]{0,200}security_invoker\s*=\s*true/i;
    expect(re.test(sql)).toBe(true);
  });

  it("CREATE VIEW public.lessons_management WITH (security_invoker = true)", () => {
    const re =
      /CREATE\s+VIEW\s+public\.lessons_management[\s\S]{0,200}security_invoker\s*=\s*true/i;
    expect(re.test(sql)).toBe(true);
  });

  it("lessons_management view có WHERE guard admin OR is_lesson_creator", () => {
    // Tìm block CREATE VIEW ... lessons_management ... đến COMMENT hoặc GRANT
    const blockMatch = sql.match(/CREATE\s+VIEW\s+public\.lessons_management[\s\S]*?(?=COMMENT|GRANT)/i);
    expect(blockMatch).not.toBeNull();
    const block = blockMatch![0];
    expect(/is_current_user_admin\s*\(\s*\)/i.test(block)).toBe(true);
    expect(/is_lesson_creator\s*\(/i.test(block)).toBe(true);
  });

  it("lessons_safe view KHÔNG expose cột nhạy cảm trong projection list", () => {
    const safeBlock = sql.match(
      /CREATE\s+VIEW\s+public\.lessons_safe[\s\S]*?FROM\s+public\.lessons/i,
    );
    expect(safeBlock).not.toBeNull();
    const body = safeBlock![0];

    // Chỉ kiểm tra pattern projection "l.<col>" (alias l) — là cách view
    // thực sự forward dữ liệu. `source_url` trong biểu thức
    // `(l.source_url IS NOT NULL) AS source_url_present` chỉ là input để
    // tính boolean, không được PROJECT ra tên cột.
    for (const col of ["slug", "created_by", "updated_at", "archived_at", "source_type"]) {
      const projection = new RegExp(`\\bl\\.${col}\\b(?!\\s+IS\\s+NOT\\s+NULL)`);
      expect({ col, projected: projection.test(body) }).toEqual({ col, projected: false });
    }

    // `source_url` đặc biệt: cho phép nếu nằm trong biểu thức `(l.source_url IS
    // NOT NULL) AS source_url_present`, cấm nếu project trực tiếp `l.source_url,`.
    const bareSourceUrlProjection = /\bl\.source_url\b(?!\s+IS\s+NOT\s+NULL)/.test(body);
    expect(bareSourceUrlProjection).toBe(false);
  });

  it("GRANT SELECT ON public.lessons_safe TO authenticated", () => {
    expect(
      /GRANT\s+SELECT\s+ON\s+public\.lessons_safe\s+TO\s+authenticated/i.test(sql),
    ).toBe(true);
  });

  it("GRANT SELECT ON public.lessons_management TO authenticated", () => {
    expect(
      /GRANT\s+SELECT\s+ON\s+public\.lessons_management\s+TO\s+authenticated/i.test(
        sql,
      ),
    ).toBe(true);
  });

  it("có sanity DO $$ block kiểm tra has_table_privilege sau REVOKE", () => {
    expect(/has_table_privilege\s*\(\s*['"]authenticated['"]\s*,\s*['"]public\.lessons['"]\s*,\s*['"]SELECT['"]\s*\)/i.test(sql)).toBe(true);
  });
});
