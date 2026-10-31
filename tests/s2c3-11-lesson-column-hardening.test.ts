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

describe("Lesson column hardening — phase 1 (20261020110000) shape", () => {
  const migPath = resolve(
    ROOT,
    "supabase/migrations/20261020110000_lesson_hardening_phase1_rpcs.sql",
  );
  const sql = readFileSync(migPath, "utf8");

  it("Phase 1 KHÔNG REVOKE SELECT trên public.lessons (chỉ additive)", () => {
    // Guard: phase 1 phải giữ nguyên quyền table SELECT để code cũ còn chạy.
    expect(/REVOKE\s+SELECT\s+ON\s+public\.lessons\s+FROM\s+authenticated/i.test(sql)).toBe(false);
  });

  it("Phase 1 KHÔNG cấp column-level SELECT trên public.lessons (để phase 2)", () => {
    expect(/GRANT\s+SELECT\s*\(/i.test(sql)).toBe(false);
  });

  it("RPC get_lessons_for_management: SECURITY DEFINER + SET search_path + role guard + EXECUTE/REVOKE", () => {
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

  it("Phase 1 sanity DO block kiểm 3 RPC có EXECUTE + anon KHÔNG có EXECUTE", () => {
    expect(/has_function_privilege\s*\(\s*['"]authenticated['"]/i.test(sql)).toBe(true);
    expect(/has_function_privilege\s*\(\s*['"]anon['"]/i.test(sql)).toBe(true);
  });

  it("F1: get_lessons_for_management escape ILIKE wildcards (\\, %, _) ngay trong RPC", () => {
    const fnBlock = sql.match(
      /CREATE\s+OR\s+REPLACE\s+FUNCTION\s+public\.get_lessons_for_management[\s\S]*?\$\$;/i,
    );
    expect(fnBlock).not.toBeNull();
    const body = fnBlock![0];

    // Thuật toán escape phải khớp lib/lessons/queries.ts::escapeIlike:
    //   \ → \\,  % → \%,  _ → \_
    // Order quan trọng: backslash trước nhất. Dùng substring check tránh
    // regex escape confusion với 2-tầng backslash (SQL + JS regex).
    const normalized = body.replace(/\s+/g, " ");
    expect(normalized.includes(`replace(p_search, '\\', '\\\\')`)).toBe(true);
    expect(normalized.includes(`'%', '\\%'`)).toBe(true);
    expect(normalized.includes(`'_', '\\_'`)).toBe(true);

    // ILIKE sử dụng biến đã escape (không concat `p_search` thô vào wildcard).
    const ilikeDirectRawSearch = /ILIKE\s+'%'\s*\|\|\s*p_search\s*\|\|\s*'%'/i.test(body);
    expect(ilikeDirectRawSearch).toBe(false);
    const ilikeViaEscaped = /ILIKE\s+'%'\s*\|\|\s*v_search_escaped\s*\|\|\s*'%'/i.test(body);
    expect(ilikeViaEscaped).toBe(true);
  });

  it("F1: TS caller gửi raw p_search (không double-escape)", () => {
    // getLessonListForManagement truyền `filter.search` trực tiếp vào .rpc()
    // → đảm bảo RPC là single escape (không duplicate escape của TS).
    const tsSrc = readFileSync(resolve(ROOT, "lib/lessons/queries.ts"), "utf8");
    const rpcCall = tsSrc.match(
      /\.rpc\(\s*["']get_lessons_for_management["'],\s*\{[\s\S]*?\}\)/,
    );
    expect(rpcCall).not.toBeNull();
    const callBody = rpcCall![0];
    // Phải gửi `filter.search` (hoặc fallback null), không gọi escapeIlike trước.
    expect(/p_search:\s*filter\.search/.test(callBody)).toBe(true);
    expect(/p_search:\s*escapeIlike/.test(callBody)).toBe(false);
    expect(/p_search:\s*buildLessonSearchFilter/.test(callBody)).toBe(false);
  });
});

function stripSqlComments(src: string): string {
  // Dọn SQL line comments (-- …) và block comments (/* … */) để assertion
  // chỉ chạy trên statements thực, không match ví dụ trong recovery guide.
  return src
    .replace(/\/\*[\s\S]*?\*\//g, " ")
    .split("\n")
    .map((line) => line.replace(/--.*$/, ""))
    .join("\n");
}

describe("Lesson column hardening — phase 2 (20261020120000) shape", () => {
  const migPath = resolve(ROOT, "supabase/migrations/20261020120000_lesson_column_hardening.sql");
  const sqlRaw = readFileSync(migPath, "utf8");
  const sql = stripSqlComments(sqlRaw);

  it("Phase 2 REVOKE SELECT ON public.lessons FROM authenticated", () => {
    expect(/REVOKE\s+SELECT\s+ON\s+public\.lessons\s+FROM\s+authenticated/i.test(sql)).toBe(true);
  });

  it("Phase 2 GRANT SELECT (11 safe cols) ON public.lessons TO authenticated", () => {
    const re =
      /GRANT\s+SELECT\s*\(\s*id,\s*title,\s*description,\s*program,\s*level,\s*skill,\s*topic,\s*order_no,\s*is_public_warning,\s*status,\s*created_at\s*\)\s+ON\s+public\.lessons\s+TO\s+authenticated/i;
    expect(re.test(sql)).toBe(true);
  });

  it("Phase 2 KHÔNG grant cột nhạy cảm", () => {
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

  it("Phase 2 KHÔNG CREATE/DROP FUNCTION (chỉ grant changes)", () => {
    expect(/CREATE\s+OR\s+REPLACE\s+FUNCTION/i.test(sql)).toBe(false);
    expect(/DROP\s+FUNCTION/i.test(sql)).toBe(false);
  });

  it("Phase 2 sanity DO kiểm has_table_privilege + has_column_privilege (safe + sensitive)", () => {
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

  it("Phase 2 KHÔNG tạo view security_invoker=false (tránh bypass RLS)", () => {
    const views = sql.match(/CREATE\s+VIEW[\s\S]*?FROM/gi) ?? [];
    for (const v of views) {
      expect(/security_invoker\s*=\s*true/i.test(v)).toBe(true);
    }
  });
});

describe("Lesson column hardening — library_view_stats RPC trong phase 1", () => {
  const phase1Path = resolve(
    ROOT,
    "supabase/migrations/20261020110000_lesson_hardening_phase1_rpcs.sql",
  );
  const sql = readFileSync(phase1Path, "utf8");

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
});
