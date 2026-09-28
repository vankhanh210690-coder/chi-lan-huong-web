/**
 * Static SQL safety tests cho Migration 007 (Codex S2C2 vòng 1 → vòng 2 → vòng 3).
 *
 * Migration 007 tạo:
 *   - 5 helper nội bộ (không grant client):
 *     _require_active_lesson_manager, _require_lesson_owner_or_admin,
 *     _require_teacher_class_scope, _require_teacher_student_scope (SECURITY DEFINER),
 *     _validate_lesson_source_url (vòng 2 mục 3, vòng 3 chuyển SECURITY INVOKER)
 *   - 8 RPC public (grant authenticated):
 *     create_lesson, update_lesson, archive_lesson,
 *     grant_lesson_to_class, revoke_lesson_from_class,
 *     grant_lesson_to_student, revoke_lesson_from_student,
 *     record_lesson_view
 *
 * File này KHÔNG chạy Postgres — chỉ kiểm cấu trúc SQL bằng regex để chống
 * hồi quy khi Codex review vòng sau. Runtime kiểm sẽ đi qua
 * `tests/s2c2-integration.sql`.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = process.cwd();
const MIG_DIR = resolve(ROOT, "supabase/migrations");
const MIG007 = resolve(MIG_DIR, "20260924120000_lesson_management_rpcs.sql");

const read = (): string => readFileSync(MIG007, "utf8");

const HELPERS_DEFINER = [
  { name: "_require_active_lesson_manager", args: "" },
  { name: "_require_lesson_owner_or_admin", args: "UUID" },
  { name: "_require_teacher_class_scope", args: "UUID" },
  { name: "_require_teacher_student_scope", args: "UUID" },
];

// Vòng 3 mục 3: helper thuần chuỗi chuyển SECURITY INVOKER (đặc quyền tối thiểu).
const HELPERS_INVOKER = [{ name: "_validate_lesson_source_url", args: "TEXT" }];

const HELPERS = [...HELPERS_DEFINER, ...HELPERS_INVOKER];

const RPCS = [
  { name: "create_lesson", args: "TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, INT, TEXT, BOOLEAN" },
  { name: "update_lesson", args: "UUID, TIMESTAMPTZ, JSONB" },
  { name: "archive_lesson", args: "UUID" },
  { name: "grant_lesson_to_class", args: "UUID, UUID" },
  { name: "revoke_lesson_from_class", args: "UUID, UUID" },
  { name: "grant_lesson_to_student", args: "UUID, UUID" },
  { name: "revoke_lesson_from_student", args: "UUID, UUID" },
  { name: "record_lesson_view", args: "UUID" },
];

describe("Migration 007 — cấu trúc chung của 4 helper + 8 RPC", () => {
  const sql = read();

  it.each([...HELPERS, ...RPCS])("$name tồn tại", ({ name }) => {
    expect(sql).toMatch(new RegExp(`CREATE\\s+OR\\s+REPLACE\\s+FUNCTION\\s+public\\.${name}\\b`));
  });

  it.each([...HELPERS_DEFINER, ...RPCS])(
    "$name có SECURITY DEFINER + SET search_path",
    ({ name }) => {
      const body = sql.match(
        new RegExp(
          `CREATE\\s+OR\\s+REPLACE\\s+FUNCTION\\s+public\\.${name}\\b[\\s\\S]*?LANGUAGE plpgsql[\\s\\S]*?SECURITY DEFINER[\\s\\S]*?SET search_path\\s*=\\s*public,\\s*pg_catalog`,
        ),
      );
      expect(body, `${name} thiếu SECURITY DEFINER hoặc SET search_path`).not.toBeNull();
    },
  );

  it.each(HELPERS_INVOKER)(
    "$name là SECURITY INVOKER (Codex vòng 3 mục 3 — đặc quyền tối thiểu) + SET search_path",
    ({ name }) => {
      const body = sql.match(
        new RegExp(
          `CREATE\\s+OR\\s+REPLACE\\s+FUNCTION\\s+public\\.${name}\\b[\\s\\S]*?LANGUAGE plpgsql[\\s\\S]*?SECURITY INVOKER[\\s\\S]*?SET search_path\\s*=\\s*public,\\s*pg_catalog[\\s\\S]*?IMMUTABLE`,
        ),
      );
      expect(
        body,
        `${name} thiếu SECURITY INVOKER hoặc SET search_path hoặc IMMUTABLE`,
      ).not.toBeNull();
      // KHÔNG có SECURITY DEFINER trong khối định nghĩa hàm
      const bodySpan = sql.match(
        new RegExp(`CREATE\\s+OR\\s+REPLACE\\s+FUNCTION\\s+public\\.${name}\\b[\\s\\S]*?\\$\\$;`),
      );
      expect(bodySpan).not.toBeNull();
      expect(bodySpan![0]).not.toMatch(/SECURITY\s+DEFINER/);
    },
  );
});

describe("Migration 007 — REVOKE + GRANT đúng scope", () => {
  const sql = read();

  it.each(HELPERS)(
    "helper $name: REVOKE PUBLIC/anon/authenticated (KHÔNG grant)",
    ({ name, args }) => {
      const argsPattern = args ? `\\(${args}\\)` : "\\(\\)";
      expect(sql).toMatch(
        new RegExp(
          `REVOKE ALL ON FUNCTION public\\.${name}${argsPattern}\\s+FROM PUBLIC, anon, authenticated`,
        ),
      );
      // Không có GRANT EXECUTE cho helper nội bộ
      expect(sql).not.toMatch(
        new RegExp(`GRANT EXECUTE ON FUNCTION public\\.${name}${argsPattern}\\s+TO`),
      );
    },
  );

  it.each(RPCS)(
    "RPC $name: REVOKE PUBLIC/anon/authenticated + GRANT authenticated",
    ({ name, args }) => {
      const argsPattern = `\\(${args}\\)`;
      expect(sql).toMatch(
        new RegExp(
          `REVOKE ALL ON FUNCTION public\\.${name}${argsPattern}\\s+FROM PUBLIC, anon, authenticated`,
        ),
      );
      expect(sql).toMatch(
        new RegExp(
          `GRANT\\s+EXECUTE ON FUNCTION public\\.${name}${argsPattern}\\s+TO authenticated`,
        ),
      );
    },
  );
});

describe("Migration 007 — Không nhận actor/created_by/timestamps từ client", () => {
  const sql = read();

  it("KHÔNG có parameter `p_actor_id` ở bất kỳ RPC/helper nào", () => {
    expect(sql).not.toMatch(/\bp_actor_id\b/);
  });

  it("KHÔNG có parameter `p_created_by`", () => {
    expect(sql).not.toMatch(/\bp_created_by\b/);
  });

  it("KHÔNG có parameter `p_granted_by`", () => {
    expect(sql).not.toMatch(/\bp_granted_by\b/);
  });

  it("KHÔNG có parameter `p_revoked_by`", () => {
    expect(sql).not.toMatch(/\bp_revoked_by\b/);
  });

  it("KHÔNG có parameter `p_created_at` / `p_updated_at` / `p_archived_at` / `p_granted_at` / `p_revoked_at`", () => {
    expect(sql).not.toMatch(/\bp_(created_at|updated_at|archived_at|granted_at|revoked_at)\b/);
  });

  it("update_lesson CHỈ chấp nhận `p_expected_updated_at` (kiểm optimistic lock)", () => {
    // Có tham số p_expected_updated_at
    expect(sql).toMatch(/update_lesson[\s\S]*?p_expected_updated_at\s+TIMESTAMPTZ/);
    // KHÔNG cho phép caller đặt updated_at qua patch
    const patchWhitelist = sql.match(/v_allowed TEXT\[\]\s*:=\s*ARRAY\[([\s\S]*?)\];/);
    expect(patchWhitelist).not.toBeNull();
    expect(patchWhitelist![1]).not.toMatch(
      /'updated_at'|'created_at'|'archived_at'|'status'|'created_by'/,
    );
  });
});

describe("Migration 007 — audit trong cùng transaction", () => {
  const sql = read();

  const AUDITS: Array<[string, string]> = [
    ["create_lesson", "lesson.create"],
    ["update_lesson", "lesson.update"],
    ["archive_lesson", "lesson.archive"],
    ["grant_lesson_to_class", "lesson.permission.class.grant"],
    ["revoke_lesson_from_class", "lesson.permission.class.revoke"],
    ["grant_lesson_to_student", "lesson.permission.user.grant"],
    ["revoke_lesson_from_student", "lesson.permission.user.revoke"],
    ["record_lesson_view", "lesson.view"],
  ];

  it.each(AUDITS)("%s gọi log_audit với action '%s'", (rpc, action) => {
    const body = sql.match(
      new RegExp(
        `FUNCTION\\s+public\\.${rpc}\\b[\\s\\S]*?PERFORM\\s+public\\.log_audit\\(\\s*'${action.replace(
          /\./g,
          "\\.",
        )}'`,
      ),
    );
    expect(body, `${rpc} không audit '${action}'`).not.toBeNull();
  });

  it("archive_lesson idempotent — không audit khi đã archived", () => {
    const body = sql.match(/FUNCTION public\.archive_lesson\b[\s\S]*?\$\$;/);
    expect(body).not.toBeNull();
    // Có nhánh early RETURN khi status='archived' TRƯỚC khi audit
    expect(body![0]).toMatch(
      /IF v_status = 'archived' THEN[\s\S]*?RETURN p_lesson_id[\s\S]*?END IF[\s\S]*?PERFORM public\.log_audit\('lesson\.archive'/,
    );
  });

  it("grant_lesson_to_class idempotent — không audit khi trả existing", () => {
    const body = sql.match(/FUNCTION public\.grant_lesson_to_class\b[\s\S]*?\$\$;/);
    expect(body).not.toBeNull();
    // Có nhánh RETURN existing v_lcp_id TRƯỚC audit
    expect(body![0]).toMatch(/IF FOUND THEN[\s\S]*?RETURN v_lcp_id[\s\S]*?END IF/);
  });

  it("revoke_lesson_from_class idempotent — không audit khi không có active permission", () => {
    const body = sql.match(/FUNCTION public\.revoke_lesson_from_class\b[\s\S]*?\$\$;/);
    expect(body).not.toBeNull();
    expect(body![0]).toMatch(/IF NOT FOUND THEN[\s\S]*?RETURN NULL/);
  });

  it("record_lesson_view anti-spam 60s window", () => {
    const body = sql.match(/FUNCTION public\.record_lesson_view\b[\s\S]*?\$\$;/);
    expect(body).not.toBeNull();
    // Có query kiểm audit_logs với 60s window
    expect(body![0]).toMatch(
      /SELECT EXISTS\s*\(\s*SELECT 1 FROM public\.audit_logs[\s\S]*?action = 'lesson\.view'[\s\S]*?target_id = p_lesson_id[\s\S]*?created_at > \(now\(\) - interval '60 seconds'\)/,
    );
    // Chỉ log_audit khi NOT v_spam
    expect(body![0]).toMatch(
      /IF NOT v_spam THEN[\s\S]*?PERFORM public\.log_audit\(\s*'lesson\.view'/,
    );
  });
});

describe("Migration 007 — Actor lấy từ auth.uid(), không từ client", () => {
  const sql = read();

  it("create_lesson INSERT với created_by = auth.uid()", () => {
    const body = sql.match(/FUNCTION public\.create_lesson\b[\s\S]*?\$\$;/);
    expect(body).not.toBeNull();
    expect(body![0]).toMatch(/INSERT INTO public\.lessons[\s\S]*?created_by[\s\S]*?auth\.uid\(\)/);
  });

  it("grant_lesson_to_class INSERT với granted_by = auth.uid()", () => {
    const body = sql.match(/FUNCTION public\.grant_lesson_to_class\b[\s\S]*?\$\$;/);
    expect(body).not.toBeNull();
    expect(body![0]).toMatch(
      /INSERT INTO public\.lesson_class_permissions[\s\S]*?granted_by[\s\S]*?v_uid\b/,
    );
    // v_uid được gán từ auth.uid()
    expect(body![0]).toMatch(/v_uid\s+UUID\s*:=\s*auth\.uid\(\)/);
  });

  it("grant_lesson_to_student INSERT với granted_by = auth.uid()", () => {
    const body = sql.match(/FUNCTION public\.grant_lesson_to_student\b[\s\S]*?\$\$;/);
    expect(body).not.toBeNull();
    expect(body![0]).toMatch(
      /INSERT INTO public\.lesson_user_permissions[\s\S]*?granted_by[\s\S]*?v_uid\b/,
    );
    expect(body![0]).toMatch(/v_uid\s+UUID\s*:=\s*auth\.uid\(\)/);
  });

  it("revoke_lesson_from_class UPDATE với revoked_by = auth.uid()", () => {
    const body = sql.match(/FUNCTION public\.revoke_lesson_from_class\b[\s\S]*?\$\$;/);
    expect(body).not.toBeNull();
    expect(body![0]).toMatch(
      /UPDATE public\.lesson_class_permissions\s+SET revoked_at = now\(\),\s+revoked_by = v_uid/,
    );
  });

  it("revoke_lesson_from_student UPDATE với revoked_by = auth.uid()", () => {
    const body = sql.match(/FUNCTION public\.revoke_lesson_from_student\b[\s\S]*?\$\$;/);
    expect(body).not.toBeNull();
    expect(body![0]).toMatch(
      /UPDATE public\.lesson_user_permissions\s+SET revoked_at = now\(\),\s+revoked_by = v_uid/,
    );
  });
});

describe("Migration 007 — Optimistic lock update_lesson", () => {
  const sql = read();
  const body = sql.match(/FUNCTION public\.update_lesson\b[\s\S]*?\$\$;/);

  it("có kiểm updated_at TRƯỚC UPDATE (RAISE lock_not_available)", () => {
    expect(body).not.toBeNull();
    expect(body![0]).toMatch(
      /v_cur\.updated_at IS DISTINCT FROM p_expected_updated_at THEN[\s\S]*?RAISE EXCEPTION[\s\S]*?lock_not_available/,
    );
  });

  it("UPDATE có WHERE updated_at = p_expected_updated_at (double-check race)", () => {
    expect(body![0]).toMatch(
      /UPDATE public\.lessons[\s\S]*?WHERE id = p_lesson_id[\s\S]*?AND updated_at = p_expected_updated_at[\s\S]*?AND status = 'active'/,
    );
  });

  it("payload rỗng bị chặn (RAISE check_violation)", () => {
    expect(body![0]).toMatch(
      /array_length\(v_keys, 1\) IS NULL THEN[\s\S]*?RAISE EXCEPTION 'Patch rỗng/,
    );
  });

  it("whitelist keys chỉ chứa trường an toàn (không status/created_by/timestamps)", () => {
    expect(body![0]).toMatch(
      /v_allowed TEXT\[\]\s*:=\s*ARRAY\['title','description','program','level','skill','topic',\s*'order_no','source_url','is_public_warning'\]/,
    );
  });

  it("KHÔNG cho sửa lesson archived", () => {
    expect(body![0]).toMatch(
      /v_cur\.status <> 'active' THEN[\s\S]*?RAISE EXCEPTION 'Bài giảng đã lưu trữ/,
    );
  });
});

describe("Migration 007 — Teacher revoke rule (Codex mục 3.8 → vòng 2 mục 2)", () => {
  const sql = read();

  it("revoke_lesson_from_student: teacher revoke được nếu (còn scope) OR (granted_by=self)", () => {
    const body = sql.match(/FUNCTION public\.revoke_lesson_from_student\b[\s\S]*?\$\$;/);
    expect(body).not.toBeNull();
    // Kiểm v_still_scope
    expect(body![0]).toMatch(/v_still_scope\s*:=\s*public\.is_teacher_of_student/);
    // Kiểm v_grantor
    expect(body![0]).toMatch(/SELECT granted_by INTO v_grantor/);
    // Điều kiện OR
    expect(body![0]).toMatch(
      /IF NOT v_still_scope AND \(v_grantor IS DISTINCT FROM v_uid\) THEN[\s\S]*?RAISE EXCEPTION/,
    );
  });

  it("revoke_lesson_from_class: quy tắc đối xứng (vòng 2 mục 2) — is_class_teacher OR granted_by=self", () => {
    const body = sql.match(/FUNCTION public\.revoke_lesson_from_class\b[\s\S]*?\$\$;/);
    expect(body).not.toBeNull();
    // KHÔNG gọi cứng _require_teacher_class_scope nữa (đã thay bằng OR-based)
    expect(body![0]).not.toMatch(/PERFORM public\._require_teacher_class_scope/);
    // Kiểm v_still_scope := is_class_teacher
    expect(body![0]).toMatch(/v_still_scope\s*:=\s*public\.is_class_teacher/);
    // Kiểm v_grantor lấy từ lesson_class_permissions
    expect(body![0]).toMatch(
      /SELECT granted_by INTO v_grantor[\s\S]*?FROM public\.lesson_class_permissions/,
    );
    // Điều kiện OR đối xứng student
    expect(body![0]).toMatch(
      /IF NOT v_still_scope AND \(v_grantor IS DISTINCT FROM v_uid\) THEN[\s\S]*?RAISE EXCEPTION/,
    );
  });
});

describe("Migration 007 — Source URL validation helper (vòng 2 mục 3 → vòng 3 mục 3+4)", () => {
  const sql = read();
  const helperBody = sql.match(
    /FUNCTION public\._validate_lesson_source_url\(p_url TEXT\)[\s\S]*?\$\$;/,
  );

  it("_validate_lesson_source_url tồn tại + SECURITY INVOKER + IMMUTABLE + search_path", () => {
    expect(helperBody).not.toBeNull();
    expect(helperBody![0]).toMatch(/SECURITY INVOKER/);
    expect(helperBody![0]).not.toMatch(/SECURITY DEFINER/);
    expect(helperBody![0]).toMatch(/IMMUTABLE/);
    expect(helperBody![0]).toMatch(/SET search_path\s*=\s*public,\s*pg_catalog/);
  });

  it("Helper REVOKE ALL FROM PUBLIC/anon/authenticated, KHÔNG có GRANT", () => {
    expect(sql).toMatch(
      /REVOKE ALL ON FUNCTION public\._validate_lesson_source_url\(TEXT\)\s+FROM PUBLIC, anon, authenticated/,
    );
    expect(sql).not.toMatch(
      /GRANT\s+EXECUTE ON FUNCTION public\._validate_lesson_source_url\(TEXT\)\s+TO/,
    );
  });

  it("Trim btrim + kiểm rỗng + length + control + whitespace + userinfo + regex HTTPS", () => {
    expect(helperBody).not.toBeNull();
    // btrim để trim khoảng trắng đầu/cuối trước khi kiểm
    expect(helperBody![0]).toMatch(/btrim\(p_url\)/);
    // char_length rỗng và range [12, 2048]
    expect(helperBody![0]).toMatch(/char_length\(v_url\)\s*=\s*0/);
    expect(helperBody![0]).toMatch(/char_length\(v_url\)\s*<\s*12/);
    expect(helperBody![0]).toMatch(/char_length\(v_url\)\s*>\s*2048/);
    // Chặn control chars
    expect(helperBody![0]).toMatch(/\[\[:cntrl:\]\]/);
    // Chặn whitespace bên trong
    expect(helperBody![0]).toMatch(/\\s/);
    // Regex bắt đầu bằng https://
    expect(helperBody![0]).toMatch(/\^https:\/\//);
    // Vòng 3: dùng starts_with cho prefix HTTPS strict (bên cạnh regex)
    expect(helperBody![0]).toMatch(/starts_with\(v_url, 'https:\/\/'\)/);
    // Chặn userinfo user:pass@host — kiểm authority (v_authority sau split '/')
    expect(helperBody![0]).toMatch(/position\('@' in v_authority\)/);
  });

  it("Vòng 3 mục 4: chặn backslash + authority rỗng (https:/// https://? https://#)", () => {
    expect(helperBody).not.toBeNull();
    // Backslash: dùng position('\' in v_url) — 1 literal backslash trong SQL
    expect(helperBody![0]).toMatch(/position\('\\' in v_url\)/);
    expect(helperBody![0]).toMatch(/backslash/);
    // Authority rỗng: extract v_authority + check char_length = 0
    expect(helperBody![0]).toMatch(/v_authority\s+TEXT/);
    expect(helperBody![0]).toMatch(/v_authority\s*:=\s*split_part\(v_url, '\/', 3\)/);
    expect(helperBody![0]).toMatch(/split_part\(v_authority, '\?', 1\)/);
    expect(helperBody![0]).toMatch(/split_part\(v_authority, '#', 1\)/);
    expect(helperBody![0]).toMatch(/char_length\(v_authority\)\s*=\s*0/);
    expect(helperBody![0]).toMatch(/authority rỗng/);
  });

  it("create_lesson gọi _validate_lesson_source_url cho p_source_url", () => {
    const body = sql.match(/FUNCTION public\.create_lesson\b[\s\S]*?\$\$;/);
    expect(body).not.toBeNull();
    expect(body![0]).toMatch(/v_url\s*:=\s*public\._validate_lesson_source_url\(p_source_url\)/);
    // INSERT dùng v_url (đã trim) thay vì p_source_url thô
    expect(body![0]).toMatch(/INSERT INTO public\.lessons[\s\S]*?v_url\b/);
  });

  it("update_lesson gọi cùng helper khi patch có 'source_url'", () => {
    const body = sql.match(/FUNCTION public\.update_lesson\b[\s\S]*?\$\$;/);
    expect(body).not.toBeNull();
    expect(body![0]).toMatch(
      /IF p_patch \? 'source_url' THEN[\s\S]*?v_new_url\s*:=\s*public\._validate_lesson_source_url\(p_patch->>'source_url'\)/,
    );
  });

  it("Meta audit lesson.create KHÔNG chứa title / source_url (chỉ slug + skill)", () => {
    const body = sql.match(/FUNCTION public\.create_lesson\b[\s\S]*?\$\$;/);
    expect(body).not.toBeNull();
    const auditCall = body![0].match(/PERFORM public\.log_audit\(\s*'lesson\.create'[\s\S]*?\);/);
    expect(auditCall).not.toBeNull();
    expect(auditCall![0]).not.toMatch(/'title'/);
    expect(auditCall![0]).not.toMatch(/'source_url'/);
    expect(auditCall![0]).not.toMatch(/v_url\b/);
    // Vẫn giữ slug + skill để phục vụ tra cứu
    expect(auditCall![0]).toMatch(/'slug'/);
    expect(auditCall![0]).toMatch(/'skill'/);
  });
});

describe("Migration 007 — Advisory lock record_lesson_view (vòng 2 mục 4)", () => {
  const sql = read();
  const body = sql.match(/FUNCTION public\.record_lesson_view\b[\s\S]*?\$\$;/);

  it("Có pg_advisory_xact_lock TRƯỚC EXISTS check 60s", () => {
    expect(body).not.toBeNull();
    // Lock scope transaction (xact), không session
    expect(body![0]).toMatch(
      /PERFORM pg_advisory_xact_lock\(\s*hashtextextended\([\s\S]*?v_uid[\s\S]*?p_lesson_id[\s\S]*?\)\s*\)/,
    );
    // Không dùng session-level lock (dễ leak)
    expect(body![0]).not.toMatch(/pg_advisory_lock\b(?!_xact)/);
    // Lock nằm TRƯỚC EXISTS check
    const lockIdx = body![0].search(/pg_advisory_xact_lock/);
    const existsIdx = body![0].search(/SELECT EXISTS[\s\S]*?FROM public\.audit_logs/);
    expect(lockIdx).toBeGreaterThanOrEqual(0);
    expect(existsIdx).toBeGreaterThan(lockIdx);
  });

  it("Key lock kết hợp actor + lesson (không lock toàn cục)", () => {
    expect(body).not.toBeNull();
    // Hash bao gồm cả v_uid và p_lesson_id — chống deadlock giữa các cặp khác
    expect(body![0]).toMatch(/hashtextextended\(\s*v_uid::text[\s\S]*?p_lesson_id::text/);
  });

  it("KHÔNG nuốt lỗi audit trong BEGIN..EXCEPTION", () => {
    expect(body).not.toBeNull();
    // Không có EXCEPTION WHEN OTHERS bao quanh log_audit trong hàm này
    expect(body![0]).not.toMatch(/EXCEPTION WHEN OTHERS[\s\S]*?log_audit/);
  });
});

describe("Migration 007 — record_lesson_view", () => {
  const sql = read();
  const body = sql.match(/FUNCTION public\.record_lesson_view\b[\s\S]*?\$\$;/);

  it("RETURNS TABLE (lesson_id, title, source_url, is_public_warning)", () => {
    expect(sql).toMatch(
      /FUNCTION public\.record_lesson_view\(p_lesson_id UUID\)\s*RETURNS TABLE\s*\(\s*lesson_id\s+UUID,\s*title\s+TEXT,\s*source_url\s+TEXT,\s*is_public_warning\s+BOOLEAN/,
    );
  });

  it("Chặn anonymous + inactive TRƯỚC khi trả URL", () => {
    expect(body).not.toBeNull();
    expect(body![0]).toMatch(/v_uid IS NULL THEN[\s\S]*?RAISE EXCEPTION 'Chưa đăng nhập/);
    expect(body![0]).toMatch(
      /NOT public\.is_current_user_active\(\) THEN[\s\S]*?RAISE EXCEPTION 'Tài khoản không active/,
    );
  });

  it("Dùng can_current_user_view_lesson để kiểm quyền (bao trọn admin/teacher/student)", () => {
    expect(body![0]).toMatch(
      /NOT public\.can_current_user_view_lesson\(p_lesson_id\) THEN[\s\S]*?RAISE EXCEPTION/,
    );
  });

  it("Meta audit KHÔNG chứa URL/token nhạy cảm (chỉ source_type)", () => {
    expect(body![0]).toMatch(/jsonb_build_object\('source_type', v_row\.source_type\)/);
    // Không log source_url trong meta
    expect(body![0]).not.toMatch(/jsonb_build_object[\s\S]*?'source_url'[\s\S]*?v_row\.source_url/);
    // Không log full lesson row hoặc title trong meta
    expect(body![0]).not.toMatch(/jsonb_build_object[\s\S]*?'title'\s*,\s*v_row\.title/);
  });
});

describe("Migration 007 — Không dynamic SQL / không phá lớp bảo vệ hiện có", () => {
  const sql = read();

  it("KHÔNG dynamic SQL (EXECUTE format / EXECUTE '...')", () => {
    expect(sql).not.toMatch(/EXECUTE\s+format\(/i);
    expect(sql).not.toMatch(/EXECUTE\s+'/);
  });

  it("KHÔNG ALTER/DROP function/table của migration 001-006", () => {
    for (const fn of [
      "log_audit",
      "is_current_user_admin",
      "is_current_user_active",
      "is_class_teacher",
      "is_class_student",
      "is_class_member",
      "is_lesson_creator",
      "can_current_user_view_lesson",
      "is_teacher_of_student",
      "_require_admin",
      "create_class",
      "update_class",
      "archive_class",
      "assign_teacher",
      "add_student",
      "end_membership",
    ]) {
      expect(sql).not.toMatch(new RegExp(`ALTER FUNCTION[\\s\\S]*${fn}`));
      expect(sql).not.toMatch(new RegExp(`DROP FUNCTION[\\s\\S]*${fn}`));
      expect(sql).not.toMatch(new RegExp(`CREATE OR REPLACE FUNCTION public\\.${fn}\\b`));
    }
  });

  it("KHÔNG DROP/ALTER TABLE hoặc ALTER DEFAULT PRIVILEGES", () => {
    expect(sql).not.toMatch(/DROP TABLE/i);
    expect(sql).not.toMatch(/ALTER TABLE/i);
    expect(sql).not.toMatch(/ALTER DEFAULT PRIVILEGES/i);
  });

  it("KHÔNG dùng bảng `class_members` (đã đổi sang `class_memberships`)", () => {
    expect(sql).not.toMatch(/\bclass_members\b(?!hips)/);
  });

  it("KHÔNG import http/plpython/plperl extension", () => {
    expect(sql).not.toMatch(/CREATE EXTENSION[\s\S]*http/i);
    expect(sql).not.toMatch(/plpython|plperl/i);
  });
});

describe("Migration 007 — Header comment + SHA lịch sử", () => {
  const sql = read();

  it("Header ghi Migration 007 + Codex S2C2 vòng 1 → vòng 2 → vòng 3", () => {
    expect(sql).toMatch(/Migration 007/);
    expect(sql).toMatch(/Codex S2C2 vòng 1/);
    expect(sql).toMatch(/vòng 2/);
    expect(sql).toMatch(/vòng 3/);
  });

  it("Header liệt kê SHA migration 001-006", () => {
    for (const sha of [
      "d97e67d4198dc4870204852b80c23c66aa064ce117cc4c5e30a38f4bc3a61cc4",
      "3f9aacef561e420871bca8a1e31f2e3a20427a58de55a8a7732a786493dfb11b",
      "a8e320e711fee9e228e983a30b34a66adba4b5f1b7967bc0f97f175bee223ebb",
      "927825b45058aecda6f622ee404dcc534a4f3f53f13a05b8a80766955580d6ad",
      "7647f33cb44cac6eaad6f2379572f31c51f90ef7dd104feffb6bb646d5bd6817",
      "77f1c688f6c34b0aff16e86bb31609106d13c35d5c784967f320cde167e7698d",
    ]) {
      expect(sql).toContain(sha);
    }
  });

  it("Comment tiếng Việt", () => {
    expect(sql).toMatch(/[À-ỹ]/u);
  });

  it("KHÔNG hard-code link/email/dữ liệu thật", () => {
    expect(sql).not.toMatch(/@gmail\.com|@drhoangtuan|Lan Hương|Chị Hương/);
    expect(sql).not.toMatch(/github\.io/);
  });
});
