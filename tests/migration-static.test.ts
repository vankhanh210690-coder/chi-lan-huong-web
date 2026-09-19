/**
 * Static SQL safety tests cho Migration 001 (Codex S1A vòng 2).
 *
 * KHÔNG chạy migration thật lên Supabase remote. Phân tích chuỗi SQL để
 * đảm bảo các bất biến bảo mật.
 */

import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const MIGRATION_PATH = resolve(
  process.cwd(),
  "supabase/migrations/20260918140000_init_accounts.sql",
);

const TABLES = ["profiles", "consent_records", "data_deletion_requests", "audit_logs"] as const;

const readMigration = (): string => readFileSync(MIGRATION_PATH, "utf8");

/**
 * Loại bỏ comment SQL (dòng bắt đầu `--`) trước khi parse, để regex không
 * bị match nhầm nội dung header/mô tả.
 */
const stripComments = (sql: string): string =>
  sql
    .split("\n")
    .map((line) => {
      const idx = line.indexOf("--");
      return idx === -1 ? line : line.slice(0, idx);
    })
    .join("\n");

const policyBlocks = (sql: string): string[] =>
  stripComments(sql).match(/CREATE POLICY[\s\S]*?;/gi) ?? [];

const grantBlocks = (sql: string): string[] => stripComments(sql).match(/GRANT[\s\S]*?;/gi) ?? [];

const functionBlocks = (sql: string): string[] =>
  stripComments(sql).match(/CREATE\s+OR\s+REPLACE\s+FUNCTION[\s\S]*?\$\$;/gi) ?? [];

describe("Migration 001 — RLS bật + FORCE", () => {
  it("bật RLS cho đủ 4 bảng", () => {
    const sql = readMigration();
    for (const t of TABLES) {
      expect(sql).toMatch(
        new RegExp(`ALTER\\s+TABLE\\s+public\\.${t}\\s+ENABLE\\s+ROW\\s+LEVEL\\s+SECURITY`, "i"),
      );
    }
  });

  it("FORCE RLS trên đủ 4 bảng", () => {
    const sql = readMigration();
    for (const t of TABLES) {
      expect(sql).toMatch(
        new RegExp(`ALTER\\s+TABLE\\s+public\\.${t}\\s+FORCE\\s+ROW\\s+LEVEL\\s+SECURITY`, "i"),
      );
    }
  });
});

describe("Migration 001 — policy chỉ SELECT, không có UPDATE/INSERT/DELETE trực tiếp", () => {
  it("không có CREATE POLICY nào target anon hoặc public", () => {
    for (const block of policyBlocks(readMigration())) {
      expect(block).not.toMatch(/\bTO\s+anon\b/i);
      expect(block).not.toMatch(/\bTO\s+public\b/i);
    }
  });

  it("profiles chỉ có policy SELECT (không UPDATE/INSERT/DELETE)", () => {
    const profilesPolicies = policyBlocks(readMigration()).filter((b) =>
      /public\.profiles/i.test(b),
    );
    expect(profilesPolicies.length).toBeGreaterThan(0);
    for (const p of profilesPolicies) {
      expect(p).toMatch(/FOR\s+SELECT/i);
      expect(p).not.toMatch(/FOR\s+UPDATE/i);
      expect(p).not.toMatch(/FOR\s+INSERT/i);
      expect(p).not.toMatch(/FOR\s+DELETE/i);
    }
  });

  it("consent_records chỉ có policy SELECT (không INSERT/UPDATE/DELETE)", () => {
    const consent = policyBlocks(readMigration()).filter((b) => /public\.consent_records/i.test(b));
    expect(consent.length).toBeGreaterThan(0);
    for (const p of consent) {
      expect(p).toMatch(/FOR\s+SELECT/i);
      expect(p).not.toMatch(/FOR\s+INSERT/i);
      expect(p).not.toMatch(/FOR\s+UPDATE/i);
      expect(p).not.toMatch(/FOR\s+DELETE/i);
    }
  });

  it("data_deletion_requests chỉ có policy SELECT", () => {
    const deletion = policyBlocks(readMigration()).filter((b) =>
      /public\.data_deletion_requests/i.test(b),
    );
    expect(deletion.length).toBeGreaterThan(0);
    for (const p of deletion) {
      expect(p).toMatch(/FOR\s+SELECT/i);
      expect(p).not.toMatch(/FOR\s+INSERT/i);
      expect(p).not.toMatch(/FOR\s+UPDATE/i);
      expect(p).not.toMatch(/FOR\s+DELETE/i);
    }
  });

  it("audit_logs chỉ có policy SELECT (admin)", () => {
    const audit = policyBlocks(readMigration()).filter((b) => /public\.audit_logs/i.test(b));
    expect(audit.length).toBeGreaterThan(0);
    for (const p of audit) {
      expect(p).toMatch(/FOR\s+SELECT/i);
      expect(p).not.toMatch(/FOR\s+INSERT/i);
      expect(p).not.toMatch(/FOR\s+UPDATE/i);
      expect(p).not.toMatch(/FOR\s+DELETE/i);
    }
  });
});

