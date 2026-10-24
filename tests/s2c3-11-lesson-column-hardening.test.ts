/**
 * S2C3.11 — Lesson column hardening (migration 20261020120000) static shape tests.
 *
 * Mục tiêu: cột nhạy cảm (source_url, slug, created_by, updated_at, archived_at,
 * source_type) KHÔNG được cấp cho role `authenticated` ở lớp DB; management
 * reads của admin/teacher đi qua SECURITY DEFINER RPC thay cho SELECT trực tiếp.
 *
 * Những test này SCAN source + migration SQL. Integration test thực chạy trên
 * Postgres local — xem `tests/pg-local/after.js` + báo cáo
 * `s2c3-11-runtime/local-pg-after.txt` (25/25 PASS).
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

describe("Lesson column hardening — app code uses column-grant + RPC", () => {
  it("getLessonListForStudent dùng .from('lessons') + SELECT LESSON_COLUMNS_FOR_STUDENT (column grant)", () => {
    const src = readFileSync(resolve(ROOT, "lib/lessons/queries.ts"), "utf8");
    expect(
      /getLessonListForStudent[\s\S]{0,800}\.from\(["']lessons["']\)[\s\S]{0,120}LESSON_COLUMNS_FOR_STUDENT/.test(
        src,
      ),
    ).toBe(true);
  });

  it("getLessonListForManagement gọi RPC .rpc('get_lessons_for_management') — không SELECT trực tiếp .from('lessons')", () => {
    const src = readFileSync(resolve(ROOT, "lib/lessons/queries.ts"), "utf8");
    expect(
      /getLessonListForManagement[\s\S]{0,600}\.rpc\(\s*["']get_lessons_for_management["']/.test(
        src,
      ),
    ).toBe(true);
    const mgmtBlock = src.match(
      /export\s+async\s+function\s+getLessonListForManagement[\s\S]*?(?=\n\}\s*\n|\nexport\s)/,
    );
    expect(mgmtBlock).not.toBeNull();
    expect(/\.from\(\s*["']lessons["']\s*\)/.test(mgmtBlock![0])).toBe(false);
  });

  it("getLessonDetailForManagement gọi RPC .rpc('get_lesson_for_management')", () => {
    const src = readFileSync(resolve(ROOT, "lib/lessons/queries.ts"), "utf8");
    expect(
      /getLessonDetailForManagement[\s\S]{0,400}\.rpc\(\s*["']get_lesson_for_management["']/.test(
        src,
      ),
    ).toBe(true);
  });

  it("getLibraryViewForCurrentUser gọi RPC .rpc('library_view_stats_for_current_user') cho stats", () => {
    const src = readFileSync(resolve(ROOT, "lib/library/queries.ts"), "utf8");
    expect(
      /getLibraryViewForCurrentUser[\s\S]{0,800}\.rpc\(\s*["']library_view_stats_for_current_user["']/.test(
        src,
      ),
    ).toBe(true);
  });

  it("lib/library/queries.ts KHÔNG select source_url trực tiếp", () => {
    const src = readFileSync(resolve(ROOT, "lib/library/queries.ts"), "utf8");
    const stripped = stripComments(src);
    expect(/\.select\([^)]*["']source_url["'][^)]*\)/.test(stripped)).toBe(false);
  });

  it("KHÔNG còn tham chiếu các view bị bỏ (lessons_safe / lessons_management)", () => {
    for (const f of SRC_FILES) {
      const src = stripComments(readFileSync(f, "utf8"));
      expect({ file: f, hasSafe: /\blessons_safe\b/.test(src) }).toEqual({
        file: f,
        hasSafe: false,
      });
      expect({ file: f, hasMgmt: /\blessons_management\b/.test(src) }).toEqual({
        file: f,
        hasMgmt: false,
      });
    }
  });
});

describe("Lesson column hardening — migration 20261020120000 shape", () => {
  const migPath = resolve(ROOT, "supabase/migrations/20261020120000_lesson_column_hardening.sql");
  const sql = readFileSync(migPath, "utf8");

  it("REVOKE SELECT ON public.lessons FROM authenticated", () => {
    expect(/REVOKE\s+SELECT\s+ON\s+public\.lessons\s+FROM\s+authenticated/i.test(sql)).toBe(true);
  });

  it("GRANT SELECT (safe cols) ON public.lessons TO authenticated — column-level grant", () => {
    const re =
      /GRANT\s+SELECT\s*\(\s*id,\s*title,\s*description,\s*program,\s*level,\s*skill,\s*topic,\s*order_no,\s*is_public_warning,\s*status,\s*created_at\s*\)\s+ON\s+public\.lessons\s+TO\s+authenticated/i;
    expect(re.test(sql)).toBe(true);
  });

  it("KHÔNG grant cột nhạy cảm (source_url, slug, created_by, updated_at, archived_at, source_type)", () => {
    for (const col of [
      "source_url",
      "slug",
      "created_by",
      "updated_at",
      "archived_at",
      "source_type",
    ]) {
      const grant = new RegExp(`GRANT\\s+SELECT[^;]*\\b${col}\\b[^;]*TO\\s+authenticated`, "i");
      expect({ col, granted: grant.test(sql) }).toEqual({ col, granted: false });
    }
  });

  it("RPC get_lessons_for_management: SECURITY DEFINER + SET search_path + EXECUTE grant", () => {
    const fnBlock = sql.match(
      /CREATE\s+OR\s+REPLACE\s+FUNCTION\s+public\.get_lessons_for_management[\s\S]*?\$\$;/i,
    );
    expect(fnBlock).not.toBeNull();
    const body = fnBlock![0];
    expect(/SECURITY\s+DEFINER/i.test(body)).toBe(true);
    expect(/SET\s+search_path\s*=\s*public,\s*pg_temp/i.test(body)).toBe(true);
    expect(/role\s+NOT\s+IN\s+\(\s*['"]admin['"]\s*,\s*['"]teacher['"]/i.test(body)).toBe(true);
    expect(
      /GRANT\s+EXECUTE\s+ON\s+FUNCTION\s+public\.get_lessons_for_management[\s\S]*?TO\s+authenticated/i.test(
        sql,
      ),
    ).toBe(true);
    expect(
      /REVOKE\s+ALL\s+ON\s+FUNCTION\s+public\.get_lessons_for_management[\s\S]*?FROM\s+PUBLIC/i.test(
        sql,
      ),
    ).toBe(true);
  });

  it("RPC get_lesson_for_management: SECURITY DEFINER + SET search_path + EXECUTE grant", () => {
    const fnBlock = sql.match(
      /CREATE\s+OR\s+REPLACE\s+FUNCTION\s+public\.get_lesson_for_management[\s\S]*?\$\$;/i,
    );
    expect(fnBlock).not.toBeNull();
    const body = fnBlock![0];
    expect(/SECURITY\s+DEFINER/i.test(body)).toBe(true);
    expect(/SET\s+search_path\s*=\s*public,\s*pg_temp/i.test(body)).toBe(true);
    expect(
      /GRANT\s+EXECUTE\s+ON\s+FUNCTION\s+public\.get_lesson_for_management\(UUID\)\s+TO\s+authenticated/i.test(
        sql,
      ),
    ).toBe(true);
  });

  it("RPC library_view_stats_for_current_user: SECURITY DEFINER + SET search_path + EXECUTE grant", () => {
    const fnBlock = sql.match(
      /CREATE\s+OR\s+REPLACE\s+FUNCTION\s+public\.library_view_stats_for_current_user[\s\S]*?\$\$;/i,
    );
    expect(fnBlock).not.toBeNull();
    const body = fnBlock![0];
    expect(/SECURITY\s+DEFINER/i.test(body)).toBe(true);
    expect(/SET\s+search_path\s*=\s*public,\s*pg_temp/i.test(body)).toBe(true);
    expect(
      /GRANT\s+EXECUTE\s+ON\s+FUNCTION\s+public\.library_view_stats_for_current_user\(\)\s+TO\s+authenticated/i.test(
        sql,
      ),
    ).toBe(true);
  });

  it("sanity DO block kiểm has_table_privilege + has_column_privilege + has_function_privilege", () => {
    expect(
      /has_table_privilege\s*\(\s*['"]authenticated['"]\s*,\s*['"]public\.lessons['"]\s*,\s*['"]SELECT['"]\s*\)/i.test(
        sql,
      ),
    ).toBe(true);
    expect(
      /has_column_privilege\s*\(\s*['"]authenticated['"]\s*,\s*['"]public\.lessons['"]\s*,\s*['"]title['"]\s*,\s*['"]SELECT['"]\s*\)/i.test(
        sql,
      ),
    ).toBe(true);
    expect(
      /has_column_privilege\s*\(\s*['"]authenticated['"]\s*,\s*['"]public\.lessons['"]\s*,\s*['"]source_url['"]\s*,\s*['"]SELECT['"]\s*\)/i.test(
        sql,
      ),
    ).toBe(true);
  });

  it("KHÔNG tạo view `security_invoker=false` (tránh bypass RLS qua owner)", () => {
    // Nếu có view ở đây, phải có security_invoker=true. Hiện phương án v2
    // không dùng view nữa, nhưng guard tránh regression.
    const views = sql.match(/CREATE\s+VIEW[\s\S]*?FROM/gi) ?? [];
    for (const v of views) {
      expect(/security_invoker\s*=\s*true/i.test(v)).toBe(true);
    }
  });
});
