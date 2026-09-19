/**
 * Static SQL safety tests cho Migration 003 (Codex S1B vòng 3).
 *
 * Migration 003 CHỈ khoá default privileges của owner ứng dụng đã xác minh,
 * dùng aclexplode + role OID (không text/regex) để kiểm hậu kỳ.
 */

import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const MIG003 = resolve(
  process.cwd(),
  "supabase/migrations/20260919120000_verify_app_function_defaults.sql",
);
const MIG001 = resolve(process.cwd(), "supabase/migrations/20260918140000_init_accounts.sql");
const MIG002 = resolve(
  process.cwd(),
  "supabase/migrations/20260919090000_lockdown_function_execute.sql",
);

const read = (): string => readFileSync(MIG003, "utf8");

describe("Migration 003 — verify app owner + khoá default privileges", () => {
  it("khai báo mảng APP_FUNCS đúng 11 function ứng dụng", () => {
    const sql = read();
    for (const fn of [
      "is_current_user_active",
      "is_current_user_admin",
      "update_own_profile",
      "record_consent",
      "request_data_deletion",
      "admin_update_profile_sensitive",
      "admin_handle_deletion_request",
      "log_audit",
      "tg_set_updated_at",
      "tg_forbid_modification",
      "tg_handle_new_auth_user",
    ]) {
      expect(sql).toContain(`'${fn}'`);
    }
  });

  it("kiểm số owner ứng dụng phải = 1 (không hardcode role)", () => {
    const sql = read();
    expect(sql).toMatch(/count\(DISTINCT\s+p\.proowner\)/i);
    expect(sql).toMatch(/v_owner_cnt\s*<>\s*1/);
  });

  it("guard: nếu owner = supabase_admin thì RAISE (không tự xử lý)", () => {
    const sql = read();
    expect(sql).toMatch(/v_owner\s*=\s*'supabase_admin'/);
    expect(sql).toMatch(/RAISE\s+EXCEPTION[\s\S]*?supabase_admin/i);
  });

  it("ALTER DEFAULT PRIVILEGES dùng format(%I, v_owner) — không hardcode", () => {
    const sql = read();
    expect(sql).toMatch(/EXECUTE\s+format\(\s*'ALTER\s+DEFAULT\s+PRIVILEGES\s+FOR\s+ROLE\s+%I/i);
    expect(sql).not.toMatch(/ALTER\s+DEFAULT\s+PRIVILEGES\s+FOR\s+ROLE\s+postgres\b/i);
    expect(sql).not.toMatch(/ALTER\s+DEFAULT\s+PRIVILEGES\s+FOR\s+ROLE\s+supabase_admin\b/i);
  });

  it("REVOKE EXECUTE FROM PUBLIC, anon, authenticated (đúng 3 grantee)", () => {
    expect(read()).toMatch(
      /REVOKE\s+EXECUTE\s+ON\s+FUNCTIONS\s+FROM\s+PUBLIC\s*,\s*anon\s*,\s*authenticated/i,
    );
  });
});

describe("Migration 003 — kiểm hậu kỳ bằng aclexplode + OID", () => {
  it("dùng aclexplode(defaclacl) trên pg_default_acl", () => {
    const sql = read();
    expect(sql).toMatch(/aclexplode\(\s*da\.defaclacl\s*\)/i);
  });

  it("filter theo defaclrole = v_owner_oid (không dùng rolname)", () => {
    const sql = read();
    expect(sql).toMatch(/da\.defaclrole\s*=\s*v_owner_oid/);
  });

  it("lấy OID của anon và authenticated từ pg_roles", () => {
    const sql = read();
    expect(sql).toMatch(
      /SELECT\s+oid\s+INTO\s+v_anon_oid\s+FROM\s+pg_roles\s+WHERE\s+rolname\s*=\s*'anon'/i,
    );
    expect(sql).toMatch(
      /SELECT\s+oid\s+INTO\s+v_auth_oid\s+FROM\s+pg_roles\s+WHERE\s+rolname\s*=\s*'authenticated'/i,
    );
  });

  it("kiểm grantee IN (0, v_anon_oid, v_auth_oid) — 0 = PUBLIC", () => {
    const sql = read();
    expect(sql).toMatch(/grantee\s+IN\s*\(\s*0\s*,\s*v_anon_oid\s*,\s*v_auth_oid\s*\)/i);
  });

  it("nếu v_bad_cnt > 0 → RAISE EXCEPTION (rollback, không WARNING)", () => {
    const sql = read();
    expect(sql).toMatch(/v_bad_cnt\s*>\s*0[\s\S]*?RAISE\s+EXCEPTION/i);
    // KHÔNG có RAISE WARNING để "nuốt" lỗi
    expect(sql).not.toMatch(/RAISE\s+WARNING/i);
  });

  it("KHÔNG dùng text cast / regex trên ACL", () => {
    const sql = read();
    expect(sql).not.toMatch(/defaclacl::text/);
    expect(sql).not.toMatch(/proacl::text/);
    expect(sql).not.toMatch(/~\s*E'\\\\b/);
  });
});

describe("Migration 003 — không phá migration 001/002", () => {
  it("migration 001 có dấu hiệu đặc trưng vẫn còn", () => {
    const c = readFileSync(MIG001, "utf8");
    expect(c).toMatch(/is_current_user_active/);
    expect(c).toMatch(/ON DELETE RESTRICT/);
  });

  it("migration 002 có REVOKE EXECUTE ON ALL FUNCTIONS", () => {
    const c = readFileSync(MIG002, "utf8");
    expect(c).toMatch(/REVOKE\s+EXECUTE\s+ON\s+ALL\s+FUNCTIONS/i);
  });

  it("migration 003 KHÔNG CREATE TABLE / DROP / TRUNCATE", () => {
    const sql = read();
    expect(sql).not.toMatch(/CREATE\s+TABLE/i);
    expect(sql).not.toMatch(/DROP\s+/i);
    expect(sql).not.toMatch(/TRUNCATE\s+/i);
  });

  it("migration 003 CHỈ ALTER DEFAULT PRIVILEGES cho 1 role (app owner)", () => {
    const sql = read();
    // Loại comment SQL để chỉ đếm statement thực
    const stripped = sql
      .split("\n")
      .filter((l) => !l.trimStart().startsWith("--"))
      .join("\n");
    const alters = stripped.match(/ALTER\s+DEFAULT\s+PRIVILEGES/gi) ?? [];
    expect(alters).toHaveLength(1);
  });
});

describe("Migration 003 — không có string matching trong logic kiểm", () => {
  it("count(*) filter dựa trên OID + privilege_type, không dựa trên text", () => {
    const sql = read();
    // Kiểu privilege phải so sánh bằng chuỗi literal 'EXECUTE' — OK
    expect(sql).toMatch(/privilege_type\s*=\s*'EXECUTE'/);
    // Không có regex ~ hoặc LIKE trên cột ACL
    const aclLines = sql
      .split("\n")
      .filter((l) => l.match(/defaclacl|proacl/i))
      .join("\n");
    expect(aclLines).not.toMatch(/::text/);
    expect(aclLines).not.toMatch(/\s~\s/);
    expect(aclLines).not.toMatch(/\bLIKE\b/i);
  });
});