describe("Migration 001 — GRANT / REVOKE (mô hình chỉ SELECT cho authenticated)", () => {
  it("REVOKE ALL trên cả 4 bảng cho PUBLIC + anon + authenticated", () => {
    const sql = readMigration();
    for (const t of TABLES) {
      expect(sql).toMatch(
        new RegExp(
          `REVOKE\\s+ALL\\s+ON\\s+public\\.${t}\\s+FROM\\s+PUBLIC,\\s*anon,\\s*authenticated`,
          "i",
        ),
      );
    }
  });

  it("KHÔNG GRANT UPDATE/INSERT/DELETE cho authenticated trên bảng nào", () => {
    const sql = readMigration();
    const grants = grantBlocks(sql).filter((g) =>
      /public\.(profiles|consent_records|data_deletion_requests|audit_logs)/i.test(g),
    );
    expect(grants.length).toBeGreaterThan(0);
    for (const g of grants) {
      expect(g).not.toMatch(/\bUPDATE\b/i);
      expect(g).not.toMatch(/\bINSERT\b/i);
      expect(g).not.toMatch(/\bDELETE\b/i);
    }
  });

  it("chỉ GRANT SELECT cho authenticated trên 4 bảng", () => {
    const sql = readMigration();
    for (const t of TABLES) {
      expect(sql).toMatch(
        new RegExp(`GRANT\\s+SELECT\\s+ON\\s+public\\.${t}\\s+TO\\s+authenticated`, "i"),
      );
    }
  });

  it("không GRANT gì cho anon", () => {
    for (const g of grantBlocks(readMigration())) {
      expect(g).not.toMatch(/\bTO\s+anon\b/i);
    }
  });

  it("không GRANT EXECUTE log_audit cho authenticated (chỉ RPC server gọi)", () => {
    const logAuditGrants = grantBlocks(readMigration()).filter((g) => /log_audit/i.test(g));
    expect(logAuditGrants).toHaveLength(0);
  });
});

