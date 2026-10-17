/**
 * Static SQL safety tests cho Migration 010 (Codex S2C3.10 vòng 6 — catalog
 * grants hardening).
 *
 * Migration 010 sửa Medium finding ở DB integration vòng 5:
 *  - Mig 009 chỉ REVOKE ALL FROM PUBLIC, anon (thiếu authenticated).
 *  - Default privileges schema public: `authenticated=arwdDxtm/postgres` →
 *    authenticated tự nhận ALL trên mọi table mới.
 *  - Hậu quả: `has_table_privilege('authenticated', 'learning_resources',
 *    'INSERT')` = TRUE. RLS vẫn block DML nhưng depth defense giảm.
 *
 * Migration 010 (chỉ grants, không RLS/schema/RPC/Auth):
 *  - REVOKE ALL FROM authenticated trên 2 bảng catalog
 *  - Re-GRANT SELECT TO authenticated
 *  - KHÔNG đụng anon/service_role/default privileges toàn schema
 *  - Preflight check 2 bảng tồn tại; fail-closed nếu mig 009 chưa apply
 *
 * File này KHÔNG chạy Postgres — kiểm cấu trúc SQL bằng regex để chứng minh
 * contract trước khi apply. Chạy qua `pnpm test`.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = process.cwd();
const MIG_DIR = resolve(ROOT, "supabase/migrations");
const MIG010 = resolve(MIG_DIR, "20261016090000_catalog_grants_hardening.sql");

const read = (): string => readFileSync(MIG010, "utf8");

describe("Migration 010 — file hợp lệ + preflight", () => {
  const sql = read();

  it("file tồn tại và không rỗng", () => {
    expect(sql.length).toBeGreaterThan(500);
  });

  it("có preflight check 2 bảng catalog tồn tại", () => {
    expect(sql).toMatch(/learning_resources'/);
    expect(sql).toMatch(/learning_resource_variants'/);
    expect(sql).toMatch(/RAISE EXCEPTION 'Migration 010 cần migration 009 apply trước/);
  });
});

describe("Migration 010 — REVOKE + GRANT đúng scope", () => {
  const sql = read();

  it("REVOKE ALL ON public.learning_resources FROM authenticated", () => {
    expect(sql).toMatch(/REVOKE ALL ON public\.learning_resources\s+FROM authenticated/);
  });

  it("REVOKE ALL ON public.learning_resource_variants FROM authenticated", () => {
    expect(sql).toMatch(/REVOKE ALL ON public\.learning_resource_variants\s+FROM authenticated/);
  });

  it("GRANT SELECT ON public.learning_resources TO authenticated", () => {
    expect(sql).toMatch(/GRANT SELECT ON public\.learning_resources\s+TO authenticated/);
  });

  it("GRANT SELECT ON public.learning_resource_variants TO authenticated", () => {
    expect(sql).toMatch(/GRANT SELECT ON public\.learning_resource_variants\s+TO authenticated/);
  });

  it("GRANT chỉ cấp SELECT, không có INSERT/UPDATE/DELETE/ALL", () => {
    // Scan toàn file: không được có GRANT nào khác SELECT
    const grantLines = sql.split("\n").filter((l) => /^\s*GRANT/i.test(l));
    for (const line of grantLines) {
      expect(line).toMatch(/GRANT SELECT/i);
      expect(line).not.toMatch(/GRANT (ALL|INSERT|UPDATE|DELETE|TRUNCATE|REFERENCES|TRIGGER)/i);
    }
  });
});

describe("Migration 010 — KHÔNG đụng scope ngoài grants 2 bảng catalog", () => {
  const sql = read();

  it("KHÔNG có CREATE/ALTER/DROP TABLE", () => {
    expect(sql).not.toMatch(/\bCREATE\s+TABLE\b/i);
    expect(sql).not.toMatch(/\bALTER\s+TABLE\b/i);
    expect(sql).not.toMatch(/\bDROP\s+TABLE\b/i);
  });

  it("KHÔNG có CREATE/DROP POLICY", () => {
    expect(sql).not.toMatch(/\bCREATE\s+POLICY\b/i);
    expect(sql).not.toMatch(/\bDROP\s+POLICY\b/i);
    expect(sql).not.toMatch(/\bALTER\s+POLICY\b/i);
  });

  it("KHÔNG có CREATE/DROP FUNCTION / RPC", () => {
    expect(sql).not.toMatch(/\bCREATE\s+(OR\s+REPLACE\s+)?FUNCTION\b/i);
    expect(sql).not.toMatch(/\bDROP\s+FUNCTION\b/i);
  });

  it("KHÔNG có CREATE/DROP INDEX", () => {
    expect(sql).not.toMatch(/\bCREATE\s+(UNIQUE\s+)?INDEX\b/i);
    expect(sql).not.toMatch(/\bDROP\s+INDEX\b/i);
  });

  it("KHÔNG có CREATE/DROP TRIGGER", () => {
    expect(sql).not.toMatch(/\bCREATE\s+TRIGGER\b/i);
    expect(sql).not.toMatch(/\bDROP\s+TRIGGER\b/i);
  });

  it("KHÔNG đụng DEFAULT PRIVILEGES (schema-wide)", () => {
    expect(sql).not.toMatch(/\bALTER\s+DEFAULT\s+PRIVILEGES\b/i);
  });

  it("KHÔNG có GRANT/REVOKE thao tác trên service_role", () => {
    // Chỉ scan dòng không phải comment (-- hoặc * trong /* */).
    const lines = sql.split("\n").filter((l) => !/^\s*(--|\*)/.test(l));
    const srLines = lines.filter((l) => /\b(REVOKE|GRANT)\b.*\bservice_role\b/i.test(l));
    expect(srLines).toEqual([]);
  });

  it("KHÔNG có GRANT/REVOKE thao tác trên anon (mig 009 đã REVOKE từ anon)", () => {
    // Chỉ scan dòng không phải comment.
    const lines = sql.split("\n").filter((l) => !/^\s*(--|\*)/.test(l));
    const anonLines = lines.filter((l) => /\b(REVOKE|GRANT)\b.*\banon\b/i.test(l));
    expect(anonLines).toEqual([]);
  });

  it("KHÔNG có INSERT/UPDATE/DELETE dữ liệu", () => {
    const dmlLines = sql
      .split("\n")
      .filter((l) => /^\s*(INSERT|UPDATE|DELETE)\s/i.test(l) && !/^\s*--/.test(l));
    expect(dmlLines).toEqual([]);
  });

  it("KHÔNG tạo migration 010 làm student catalog flow (không bàn)", () => {
    // Grants-only migration; không chứa học sinh / student / mapping / LCP / LUP
    expect(sql).not.toMatch(/learning_resource_class_permissions/i);
    expect(sql).not.toMatch(/learning_resource_user_permissions/i);
    // Comment giải thích hợp lý — không được chứa code implement student access
    expect(sql).not.toMatch(/CREATE POLICY.*student/i);
  });
});

describe("Migration 010 — comment update giúp trace lại", () => {
  const sql = read();

  it("COMMENT ON TABLE learning_resources mention migration 010 + SELECT only", () => {
    expect(sql).toMatch(/COMMENT ON TABLE public\.learning_resources IS/);
    expect(sql).toMatch(/[Hh]ardened by migration 010/);
    expect(sql).toMatch(/authenticated có SELECT only|SELECT only.*authenticated/i);
  });

  it("COMMENT ON TABLE learning_resource_variants cũng update", () => {
    expect(sql).toMatch(/COMMENT ON TABLE public\.learning_resource_variants IS/);
  });
});
