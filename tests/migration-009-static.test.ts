/**
 * Static SQL safety tests cho Migration 009 (Codex S2C3.10 Library catalog).
 *
 * Migration 009 tạo:
 *  - 3 ENUM: resource_audience, resource_category_group, resource_variant_language
 *  - 2 bảng: learning_resources, learning_resource_variants
 *  - 4 RLS policies (admin + teacher × 2 bảng; student KHÔNG có policy = fail-closed)
 *  - 5 index (3 partial active)
 *  - 1 trigger updated_at
 *  - Grants: SELECT cho authenticated, REVOKE anon
 *
 * File này KHÔNG chạy Postgres — kiểm cấu trúc SQL bằng regex để chứng minh
 * contract trước khi apply. Chạy qua `pnpm test`.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = process.cwd();
const MIG_DIR = resolve(ROOT, "supabase/migrations");
const MIG009 = resolve(MIG_DIR, "20261013120000_learning_resources_catalog.sql");

const read = (): string => readFileSync(MIG009, "utf8");

describe("Migration 009 — file + 3 ENUM mới", () => {
  const sql = read();

  it("file tồn tại và không rỗng", () => {
    expect(sql.length).toBeGreaterThan(1000);
  });

  it("ENUM resource_audience có 3 giá trị student/teacher/both", () => {
    expect(sql).toMatch(
      /CREATE TYPE public\.resource_audience AS ENUM \('student',\s*'teacher',\s*'both'\)/,
    );
  });

  it("ENUM resource_category_group có 3 giá trị lop-hoc/on-thi/giao-vien", () => {
    expect(sql).toMatch(
      /CREATE TYPE public\.resource_category_group AS ENUM \('lop-hoc',\s*'on-thi',\s*'giao-vien'\)/,
    );
  });

  it("ENUM resource_variant_language có 3 giá trị vi/en/bilingual", () => {
    expect(sql).toMatch(
      /CREATE TYPE public\.resource_variant_language AS ENUM \('vi',\s*'en',\s*'bilingual'\)/,
    );
  });
});

describe("Migration 009 — learning_resources table + constraints", () => {
  const sql = read();

  it("tạo bảng public.learning_resources", () => {
    expect(sql).toMatch(/CREATE TABLE public\.learning_resources \(/);
  });

  it("có audience NOT NULL DEFAULT 'student' (bảo toàn hành vi lesson)", () => {
    expect(sql).toMatch(/audience\s+public\.resource_audience NOT NULL DEFAULT 'student'/);
  });

  it("có category_group NOT NULL DEFAULT 'lop-hoc'", () => {
    expect(sql).toMatch(
      /category_group\s+public\.resource_category_group NOT NULL DEFAULT 'lop-hoc'/,
    );
  });

  it("code regex chỉ chấp nhận [a-z0-9_-]", () => {
    expect(sql).toMatch(
      /CONSTRAINT learning_resources_code_charset CHECK \([\s\S]*?code ~ '\^\[a-z0-9\]/,
    );
  });

  it("skill whitelist bao gồm speaking + mixed (mở hơn lessons.skill)", () => {
    expect(sql).toMatch(
      /skill IN \('writing','vocabulary','grammar','listening','reading','speaking','mixed'\)/,
    );
  });

  it("status whitelist chỉ 'active' hoặc 'archived'", () => {
    expect(sql).toMatch(/status IN \('active','archived'\)/);
  });

  it("created_by FK đến profiles ON DELETE RESTRICT", () => {
    expect(sql).toMatch(
      /created_by\s+UUID NOT NULL REFERENCES public\.profiles\(id\) ON DELETE RESTRICT/,
    );
  });
});

describe("Migration 009 — learning_resource_variants (nhiều URL per resource)", () => {
  const sql = read();

  it("tạo bảng public.learning_resource_variants", () => {
    expect(sql).toMatch(/CREATE TABLE public\.learning_resource_variants \(/);
  });

  it("resource_id FK CASCADE từ learning_resources (xóa resource → xóa variants)", () => {
    expect(sql).toMatch(
      /resource_id\s+UUID NOT NULL REFERENCES public\.learning_resources\(id\) ON DELETE CASCADE/,
    );
  });

  it("source_url bắt buộc HTTPS regex (tái dùng pattern migration 006)", () => {
    expect(sql).toMatch(/learning_resource_variants_source_url_https/);
    expect(sql).toMatch(/\^https:\/\/\[A-Za-z0-9\._~%\+-\]/);
  });

  it("source_url chặn userinfo (user:pass@host) qua position + split_part", () => {
    expect(sql).toMatch(/position\('@' in split_part\(source_url, '\/', 3\)\) = 0/);
  });

  it("source_url length 12-2048", () => {
    expect(sql).toMatch(/char_length\(source_url\) BETWEEN 12 AND 2048/);
  });

  it("UNIQUE (resource_id, variant_code) — không trùng variant trong 1 resource", () => {
    expect(sql).toMatch(/UNIQUE \(resource_id, variant_code\)/);
  });

  it("language dùng ENUM resource_variant_language", () => {
    expect(sql).toMatch(/language\s+public\.resource_variant_language NOT NULL/);
  });
});

describe("Migration 009 — RLS fail-closed", () => {
  const sql = read();

  it("ENABLE ROW LEVEL SECURITY trên cả 2 bảng", () => {
    expect(sql).toMatch(/ALTER TABLE public\.learning_resources ENABLE ROW LEVEL SECURITY/);
    expect(sql).toMatch(/ALTER TABLE public\.learning_resource_variants ENABLE ROW LEVEL SECURITY/);
  });

  it("có policy admin cho SELECT learning_resources (is_current_user_admin)", () => {
    expect(sql).toMatch(
      /CREATE POLICY learning_resources_select_admin[\s\S]*?FOR SELECT[\s\S]*?USING \(public\.is_current_user_admin\(\)\)/,
    );
  });

  it("có policy teacher cho SELECT learning_resources (active + role='teacher')", () => {
    const section = sql.match(
      /CREATE POLICY learning_resources_select_teacher[\s\S]*?USING \([\s\S]*?\);/,
    );
    expect(section).toBeTruthy();
    expect(section![0]).toMatch(/is_current_user_active\(\)/);
    expect(section![0]).toMatch(/'teacher'/);
  });

  it("KHÔNG có policy student cho learning_resources (fail-closed — student không thấy catalog vòng này)", () => {
    expect(sql).not.toMatch(/CREATE POLICY learning_resources_select_student/);
  });

  it("có policy variant admin + teacher; KHÔNG có variant student", () => {
    expect(sql).toMatch(/CREATE POLICY learning_resource_variants_select_admin/);
    expect(sql).toMatch(/CREATE POLICY learning_resource_variants_select_teacher/);
    expect(sql).not.toMatch(/CREATE POLICY learning_resource_variants_select_student/);
  });
});

describe("Migration 009 — Grants fail-closed", () => {
  const sql = read();

  it("REVOKE ALL FROM PUBLIC + anon trên 2 bảng", () => {
    expect(sql).toMatch(/REVOKE ALL ON public\.learning_resources FROM PUBLIC, anon/);
    expect(sql).toMatch(/REVOKE ALL ON public\.learning_resource_variants FROM PUBLIC, anon/);
  });

  it("GRANT SELECT TO authenticated cho cả 2 bảng (RLS gác)", () => {
    expect(sql).toMatch(/GRANT SELECT ON public\.learning_resources TO authenticated/);
    expect(sql).toMatch(/GRANT SELECT ON public\.learning_resource_variants TO authenticated/);
  });

  it("KHÔNG GRANT INSERT/UPDATE/DELETE cho authenticated (mutation chỉ qua RPC)", () => {
    expect(sql).not.toMatch(
      /GRANT (INSERT|UPDATE|DELETE)[\s\S]*?learning_resources[\s\S]*?TO authenticated/,
    );
    expect(sql).not.toMatch(
      /GRANT (INSERT|UPDATE|DELETE)[\s\S]*?learning_resource_variants[\s\S]*?TO authenticated/,
    );
  });
});

describe("Migration 009 — KHÔNG đụng migration 001-008", () => {
  const sql = read();

  it("KHÔNG DROP TABLE/COLUMN nào từ migration 001-008", () => {
    expect(sql).not.toMatch(/DROP TABLE/);
    expect(sql).not.toMatch(/DROP COLUMN/);
    expect(sql).not.toMatch(/ALTER TABLE public\.lessons/);
    expect(sql).not.toMatch(/ALTER TABLE public\.profiles/);
    expect(sql).not.toMatch(/ALTER TABLE public\.classes/);
    expect(sql).not.toMatch(/ALTER TABLE public\.class_memberships/);
  });

  it("KHÔNG DROP FUNCTION/POLICY từ migration cũ", () => {
    expect(sql).not.toMatch(/DROP FUNCTION/);
    expect(sql).not.toMatch(/DROP POLICY/);
    expect(sql).not.toMatch(/DROP TRIGGER/);
  });

  it("KHÔNG đổi RLS trên bảng cũ", () => {
    // Chỉ ALTER TABLE … ENABLE ROW LEVEL SECURITY cho 2 bảng mới
    const alters = sql.match(/ALTER TABLE public\.\w+ ENABLE ROW LEVEL SECURITY/g) ?? [];
    expect(alters.length).toBe(2);
    expect(alters.every((a) => /learning_resources|learning_resource_variants/.test(a))).toBe(true);
  });
});

describe("Migration 009 — Indexes + trigger", () => {
  const sql = read();

  it("có UNIQUE partial index trên code khi status='active'", () => {
    expect(sql).toMatch(
      /CREATE UNIQUE INDEX learning_resources_code_active_uniq[\s\S]*?WHERE status = 'active'/,
    );
  });

  it("có 3 index partial active (program, category_group, audience)", () => {
    expect(sql).toMatch(/learning_resources_program_active_idx/);
    expect(sql).toMatch(/learning_resources_category_group_active_idx/);
    expect(sql).toMatch(/learning_resources_audience_active_idx/);
  });

  it("có FK index trên learning_resource_variants.resource_id", () => {
    expect(sql).toMatch(/learning_resource_variants_resource_idx/);
  });

  it("có trigger updated_at reuse tg_set_updated_at (từ migration 001)", () => {
    expect(sql).toMatch(
      /CREATE TRIGGER learning_resources_set_updated_at[\s\S]*?EXECUTE FUNCTION public\.tg_set_updated_at\(\)/,
    );
  });
});

describe("Migration 009 — No DROP, no apply side-effect", () => {
  const sql = read();

  it("KHÔNG có DROP TYPE cũ", () => {
    expect(sql).not.toMatch(/DROP TYPE/);
  });

  it("KHÔNG có TRUNCATE / DELETE bulk", () => {
    expect(sql).not.toMatch(/TRUNCATE/);
    expect(sql).not.toMatch(/^DELETE FROM/m);
  });

  it("KHÔNG có INSERT seed data (phải tách sang script riêng)", () => {
    expect(sql).not.toMatch(/^INSERT INTO/m);
  });
});
