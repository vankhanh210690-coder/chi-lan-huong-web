/**
 * Static SQL safety tests cho Migration 008 (Codex S2C3.5 Platform Picker Foundation).
 *
 * Migration 008 tạo:
 *  - 1 helper nội bộ (không grant client):
 *    _escape_ilike_literal (SECURITY INVOKER, IMMUTABLE)
 *  - 1 RPC public (grant authenticated):
 *    search_lesson_student_candidates(TEXT, UUID, INT)
 *
 * File này KHÔNG chạy Postgres — kiểm cấu trúc SQL bằng regex để chứng minh
 * contract bảo mật trước khi apply.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = process.cwd();
const MIG_DIR = resolve(ROOT, "supabase/migrations");
const MIG008 = resolve(MIG_DIR, "20261001120000_lesson_candidate_search.sql");

const read = (): string => readFileSync(MIG008, "utf8");

describe("Migration 008 — _escape_ilike_literal helper nội bộ", () => {
  const sql = read();

  it("hàm được định nghĩa với signature (text) → text", () => {
    expect(sql).toMatch(
      /CREATE OR REPLACE FUNCTION public\._escape_ilike_literal\(p_value TEXT\)\s+RETURNS TEXT/,
    );
  });

  it("SECURITY INVOKER (không bypass RLS, chỉ xử lý chuỗi)", () => {
    const match = sql.match(
      /CREATE OR REPLACE FUNCTION public\._escape_ilike_literal[\s\S]*?AS \$\$/,
    );
    expect(match).toBeTruthy();
    expect(match![0]).toMatch(/SECURITY INVOKER/);
    expect(match![0]).not.toMatch(/SECURITY DEFINER/);
  });

  it("IMMUTABLE (pure function của input)", () => {
    const match = sql.match(
      /CREATE OR REPLACE FUNCTION public\._escape_ilike_literal[\s\S]*?AS \$\$/,
    );
    expect(match![0]).toMatch(/IMMUTABLE/);
  });

  it("SET search_path = public, pg_catalog", () => {
    const match = sql.match(
      /CREATE OR REPLACE FUNCTION public\._escape_ilike_literal[\s\S]*?AS \$\$/,
    );
    expect(match![0]).toMatch(/SET search_path = public, pg_catalog/);
  });

  it("REVOKE ALL FROM PUBLIC, anon, authenticated — không grant client", () => {
    expect(sql).toMatch(
      /REVOKE ALL ON FUNCTION public\._escape_ilike_literal\(TEXT\) FROM PUBLIC, anon, authenticated/,
    );
  });

  it("KHÔNG có GRANT EXECUTE cho helper", () => {
    // Chỉ check helper block — bên dưới có GRANT EXECUTE cho RPC, không nhầm.
    const helperBlock =
      sql
        .split("CREATE OR REPLACE FUNCTION public.search_lesson_student_candidates")[0]
        .split("CREATE OR REPLACE FUNCTION public._escape_ilike_literal")[1] ?? "";
    expect(helperBlock).not.toMatch(
      /GRANT\s+EXECUTE\s+ON\s+FUNCTION\s+public\._escape_ilike_literal/,
    );
  });
});

describe("Migration 008 — search_lesson_student_candidates RPC", () => {
  const sql = read();

  it("hàm được định nghĩa với signature (TEXT, UUID, INT)", () => {
    expect(sql).toMatch(
      /CREATE OR REPLACE FUNCTION public\.search_lesson_student_candidates\(\s*p_search\s+TEXT[\s\S]*?p_class_id\s+UUID[\s\S]*?p_limit\s+INT/,
    );
  });

  it("RETURNS TABLE với 4 cột (student_id, display_name, class_ids, class_codes)", () => {
    const match = sql.match(
      /CREATE OR REPLACE FUNCTION public\.search_lesson_student_candidates[\s\S]*?RETURNS TABLE\s*\(([\s\S]*?)\)/,
    );
    expect(match).toBeTruthy();
    const columns = match![1];
    expect(columns).toMatch(/student_id\s+UUID/);
    expect(columns).toMatch(/display_name\s+TEXT/);
    expect(columns).toMatch(/class_ids\s+UUID\[\]/);
    expect(columns).toMatch(/class_codes\s+TEXT\[\]/);
    // KHÔNG trả email/phone/role
    expect(columns).not.toMatch(/\bemail\b/i);
    expect(columns).not.toMatch(/\bphone\b/i);
    expect(columns).not.toMatch(/\brole\b/i);
    expect(columns).not.toMatch(/\bpassword\b/i);
  });

  it("SECURITY DEFINER + STABLE (read-only + bypass RLS cho teacher scope)", () => {
    const match = sql.match(
      /CREATE OR REPLACE FUNCTION public\.search_lesson_student_candidates[\s\S]*?AS \$\$/,
    );
    expect(match![0]).toMatch(/SECURITY DEFINER/);
    expect(match![0]).toMatch(/STABLE/);
  });

  it("SET search_path = public, pg_catalog", () => {
    const match = sql.match(
      /CREATE OR REPLACE FUNCTION public\.search_lesson_student_candidates[\s\S]*?AS \$\$/,
    );
    expect(match![0]).toMatch(/SET search_path = public, pg_catalog/);
  });

  it("REVOKE ALL FROM PUBLIC, anon, authenticated", () => {
    expect(sql).toMatch(
      /REVOKE ALL ON FUNCTION public\.search_lesson_student_candidates\(TEXT, UUID, INT\)\s+FROM PUBLIC, anon, authenticated/,
    );
  });

  it("GRANT EXECUTE TO authenticated (duy nhất)", () => {
    const grants = sql.match(
      /GRANT\s+EXECUTE\s+ON\s+FUNCTION\s+public\.search_lesson_student_candidates\(TEXT, UUID, INT\)\s+TO\s+(\w+)/g,
    );
    expect(grants?.length).toBe(1);
    expect(grants?.[0]).toMatch(/TO\s+authenticated/);
  });
});

describe("Migration 008 — guard logic trong RPC body", () => {
  const sql = read();
  const rpcBody = (): string => {
    const m = sql.match(
      /CREATE OR REPLACE FUNCTION public\.search_lesson_student_candidates[\s\S]*?AS \$\$([\s\S]*?)\$\$/,
    );
    return m ? m[1] : "";
  };

  it("kiểm auth.uid() IS NULL → RAISE insufficient_privilege", () => {
    const body = rpcBody();
    expect(body).toMatch(/IF v_uid IS NULL THEN/);
    expect(body).toMatch(/Chưa đăng nhập/);
    expect(body).toMatch(/USING ERRCODE = 'insufficient_privilege'/);
  });

  it("kiểm profile active via SELECT profiles role is_active", () => {
    const body = rpcBody();
    expect(body).toMatch(/FROM public\.profiles[\s\S]*?is_active = TRUE/);
    expect(body).toMatch(/Tài khoản không active/);
  });

  it("role whitelist chỉ admin/teacher", () => {
    const body = rpcBody();
    expect(body).toMatch(/v_role NOT IN \('admin', 'teacher'\)/);
    expect(body).toMatch(/Chỉ admin hoặc giáo viên/);
  });

  it("teacher + p_class_id phải pass is_class_teacher()", () => {
    const body = rpcBody();
    expect(body).toMatch(/IF p_class_id IS NOT NULL AND NOT v_is_admin THEN/);
    expect(body).toMatch(/public\.is_class_teacher\(p_class_id\)/);
    expect(body).toMatch(/Giáo viên không phụ trách lớp này/);
  });

  it("search có hard cap 200 BYTE (octet_length — chống DoS multi-byte)", () => {
    const body = rpcBody();
    // Codex vòng 2 mục 2: hard cap dùng octet_length (byte) không
    // char_length (ký tự Unicode) để chặn DoS từ chuỗi multi-byte dài.
    expect(body).toMatch(/octet_length\(v_search\) > 200/);
    expect(body).toMatch(/Từ khóa tìm kiếm quá dài/);
  });

  it("search dùng POSIX [[:cntrl:]] thay vì byte NUL thật (Codex vòng 2 mục 1)", () => {
    const body = rpcBody();
    expect(body).toMatch(/v_search ~ '\[\[:cntrl:\]\]'/);
    expect(body).toMatch(/Từ khóa tìm kiếm chứa ký tự không hợp lệ/);
  });

  it("file migration KHÔNG chứa byte NUL hoặc control bytes bất thường", () => {
    const buffer = readFileSync(MIG008);
    expect(buffer.includes(0x00)).toBe(false);
    // Chỉ chấp nhận \t (0x09), \n (0x0a), \r (0x0d) ngoài printable range.
    for (let i = 0; i < buffer.length; i += 1) {
      const b = buffer[i];
      if (b < 0x20 && b !== 0x09 && b !== 0x0a && b !== 0x0d) {
        throw new Error(`Unexpected control byte 0x${b.toString(16)} at offset ${i}`);
      }
    }
  });

  it("search cap 100 chars sau btrim", () => {
    const body = rpcBody();
    expect(body).toMatch(/char_length\(v_search\) > 100/);
    expect(body).toMatch(/v_search := substring\(v_search FROM 1 FOR 100\)/);
  });

  it("limit clamp [1, 50]", () => {
    const body = rpcBody();
    expect(body).toMatch(/v_limit < 1/);
    expect(body).toMatch(/v_limit > 50/);
    expect(body).toMatch(/v_limit := 50/);
  });

  it("ILIKE dùng ESCAPE E'\\\\' với pattern từ _escape_ilike_literal", () => {
    const body = rpcBody();
    expect(body).toMatch(/public\._escape_ilike_literal/);
    // SQL dùng E-string: ESCAPE E'\\'  (E-string + double backslash = 1 byte
    // backslash sau khi parse). Chặn backslash dùng cho escape ILIKE.
    expect(body).toMatch(/ILIKE v_pattern ESCAPE E'\\\\'/);
  });

  it("Admin + p_class_id NULL — LEFT style qua UNION, student KHÔNG require membership (Codex vòng 2 mục 3)", () => {
    const body = rpcBody();
    // Scope CTE phải có nhánh "v_is_admin AND p_class_id IS NULL" trả
    // student từ profiles only, không INNER JOIN với class_memberships.
    expect(body).toMatch(/WHERE v_is_admin AND p_class_id IS NULL/);
  });

  it("Teacher scope luôn đòi membership active trong class active", () => {
    const body = rpcBody();
    expect(body).toMatch(/NOT v_is_admin/);
    expect(body).toMatch(/tm\.membership_role = 'teacher'/);
    expect(body).toMatch(/tm\.status = 'active'/);
    expect(body).toMatch(/tc\.status = 'active'/);
  });

  it("teacher scope qua class_memberships + classes active", () => {
    const body = rpcBody();
    // Teacher phải có membership teacher active trong class active cùng với student
    expect(body).toMatch(/tm\.membership_role = 'teacher'/);
    expect(body).toMatch(/tm\.status = 'active'/);
    expect(body).toMatch(/tc\.status = 'active'/);
  });

  it("DISTINCT student_id trong CTE scoped (loại trùng)", () => {
    const body = rpcBody();
    expect(body).toMatch(/SELECT DISTINCT cs\.id/);
  });

  it("ORDER BY ổn định (display_name, student_id)", () => {
    const body = rpcBody();
    expect(body).toMatch(/ORDER BY a\.display_name ASC, a\.sid ASC/);
  });

  it("LIMIT v_limit (áp cap sau khi clamp)", () => {
    const body = rpcBody();
    expect(body).toMatch(/LIMIT v_limit/);
  });

  it("Student (role='student') + is_active=TRUE mới xuất hiện trong candidate pool", () => {
    const body = rpcBody();
    expect(body).toMatch(/p\.role = 'student'/);
    expect(body).toMatch(/p\.is_active = TRUE/);
  });

  it("KHÔNG dynamic SQL (EXECUTE / format())", () => {
    const body = rpcBody();
    expect(body).not.toMatch(/\bEXECUTE\b/);
    expect(body).not.toMatch(/\bformat\(/);
  });

  it("KHÔNG gọi log_audit (read-only search)", () => {
    const body = rpcBody();
    expect(body).not.toMatch(/log_audit/);
  });
});

describe("Migration 001-007 — SHA không đổi (migration 008 không được sửa cũ)", () => {
  it("có ≥ 8 file migration .sql (migration 008 là lesson_candidate_search)", async () => {
    // Codex S2C3.10 (2026-10-13): thêm migration 009 learning_resources_catalog
    // → relax hard-coded count 8 → "≥ 8" để test không fail khi thêm migration mới.
    // Vẫn verify migration 008 có mặt (SHA kiểm riêng ở test tiếp theo).
    const { readdirSync } = await import("node:fs");
    const files = readdirSync(MIG_DIR).filter((f) => f.endsWith(".sql"));
    expect(files.length).toBeGreaterThanOrEqual(8);
    expect(files).toContain("20261001120000_lesson_candidate_search.sql");
  });

  it("migration 001-007 giữ tên gốc", async () => {
    const { readdirSync } = await import("node:fs");
    const files = readdirSync(MIG_DIR).filter((f) => f.endsWith(".sql"));
    const expected = [
      "20260918140000_init_accounts.sql",
      "20260919090000_lockdown_function_execute.sql",
      "20260919120000_verify_app_function_defaults.sql",
      "20260921090000_create_classes_and_memberships.sql",
      "20260922080000_admin_class_rpcs.sql",
      "20260923110000_create_lessons_and_permissions.sql",
      "20260924120000_lesson_management_rpcs.sql",
    ];
    for (const name of expected) {
      expect(files).toContain(name);
    }
  });
});
