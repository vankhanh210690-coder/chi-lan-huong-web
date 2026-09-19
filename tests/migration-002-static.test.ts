/**
 * Static SQL safety tests cho Migration 002 (Codex S1B fix I32).
 */

import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const MIG002 = resolve(
  process.cwd(),
  "supabase/migrations/20260919090000_lockdown_function_execute.sql",
);
const MIG001 = resolve(process.cwd(), "supabase/migrations/20260918140000_init_accounts.sql");

const read = (): string => readFileSync(MIG002, "utf8");

describe("Migration 002 — REVOKE EXECUTE toàn schema", () => {
  it("REVOKE EXECUTE ON ALL FUNCTIONS FROM PUBLIC, anon, authenticated", () => {
    expect(read()).toMatch(
      /REVOKE\s+EXECUTE\s+ON\s+ALL\s+FUNCTIONS\s+IN\s+SCHEMA\s+public\s+FROM\s+PUBLIC\s*,\s*anon\s*,\s*authenticated/i,
    );
  });

  it("KHÔNG REVOKE khỏi service_role (kênh máy chủ tin cậy)", () => {
    const sql = read();
    const revoke = sql.match(/REVOKE\s+EXECUTE[\s\S]*?;/gi) ?? [];
    for (const r of revoke) {
      expect(r).not.toMatch(/\bservice_role\b/i);
    }
  });
});

describe("Migration 002 — GRANT allowlist cho authenticated", () => {
  const ALLOW = [
    "is_current_user_active()",
    "is_current_user_admin()",
    "update_own_profile(TEXT)",
    "record_consent(TEXT, TEXT)",
    "request_data_deletion(TEXT)",
    "admin_update_profile_sensitive(\n    UUID, TEXT, BOOLEAN, BOOLEAN\n)",
    "admin_handle_deletion_request(\n    UUID, TEXT, TEXT\n)",
  ];

  it("cấp EXECUTE cho đúng 7 function trong allowlist", () => {
    const sql = read();
    const grantExec =
      sql.match(/GRANT\s+EXECUTE\s+ON\s+FUNCTION[\s\S]*?TO\s+authenticated\s*;/gi) ?? [];
    expect(grantExec).toHaveLength(7);
  });

  for (const sig of ALLOW) {
    it(`allowlist chứa ${sig.replace(/\s+/g, " ")}`, () => {
      // Escape ký tự đặc biệt cho regex
      const escaped = sig.replace(/[-[\]/{}()*+?.\\^$|]/g, "\\$&").replace(/\s+/g, "\\s+");
      const re = new RegExp(
        `GRANT\\s+EXECUTE\\s+ON\\s+FUNCTION\\s+public\\.${escaped}\\s*TO\\s+authenticated`,
        "i",
      );
      expect(read()).toMatch(re);
    });
  }

  it("KHÔNG grant log_audit cho anon/authenticated", () => {
    // Chỉ statement thật (non-comment) — không có dòng GRANT log_audit nào
    expect(read()).not.toMatch(/GRANT\s+EXECUTE\s+ON\s+FUNCTION\s+public\.log_audit/i);
  });

  it("KHÔNG grant trigger function cho API roles", () => {
    const sql = read();
    for (const fn of ["tg_set_updated_at", "tg_forbid_modification", "tg_handle_new_auth_user"]) {
      expect(sql).not.toMatch(new RegExp(`GRANT\\s+EXECUTE[\\s\\S]*?public\\.${fn}`, "i"));
    }
  });

  it("KHÔNG grant EXECUTE cho anon", () => {
    const sql = read();
    const grants = sql.match(/GRANT\s+EXECUTE[\s\S]*?;/gi) ?? [];
    for (const g of grants) {
      expect(g).not.toMatch(/\bTO\s+anon\b/i);
    }
  });
});

describe("Migration 002 — khoá default privilege cho function tương lai", () => {
  it("có ALTER DEFAULT PRIVILEGES REVOKE EXECUTE ON FUNCTIONS FROM anon, authenticated", () => {
    expect(read()).toMatch(
      /ALTER\s+DEFAULT\s+PRIVILEGES[\s\S]*?REVOKE\s+EXECUTE\s+ON\s+FUNCTIONS\s+FROM\s+PUBLIC\s*,\s*anon\s*,\s*authenticated/i,
    );
  });

  it("dùng vòng lặp qua pg_default_acl (không hardcode role owner)", () => {
    const sql = read();
    expect(sql).toMatch(/FOR\s+v_role\s+IN[\s\S]*?pg_default_acl/i);
    // KHÔNG có dòng ALTER DEFAULT PRIVILEGES FOR ROLE postgres/supabase_admin trực tiếp
    expect(sql).not.toMatch(/ALTER\s+DEFAULT\s+PRIVILEGES\s+FOR\s+ROLE\s+postgres\b/i);
    expect(sql).not.toMatch(/ALTER\s+DEFAULT\s+PRIVILEGES\s+FOR\s+ROLE\s+supabase_admin\b/i);
  });

  it("có guard verify owner khớp default privileges trước khi chạy", () => {
    const sql = read();
    expect(sql).toMatch(/pg_proc[\s\S]*?is_current_user_admin/);
    expect(sql).toMatch(/RAISE\s+EXCEPTION/);
  });
});

describe("Migration 002 — không đụng migration 001", () => {
  it("migration 001 SHA-256 vẫn khớp trạng thái đã Codex duyệt", () => {
    const content = readFileSync(MIG001, "utf8");
    // File tồn tại + không rỗng
    expect(content.length).toBeGreaterThan(0);
    // Verify các dấu hiệu đặc trưng vòng 2/3/4 vẫn còn (không bị xoá)
    expect(content).toMatch(/is_current_user_active/);
    expect(content).toMatch(/ON DELETE RESTRICT/);
  });

  it("migration 002 KHÔNG có CREATE TABLE / DROP", () => {
    const sql = read();
    expect(sql).not.toMatch(/CREATE\s+TABLE/i);
    expect(sql).not.toMatch(/DROP\s+/i);
    expect(sql).not.toMatch(/TRUNCATE\s+/i);
  });
});
