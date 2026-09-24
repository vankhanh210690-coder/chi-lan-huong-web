/**
 * Static SQL safety tests cho Migration 006 (Codex S2C1 vòng 1 → vòng 3).
 *
 * Migration 006 tạo:
 *   - 3 bảng: `lessons`, `lesson_class_permissions`, `lesson_user_permissions`.
 *   - 3 trigger validate + 1 trigger touch updated_at = 4 trigger function.
 *   - 3 helper: `is_lesson_creator`, `can_current_user_view_lesson`,
 *     `is_teacher_of_student` (vòng 2 thêm).
 *   - RLS ENABLE+FORCE, 11 policy (vòng 2 thêm `lup_select_teacher_of_student`),
 *     GRANT SELECT authenticated, REVOKE PUBLIC/anon.
 *
 * File này KHÔNG chạy Postgres — chỉ kiểm cấu trúc SQL bằng regex để chống
 * hồi quy khi Codex review vòng sau. Runtime kiểm sẽ đi qua
 * `tests/s2c1-integration.sql`.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = process.cwd();
const MIG_DIR = resolve(ROOT, "supabase/migrations");
const MIG006 = resolve(MIG_DIR, "20260923110000_create_lessons_and_permissions.sql");

const read = (): string => readFileSync(MIG006, "utf8");

const TABLES = ["lessons", "lesson_class_permissions", "lesson_user_permissions"];

describe("Migration 006 — 3 bảng tồn tại và đúng cột chính", () => {
  const sql = read();

  it.each(TABLES)("CREATE TABLE public.%s tồn tại", (t) => {
    expect(sql).toMatch(new RegExp(`CREATE TABLE public\\.${t}\\s*\\(`));
  });

  it("`lessons` có các cột bắt buộc", () => {
    for (const col of [
      "id",
      "title",
      "slug",
      "description",
      "program",
      "level",
      "skill",
      "topic",
      "order_no",
      "source_type",
      "source_url",
      "is_public_warning",
      "status",
      "archived_at",
      "created_by",
      "created_at",
      "updated_at",
    ]) {
      expect(sql, `lessons thiếu cột ${col}`).toMatch(new RegExp(`\\b${col}\\b`));
    }
  });

  it("`lesson_class_permissions` có cột lifecycle revoked_at + revoked_by", () => {
    for (const col of [
      "lesson_id",
      "class_id",
      "granted_by",
      "granted_at",
      "revoked_at",
      "revoked_by",
    ]) {
      expect(sql).toMatch(new RegExp(`\\b${col}\\b`));
    }
  });

  it("`lesson_user_permissions` có cột lifecycle revoked_at + revoked_by", () => {
    for (const col of ["user_id", "granted_by", "granted_at", "revoked_at", "revoked_by"]) {
      expect(sql).toMatch(new RegExp(`\\b${col}\\b`));
    }
  });
});

describe("Migration 006 — CHECK constraints trên `lessons`", () => {
  const sql = read();

  it("title + slug bắt buộc btrim + độ dài", () => {
    expect(sql).toMatch(/title\s*=\s*btrim\(title\)/);
    expect(sql).toMatch(/slug\s*=\s*btrim\(slug\)/);
    expect(sql).toMatch(/char_length\(title\)\s*BETWEEN\s*1\s*AND\s*200/);
    expect(sql).toMatch(/char_length\(slug\)\s*BETWEEN\s*1\s*AND\s*120/);
  });

  it("slug CHECK charset (a-z0-9-)", () => {
    expect(sql).toMatch(/lessons_slug_charset/);
    expect(sql).toMatch(/slug\s*~\s*'\^\[a-z0-9\]/);
  });

  it("description tối đa 4000 ký tự", () => {
    expect(sql).toMatch(/description IS NULL OR char_length\(description\) <= 4000/);
  });

  it("skill CHECK whitelist KHÔNG có 'speaking' (Q002 + Q035)", () => {
    // Skill whitelist phải tồn tại
    expect(sql).toMatch(/lessons_skill_whitelist/);
    expect(sql).toMatch(/skill IN \('writing','vocabulary','grammar','listening','reading'\)/);
    // 'speaking' KHÔNG được xuất hiện như một giá trị whitelist skill
    expect(sql).not.toMatch(/skill IN \([^)]*'speaking'/);
  });

  it("source_type CHECK MVP CHỈ chấp nhận 'external_link'", () => {
    expect(sql).toMatch(/lessons_source_type_mvp/);
    expect(sql).toMatch(/source_type = 'external_link'/);
    // Không có internal_html/packaged trong CHECK cứng của MVP.
    // (Comment có thể nhắc — chấp nhận. Ta chỉ cấm ở CHECK.)
    expect(sql).not.toMatch(/source_type IN \([^)]*'internal_html'/);
    expect(sql).not.toMatch(/source_type IN \([^)]*'packaged'/);
  });

  it("source_url CHECK HTTPS-only (chặn http/javascript/data/file)", () => {
    expect(sql).toMatch(/lessons_source_url_https/);
    // Regex phải bắt đầu bằng ^https:// (từ chối http/js/data/file/protocol-relative)
    expect(sql).toMatch(/source_url\s*~\s*'\^https:\/\//);
    // Không có nhánh nào chấp nhận http:// hay các scheme độc
    expect(sql).not.toMatch(/source_url\s*~\s*'\^http:\/\//);
  });

  it("source_url CHECK chặn credential `user:pass@host`", () => {
    expect(sql).toMatch(/lessons_source_url_no_userinfo/);
    expect(sql).toMatch(/position\('@' in split_part\(source_url, '\/', 3\)\) = 0/);
  });

  it("source_url có giới hạn độ dài", () => {
    expect(sql).toMatch(/char_length\(source_url\)\s*BETWEEN\s*12\s*AND\s*2048/);
  });

  it("status whitelist + lifecycle 2 chiều", () => {
    expect(sql).toMatch(/lessons_status_whitelist/);
    expect(sql).toMatch(/status IN \('active','archived'\)/);
    expect(sql).toMatch(/lessons_archived_lifecycle/);
    expect(sql).toMatch(
      /\(status = 'active'\s+AND archived_at IS NULL\)[\s\S]*OR[\s\S]*\(status = 'archived' AND archived_at IS NOT NULL\)/,
    );
  });

  it("is_public_warning DEFAULT TRUE (cảnh báo link công khai — Q044)", () => {
    expect(sql).toMatch(/is_public_warning BOOLEAN NOT NULL DEFAULT TRUE/);
  });

  it("created_by FK ON DELETE RESTRICT (bảo toàn lịch sử — không CASCADE)", () => {
    expect(sql).toMatch(
      /created_by\s+UUID NOT NULL REFERENCES public\.profiles\(id\)\s+ON DELETE RESTRICT/,
    );
  });
});

describe("Migration 006 — CHECK constraints + FK trên LCP + LUP", () => {
  const sql = read();

  it("LCP FK ON DELETE RESTRICT (không CASCADE — Codex S2A convention)", () => {
    expect(sql).toMatch(
      /lesson_id\s+UUID NOT NULL REFERENCES public\.lessons\(id\)\s+ON DELETE RESTRICT/,
    );
    expect(sql).toMatch(
      /class_id\s+UUID NOT NULL REFERENCES public\.classes\(id\)\s+ON DELETE RESTRICT/,
    );
  });

  it("LUP FK ON DELETE RESTRICT", () => {
    expect(sql).toMatch(
      /user_id\s+UUID NOT NULL REFERENCES public\.profiles\(id\)\s+ON DELETE RESTRICT/,
    );
  });

  it("granted_by và revoked_by FK profiles RESTRICT", () => {
    // 2 lần LCP + 2 lần LUP
    const matches = sql.match(
      /granted_by UUID NOT NULL REFERENCES public\.profiles\(id\) ON DELETE RESTRICT/g,
    );
    expect((matches ?? []).length).toBeGreaterThanOrEqual(2);
    const revMatches = sql.match(
      /revoked_by UUID REFERENCES public\.profiles\(id\) ON DELETE RESTRICT/g,
    );
    expect((revMatches ?? []).length).toBeGreaterThanOrEqual(2);
  });

  it("LCP + LUP lifecycle CHECK — revoked_at ↔ revoked_by đồng bộ + revoked_at >= granted_at", () => {
    expect(sql).toMatch(/lcp_revoked_lifecycle/);
    expect(sql).toMatch(/lup_revoked_lifecycle/);
    // Đủ 2 CHECK cùng nội dung
    const lifecycle =
      /\(revoked_at IS NULL\s+AND revoked_by IS NULL\)\s+OR\s+\(revoked_at IS NOT NULL AND revoked_by IS NOT NULL AND revoked_at >= granted_at\)/g;
    const found = sql.match(lifecycle);
    expect((found ?? []).length).toBeGreaterThanOrEqual(2);
  });
});

describe("Migration 006 — Partial unique index cấp lại an toàn", () => {
  const sql = read();

  it("LCP unique active pair partial index WHERE revoked_at IS NULL", () => {
    expect(sql).toMatch(
      /CREATE UNIQUE INDEX lcp_unique_active_pair[\s\S]*ON public\.lesson_class_permissions \(lesson_id, class_id\)[\s\S]*WHERE revoked_at IS NULL/,
    );
  });

  it("LUP unique active pair partial index WHERE revoked_at IS NULL", () => {
    expect(sql).toMatch(
      /CREATE UNIQUE INDEX lup_unique_active_pair[\s\S]*ON public\.lesson_user_permissions \(lesson_id, user_id\)[\s\S]*WHERE revoked_at IS NULL/,
    );
  });

  it("lessons slug unique case-insensitive qua LOWER(slug)", () => {
    expect(sql).toMatch(
      /CREATE UNIQUE INDEX lessons_slug_lower_key ON public\.lessons \(LOWER\(slug\)\)/,
    );
  });
});

describe("Migration 006 — Trigger validate", () => {
  const sql = read();

  it("`tg_validate_lesson_creator` — SECURITY DEFINER + SET search_path + REVOKE PUBLIC + attach BEFORE INSERT OR UPDATE", () => {
    expect(sql).toMatch(/FUNCTION public\.tg_validate_lesson_creator\(\)/);
    expect(sql).toMatch(/tg_validate_lesson_creator[\s\S]*SECURITY DEFINER/);
    expect(sql).toMatch(/tg_validate_lesson_creator[\s\S]*SET search_path = public, pg_catalog/);
    expect(sql).toMatch(
      /REVOKE ALL ON FUNCTION public\.tg_validate_lesson_creator\(\) FROM PUBLIC/,
    );
    expect(sql).toMatch(
      /CREATE TRIGGER lessons_validate_creator[\s\S]*BEFORE INSERT OR UPDATE ON public\.lessons/,
    );
  });

  it("`tg_validate_lcp` + `tg_validate_lup` — cùng chuẩn security", () => {
    for (const fn of ["tg_validate_lcp", "tg_validate_lup"]) {
      expect(sql).toMatch(new RegExp(`FUNCTION public\\.${fn}\\(\\)`));
      expect(sql).toMatch(new RegExp(`${fn}[\\s\\S]*SECURITY DEFINER`));
      expect(sql).toMatch(new RegExp(`${fn}[\\s\\S]*SET search_path = public, pg_catalog`));
      expect(sql).toMatch(new RegExp(`REVOKE ALL ON FUNCTION public\\.${fn}\\(\\) FROM PUBLIC`));
    }
  });

  it("Trigger LCP + LUP attach BEFORE INSERT OR UPDATE", () => {
    expect(sql).toMatch(
      /CREATE TRIGGER lcp_validate[\s\S]*BEFORE INSERT OR UPDATE ON public\.lesson_class_permissions/,
    );
    expect(sql).toMatch(
      /CREATE TRIGGER lup_validate[\s\S]*BEFORE INSERT OR UPDATE ON public\.lesson_user_permissions/,
    );
  });

  it("touch updated_at trigger cho lessons", () => {
    expect(sql).toMatch(/FUNCTION public\.tg_lessons_touch_updated_at\(\)/);
    expect(sql).toMatch(
      /CREATE TRIGGER lessons_touch_updated_at[\s\S]*BEFORE UPDATE ON public\.lessons/,
    );
  });

  it("Chặn cấp permission cho lesson archived (LCP + LUP)", () => {
    expect(sql).toMatch(/Không cấp quyền cho bài giảng không active/);
  });

  it("Chặn cấp LCP cho class không active", () => {
    expect(sql).toMatch(/Không cấp quyền cho lớp không active/);
  });

  it("LUP CHỈ cho student active (chặn admin/teacher)", () => {
    expect(sql).toMatch(/Quyền cá nhân chỉ cấp cho student/);
    expect(sql).toMatch(/Không cấp quyền cho tài khoản không active/);
  });

  it("granted_by / revoked_by phải là admin/teacher active", () => {
    // 2 lần LCP + 2 lần LUP (granted + revoked)
    const grantorMatches = sql.match(/granted_by phải là admin\/teacher đang active/g);
    expect((grantorMatches ?? []).length).toBeGreaterThanOrEqual(2);
    const revokerMatches = sql.match(/revoked_by phải là admin\/teacher đang active/g);
    expect((revokerMatches ?? []).length).toBeGreaterThanOrEqual(2);
  });

  it("granted_by / granted_at / lesson_id / class_id | user_id immutable", () => {
    expect(sql).toMatch(/Không thay đổi lesson_id\/class_id\/granted_by\/granted_at/);
    expect(sql).toMatch(/Không thay đổi lesson_id\/user_id\/granted_by\/granted_at/);
  });

  it("Sau khi revoke — revoked_at + revoked_by immutable (Codex vòng 2 mục III)", () => {
    // Message immutable (LCP + LUP dùng cùng chuỗi)
    const immutableAtMatches = sql.match(
      /revoked_at đã ghi là immutable — không được thay đổi hoặc unset/g,
    );
    expect((immutableAtMatches ?? []).length).toBeGreaterThanOrEqual(2);
    const immutableByMatches = sql.match(/revoked_by đã ghi là immutable — không được thay đổi/g);
    expect((immutableByMatches ?? []).length).toBeGreaterThanOrEqual(2);
    // Rule đồng bộ NULL/NOT NULL (rule "cùng NULL hoặc cùng NOT NULL")
    const syncRule = sql.match(
      /revoked_at và revoked_by phải cùng NULL \(active\) hoặc cùng NOT NULL \(revoke transition\)/g,
    );
    expect((syncRule ?? []).length).toBeGreaterThanOrEqual(2);
  });

  it("Trigger LCP + LUP phân biệt OLD.revoked_at IS NOT NULL để enforce immutable", () => {
    // Trong định nghĩa tg_validate_lcp và tg_validate_lup phải có nhánh
    // check OLD.revoked_at IS NOT NULL trước khi cho phép UPDATE.
    const lcpBody = sql.match(/FUNCTION public\.tg_validate_lcp\(\)[\s\S]*?\$\$;/);
    expect(lcpBody, "phải trích được thân tg_validate_lcp").not.toBeNull();
    expect(lcpBody![0]).toMatch(/IF OLD\.revoked_at IS NOT NULL THEN/);
    const lupBody = sql.match(/FUNCTION public\.tg_validate_lup\(\)[\s\S]*?\$\$;/);
    expect(lupBody, "phải trích được thân tg_validate_lup").not.toBeNull();
    expect(lupBody![0]).toMatch(/IF OLD\.revoked_at IS NOT NULL THEN/);
  });

  it("Archive: trigger LUÔN gán archived_at := now() (Codex vòng 2 mục IV — không tin client)", () => {
    // Trích thân tg_validate_lesson_creator
    const body = sql.match(/FUNCTION public\.tg_validate_lesson_creator\(\)[\s\S]*?\$\$;/);
    expect(body, "phải trích được thân tg_validate_lesson_creator").not.toBeNull();
    // Trong nhánh active→archived phải có `NEW.archived_at := now()` KHÔNG
    // wrap trong `IF NEW.archived_at IS NULL`.
    // Regex bắt: `IF OLD.status = 'active' AND NEW.status = 'archived' THEN` +
    // sau đó `NEW.archived_at := now()` không có điều kiện IF ngay trước.
    const archiveBlock = body![0].match(
      /IF OLD\.status = 'active' AND NEW\.status = 'archived' THEN\s*NEW\.archived_at := now\(\);/,
    );
    expect(
      archiveBlock,
      "server phải luôn gán archived_at := now() không conditional",
    ).not.toBeNull();
    // Chống hồi quy: không có `IF NEW.archived_at IS NULL THEN NEW.archived_at := now()`
    expect(body![0]).not.toMatch(/IF NEW\.archived_at IS NULL THEN\s*NEW\.archived_at := now\(\)/);
  });

  it("Archive immutable: không cho đổi archived_at khi vẫn archived", () => {
    const body = sql.match(/FUNCTION public\.tg_validate_lesson_creator\(\)[\s\S]*?\$\$;/);
    expect(body![0]).toMatch(/Không được thay đổi archived_at đã ghi/);
  });

  it("KHÔNG cho un-archive trực tiếp qua UPDATE lessons", () => {
    expect(sql).toMatch(/Không cho un-archive trực tiếp qua UPDATE/);
  });

  it("KHÔNG cho INSERT trạng thái archived ngay từ đầu", () => {
    expect(sql).toMatch(/Không tạo bài giảng ở trạng thái archived/);
  });
});

describe("Migration 006 — Helper phân quyền", () => {
  const sql = read();

  it("`is_lesson_creator(uuid)` SECURITY DEFINER STABLE + REVOKE PUBLIC + GRANT authenticated", () => {
    expect(sql).toMatch(/FUNCTION public\.is_lesson_creator\(p_lesson_id UUID\)/);
    expect(sql).toMatch(/is_lesson_creator[\s\S]*SECURITY DEFINER/);
    expect(sql).toMatch(/is_lesson_creator[\s\S]*SET search_path = public, pg_catalog/);
    expect(sql).toMatch(/is_lesson_creator[\s\S]*STABLE/);
    expect(sql).toMatch(/REVOKE ALL ON FUNCTION public\.is_lesson_creator\(UUID\) FROM PUBLIC/);
    expect(sql).toMatch(
      /GRANT EXECUTE ON FUNCTION public\.is_lesson_creator\(UUID\) TO authenticated/,
    );
  });

  it("`can_current_user_view_lesson(uuid)` SECURITY DEFINER STABLE + auth.uid() + kiểm 3 đường quyền", () => {
    expect(sql).toMatch(/FUNCTION public\.can_current_user_view_lesson\(p_lesson_id UUID\)/);
    expect(sql).toMatch(/can_current_user_view_lesson[\s\S]*SECURITY DEFINER/);
    expect(sql).toMatch(/can_current_user_view_lesson[\s\S]*STABLE/);
    expect(sql).toMatch(/can_current_user_view_lesson[\s\S]*SET search_path = public, pg_catalog/);
    expect(sql).toMatch(
      /REVOKE ALL ON FUNCTION public\.can_current_user_view_lesson\(UUID\) FROM PUBLIC/,
    );
    expect(sql).toMatch(
      /GRANT EXECUTE ON FUNCTION public\.can_current_user_view_lesson\(UUID\) TO authenticated/,
    );
    // Chặn khi auth.uid() IS NULL
    expect(sql).toMatch(/IF v_uid IS NULL THEN RETURN FALSE/);
    // Chặn khi profile inactive
    expect(sql).toMatch(/v_active IS DISTINCT FROM TRUE/);
    // Chặn khi lesson không active
    expect(sql).toMatch(/v_lesson_status <> 'active'/);
    // Đường LUP + LCP với membership active + student role
    expect(sql).toMatch(/lesson_user_permissions[\s\S]*revoked_at IS NULL/);
    expect(sql).toMatch(
      /lesson_class_permissions[\s\S]*class_memberships[\s\S]*cm\.status\s*=\s*'active'[\s\S]*cm\.membership_role\s*=\s*'student'/,
    );
  });

  it("KHÔNG dùng bảng `class_members` (đã đổi sang `class_memberships` S2A)", () => {
    expect(sql).not.toMatch(/\bclass_members\b(?!hips)/);
    expect(sql).toMatch(/\bclass_memberships\b/);
  });

  it("`is_teacher_of_student(uuid)` (Codex vòng 2 mục V) — đủ security properties", () => {
    expect(sql).toMatch(/FUNCTION public\.is_teacher_of_student\(p_student_id UUID\)/);
    expect(sql).toMatch(/is_teacher_of_student[\s\S]*SECURITY DEFINER/);
    expect(sql).toMatch(/is_teacher_of_student[\s\S]*STABLE/);
    expect(sql).toMatch(/is_teacher_of_student[\s\S]*SET search_path = public, pg_catalog/);
    expect(sql).toMatch(/REVOKE ALL ON FUNCTION public\.is_teacher_of_student\(UUID\) FROM PUBLIC/);
    expect(sql).toMatch(
      /GRANT EXECUTE ON FUNCTION public\.is_teacher_of_student\(UUID\) TO authenticated/,
    );
    // Không trả dữ liệu — chỉ EXISTS boolean
    const body = sql.match(
      /FUNCTION public\.is_teacher_of_student\(p_student_id UUID\)[\s\S]*?\$\$;/,
    );
    expect(body).not.toBeNull();
    expect(body![0]).toMatch(/RETURNS BOOLEAN/);
    expect(body![0]).toMatch(/RETURN EXISTS \(/);
    // Chống recursion: query class_memberships/classes trong function
    // SECURITY DEFINER (bypass RLS)
    expect(body![0]).toMatch(/class_memberships[\s\S]*membership_role = 'teacher'/);
    expect(body![0]).toMatch(/class_memberships[\s\S]*membership_role = 'student'/);
    // Chống caller = target
    expect(body![0]).toMatch(/v_uid = p_student_id THEN RETURN FALSE/);
    // Chống caller anonymous / target NULL
    expect(body![0]).toMatch(/v_uid IS NULL OR p_student_id IS NULL/);
  });

  it("`is_teacher_of_student` verify target profile role='student' AND is_active (Codex vòng 3 mục III)", () => {
    const body = sql.match(
      /FUNCTION public\.is_teacher_of_student\(p_student_id UUID\)[\s\S]*?\$\$;/,
    );
    expect(body).not.toBeNull();
    // SELECT role + is_active vào biến target
    expect(body![0]).toMatch(
      /SELECT role, is_active INTO v_target_role, v_target_active[\s\S]*FROM public\.profiles WHERE id = p_student_id/,
    );
    // Kiểm role='student' + is_active=TRUE (fail-closed nếu profile inactive
    // hoặc role đã đổi khỏi student)
    expect(body![0]).toMatch(/v_target_active IS DISTINCT FROM TRUE OR v_target_role <> 'student'/);
    // Kiểm profile tồn tại
    expect(body![0]).toMatch(/NOT FOUND OR v_target_active IS DISTINCT FROM TRUE/);
  });
});

describe("Migration 006 — RLS ENABLE + FORCE + REVOKE + GRANT tối thiểu", () => {
  const sql = read();

  it("ENABLE + FORCE RLS cho 3 bảng", () => {
    for (const t of TABLES) {
      expect(sql).toMatch(new RegExp(`ALTER TABLE public\\.${t}\\s+ENABLE ROW LEVEL SECURITY`));
      expect(sql).toMatch(new RegExp(`ALTER TABLE public\\.${t}\\s+FORCE ROW LEVEL SECURITY`));
    }
  });

  it("REVOKE ALL FROM PUBLIC, anon, authenticated cho 3 bảng", () => {
    for (const t of TABLES) {
      expect(sql).toMatch(
        new RegExp(`REVOKE ALL ON public\\.${t}\\s+FROM PUBLIC, anon, authenticated`),
      );
    }
  });

  it("GRANT SELECT (không INSERT/UPDATE/DELETE) cho authenticated", () => {
    for (const t of TABLES) {
      expect(sql).toMatch(new RegExp(`GRANT SELECT ON public\\.${t}\\s+TO authenticated`));
    }
    // Không cấp quyền ghi trực tiếp
    expect(sql).not.toMatch(
      /GRANT (INSERT|UPDATE|DELETE)[^;]*ON public\.(lessons|lesson_class_permissions|lesson_user_permissions)/,
    );
  });
});

describe("Migration 006 — Policy SELECT theo vai trò", () => {
  const sql = read();

  const POLICIES = [
    "lessons_select_admin",
    "lessons_select_teacher_own",
    "lessons_select_student_via_permission",
    "lcp_select_admin",
    "lcp_select_teacher_of_class",
    "lcp_select_teacher_lesson_creator",
    "lcp_select_student_in_class",
    "lup_select_admin",
    "lup_select_teacher_lesson_creator",
    // Codex vòng 2 mục V — teacher xem LUP của student trong lớp mình
    "lup_select_teacher_of_student",
    "lup_select_own",
  ];

  it.each(POLICIES)("policy `%s` tồn tại", (p) => {
    expect(sql).toMatch(new RegExp(`CREATE POLICY ${p}\\b`));
  });

  it("Tất cả policy FOR SELECT TO authenticated (không cho INSERT/UPDATE/DELETE policy)", () => {
    // Đếm số policy FOR SELECT
    const selects = sql.match(/CREATE POLICY[\s\S]*?FOR SELECT TO authenticated/g);
    expect(selects).not.toBeNull();
    expect(selects!.length).toBe(POLICIES.length);
    // Không có policy FOR INSERT/UPDATE/DELETE trên 3 bảng
    expect(sql).not.toMatch(/CREATE POLICY[\s\S]*?FOR (INSERT|UPDATE|DELETE) TO authenticated/);
  });

  it("Policy lup_select_teacher_of_student dùng helper is_teacher_of_student (Codex vòng 2 mục V — chống recursion RLS)", () => {
    const policyBody = sql.match(
      /CREATE POLICY lup_select_teacher_of_student[\s\S]*?USING \([\s\S]*?\);/,
    );
    expect(policyBody).not.toBeNull();
    expect(policyBody![0]).toMatch(/public\.is_teacher_of_student\(user_id\)/);
    expect(policyBody![0]).toMatch(/public\.is_current_user_active\(\)/);
    // Không query trực tiếp class_memberships/classes trong USING → chống recursion
    expect(policyBody![0]).not.toMatch(/FROM public\.class_memberships/);
    expect(policyBody![0]).not.toMatch(/FROM public\.classes\b/);
  });

  it("Student policy kiểm lesson active + revoked_at IS NULL", () => {
    // Policy lessons student
    expect(sql).toMatch(
      /lessons_select_student_via_permission[\s\S]*status\s*=\s*'active'[\s\S]*can_current_user_view_lesson/,
    );
    // Policy LCP student
    expect(sql).toMatch(
      /lcp_select_student_in_class[\s\S]*revoked_at IS NULL[\s\S]*is_class_student\(class_id\)/,
    );
    // Policy LUP student — user_id = auth.uid() + revoked_at IS NULL
    expect(sql).toMatch(/lup_select_own[\s\S]*user_id = auth\.uid\(\)[\s\S]*revoked_at IS NULL/);
  });
});

describe("Migration 006 — Không phá lớp bảo vệ hiện có", () => {
  const sql = read();

  it("KHÔNG ALTER FUNCTION đã tồn tại từ migration 001-005", () => {
    // Không được đụng vào các function chuẩn
    for (const fn of [
      "is_current_user_admin",
      "is_current_user_active",
      "is_class_teacher",
      "is_class_student",
      "is_class_member",
      "log_audit",
      "_require_admin",
      "create_class",
      "update_class",
      "archive_class",
      "assign_teacher",
      "add_student",
      "end_membership",
    ]) {
      expect(sql).not.toMatch(new RegExp(`ALTER FUNCTION[\\s\\S]*${fn}`));
      // Không DROP / CREATE OR REPLACE đè lên các function này
      expect(sql).not.toMatch(new RegExp(`DROP FUNCTION[\\s\\S]*${fn}`));
      expect(sql).not.toMatch(new RegExp(`CREATE OR REPLACE FUNCTION public\\.${fn}\\b`));
    }
  });

  it("KHÔNG dynamic SQL trong migration (EXECUTE format() / EXECUTE ...)", () => {
    // Chỉ chấp nhận `PERFORM ...` cho lời gọi function; không có `EXECUTE '...'`
    // hoặc `EXECUTE format(...)` trong body function/trigger — chống SQL injection
    // gián tiếp qua fixture/tham số.
    expect(sql).not.toMatch(/EXECUTE\s+format\(/i);
    expect(sql).not.toMatch(/EXECUTE\s+'/);
  });

  it("KHÔNG có thao tác tải nội dung GitHub Pages (fetch/http/copy)", () => {
    // Fail-safe: migration không được import extension http hay pgsql-http.
    expect(sql).not.toMatch(/CREATE EXTENSION[\s\S]*http/i);
    expect(sql).not.toMatch(/plpython/i);
    expect(sql).not.toMatch(/plperl/i);
  });

  it("KHÔNG DROP TABLE hoặc ALTER TABLE (RENAME) trên bảng cũ", () => {
    expect(sql).not.toMatch(/DROP TABLE/i);
    expect(sql).not.toMatch(/ALTER TABLE[\s\S]*(RENAME|DROP COLUMN)/i);
  });

  it("KHÔNG revoke default privileges của owner postgres/app", () => {
    // Migration 002-003 đã lock default; ta không được đảo lại
    expect(sql).not.toMatch(/ALTER DEFAULT PRIVILEGES/);
  });
});

describe("Migration 006 — Comment header + non-hardcode", () => {
  const sql = read();

  it("Header ghi Migration 006 + Codex S2C1 vòng 1", () => {
    expect(sql).toMatch(/Migration 006/);
    expect(sql).toMatch(/Codex S2C1 vòng 1/);
  });

  it("Header liệt kê SHA migration 001-005 (bảo lưu lịch sử)", () => {
    // 5 SHA của 001-005
    for (const sha of [
      "d97e67d4198dc4870204852b80c23c66aa064ce117cc4c5e30a38f4bc3a61cc4",
      "3f9aacef561e420871bca8a1e31f2e3a20427a58de55a8a7732a786493dfb11b",
      "a8e320e711fee9e228e983a30b34a66adba4b5f1b7967bc0f97f175bee223ebb",
      "927825b45058aecda6f622ee404dcc534a4f3f53f13a05b8a80766955580d6ad",
      "7647f33cb44cac6eaad6f2379572f31c51f90ef7dd104feffb6bb646d5bd6817",
    ]) {
      expect(sql).toContain(sha);
    }
  });

  it("KHÔNG hard-code allowlist github.io trong CHECK/regex source_url (Codex mục 4)", () => {
    // Chấp nhận comment nhắc lý do; chỉ cấm ràng buộc SQL thực tế.
    // CHECK constraint dòng có regex `~ '...'` không được chứa 'github.io'.
    const checkLines = sql
      .split("\n")
      .filter((l) => /(CHECK|CREATE POLICY)/i.test(l) || /source_url\s*~/.test(l));
    for (const l of checkLines) {
      expect(l).not.toMatch(/github\.io/);
    }
  });

  it("KHÔNG hard-code link mẫu / email / dữ liệu cá nhân thật", () => {
    // Không có domain thực tế của Chị Hương (nếu có sau này thêm — chống hồi quy)
    expect(sql).not.toMatch(/@gmail\.com|@drhoangtuan|Lan Hương|Chị Hương/);
  });

  it("Comment tiếng Việt (không phải toàn tiếng Anh)", () => {
    // Có ít nhất 1 comment tiếng Việt có dấu (ký tự phi ASCII)
    expect(sql).toMatch(/[À-ỹ]/u);
  });
});

/* -------------------------------------------------------------------------- */
/* Integration test script — cấu trúc canonical + không PASS giả (vòng 3)     */
/* -------------------------------------------------------------------------- */

