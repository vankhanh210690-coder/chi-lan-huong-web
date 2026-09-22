/**
 * Static SQL safety tests cho Migration 005 (Codex S2B1 vòng 1).
 *
 * Migration 005 tạo 6 RPC admin quản lý lớp + audit:
 *   - create_class, update_class, archive_class
 *   - assign_teacher, add_student, end_membership
 * Plus 1 helper nội bộ `_require_admin()`.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = process.cwd();
const MIG_DIR = resolve(ROOT, "supabase/migrations");
const MIG005 = resolve(MIG_DIR, "20260922080000_admin_class_rpcs.sql");
const MIG001 = resolve(MIG_DIR, "20260918140000_init_accounts.sql");
const MIG004 = resolve(MIG_DIR, "20260921090000_create_classes_and_memberships.sql");

const read = (): string => readFileSync(MIG005, "utf8");

const RPCS: Array<{ name: string; signature: string }> = [
  { name: "create_class", signature: "TEXT, TEXT, TEXT, DATE, DATE" },
  { name: "update_class", signature: "UUID, JSONB" },
  { name: "archive_class", signature: "UUID" },
  { name: "assign_teacher", signature: "UUID, UUID" },
  { name: "add_student", signature: "UUID, UUID" },
  { name: "end_membership", signature: "UUID" },
];

describe("Migration 005 — cấu trúc chung của 6 RPC", () => {
  it.each(RPCS)("$name có SECURITY DEFINER + SET search_path = public, pg_catalog", ({ name }) => {
    const sql = read();
    const pattern = new RegExp(
      `CREATE\\s+OR\\s+REPLACE\\s+FUNCTION\\s+public\\.${name}\\([\\s\\S]*?SECURITY\\s+DEFINER[\\s\\S]*?SET\\s+search_path\\s*=\\s*public,\\s*pg_catalog`,
      "i",
    );
    expect(sql).toMatch(pattern);
  });

  it.each(RPCS)("$name kiểm caller là admin qua _require_admin()", ({ name }) => {
    const sql = read();
    const fnBlock = sql.match(
      new RegExp(
        `CREATE\\s+OR\\s+REPLACE\\s+FUNCTION\\s+public\\.${name}\\([\\s\\S]*?\\$\\$;`,
        "i",
      ),
    );
    expect(fnBlock?.[0] ?? "").toMatch(/PERFORM\s+public\._require_admin\(\)/);
  });

  it.each(RPCS)(
    "$name REVOKE tường minh PUBLIC, anon, authenticated + GRANT authenticated (Codex vòng 2 mục I)",
    ({ name, signature }) => {
      const sql = read();
      const sigEsc = signature.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      // REVOKE bắt buộc bao gồm cả 3 vai: PUBLIC, anon, authenticated.
      const revoke = new RegExp(
        `REVOKE\\s+ALL\\s+ON\\s+FUNCTION\\s+public\\.${name}\\(${sigEsc}\\)\\s+FROM\\s+PUBLIC\\s*,\\s*anon\\s*,\\s*authenticated\\s*;`,
        "i",
      );
      const grant = new RegExp(
        `GRANT\\s+EXECUTE\\s+ON\\s+FUNCTION\\s+public\\.${name}\\(${sigEsc}\\)\\s+TO\\s+authenticated`,
        "i",
      );
      expect(sql, `${name} thiếu REVOKE tường minh 3 vai`).toMatch(revoke);
      expect(sql).toMatch(grant);

      // Test phải fail nếu quay lại dạng chỉ REVOKE PUBLIC (không kèm anon+authenticated).
      const onlyPublic = new RegExp(
        `REVOKE\\s+ALL\\s+ON\\s+FUNCTION\\s+public\\.${name}\\(${sigEsc}\\)\\s+FROM\\s+PUBLIC\\s*;`,
        "i",
      );
      expect(sql, `${name} còn REVOKE chỉ PUBLIC — cần bao gồm anon, authenticated`).not.toMatch(
        onlyPublic,
      );
    },
  );

  it.each(RPCS)("$name KHÔNG grant EXECUTE cho anon", ({ name }) => {
    const sql = read();
    const bad = new RegExp(
      `GRANT\\s+EXECUTE\\s+ON\\s+FUNCTION\\s+public\\.${name}[\\s\\S]*?TO\\s+anon\\b`,
      "i",
    );
    expect(sql).not.toMatch(bad);
  });
});

describe("Migration 005 — audit + created_by = auth.uid()", () => {
  it("mỗi RPC ghi có ít nhất 1 log_audit trong cùng function", () => {
    const sql = read();
    for (const { name } of RPCS) {
      const fnBlock =
        sql.match(
          new RegExp(
            `CREATE\\s+OR\\s+REPLACE\\s+FUNCTION\\s+public\\.${name}\\([\\s\\S]*?\\$\\$;`,
            "i",
          ),
        )?.[0] ?? "";
      // Các RPC idempotent (archive_class, end_membership) có thể no-op → chấp
      // nhận không audit ở nhánh no-op; ta chỉ verify function CHỨA lệnh
      // log_audit ở nhánh thao tác thực.
      expect(fnBlock, `${name} thiếu log_audit`).toMatch(/PERFORM\s+public\.log_audit\(/);
    }
  });

  it("action code đúng chuẩn", () => {
    const sql = read();
    for (const action of [
      "'class.create'",
      "'class.update'",
      "'class.archive'",
      "'membership.assign_teacher'",
      "'membership.add_student'",
      "'membership.end'",
    ]) {
      expect(sql).toContain(action);
    }
  });

  it("created_by dùng auth.uid() (KHÔNG nhận từ tham số client)", () => {
    const sql = read();
    // create_class, assign_teacher, add_student — mỗi cái INSERT với auth.uid()
    for (const name of ["create_class", "assign_teacher", "add_student"]) {
      const block =
        sql.match(
          new RegExp(
            `CREATE\\s+OR\\s+REPLACE\\s+FUNCTION\\s+public\\.${name}\\([\\s\\S]*?\\$\\$;`,
            "i",
          ),
        )?.[0] ?? "";
      expect(block, `${name} không có auth.uid() trong INSERT`).toMatch(
        /INSERT\s+INTO\s+public\.(?:classes|class_memberships)[\s\S]*?auth\.uid\(\)/i,
      );
    }
  });

  it("KHÔNG chấp nhận actor_id / created_by trong signature của bất kỳ RPC nào", () => {
    const sql = read();
    for (const { name } of RPCS) {
      const sigMatch = sql.match(
        new RegExp(
          `CREATE\\s+OR\\s+REPLACE\\s+FUNCTION\\s+public\\.${name}\\(([\\s\\S]*?)\\)`,
          "i",
        ),
      );
      const sigText = sigMatch?.[1] ?? "";
      expect(sigText, `${name} có tham số cấm`).not.toMatch(/actor_id|created_by/i);
    }
  });

  it("KHÔNG chấp nhận timestamp (created_at/updated_at/joined_at/ended_at) từ tham số RPC", () => {
    const sql = read();
    for (const { name } of RPCS) {
      const sigMatch = sql.match(
        new RegExp(
          `CREATE\\s+OR\\s+REPLACE\\s+FUNCTION\\s+public\\.${name}\\(([\\s\\S]*?)\\)`,
          "i",
        ),
      );
      const sigText = sigMatch?.[1] ?? "";
      expect(sigText, `${name} có timestamp cấm`).not.toMatch(
        /created_at|updated_at|joined_at|ended_at/i,
      );
    }
  });
});

describe("Migration 005 — helper _require_admin", () => {
  it("có function _require_admin SECURITY DEFINER + STABLE", () => {
    const sql = read();
    expect(sql).toMatch(
      /CREATE\s+OR\s+REPLACE\s+FUNCTION\s+public\._require_admin\(\)[\s\S]*?SECURITY\s+DEFINER[\s\S]*?SET\s+search_path\s*=\s*public,\s*pg_catalog[\s\S]*?STABLE/i,
    );
  });

  it("_require_admin RAISE khi auth.uid() IS NULL", () => {
    const sql = read();
    expect(sql).toMatch(
      /IF\s+auth\.uid\(\)\s+IS\s+NULL\s+THEN[\s\S]*?RAISE\s+EXCEPTION[\s\S]*?insufficient_privilege/i,
    );
  });

  it("_require_admin RAISE khi không phải admin active", () => {
    const sql = read();
    expect(sql).toMatch(
      /IF\s+NOT\s+public\.is_current_user_admin\(\)\s+THEN[\s\S]*?RAISE\s+EXCEPTION[\s\S]*?insufficient_privilege/i,
    );
  });

  it("_require_admin REVOKE tường minh PUBLIC, anon, authenticated; KHÔNG grant lại (Codex vòng 2 mục I)", () => {
    const sql = read();
    expect(sql).toMatch(
      /REVOKE\s+ALL\s+ON\s+FUNCTION\s+public\._require_admin\(\)\s+FROM\s+PUBLIC\s*,\s*anon\s*,\s*authenticated\s*;/i,
    );
    expect(sql).not.toMatch(
      /GRANT\s+EXECUTE\s+ON\s+FUNCTION\s+public\._require_admin[\s\S]*?TO\s+(?:anon|authenticated)\b/i,
    );
    // Test fail nếu quay lại chỉ `REVOKE ... FROM PUBLIC;`
    expect(sql).not.toMatch(
      /REVOKE\s+ALL\s+ON\s+FUNCTION\s+public\._require_admin\(\)\s+FROM\s+PUBLIC\s*;/i,
    );
  });
});

describe("Migration 005 — update_class dùng JSONB patch (whitelist keys)", () => {
  it("có whitelist keys: name, description, start_date, end_date", () => {
    const sql = read();
    expect(sql).toMatch(
      /v_allowed_keys\s+TEXT\[\]\s*:=\s*ARRAY\[\s*'name'\s*,\s*'description'\s*,\s*'start_date'\s*,\s*'end_date'\s*\]/,
    );
  });

  it("từ chối key ngoài whitelist (raise check_violation)", () => {
    const sql = read();
    const fn =
      sql.match(/CREATE\s+OR\s+REPLACE\s+FUNCTION\s+public\.update_class[\s\S]*?\$\$;/i)?.[0] ?? "";
    expect(fn).toMatch(
      /NOT\s*\(\s*v_key\s*=\s*ANY\(v_allowed_keys\)\s*\)[\s\S]*?RAISE\s+EXCEPTION/i,
    );
  });

  it("phân biệt 'không truyền key' vs 'giá trị null' (jsonb ? + jsonb_typeof)", () => {
    const sql = read();
    const fn =
      sql.match(/CREATE\s+OR\s+REPLACE\s+FUNCTION\s+public\.update_class[\s\S]*?\$\$;/i)?.[0] ?? "";
    expect(fn).toMatch(/p_patch\s*\?\s*'name'/);
    expect(fn).toMatch(/jsonb_typeof\(p_patch->'description'\)\s*=\s*'null'/);
  });

  it("KHÔNG dùng COALESCE cho description/start_date/end_date (Codex vòng 1 mục IV.2)", () => {
    const sql = read();
    const fn =
      sql.match(/CREATE\s+OR\s+REPLACE\s+FUNCTION\s+public\.update_class[\s\S]*?\$\$;/i)?.[0] ?? "";
    expect(fn).not.toMatch(/COALESCE\s*\(\s*p_patch/i);
  });

  it("target không tồn tại → RAISE, KHÔNG có PERFORM log_audit trước đó", () => {
    const sql = read();
    const fn =
      sql.match(/CREATE\s+OR\s+REPLACE\s+FUNCTION\s+public\.update_class[\s\S]*?\$\$;/i)?.[0] ?? "";
    // Verify NOT FOUND check trước log_audit
    const notFoundIdx = fn.search(
      /NOT\s+FOUND\s+THEN[\s\S]*?RAISE\s+EXCEPTION[\s\S]*?no_data_found/i,
    );
    const logAuditIdx = fn.indexOf("log_audit");
    expect(notFoundIdx).toBeGreaterThan(-1);
    expect(logAuditIdx).toBeGreaterThan(notFoundIdx);
  });
});

describe("Migration 005 — idempotency documented", () => {
  it("archive_class idempotent: nếu status='archived' RETURN sớm", () => {
    const sql = read();
    const fn =
      sql.match(/CREATE\s+OR\s+REPLACE\s+FUNCTION\s+public\.archive_class[\s\S]*?\$\$;/i)?.[0] ??
      "";
    expect(fn).toMatch(/v_status\s*=\s*'archived'[\s\S]*?RETURN\s*;/);
  });

  it("end_membership idempotent: nếu status='inactive' RETURN sớm", () => {
    const sql = read();
    const fn =
      sql.match(/CREATE\s+OR\s+REPLACE\s+FUNCTION\s+public\.end_membership[\s\S]*?\$\$;/i)?.[0] ??
      "";
    expect(fn).toMatch(/v_status\s*=\s*'inactive'[\s\S]*?RETURN\s+p_membership_id\s*;/);
  });
});

describe("Migration 005 — assign_teacher / add_student", () => {
  it("assign_teacher: hardcode membership_role='teacher'", () => {
    const sql = read();
    const fn =
      sql.match(/CREATE\s+OR\s+REPLACE\s+FUNCTION\s+public\.assign_teacher[\s\S]*?\$\$;/i)?.[0] ??
      "";
    expect(fn).toMatch(/'teacher'/);
    expect(fn).not.toMatch(/'student'/); // Không cho phép nhầm sang student
  });

  it("add_student: hardcode membership_role='student'", () => {
    const sql = read();
    const fn =
      sql.match(/CREATE\s+OR\s+REPLACE\s+FUNCTION\s+public\.add_student[\s\S]*?\$\$;/i)?.[0] ?? "";
    expect(fn).toMatch(/'student'/);
    expect(fn).not.toMatch(/'teacher'/); // Không cho phép nhầm sang teacher
  });

  it("cả 2 RPC kiểm target profile role + is_active trước khi INSERT", () => {
    const sql = read();
    for (const name of ["assign_teacher", "add_student"]) {
      const fn =
        sql.match(
          new RegExp(
            `CREATE\\s+OR\\s+REPLACE\\s+FUNCTION\\s+public\\.${name}\\([\\s\\S]*?\\$\\$;`,
            "i",
          ),
        )?.[0] ?? "";
      expect(fn).toMatch(/SELECT\s+role,\s*is_active\s+INTO/i);
      expect(fn).toMatch(/v_profile_active\s+IS\s+DISTINCT\s+FROM\s+TRUE/i);
    }
  });

  it("cả 2 RPC chặn membership active trùng (unique_violation)", () => {
    const sql = read();
    for (const name of ["assign_teacher", "add_student"]) {
      const fn =
        sql.match(
          new RegExp(
            `CREATE\\s+OR\\s+REPLACE\\s+FUNCTION\\s+public\\.${name}\\([\\s\\S]*?\\$\\$;`,
            "i",
          ),
        )?.[0] ?? "";
      expect(fn).toMatch(
        /IF\s+EXISTS[\s\S]*?class_memberships[\s\S]*?status\s*=\s*'active'[\s\S]*?RAISE\s+EXCEPTION[\s\S]*?unique_violation/i,
      );
    }
  });

  it("cả 2 RPC chỉ chấp nhận lớp active", () => {
    const sql = read();
    for (const name of ["assign_teacher", "add_student"]) {
      const fn =
        sql.match(
          new RegExp(
            `CREATE\\s+OR\\s+REPLACE\\s+FUNCTION\\s+public\\.${name}\\([\\s\\S]*?\\$\\$;`,
            "i",
          ),
        )?.[0] ?? "";
      expect(fn).toMatch(/v_class_status\s*<>\s*'active'[\s\S]*?RAISE\s+EXCEPTION/i);
    }
  });
});

describe("Migration 005 — end_membership", () => {
  it("end_membership set status='inactive' + ended_at=now() (không nhận từ client)", () => {
    const sql = read();
    const fn =
      sql.match(/CREATE\s+OR\s+REPLACE\s+FUNCTION\s+public\.end_membership[\s\S]*?\$\$;/i)?.[0] ??
      "";
    expect(fn).toMatch(/status\s*=\s*'inactive'[\s\S]*?ended_at\s*=\s*now\(\)/i);
    // Signature chỉ có p_membership_id UUID — không có timestamp
    const sig =
      sql.match(
        /CREATE\s+OR\s+REPLACE\s+FUNCTION\s+public\.end_membership\(([\s\S]*?)\)\s*RETURNS/i,
      )?.[1] ?? "";
    expect(sig).toMatch(/p_membership_id\s+UUID/i);
    expect(sig.trim().split(",").length).toBe(1);
  });

  it("end_membership audit meta gồm class_id, user_id, membership_role (không profile)", () => {
    const sql = read();
    const fn =
      sql.match(/CREATE\s+OR\s+REPLACE\s+FUNCTION\s+public\.end_membership[\s\S]*?\$\$;/i)?.[0] ??
      "";
    expect(fn).toMatch(
      /jsonb_build_object\([\s\S]*?'class_id'[\s\S]*?'user_id'[\s\S]*?'membership_role'/i,
    );
    // Không log full_name, email, mfa_enrolled
    expect(fn).not.toMatch(/full_name|email|mfa_enrolled/i);
  });
});

describe("Migration 005 — bảo mật tổng thể", () => {
  it("KHÔNG có DROP / TRUNCATE / hard DELETE", () => {
    const sql = read();
    expect(sql).not.toMatch(/DROP\s+/i);
    expect(sql).not.toMatch(/TRUNCATE\s+/i);
    expect(sql).not.toMatch(/^\s*DELETE\s+FROM\s+public\./im);
  });

  it("KHÔNG dùng dynamic SQL (EXECUTE format)", () => {
    const sql = read();
    expect(sql).not.toMatch(/EXECUTE\s+format\(/i);
  });

  it("KHÔNG grant log_audit cho anon/authenticated", () => {
    // log_audit của migration 001 không grant — verify không thêm grant ở migration 005
    const sql = read();
    expect(sql).not.toMatch(
      /GRANT\s+EXECUTE\s+ON\s+FUNCTION\s+public\.log_audit[\s\S]*?TO\s+(?:anon|authenticated)\b/i,
    );
  });

  it("dùng tên schema đầy đủ cho bảng quan trọng", () => {
    const sql = read();
    // Đếm public.classes / public.class_memberships / public.profiles
    expect((sql.match(/public\.classes\b/g) ?? []).length).toBeGreaterThanOrEqual(4);
    expect((sql.match(/public\.class_memberships\b/g) ?? []).length).toBeGreaterThanOrEqual(3);
    expect((sql.match(/public\.profiles\b/g) ?? []).length).toBeGreaterThanOrEqual(2);
  });
});

describe("Migration 005 — không đụng migration 001-004", () => {
  it("migration 001 vẫn có dấu hiệu đặc trưng", () => {
    const c = readFileSync(MIG001, "utf8");
    expect(c).toMatch(/CREATE\s+TABLE\s+public\.profiles/i);
    expect(c).toMatch(/is_current_user_active/);
  });

  it("migration 004 vẫn có dấu hiệu đặc trưng", () => {
    const c = readFileSync(MIG004, "utf8");
    expect(c).toMatch(/CREATE\s+TABLE\s+public\.classes/i);
    expect(c).toMatch(/is_class_teacher/);
  });

  it("migration 005 KHÔNG CREATE TABLE (chỉ RPC)", () => {
    expect(read()).not.toMatch(/CREATE\s+TABLE/i);
  });

  it("migration 005 KHÔNG DROP hoặc CREATE OR REPLACE các function cũ", () => {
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
      "tg_class_memberships_validate",
      "tg_validate_admin_creator",
      "is_class_teacher",
      "is_class_student",
      "is_class_member",
    ]) {
      const re = new RegExp(`CREATE\\s+OR\\s+REPLACE\\s+FUNCTION\\s+public\\.${fn}\\b`, "i");
      expect(sql).not.toMatch(re);
    }
  });
});

describe("Migration 005 — sanity cú pháp (Codex vòng 2 mục V)", () => {
  it("mỗi RPC chỉ có đúng 1 khai báo RETURNS (không lặp)", () => {
    const sql = read();
    for (const { name } of RPCS) {
      // Tìm block function từ `CREATE OR REPLACE FUNCTION public.<name>(` đến `$$;`.
      // Match tên function + ngoặc bất kỳ (signature có DEFAULT, param names).
      const blockRe = new RegExp(
        `CREATE\\s+OR\\s+REPLACE\\s+FUNCTION\\s+public\\.${name}\\b[\\s\\S]*?\\$\\$;`,
        "i",
      );
      const block = sql.match(blockRe)?.[0] ?? "";
      expect(block, `${name} không tìm thấy block`).not.toBe("");
      // Header = từ khai báo function tới `AS $$`.
      const headerRe = new RegExp(
        `CREATE\\s+OR\\s+REPLACE\\s+FUNCTION\\s+public\\.${name}\\b([\\s\\S]*?)\\bAS\\s+\\$\\$`,
        "i",
      );
      const header = block.match(headerRe)?.[1] ?? "";
      const returnsCount = (header.match(/\bRETURNS\b/gi) ?? []).length;
      expect(returnsCount, `${name} có ${returnsCount} RETURNS trong header (kỳ vọng 1)`).toBe(1);
    }
  });

  it("mỗi RPC có đúng cặp $$ ... $$ (bắt đầu và kết thúc)", () => {
    const sql = read();
    for (const { name } of RPCS) {
      const blockRe = new RegExp(
        `CREATE\\s+OR\\s+REPLACE\\s+FUNCTION\\s+public\\.${name}\\b[\\s\\S]*?\\$\\$;`,
        "i",
      );
      const block = sql.match(blockRe)?.[0] ?? "";
      const dollarCount = (block.match(/\$\$/g) ?? []).length;
      // 1 cho AS $$ mở + 1 cho $$; đóng = 2 tổng.
      expect(dollarCount, `${name} có ${dollarCount} dấu $$ (kỳ vọng 2)`).toBe(2);
    }
  });

  it("đúng đủ 6 RPC + 1 helper _require_admin — không thiếu, không thừa", () => {
    const sql = read();
    // Đếm CREATE OR REPLACE FUNCTION public.<name>(...) trong migration
    const funcDecls = sql.match(/CREATE\s+OR\s+REPLACE\s+FUNCTION\s+public\.\w+\s*\(/gi) ?? [];
    expect(funcDecls.length, `số function khai báo = ${funcDecls.length}`).toBe(7); // 6 RPC + _require_admin
  });

  it("mỗi RPC dùng LANGUAGE plpgsql (không SQL) — cho phép PL/pgSQL control flow", () => {
    const sql = read();
    for (const { name } of RPCS) {
      const blockRe = new RegExp(
        `CREATE\\s+OR\\s+REPLACE\\s+FUNCTION\\s+public\\.${name}\\b[\\s\\S]*?AS\\s+\\$\\$`,
        "i",
      );
      const header = sql.match(blockRe)?.[0] ?? "";
      expect(header, `${name} thiếu LANGUAGE plpgsql`).toMatch(/LANGUAGE\s+plpgsql/i);
    }
  });

  it("chỉ 6 RPC được GRANT EXECUTE cho authenticated — không thêm hàm nào khác", () => {
    const sql = read();
    const grants =
      sql.match(
        /GRANT\s+EXECUTE\s+ON\s+FUNCTION\s+public\.\w+\s*\([^)]*\)\s+TO\s+authenticated/gi,
      ) ?? [];
    expect(grants.length, `có ${grants.length} GRANT authenticated (kỳ vọng 6)`).toBe(6);
    for (const g of grants) {
      expect(g).toMatch(
        /create_class|update_class|archive_class|assign_teacher|add_student|end_membership/i,
      );
    }
  });
});