describe("Migration 001 — Trigger", () => {
  it("có trigger chặn UPDATE/DELETE consent_records", () => {
    expect(readMigration()).toMatch(
      /CREATE\s+TRIGGER\s+consent_records_immutable[\s\S]*BEFORE\s+UPDATE\s+OR\s+DELETE\s+ON\s+public\.consent_records/i,
    );
  });

  it("có trigger chặn UPDATE/DELETE audit_logs", () => {
    expect(readMigration()).toMatch(
      /CREATE\s+TRIGGER\s+audit_logs_immutable[\s\S]*BEFORE\s+UPDATE\s+OR\s+DELETE\s+ON\s+public\.audit_logs/i,
    );
  });

  it("KHÔNG còn trigger tg_guard_profile_sensitive (đã bỏ theo Codex vòng 2)", () => {
    const sql = readMigration();
    expect(sql).not.toMatch(/tg_guard_profile_sensitive/i);
    expect(sql).not.toMatch(/request\.jwt\.role/i);
  });

  it("trigger tạo profile mới chỉ đọc full_name từ metadata + trim + limit", () => {
    const handler = readMigration().match(
      /CREATE\s+OR\s+REPLACE\s+FUNCTION\s+public\.tg_handle_new_auth_user[\s\S]*?\$\$;/i,
    );
    expect(handler).not.toBeNull();
    const body = handler![0];
    expect(body).not.toMatch(/raw_user_meta_data[^;]*->>'role'/i);
    expect(body).not.toMatch(/raw_user_meta_data[^;]*->>'is_active'/i);
    expect(body).not.toMatch(/raw_user_meta_data[^;]*->>'mfa_enrolled'/i);
    expect(body).not.toMatch(/raw_user_meta_data[^;]*->>'admin'/i);
    expect(body).toMatch(/full_name/i);
    expect(body).toMatch(/btrim/i);
    expect(body).toMatch(/substr\s*\(/i);
  });
});

describe("Migration 001 — Helper trạng thái tài khoản không nhận UUID (Codex vòng 4)", () => {
  it("có is_current_user_active() (không tham số)", () => {
    expect(readMigration()).toMatch(
      /CREATE\s+OR\s+REPLACE\s+FUNCTION\s+public\.is_current_user_active\(\s*\)/i,
    );
  });

  it("is_current_user_active dùng SECURITY DEFINER + SET search_path + REVOKE PUBLIC", () => {
    const sql = readMigration();
    const body = sql.match(
      /CREATE\s+OR\s+REPLACE\s+FUNCTION\s+public\.is_current_user_active\(\)[\s\S]*?\$\$;/i,
    );
    expect(body).not.toBeNull();
    expect(body![0]).toMatch(/SECURITY\s+DEFINER/i);
    expect(body![0]).toMatch(/SET\s+search_path\s*=/i);
    expect(sql).toMatch(/REVOKE\s+ALL\s+ON\s+FUNCTION\s+public\.is_current_user_active\(\)/i);
    expect(sql).toMatch(
      /GRANT\s+EXECUTE\s+ON\s+FUNCTION\s+public\.is_current_user_active\(\)\s+TO\s+authenticated/i,
    );
  });

  it("is_current_user_active KHÔNG nhận UUID (không cho dò trạng thái user khác)", () => {
    expect(readMigration()).not.toMatch(/is_current_user_active\s*\(\s*[A-Za-z_]+\s+UUID/i);
  });

  it("is_current_user_admin YÊU CẦU role='admin' AND is_active=TRUE", () => {
    const body = readMigration().match(
      /CREATE\s+OR\s+REPLACE\s+FUNCTION\s+public\.is_current_user_admin\(\)[\s\S]*?\$\$;/i,
    );
    expect(body).not.toBeNull();
    expect(body![0]).toMatch(/role\s*=\s*'admin'/i);
    expect(body![0]).toMatch(/is_active\s*=\s*(TRUE|true)/);
  });

  it("có is_current_user_admin() (không tham số)", () => {
    expect(readMigration()).toMatch(
      /CREATE\s+OR\s+REPLACE\s+FUNCTION\s+public\.is_current_user_admin\(\s*\)/i,
    );
  });

  it("KHÔNG còn is_admin(UUID)", () => {
    expect(readMigration()).not.toMatch(
      /CREATE\s+OR\s+REPLACE\s+FUNCTION\s+public\.is_admin\s*\(\s*[A-Za-z_]+\s+UUID/i,
    );
  });

  it("KHÔNG còn current_role_of(UUID)", () => {
    expect(readMigration()).not.toMatch(/current_role_of/i);
  });

  it("KHÔNG GRANT is_admin(UUID) cho authenticated", () => {
    const sql = readMigration();
    // Grant should target is_current_user_admin(), not is_admin(UUID).
    expect(sql).not.toMatch(/GRANT\s+EXECUTE\s+ON\s+FUNCTION\s+public\.is_admin\s*\(UUID\)/i);
  });
});

describe("Migration 001 — Policy own kiểm active + RPC user kiểm active (Codex vòng 4)", () => {
  it("policy profiles_select_own có is_current_user_active()", () => {
    const sql = readMigration();
    const p = sql.match(/CREATE\s+POLICY\s+profiles_select_own[\s\S]*?;/i);
    expect(p).not.toBeNull();
    expect(p![0]).toMatch(/is_current_user_active\(\)/i);
  });

  it("policy consent_select_own có is_current_user_active()", () => {
    const sql = readMigration();
    const p = sql.match(/CREATE\s+POLICY\s+consent_select_own[\s\S]*?;/i);
    expect(p).not.toBeNull();
    expect(p![0]).toMatch(/is_current_user_active\(\)/i);
  });

  it("policy deletion_select_own có is_current_user_active()", () => {
    const sql = readMigration();
    const p = sql.match(/CREATE\s+POLICY\s+deletion_select_own[\s\S]*?;/i);
    expect(p).not.toBeNull();
    expect(p![0]).toMatch(/is_current_user_active\(\)/i);
  });

  it("update_own_profile RAISE 'Tài khoản đã bị khóa' khi không active", () => {
    const body = readMigration().match(
      /CREATE\s+OR\s+REPLACE\s+FUNCTION\s+public\.update_own_profile[\s\S]*?\$\$;/i,
    );
    expect(body).not.toBeNull();
    expect(body![0]).toMatch(/is_current_user_active\(\)/i);
    expect(body![0]).toMatch(/Tài khoản đã bị khóa/);
  });

  it("record_consent RAISE 'Tài khoản đã bị khóa' khi không active", () => {
    const body = readMigration().match(
      /CREATE\s+OR\s+REPLACE\s+FUNCTION\s+public\.record_consent[\s\S]*?\$\$;/i,
    );
    expect(body).not.toBeNull();
    expect(body![0]).toMatch(/is_current_user_active\(\)/i);
    expect(body![0]).toMatch(/Tài khoản đã bị khóa/);
  });

  it("request_data_deletion RAISE 'Tài khoản đã bị khóa' khi không active", () => {
    const body = readMigration().match(
      /CREATE\s+OR\s+REPLACE\s+FUNCTION\s+public\.request_data_deletion[\s\S]*?\$\$;/i,
    );
    expect(body).not.toBeNull();
    expect(body![0]).toMatch(/is_current_user_active\(\)/i);
    expect(body![0]).toMatch(/Tài khoản đã bị khóa/);
  });

  it("kiểm active nằm SAU auth.uid IS NULL trong 3 RPC user-facing", () => {
    const sql = readMigration();
    for (const rpc of ["update_own_profile", "record_consent", "request_data_deletion"]) {
      const m = sql.match(new RegExp(`FUNCTION\\s+public\\.${rpc}[\\s\\S]*?\\$\\$;`, "i"));
      expect(m).not.toBeNull();
      const idxAuth = m![0].search(/IF\s+v_uid\s+IS\s+NULL/i);
      const idxActive = m![0].search(/is_current_user_active\(\)/i);
      expect(idxAuth).toBeGreaterThan(-1);
      expect(idxActive).toBeGreaterThan(-1);
      expect(idxActive).toBeGreaterThan(idxAuth);
    }
  });
});

describe("Migration 001 — RPC self-owned (auth.uid + không nhận user_id/timestamp)", () => {
  const rpcBody = (name: string): string => {
    const m = readMigration().match(
      new RegExp(`CREATE\\s+OR\\s+REPLACE\\s+FUNCTION\\s+public\\.${name}[\\s\\S]*?\\$\\$;`, "i"),
    );
    expect(m).not.toBeNull();
    return m![0];
  };

  const rpcSignature = (name: string): string => {
    const body = rpcBody(name);
    // Signature block = from FUNCTION name to $$
    const sig = body.match(new RegExp(`FUNCTION\\s+public\\.${name}\\s*\\(([\\s\\S]*?)\\)`, "i"));
    return sig ? sig[1] : "";
  };

  it("update_own_profile: chỉ nhận p_full_name, dùng auth.uid()", () => {
    expect(rpcSignature("update_own_profile")).toMatch(/p_full_name\s+TEXT/i);
    expect(rpcSignature("update_own_profile")).not.toMatch(/user_id|target_id|uid/i);
    expect(rpcBody("update_own_profile")).toMatch(/auth\.uid\(\)/i);
    // Kiểm ROW_COUNT
    expect(rpcBody("update_own_profile")).toMatch(/GET\s+DIAGNOSTICS[\s\S]*ROW_COUNT/i);
  });

  it("record_consent: KHÔNG nhận user_id hoặc accepted_at từ client", () => {
    const sig = rpcSignature("record_consent");
    expect(sig).toMatch(/p_consent_type\s+TEXT/i);
    expect(sig).toMatch(/p_policy_version\s+TEXT/i);
    expect(sig).not.toMatch(/user_id/i);
    expect(sig).not.toMatch(/accepted_at|timestamp/i);
    expect(rpcBody("record_consent")).toMatch(/auth\.uid\(\)/i);
  });

  it("request_data_deletion: KHÔNG nhận user_id/status/requested_at", () => {
    const sig = rpcSignature("request_data_deletion");
    expect(sig).toMatch(/p_reason\s+TEXT/i);
    expect(sig).not.toMatch(/user_id/i);
    expect(sig).not.toMatch(/status/i);
    expect(sig).not.toMatch(/requested_at|handled_/i);
    expect(rpcBody("request_data_deletion")).toMatch(/auth\.uid\(\)/i);
    expect(rpcBody("request_data_deletion")).toMatch(/'received'/);
  });
});

describe("Migration 001 — Admin RPC kiểm ROW_COUNT + audit sau UPDATE", () => {
  const rpcBody = (name: string): string => {
    const m = readMigration().match(
      new RegExp(`CREATE\\s+OR\\s+REPLACE\\s+FUNCTION\\s+public\\.${name}[\\s\\S]*?\\$\\$;`, "i"),
    );
    expect(m).not.toBeNull();
    return m![0];
  };

  it("admin_update_profile_sensitive: kiểm ROW_COUNT + RAISE nếu 0 + log sau UPDATE", () => {
    const body = rpcBody("admin_update_profile_sensitive");
    expect(body).toMatch(/is_current_user_admin\(\)/i);
    expect(body).toMatch(/GET\s+DIAGNOSTICS[\s\S]*ROW_COUNT/i);
    expect(body).toMatch(/RAISE\s+EXCEPTION\s+'Không tìm thấy profile\./i);
    // audit_logs phải được PERFORM SAU khi UPDATE
    const updateIdx = body.search(/UPDATE\s+public\.profiles/i);
    const logIdx = body.search(/PERFORM\s+public\.log_audit/i);
    expect(logIdx).toBeGreaterThan(updateIdx);
  });

  it("admin_handle_deletion_request: kiểm ROW_COUNT + RAISE nếu 0 + log sau UPDATE", () => {
    const body = rpcBody("admin_handle_deletion_request");
    expect(body).toMatch(/is_current_user_admin\(\)/i);
    expect(body).toMatch(/GET\s+DIAGNOSTICS[\s\S]*ROW_COUNT/i);
    expect(body).toMatch(/RAISE\s+EXCEPTION\s+'Không tìm thấy yêu cầu xoá\./i);
    const updateIdx = body.search(/UPDATE\s+public\.data_deletion_requests/i);
    const logIdx = body.search(/PERFORM\s+public\.log_audit/i);
    expect(logIdx).toBeGreaterThan(updateIdx);
  });

  it("meta audit KHÔNG chứa resolution_note (tránh rò thông tin nhạy cảm)", () => {
    const body = rpcBody("admin_handle_deletion_request");
    expect(body).not.toMatch(/'resolution_note'\s*,/i);
  });
});

describe("Migration 001 — SECURITY DEFINER hygiene", () => {
  it("mọi SECURITY DEFINER function đều SET search_path", () => {
    const definer = functionBlocks(readMigration()).filter((b) => /SECURITY\s+DEFINER/i.test(b));
    expect(definer.length).toBeGreaterThan(0);
    for (const b of definer) {
      expect(b).toMatch(/SET\s+search_path\s*=/i);
    }
  });

  it("mọi function được REVOKE ALL khỏi PUBLIC", () => {
    const sql = readMigration();
    const names = functionBlocks(sql)
      .map((b) => b.match(/CREATE\s+OR\s+REPLACE\s+FUNCTION\s+public\.(\w+)/i)?.[1])
      .filter(Boolean) as string[];
    expect(names.length).toBeGreaterThan(0);
    for (const n of names) {
      expect(sql).toMatch(new RegExp(`REVOKE\\s+ALL\\s+ON\\s+FUNCTION\\s+public\\.${n}`, "i"));
    }
  });
});

describe("Migration 001 — FK không xung đột với bảng immutable (Codex S1A vòng 3)", () => {
  const findTable = (name: string): string => {
    const m = readMigration().match(
      new RegExp(`CREATE\\s+TABLE\\s+public\\.${name}\\s*\\(([\\s\\S]*?)\\)\\s*;`, "i"),
    );
    expect(m).not.toBeNull();
    return m![1];
  };

  it("profiles.id không dùng ON DELETE CASCADE từ auth.users", () => {
    const body = findTable("profiles");
    expect(body).toMatch(/id\s+UUID\s+PRIMARY\s+KEY\s+REFERENCES\s+auth\.users/i);
    expect(body).not.toMatch(/REFERENCES\s+auth\.users\(id\)\s+ON\s+DELETE\s+CASCADE/i);
    expect(body).toMatch(/REFERENCES\s+auth\.users\(id\)\s+ON\s+DELETE\s+RESTRICT/i);
  });

  it("consent_records.user_id (bảng immutable) không dùng CASCADE / SET NULL", () => {
    const body = findTable("consent_records");
    const line = body.match(
      /user_id[\s\S]*?REFERENCES[\s\S]*?ON\s+DELETE\s+(?:CASCADE|RESTRICT|NO\s+ACTION|SET\s+NULL|SET\s+DEFAULT)/i,
    );
    expect(line).not.toBeNull();
    expect(line![0]).toMatch(/ON\s+DELETE\s+(RESTRICT|NO\s+ACTION)/i);
    expect(line![0]).not.toMatch(/CASCADE/i);
    expect(line![0]).not.toMatch(/SET\s+NULL/i);
  });

  it("audit_logs.actor_id (bảng immutable) không dùng CASCADE / SET NULL", () => {
    const body = findTable("audit_logs");
    const line = body.match(
      /actor_id[\s\S]*?REFERENCES[\s\S]*?ON\s+DELETE\s+(?:CASCADE|RESTRICT|NO\s+ACTION|SET\s+NULL|SET\s+DEFAULT)/i,
    );
    expect(line).not.toBeNull();
    expect(line![0]).toMatch(/ON\s+DELETE\s+(RESTRICT|NO\s+ACTION)/i);
    expect(line![0]).not.toMatch(/CASCADE/i);
    expect(line![0]).not.toMatch(/SET\s+NULL/i);
  });

  it("data_deletion_requests.user_id không dùng CASCADE (giữ bằng chứng)", () => {
    const body = findTable("data_deletion_requests");
    const line = body.match(
      /user_id[\s\S]*?REFERENCES[\s\S]*?ON\s+DELETE\s+(?:CASCADE|RESTRICT|NO\s+ACTION|SET\s+NULL|SET\s+DEFAULT)/i,
    );
    expect(line).not.toBeNull();
    expect(line![0]).toMatch(/ON\s+DELETE\s+(RESTRICT|NO\s+ACTION)/i);
    expect(line![0]).not.toMatch(/CASCADE/i);
  });

  it("data_deletion_requests.handled_by được phép SET NULL (không immutable)", () => {
    const body = findTable("data_deletion_requests");
    const line = body.match(
      /handled_by[\s\S]*?REFERENCES[\s\S]*?ON\s+DELETE\s+(?:CASCADE|RESTRICT|NO\s+ACTION|SET\s+NULL|SET\s+DEFAULT)/i,
    );
    expect(line).not.toBeNull();
    expect(line![0]).toMatch(/ON\s+DELETE\s+SET\s+NULL/i);
  });

  it("không tồn tại cơ chế bypass immutable qua JWT/GUC/session flag", () => {
    const sql = readMigration();
    expect(sql).not.toMatch(/current_setting\(\s*'request\.jwt/i);
    expect(sql).not.toMatch(/set_config\(\s*'app\./i);
    expect(sql).not.toMatch(/pg_settings/i);
  });
});

describe("Migration 001 — không đường tắt escalation / hardcode identity", () => {
  it("không có UPDATE profiles SET role='admin' trong migration", () => {
    expect(readMigration()).not.toMatch(
      /UPDATE\s+public\.profiles[\s\S]*?SET[\s\S]*?role\s*=\s*'admin'/i,
    );
  });

  it("không hardcode UUID trong migration", () => {
    expect(readMigration()).not.toMatch(
      /'[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}'/i,
    );
  });

  it("không hardcode email trong migration", () => {
    expect(readMigration()).not.toMatch(/[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/i);
  });

  it("INSERT vào profiles trong trigger không đụng cột role/is_active/mfa", () => {
    const inserts = readMigration().match(/INSERT\s+INTO\s+public\.profiles[\s\S]*?;/gi) ?? [];
    expect(inserts.length).toBeGreaterThan(0);
    for (const ins of inserts) {
      expect(ins).not.toMatch(/\brole\b/i);
      expect(ins).not.toMatch(/\bis_active\b/i);
      expect(ins).not.toMatch(/\bmfa_enrolled\b/i);
    }
  });
});
