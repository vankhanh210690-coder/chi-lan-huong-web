/**
 * Static SQL safety tests cho Migration 004 (Codex S2A vòng 1).
 *
 * Migration 004 tạo:
 *   - Bảng `classes` + `class_memberships` với RLS FORCE.
 *   - Trigger validate role/is_active cho memberships.
 *   - Helper SECURITY DEFINER `is_class_teacher/is_class_student/is_class_member`
 *     để tránh recursion RLS.
 *   - Policy SELECT theo vai trò (admin/teacher/student); KHÔNG cấp
 *     INSERT/UPDATE/DELETE cho authenticated.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = process.cwd();
const MIG_DIR = resolve(ROOT, "supabase/migrations");
const MIG004 = resolve(MIG_DIR, "20260921090000_create_classes_and_memberships.sql");
const MIG001 = resolve(MIG_DIR, "20260918140000_init_accounts.sql");
const MIG002 = resolve(MIG_DIR, "20260919090000_lockdown_function_execute.sql");
const MIG003 = resolve(MIG_DIR, "20260919120000_verify_app_function_defaults.sql");

const read = (): string => readFileSync(MIG004, "utf8");

describe("Migration 004 — cấu trúc bảng", () => {
  it("tạo bảng public.classes với đầy đủ cột yêu cầu", () => {
    const sql = read();
    expect(sql).toMatch(/CREATE\s+TABLE\s+public\.classes\s*\(/i);
    // Các cột theo Codex S2A mục 2.1
    for (const col of [
      "id",
      "code",
      "name",
      "description",
      "status",
      "start_date",
      "end_date",
      "created_by",
      "created_at",
      "updated_at",
    ]) {
      expect(sql, `classes thiếu cột ${col}`).toMatch(new RegExp(`\\b${col}\\b`));
    }
  });

  it("tạo bảng public.class_memberships với đầy đủ cột yêu cầu", () => {
    const sql = read();
    expect(sql).toMatch(/CREATE\s+TABLE\s+public\.class_memberships\s*\(/i);
    for (const col of [
      "class_id",
      "user_id",
      "membership_role",
      "status",
      "joined_at",
      "ended_at",
      "created_by",
      "created_at",
      "updated_at",
    ]) {
      expect(sql, `class_memberships thiếu cột ${col}`).toMatch(new RegExp(`\\b${col}\\b`));
    }
  });

  it("classes.status CHECK IN ('active','archived')", () => {
    expect(read()).toMatch(
      /status\s+TEXT\s+NOT\s+NULL\s+DEFAULT\s+'active'\s+CHECK\s*\(\s*status\s+IN\s*\(\s*'active'\s*,\s*'archived'\s*\)\s*\)/i,
    );
  });

  it("class_memberships.membership_role CHECK IN ('teacher','student')", () => {
    expect(read()).toMatch(
      /membership_role\s+TEXT\s+NOT\s+NULL\s+CHECK\s*\(\s*membership_role\s+IN\s*\(\s*'teacher'\s*,\s*'student'\s*\)\s*\)/i,
    );
  });

  it("class_memberships.status CHECK IN ('active','inactive')", () => {
    expect(read()).toMatch(
      /status\s+TEXT\s+NOT\s+NULL\s+DEFAULT\s+'active'\s+CHECK\s*\(\s*status\s+IN\s*\(\s*'active'\s*,\s*'inactive'\s*\)\s*\)/i,
    );
  });

  it("classes có CHECK ràng buộc end_date >= start_date", () => {
    expect(read()).toMatch(/end_date\s+IS\s+NULL\s+OR\s+end_date\s*>=\s*start_date/i);
  });

  it("class_memberships có CHECK ended_at >= joined_at", () => {
    expect(read()).toMatch(/ended_at\s+IS\s+NULL\s+OR\s+ended_at\s*>=\s*joined_at/i);
  });

  it("FK dùng ON DELETE RESTRICT cho class_id / user_id / created_by", () => {
    const sql = read();
    const fkRestrict = sql.match(
      /REFERENCES\s+public\.(?:profiles|classes)\([^)]+\)\s+ON\s+DELETE\s+RESTRICT/gi,
    );
    expect(fkRestrict?.length ?? 0).toBeGreaterThanOrEqual(4);
    expect(sql).not.toMatch(/REFERENCES\s+public\.(?:profiles|classes)[^)]*ON\s+DELETE\s+CASCADE/i);
  });
});

describe("Migration 004 — unique index case-insensitive + partial unique", () => {
  it("unique index case-insensitive trên LOWER(code)", () => {
    expect(read()).toMatch(
      /CREATE\s+UNIQUE\s+INDEX\s+classes_code_ci_key\s+ON\s+public\.classes\s*\(\s*LOWER\(code\)\s*\)/i,
    );
  });

  it("partial unique — 1 membership active per (class_id, user_id)", () => {
    expect(read()).toMatch(
      /CREATE\s+UNIQUE\s+INDEX\s+class_memberships_unique_active_per_pair[\s\S]*?\(\s*class_id\s*,\s*user_id\s*\)\s*WHERE\s+status\s*=\s*'active'/i,
    );
  });

  it("có index truy vấn cho class_id, user_id và (class_id, membership_role, status)", () => {
    const sql = read();
    expect(sql).toMatch(/CREATE\s+INDEX\s+class_memberships_class_idx/i);
    expect(sql).toMatch(/CREATE\s+INDEX\s+class_memberships_user_idx/i);
    expect(sql).toMatch(/CREATE\s+INDEX\s+class_memberships_class_role_idx/i);
    expect(sql).toMatch(/CREATE\s+INDEX\s+classes_status_idx/i);
  });
});

describe("Migration 004 — trigger validate & updated_at", () => {
  it("có trigger tg_set_updated_at cho cả 2 bảng (tái sử dụng migration 001)", () => {
    const sql = read();
    expect(sql).toMatch(/CREATE\s+TRIGGER\s+classes_set_updated_at[\s\S]*?tg_set_updated_at\(\)/i);
    expect(sql).toMatch(
      /CREATE\s+TRIGGER\s+class_memberships_set_updated_at[\s\S]*?tg_set_updated_at\(\)/i,
    );
  });

  it("có function tg_class_memberships_validate với SECURITY DEFINER + SET search_path", () => {
    const sql = read();
    expect(sql).toMatch(
      /CREATE\s+OR\s+REPLACE\s+FUNCTION\s+public\.tg_class_memberships_validate\(\)[\s\S]*?SECURITY\s+DEFINER[\s\S]*?SET\s+search_path\s*=\s*public,\s*pg_catalog/i,
    );
  });

  it("trigger validate được attach BEFORE INSERT OR UPDATE trên class_memberships", () => {
    expect(read()).toMatch(
      /CREATE\s+TRIGGER\s+class_memberships_validate[\s\S]*?BEFORE\s+INSERT\s+OR\s+UPDATE\s+ON\s+public\.class_memberships/i,
    );
  });

  it("trigger validate kiểm profile.role khớp membership_role", () => {
    const sql = read();
    expect(sql).toMatch(/v_profile_role\s*<>\s*NEW\.membership_role/i);
    expect(sql).toMatch(/RAISE\s+EXCEPTION[\s\S]*?membership_role[\s\S]*?profile\.role/i);
  });

  it("trigger validate chặn membership active với profile bị khoá", () => {
    const sql = read();
    expect(sql).toMatch(
      /NEW\.status\s*=\s*'active'[\s\S]*?v_profile_active\s+IS\s+DISTINCT\s+FROM\s+TRUE[\s\S]*?RAISE\s+EXCEPTION/i,
    );
  });

  it("trigger validate KHÔNG chứa logic lifecycle (đã chuyển sang CHECK — Codex vòng 2)", () => {
    const sql = read();
    // Kiểm không có block `NEW.status = 'inactive' AND NEW.ended_at IS NULL` trong function này.
    const fnBlock = sql.match(
      /CREATE\s+OR\s+REPLACE\s+FUNCTION\s+public\.tg_class_memberships_validate[\s\S]*?\$\$;/i,
    );
    expect(fnBlock?.[0] ?? "").not.toMatch(/NEW\.status\s*=\s*'inactive'/i);
  });

  it("trigger function REVOKE ALL FROM PUBLIC", () => {
    expect(read()).toMatch(
      /REVOKE\s+ALL\s+ON\s+FUNCTION\s+public\.tg_class_memberships_validate\(\)\s+FROM\s+PUBLIC/i,
    );
  });
});

describe("Migration 004 — helper SECURITY DEFINER chống recursion", () => {
  const funcs = ["is_class_teacher", "is_class_student", "is_class_member"];

  it.each(funcs)("%s: SECURITY DEFINER + SET search_path + STABLE + return BOOLEAN", (fn) => {
    const sql = read();
    const pattern = new RegExp(
      `CREATE\\s+OR\\s+REPLACE\\s+FUNCTION\\s+public\\.${fn}\\(p_class_id\\s+UUID\\)[\\s\\S]*?RETURNS\\s+BOOLEAN[\\s\\S]*?LANGUAGE\\s+sql[\\s\\S]*?SECURITY\\s+DEFINER[\\s\\S]*?SET\\s+search_path\\s*=\\s*public,\\s*pg_catalog[\\s\\S]*?STABLE`,
      "i",
    );
    expect(sql).toMatch(pattern);
  });

  it.each(funcs)("%s: REVOKE PUBLIC + GRANT authenticated", (fn) => {
    const sql = read();
    expect(sql).toMatch(
      new RegExp(
        `REVOKE\\s+ALL\\s+ON\\s+FUNCTION\\s+public\\.${fn}\\(UUID\\)\\s+FROM\\s+PUBLIC`,
        "i",
      ),
    );
    expect(sql).toMatch(
      new RegExp(
        `GRANT\\s+EXECUTE\\s+ON\\s+FUNCTION\\s+public\\.${fn}\\(UUID\\)\\s+TO\\s+authenticated`,
        "i",
      ),
    );
  });

  it("KHÔNG grant EXECUTE cho anon", () => {
    const sql = read();
    for (const fn of funcs) {
      const grantAnon = new RegExp(
        `GRANT\\s+EXECUTE\\s+ON\\s+FUNCTION\\s+public\\.${fn}[\\s\\S]*?TO\\s+anon\\b`,
        "i",
      );
      expect(sql).not.toMatch(grantAnon);
    }
  });

  it("helper dùng auth.uid() (không nhận UUID user từ ngoài)", () => {
    const sql = read();
    // 3 function is_class_* đều so `m.user_id = auth.uid()`
    const uses = sql.match(/m\.user_id\s*=\s*auth\.uid\(\)/g) ?? [];
    expect(uses.length).toBeGreaterThanOrEqual(2);
  });
});

describe("Migration 004 — RLS ENABLE + FORCE + policy", () => {
  it("ENABLE ROW LEVEL SECURITY cho 2 bảng mới", () => {
    const sql = read();
    expect(sql).toMatch(/ALTER\s+TABLE\s+public\.classes\s+ENABLE\s+ROW\s+LEVEL\s+SECURITY/i);
    expect(sql).toMatch(
      /ALTER\s+TABLE\s+public\.class_memberships\s+ENABLE\s+ROW\s+LEVEL\s+SECURITY/i,
    );
  });

  it("FORCE ROW LEVEL SECURITY cho 2 bảng mới", () => {
    const sql = read();
    expect(sql).toMatch(/ALTER\s+TABLE\s+public\.classes\s+FORCE\s+ROW\s+LEVEL\s+SECURITY/i);
    expect(sql).toMatch(
      /ALTER\s+TABLE\s+public\.class_memberships\s+FORCE\s+ROW\s+LEVEL\s+SECURITY/i,
    );
  });

  it("có 3 policy SELECT cho classes: admin, teacher, student", () => {
    const sql = read();
    expect(sql).toMatch(/CREATE\s+POLICY\s+classes_select_admin[\s\S]*?FOR\s+SELECT/i);
    expect(sql).toMatch(/CREATE\s+POLICY\s+classes_select_teacher[\s\S]*?FOR\s+SELECT/i);
    expect(sql).toMatch(/CREATE\s+POLICY\s+classes_select_student[\s\S]*?FOR\s+SELECT/i);
  });

  it("có 3 policy SELECT cho class_memberships: admin, own, teacher_of_class", () => {
    const sql = read();
    expect(sql).toMatch(/CREATE\s+POLICY\s+memberships_select_admin/i);
    expect(sql).toMatch(/CREATE\s+POLICY\s+memberships_select_own/i);
    expect(sql).toMatch(/CREATE\s+POLICY\s+memberships_select_teacher_of_class/i);
  });

  it("teacher/student policy inline is_current_user_active() để enforce khoá", () => {
    const sql = read();
    // 4 policy authenticated (không admin) đều inline is_current_user_active():
    //   classes_select_teacher, classes_select_student,
    //   memberships_select_own, memberships_select_teacher_of_class.
    const activeInline = sql.match(/is_current_user_active\(\)/gi) ?? [];
    expect(activeInline.length).toBeGreaterThanOrEqual(4);
  });

  it("admin policy dùng is_current_user_admin() (không hardcode UUID)", () => {
    const sql = read();
    expect(sql).toMatch(/USING\s*\(\s*public\.is_current_user_admin\(\)\s*\)/i);
  });

  it("KHÔNG có policy INSERT/UPDATE/DELETE cho authenticated trên 2 bảng mới", () => {
    const sql = read();
    // Không FOR INSERT / FOR UPDATE / FOR DELETE trên classes hoặc class_memberships
    expect(sql).not.toMatch(/CREATE\s+POLICY[\s\S]*?ON\s+public\.classes[\s\S]*?FOR\s+INSERT/i);
    expect(sql).not.toMatch(/CREATE\s+POLICY[\s\S]*?ON\s+public\.classes[\s\S]*?FOR\s+UPDATE/i);
    expect(sql).not.toMatch(/CREATE\s+POLICY[\s\S]*?ON\s+public\.classes[\s\S]*?FOR\s+DELETE/i);
    expect(sql).not.toMatch(
      /CREATE\s+POLICY[\s\S]*?ON\s+public\.class_memberships[\s\S]*?FOR\s+INSERT/i,
    );
    expect(sql).not.toMatch(
      /CREATE\s+POLICY[\s\S]*?ON\s+public\.class_memberships[\s\S]*?FOR\s+UPDATE/i,
    );
    expect(sql).not.toMatch(
      /CREATE\s+POLICY[\s\S]*?ON\s+public\.class_memberships[\s\S]*?FOR\s+DELETE/i,
    );
  });
});

describe("Migration 004 — REVOKE bảng + GRANT SELECT authenticated", () => {
  it("REVOKE ALL từ PUBLIC/anon/authenticated cho cả 2 bảng", () => {
    const sql = read();
    expect(sql).toMatch(
      /REVOKE\s+ALL\s+ON\s+public\.classes\s+FROM\s+PUBLIC\s*,\s*anon\s*,\s*authenticated/i,
    );
    expect(sql).toMatch(
      /REVOKE\s+ALL\s+ON\s+public\.class_memberships\s+FROM\s+PUBLIC\s*,\s*anon\s*,\s*authenticated/i,
    );
  });

  it("GRANT SELECT cho authenticated (không grant INSERT/UPDATE/DELETE)", () => {
    const sql = read();
    expect(sql).toMatch(/GRANT\s+SELECT\s+ON\s+public\.classes\s+TO\s+authenticated/i);
    expect(sql).toMatch(/GRANT\s+SELECT\s+ON\s+public\.class_memberships\s+TO\s+authenticated/i);
    // Không có GRANT INSERT/UPDATE/DELETE cho authenticated trên 2 bảng
    expect(sql).not.toMatch(
      /GRANT\s+(?:INSERT|UPDATE|DELETE)[\s\S]*?public\.classes[\s\S]*?TO\s+authenticated/i,
    );
    expect(sql).not.toMatch(
      /GRANT\s+(?:INSERT|UPDATE|DELETE)[\s\S]*?public\.class_memberships[\s\S]*?TO\s+authenticated/i,
    );
  });

  it("KHÔNG GRANT cho anon (không mở dữ liệu cho anonymous)", () => {
    const sql = read();
    expect(sql).not.toMatch(/GRANT[\s\S]*?public\.classes[\s\S]*?TO\s+anon\b/i);
    expect(sql).not.toMatch(/GRANT[\s\S]*?public\.class_memberships[\s\S]*?TO\s+anon\b/i);
  });
});

describe("Migration 004 — bảo mật tổng thể", () => {
  it("KHÔNG có DROP / TRUNCATE / hard DELETE", () => {
    const sql = read();
    expect(sql).not.toMatch(/DROP\s+/i);
    expect(sql).not.toMatch(/TRUNCATE\s+/i);
    expect(sql).not.toMatch(/^\s*DELETE\s+FROM/im);
  });

  it("KHÔNG dùng dynamic SQL trong trigger function", () => {
    const sql = read();
    // tg_class_memberships_validate không có EXECUTE format(...)
    const validateFn = sql.match(
      /CREATE\s+OR\s+REPLACE\s+FUNCTION\s+public\.tg_class_memberships_validate[\s\S]*?\$\$;/i,
    );
    expect(validateFn?.[0] ?? "").not.toMatch(/EXECUTE\s+format\(/i);
  });

  it("KHÔNG grant EXECUTE cho PUBLIC hoặc anon trên function helper", () => {
    const sql = read();
    for (const fn of [
      "is_class_teacher",
      "is_class_student",
      "is_class_member",
      "tg_class_memberships_validate",
    ]) {
      const grantPublic = new RegExp(
        `GRANT\\s+EXECUTE\\s+ON\\s+FUNCTION\\s+public\\.${fn}[^;]*TO\\s+(PUBLIC|anon)\\b`,
        "i",
      );
      expect(sql).not.toMatch(grantPublic);
    }
  });
});

describe("Migration 004 — không đụng migration 001/002/003", () => {
  it("migration 001 vẫn có dấu hiệu đặc trưng (không bị sửa)", () => {
    const src = readFileSync(MIG001, "utf8");
    expect(src).toMatch(/CREATE\s+TABLE\s+public\.profiles/i);
    expect(src).toMatch(/is_current_user_active/);
  });

  it("migration 002 vẫn có dấu hiệu đặc trưng", () => {
    const src = readFileSync(MIG002, "utf8");
    expect(src).toMatch(/REVOKE\s+EXECUTE\s+ON\s+ALL\s+FUNCTIONS/i);
  });

  it("migration 003 vẫn có dấu hiệu đặc trưng", () => {
    const src = readFileSync(MIG003, "utf8");
    expect(src).toMatch(/aclexplode\(\s*da\.defaclacl\s*\)/i);
  });

  it("migration 004 KHÔNG sửa migration cũ (không có ALTER TABLE profiles, không đụng 11 function cũ)", () => {
    const sql = read();
    expect(sql).not.toMatch(/ALTER\s+TABLE\s+public\.profiles/i);
    expect(sql).not.toMatch(/DROP\s+POLICY[\s\S]*?profiles_/i);
    for (const fn of [
      "update_own_profile",
      "record_consent",
      "request_data_deletion",
      "admin_update_profile_sensitive",
      "admin_handle_deletion_request",
      "log_audit",
      "tg_forbid_modification",
      "tg_handle_new_auth_user",
    ]) {
      const dropOrReplaceOld = new RegExp(
        `CREATE\\s+OR\\s+REPLACE\\s+FUNCTION\\s+public\\.${fn}\\b`,
        "i",
      );
      expect(sql).not.toMatch(dropOrReplaceOld);
    }
  });
});

describe("Migration 004 vòng 2 — chuẩn hoá code/name (btrim)", () => {
  it("classes.code CHECK buộc code = btrim(code) + độ dài 1-32", () => {
    const sql = read();
    // Cột code có CHECK với cả hai điều kiện: btrim và char_length
    expect(sql).toMatch(
      /code\s+TEXT\s+NOT\s+NULL[\s\S]*?CHECK\s*\([\s\S]*?code\s*=\s*btrim\(code\)[\s\S]*?char_length\(code\)\s+BETWEEN\s+1\s+AND\s+32/i,
    );
  });

  it("classes.name CHECK buộc name = btrim(name) + độ dài 1-150", () => {
    const sql = read();
    expect(sql).toMatch(
      /name\s+TEXT\s+NOT\s+NULL[\s\S]*?CHECK\s*\([\s\S]*?name\s*=\s*btrim\(name\)[\s\S]*?char_length\(name\)\s+BETWEEN\s+1\s+AND\s+150/i,
    );
  });

  it("description giữ giới hạn 2000 ký tự (không sửa)", () => {
    expect(read()).toMatch(
      /description[\s\S]*?description\s+IS\s+NULL\s+OR\s+char_length\(description\)\s*<=\s*2000/i,
    );
  });
});

describe("Migration 004 vòng 2 — lifecycle CHECK 2 chiều", () => {
  it("có CHECK constraint class_memberships_status_lifecycle 2 chiều", () => {
    const sql = read();
    expect(sql).toMatch(
      /CONSTRAINT\s+class_memberships_status_lifecycle\s+CHECK\s*\(\s*\(\s*status\s*=\s*'active'\s+AND\s+ended_at\s+IS\s+NULL\s*\)\s+OR\s+\(\s*status\s*=\s*'inactive'\s+AND\s+ended_at\s+IS\s+NOT\s+NULL\s*\)\s*\)/i,
    );
  });

  it("giữ CHECK ended_at >= joined_at (không mất khi thêm lifecycle)", () => {
    expect(read()).toMatch(
      /CONSTRAINT\s+class_memberships_ended_after_joined\s+CHECK\s*\(\s*ended_at\s+IS\s+NULL\s+OR\s+ended_at\s*>=\s*joined_at\s*\)/i,
    );
  });
});

describe("Migration 004 vòng 2 — tg_validate_admin_creator (dùng chung)", () => {
  it("có function tg_validate_admin_creator SECURITY DEFINER + SET search_path", () => {
    const sql = read();
    expect(sql).toMatch(
      /CREATE\s+OR\s+REPLACE\s+FUNCTION\s+public\.tg_validate_admin_creator\(\)[\s\S]*?SECURITY\s+DEFINER[\s\S]*?SET\s+search_path\s*=\s*public,\s*pg_catalog/i,
    );
  });

  it("function kiểm role='admin' + is_active=TRUE khi INSERT", () => {
    const sql = read();
    const fn = sql.match(
      /CREATE\s+OR\s+REPLACE\s+FUNCTION\s+public\.tg_validate_admin_creator[\s\S]*?\$\$;/i,
    );
    expect(fn?.[0] ?? "").toMatch(/v_role\s*<>\s*'admin'[\s\S]*?RAISE\s+EXCEPTION/i);
    expect(fn?.[0] ?? "").toMatch(
      /v_active\s+IS\s+DISTINCT\s+FROM\s+TRUE[\s\S]*?RAISE\s+EXCEPTION/i,
    );
  });

  it("function chặn UPDATE thay đổi created_by (immutable)", () => {
    const sql = read();
    const fn = sql.match(
      /CREATE\s+OR\s+REPLACE\s+FUNCTION\s+public\.tg_validate_admin_creator[\s\S]*?\$\$;/i,
    );
    expect(fn?.[0] ?? "").toMatch(
      /TG_OP\s*=\s*'UPDATE'[\s\S]*?NEW\.created_by\s+IS\s+DISTINCT\s+FROM\s+OLD\.created_by[\s\S]*?RAISE\s+EXCEPTION[\s\S]*?immutable/i,
    );
  });

  it("function REVOKE ALL FROM PUBLIC; KHÔNG grant anon/authenticated", () => {
    const sql = read();
    expect(sql).toMatch(
      /REVOKE\s+ALL\s+ON\s+FUNCTION\s+public\.tg_validate_admin_creator\(\)\s+FROM\s+PUBLIC/i,
    );
    expect(sql).not.toMatch(
      /GRANT\s+EXECUTE\s+ON\s+FUNCTION\s+public\.tg_validate_admin_creator[\s\S]*?TO\s+(anon|authenticated)\b/i,
    );
  });

  it("trigger được attach vào cả classes và class_memberships", () => {
    const sql = read();
    expect(sql).toMatch(
      /CREATE\s+TRIGGER\s+classes_validate_admin_creator[\s\S]*?BEFORE\s+INSERT\s+OR\s+UPDATE\s+ON\s+public\.classes[\s\S]*?EXECUTE\s+FUNCTION\s+public\.tg_validate_admin_creator\(\)/i,
    );
    expect(sql).toMatch(
      /CREATE\s+TRIGGER\s+class_memberships_validate_admin_creator[\s\S]*?BEFORE\s+INSERT\s+OR\s+UPDATE\s+ON\s+public\.class_memberships[\s\S]*?EXECUTE\s+FUNCTION\s+public\.tg_validate_admin_creator\(\)/i,
    );
  });
});

describe("Migration 004 vòng 2 — function privilege snapshot", () => {
  it("KHÔNG GRANT EXECUTE cho trigger function với authenticated (chỉ trigger gọi)", () => {
    const sql = read();
    for (const fn of ["tg_class_memberships_validate", "tg_validate_admin_creator"]) {
      const grantAuth = new RegExp(
        `GRANT\\s+EXECUTE\\s+ON\\s+FUNCTION\\s+public\\.${fn}[^;]*TO\\s+authenticated\\b`,
        "i",
      );
      expect(sql).not.toMatch(grantAuth);
    }
  });

  it("chỉ 3 helper is_class_* được GRANT EXECUTE cho authenticated (không thêm hàm nào khác)", () => {
    const sql = read();
    const grantsToAuth =
      sql.match(
        /GRANT\s+EXECUTE\s+ON\s+FUNCTION\s+public\.[a-z_]+\([^)]*\)\s+TO\s+authenticated/gi,
      ) ?? [];
    expect(grantsToAuth.length).toBe(3);
    for (const g of grantsToAuth) {
      expect(g).toMatch(/is_class_(teacher|student|member)/i);
    }
  });
});

describe("Migration 004 vòng 2 — docs khớp: không viết 'service_role hoặc RPC'", () => {
  it("SQL migration mô tả đường ghi chính là RPC admin (không có 'service_role hoặc RPC')", () => {
    const sql = read();
    expect(sql).not.toMatch(/service[_-]?role\s+ho[aặ]c\s+RPC/i);
    // Đề cập RPC admin ít nhất một lần trong comment
    expect(sql).toMatch(/RPC\s+admin/i);
  });
});