describe("Integration script (tests/s2c1-integration.sql) — cấu trúc vòng 3", () => {
  const INTEG_PATH = resolve(process.cwd(), "tests/s2c1-integration.sql");
  const integ = readFileSync(INTEG_PATH, "utf8");

  it("Header ghi CHƯA CHẠY, không tuyên bố runtime PASS", () => {
    expect(integ).toMatch(/CHƯA CHẠY/);
    expect(integ).not.toMatch(/đều PASS runtime|Toàn bộ.*PASS runtime/);
  });

  it("H1 sweep ĐỦ 3 helper `is_teacher_of_student` (Codex vòng 3 mục IV)", () => {
    // Loop H1_HELPER_PUBLIC_LEAK phải bao gồm cả 3 helper
    const loopBlock = integ.match(/H1_HELPER_PUBLIC_LEAK[\s\S]*?p\.proname IN \(([^)]+)\)/);
    expect(loopBlock).not.toBeNull();
    expect(loopBlock![1]).toContain("is_lesson_creator");
    expect(loopBlock![1]).toContain("can_current_user_view_lesson");
    expect(loopBlock![1]).toContain("is_teacher_of_student");

    // H1_SECDEF_SEARCH_PATH sweep 7 function
    const secdefBlock = integ.match(/H1_SECDEF_SEARCH_PATH[\s\S]*?p\.proname IN \(([^)]+)\)/);
    expect(secdefBlock).not.toBeNull();
    const secdef = secdefBlock![1];
    for (const fn of [
      "is_lesson_creator",
      "can_current_user_view_lesson",
      "is_teacher_of_student",
      "tg_validate_lesson_creator",
      "tg_validate_lcp",
      "tg_validate_lup",
      "tg_lessons_touch_updated_at",
    ]) {
      expect(secdef, `H1_SECDEF thiếu ${fn}`).toContain(fn);
    }
  });

  it("H1_HELPER_AUTH_EXEC tồn tại (Codex vòng 3 mục IV — verify authenticated có EXECUTE)", () => {
    expect(integ).toMatch(/pg_temp\.pass\('H1_HELPER_AUTH_EXEC'/);
    // Kiểm cấu trúc: kiểm 3 helper có EXECUTE cho authenticated
    const block = integ.match(/H1_HELPER_AUTH_EXEC[\s\S]*?p\.proname IN \(([^)]+)\)/);
    expect(block).not.toBeNull();
    expect(block![1]).toContain("is_teacher_of_student");
    // Kiểm trigger function KHÔNG có EXECUTE cho authenticated
    expect(integ).toMatch(/trigger[\s\S]*?bị cấp EXECUTE cho PUBLIC\/anon\/authenticated/);
  });

  it("SETUP_ARCHIVE_LIFECYCLE chuyển thành H_SETUP_ARCHIVE_LIFECYCLE có PASS branch (Codex vòng 3 mục V)", () => {
    expect(integ).toMatch(/pg_temp\.pass\('H_SETUP_ARCHIVE_LIFECYCLE'\)/);
    expect(integ).toMatch(/pg_temp\.fail\('H_SETUP_ARCHIVE_LIFECYCLE'/);
    // Không còn ID SETUP_ARCHIVE_LIFECYCLE (không có prefix H_)
    expect(integ).not.toMatch(/pg_temp\.(pass|fail)\('SETUP_ARCHIVE_LIFECYCLE'/);
  });

  it("TS3 là negative test thật, không dùng pass() làm ghi chú (Codex vòng 3 mục II)", () => {
    // TS3 mới có ID `TS3_OUT_OF_SCOPE_TEACHER_NOT_SEE_LUP`
    expect(integ).toMatch(/pg_temp\.pass\('TS3_OUT_OF_SCOPE_TEACHER_NOT_SEE_LUP'\)/);
    // ID cũ bị xoá
    expect(integ).not.toMatch(/TS3_TEACHER2_LESSON_CREATOR_SEES_OWN/);
    // TS3 mới có assertion SELECT COUNT = 0 (không phải pass() ghi chú)
    const ts3Block = integ.match(/TS3_OUT_OF_SCOPE_TEACHER_NOT_SEE_LUP[\s\S]*?END;/);
    expect(ts3Block).not.toBeNull();
    // Không dùng pass() cho ghi chú mà không có SELECT trước
    // (block phải có SELECT COUNT(*) và IF v_count = 0)
    // Ta reverse-check: block bao trùm nên phải có SELECT trước pg_temp.pass
    const ts3Pass = integ.match(
      /SELECT COUNT\(\*\) INTO v_count FROM public\.lesson_user_permissions WHERE id = v_ts3_lup_id[\s\S]*?pg_temp\.pass\('TS3_OUT_OF_SCOPE_TEACHER_NOT_SEE_LUP'\)/,
    );
    expect(ts3Pass).not.toBeNull();
  });

  it("TS8_TARGET_PROFILE_INACTIVE tồn tại (Codex vòng 3 mục III)", () => {
    expect(integ).toMatch(/pg_temp\.pass\('TS8_TARGET_PROFILE_INACTIVE'\)/);
    // Assertion thật (không phải pass() ghi chú)
    expect(integ).toMatch(
      /UPDATE public\.profiles SET is_active = FALSE WHERE id = v_student_a[\s\S]*?TS8_TARGET_PROFILE_INACTIVE/,
    );
    // Sau test khôi phục fixture
    expect(integ).toMatch(
      /TS8_TARGET_PROFILE_INACTIVE[\s\S]*?UPDATE public\.profiles SET is_active = TRUE/,
    );
  });

  it("Canonical case check: expected_count constant + kiểm missing/extra ID", () => {
    expect(integ).toMatch(/v_expected_count CONSTANT INT := \d+/);
    expect(integ).toMatch(/v_canonical CONSTANT TEXT\[\]/);
    expect(integ).toMatch(/S2C1 canonical MISSING IDs/);
    expect(integ).toMatch(/S2C1 canonical EXTRA IDs/);
    expect(integ).toMatch(/S2C1 canonical COUNT mismatch/);
  });

  it("Fail-closed cuối script: FAIL/DEFERRED > 0 hoặc PASS != expected → RAISE (Codex vòng 4 mục 2.2)", () => {
    // Có nhánh RAISE cho FAIL > 0
    expect(integ).toMatch(/IF v_fail > 0 THEN[\s\S]*?RAISE EXCEPTION 'S2C1 integration FAILED/);
    // Có nhánh RAISE cho DEFERRED > 0
    expect(integ).toMatch(
      /IF v_defer > 0 THEN[\s\S]*?RAISE EXCEPTION 'S2C1 integration có % case DEFERRED/,
    );
    // Có nhánh RAISE khi PASS != expected
    expect(integ).toMatch(/IF v_pass <> v_expected_count THEN[\s\S]*?RAISE EXCEPTION 'S2C1 PASS=/);
  });

  it("H1_FUNCTION_COUNT tồn tại và kiểm chính xác 3+4=7 function (Codex vòng 4 mục 2.1)", () => {
    expect(integ).toMatch(/pg_temp\.pass\('H1_FUNCTION_COUNT'/);
    expect(integ).toMatch(/pg_temp\.fail\('H1_FUNCTION_COUNT'/);
    // Body kiểm cả helper (3) + trigger (4) — không dùng vòng FOR ... LOOP mà
    // dùng COUNT(*) rồi so sánh cứng.
    const block = integ.match(/H1_FUNCTION_COUNT[\s\S]*?END;/);
    expect(block).not.toBeNull();
    expect(block![0]).toMatch(/v_helper_count = 3 AND v_trigger_count = 4/);
    // Danh sách 3 helper + 4 trigger
    for (const fn of [
      "is_lesson_creator",
      "can_current_user_view_lesson",
      "is_teacher_of_student",
      "tg_validate_lesson_creator",
      "tg_validate_lcp",
      "tg_validate_lup",
      "tg_lessons_touch_updated_at",
    ]) {
      expect(block![0], `thiếu ${fn} trong danh sách kiểm`).toContain(fn);
    }
  });

  it("H2_ANON_ALL fallback (fail-only fake PASS) đã bị xoá (Codex vòng 3 mục V)", () => {
    expect(integ).not.toMatch(/pg_temp\.pass\('H2_ANON_ALL'/);
    // Đảm bảo H2_ANON_LESSONS/LCP/LUP có nhánh PASS + FAIL rõ ràng
    for (const id of ["H2_ANON_LESSONS", "H2_ANON_LCP", "H2_ANON_LUP"]) {
      expect(integ).toMatch(new RegExp(`pg_temp\\.pass\\('${id}'`));
      expect(integ).toMatch(new RegExp(`pg_temp\\.fail\\('${id}'`));
    }
  });

  it("Fixture teacher_3 (vòng 3 mục II — out-of-scope teacher)", () => {
    expect(integ).toMatch(/v_teacher_3 UUID/);
    // Không phụ trách class nào — verify từng dòng VALUES của
    // class_memberships không có cặp `v_teacher_3, ..., 'teacher'`.
    const memInsertBlock = integ.match(
      /INSERT INTO public\.class_memberships[\s\S]*?VALUES([\s\S]*?);/,
    );
    expect(memInsertBlock).not.toBeNull();
    // Các dòng VALUES không được chứa v_teacher_3 với role teacher
    expect(memInsertBlock![1]).not.toMatch(/v_teacher_3[^;]*?'teacher'/);
    // Profile teacher_3 = teacher + active
    expect(integ).toMatch(
      /UPDATE public\.profiles SET role='teacher', is_active=true[\s\S]*?WHERE id=v_teacher_3/,
    );
  });
});
