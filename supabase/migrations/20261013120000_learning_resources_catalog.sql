--------------------------------------------------------------------------------
-- Migration 009 — Learning Resources Catalog (Codex S2C3.10 vòng 1 — DRAFT)
--
-- Mục tiêu: dựng catalog "Thư viện học liệu" tách biệt với bảng `lessons`.
-- Lessons giữ nguyên là assignable unit (có LCP/LUP + RPC grant). Catalog
-- là reference list cô Hương curate công khai, có thể có nhiều URL/variant
-- (bản TV, song ngữ, audio sample) per học liệu.
--
-- Nội dung:
--   1. ENUM public.resource_audience ('student' | 'teacher' | 'both').
--   2. Bảng public.learning_resources — catalog header.
--   3. Bảng public.learning_resource_variants — N URL per resource.
--   4. Indexes + triggers (updated_at).
--   5. RLS policies — fail-closed theo role.
--   6. Grants — authenticated SELECT, admin RPC riêng (vòng sau).
--
-- NGUYÊN TẮC (Codex S2C3.10):
--   - KHÔNG đụng vào bất kỳ bảng/function/policy nào ở migration 001-008.
--   - KHÔNG grant anon.
--   - RLS default-deny; policies rõ ràng cho admin, teacher active, student.
--   - Student chỉ thấy audience='student' hoặc 'both' VÀ chỉ resource có
--     mapping qua lesson permission (vòng này chưa có → mặc định student
--     KHÔNG thấy resource nào). UI student dùng lessons flow cũ.
--   - Teacher active xem được student/teacher/both (teacher cần biết bản
--     student để hướng dẫn, cần bản teacher để soạn giảng).
--   - Admin xem toàn bộ.
--   - Mọi variants URL phải HTTPS, không có userinfo (user:pass@host).
--   - CHƯA apply (DRAFT) — chờ Codex nghiệm thu + task riêng.
--------------------------------------------------------------------------------

--------------------------------------------------------------------------------
-- 1. ENUM public.resource_audience
--
--   student  — học viên xem được (default — tương đương lesson visibility).
--   teacher  — chỉ giáo viên xem được (bản giáo án, giải, key).
--   both     — cả hai role đều xem được.
--
--   Prefix `resource_` tránh collision tương lai (ví dụ `audience`
--   chung chung cho marketing/analytics).
--------------------------------------------------------------------------------
CREATE TYPE public.resource_audience AS ENUM ('student', 'teacher', 'both');

COMMENT ON TYPE public.resource_audience IS
'Codex S2C3.10 — audience của học liệu trong catalog. student=học viên xem; teacher=chỉ giáo viên; both=cả hai.';

--------------------------------------------------------------------------------
-- 2. public.learning_resources — catalog header
--
--   Metadata chung của một học liệu: title, program, level, skill, topic,
--   audience, status. KHÔNG chứa URL (URL ở bảng variants).
--
--   `code` là slug stable (vd 'ck1-unit-01-reading') để UI/manifest tham
--   chiếu không phụ thuộc UUID. UNIQUE khi status='active'.
--
--   `program` free-text để match với website cô Hương (CK1, CH, Life
--   Pre-Int, VSTEP, IELTS, …). KHÔNG enum vì cô Hương có thể thêm program
--   bất kỳ lúc nào qua UI/admin tool (sau này).
--
--   `category_group` phân nhóm UI (lop-hoc, on-thi, giao-vien). ENUM cứng
--   theo 3 nhóm mockup.
--
--   Không có FK đến lessons ở migration này (optional link ở migration 010
--   nếu cần). Thiết kế backward-compat.
--------------------------------------------------------------------------------
CREATE TYPE public.resource_category_group AS ENUM ('lop-hoc', 'on-thi', 'giao-vien');

COMMENT ON TYPE public.resource_category_group IS
'Codex S2C3.10 — nhóm UI thư viện: lop-hoc (lớp học hiện tại), on-thi (ôn thi VSTEP/IELTS), giao-vien (bản dành cho giáo viên).';

CREATE TABLE public.learning_resources (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    code            TEXT NOT NULL,
    title           TEXT NOT NULL,
    description     TEXT,
    program         TEXT,
    category_group  public.resource_category_group NOT NULL DEFAULT 'lop-hoc',
    unit            TEXT,
    level           TEXT,
    skill           TEXT,
    topic           TEXT,
    audience        public.resource_audience NOT NULL DEFAULT 'student',
    status          TEXT NOT NULL DEFAULT 'active',
    display_order   INT NOT NULL DEFAULT 0,
    created_by      UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT now(),

    CONSTRAINT learning_resources_code_charset CHECK (
        code ~ '^[a-z0-9]+(?:[-_][a-z0-9]+)*$' AND char_length(code) BETWEEN 1 AND 120
    ),
    CONSTRAINT learning_resources_title_btrim CHECK (
        title = btrim(title) AND char_length(title) BETWEEN 1 AND 200
    ),
    CONSTRAINT learning_resources_description_len CHECK (
        description IS NULL OR char_length(description) <= 4000
    ),
    CONSTRAINT learning_resources_program_len CHECK (
        program IS NULL OR char_length(program) <= 120
    ),
    CONSTRAINT learning_resources_unit_len CHECK (
        unit IS NULL OR char_length(unit) <= 120
    ),
    CONSTRAINT learning_resources_level_len CHECK (
        level IS NULL OR char_length(level) <= 60
    ),
    CONSTRAINT learning_resources_skill_whitelist CHECK (
        skill IS NULL OR skill IN ('writing','vocabulary','grammar','listening','reading','speaking','mixed')
    ),
    CONSTRAINT learning_resources_topic_len CHECK (
        topic IS NULL OR char_length(topic) <= 200
    ),
    CONSTRAINT learning_resources_status_whitelist CHECK (
        status IN ('active','archived')
    ),
    CONSTRAINT learning_resources_display_order_nonneg CHECK (display_order >= 0)
);

COMMENT ON TABLE public.learning_resources IS
'Codex S2C3.10 — catalog header của thư viện học liệu cô Hương. Nhiều variants URL per resource ở bảng learning_resource_variants.';

COMMENT ON COLUMN public.learning_resources.audience IS
'Codex S2C3.10 — chi phối RLS: student chỉ thấy student/both (và chỉ khi có LCP/LUP qua lesson mapping); teacher thấy toàn bộ; admin thấy toàn bộ.';

--------------------------------------------------------------------------------
-- 3. public.learning_resource_variants — URL per resource
--
--   Một resource có N variants (vd bản VI, bản song ngữ, audio sample).
--   `variant_code` unique per resource (không hai variant trùng code).
--   `language` ENUM 3 giá trị → UI icon + filter.
--   `source_url` dùng cùng pattern HTTPS regex như lessons.source_url.
--------------------------------------------------------------------------------
CREATE TYPE public.resource_variant_language AS ENUM ('vi', 'en', 'bilingual');

COMMENT ON TYPE public.resource_variant_language IS
'Codex S2C3.10 — ngôn ngữ của variant: vi, en, bilingual (song ngữ TV-EN).';

CREATE TABLE public.learning_resource_variants (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    resource_id     UUID NOT NULL REFERENCES public.learning_resources(id) ON DELETE CASCADE,
    variant_code    TEXT NOT NULL,
    language        public.resource_variant_language NOT NULL,
    source_url      TEXT NOT NULL,
    display_label   TEXT,
    display_order   INT NOT NULL DEFAULT 0,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),

    CONSTRAINT learning_resource_variants_variant_code_charset CHECK (
        variant_code ~ '^[a-z0-9]+(?:[-_][a-z0-9]+)*$' AND char_length(variant_code) BETWEEN 1 AND 60
    ),
    CONSTRAINT learning_resource_variants_source_url_https CHECK (
        source_url ~ '^https://[A-Za-z0-9._~%+-]+(:\d{1,5})?(/[A-Za-z0-9._~%!$&''()*+,;=:@/-]*)?(\?[A-Za-z0-9._~%!$&''()*+,;=:@/?-]*)?(#[A-Za-z0-9._~%!$&''()*+,;=:@/?-]*)?$'
    ),
    CONSTRAINT learning_resource_variants_source_url_no_userinfo CHECK (
        position('@' in split_part(source_url, '/', 3)) = 0
    ),
    CONSTRAINT learning_resource_variants_source_url_len CHECK (
        char_length(source_url) BETWEEN 12 AND 2048
    ),
    CONSTRAINT learning_resource_variants_display_label_len CHECK (
        display_label IS NULL OR char_length(display_label) <= 200
    ),
    CONSTRAINT learning_resource_variants_display_order_nonneg CHECK (display_order >= 0),

    UNIQUE (resource_id, variant_code)
);

COMMENT ON TABLE public.learning_resource_variants IS
'Codex S2C3.10 — URL per resource. 1 resource có N variants (vd bản VI, bản song ngữ). FK ON DELETE CASCADE: khi xóa resource, variants cascade.';

--------------------------------------------------------------------------------
-- 4. UNIQUE partial index cho learning_resources.code khi status='active'
--
--   Resource archived có thể trùng code (lịch sử); chỉ active bị unique.
--------------------------------------------------------------------------------
CREATE UNIQUE INDEX learning_resources_code_active_uniq
    ON public.learning_resources (code)
    WHERE status = 'active';

CREATE INDEX learning_resources_program_active_idx
    ON public.learning_resources (program)
    WHERE status = 'active' AND program IS NOT NULL;

CREATE INDEX learning_resources_category_group_active_idx
    ON public.learning_resources (category_group)
    WHERE status = 'active';

CREATE INDEX learning_resources_audience_active_idx
    ON public.learning_resources (audience)
    WHERE status = 'active';

CREATE INDEX learning_resource_variants_resource_idx
    ON public.learning_resource_variants (resource_id);

--------------------------------------------------------------------------------
-- 5. Trigger updated_at — reuse tg_set_updated_at từ migration 001
--
--   Function đã có ở migration 001; chỉ cần CREATE TRIGGER mới.
--------------------------------------------------------------------------------
CREATE TRIGGER learning_resources_set_updated_at
    BEFORE UPDATE ON public.learning_resources
    FOR EACH ROW
    EXECUTE FUNCTION public.tg_set_updated_at();

--------------------------------------------------------------------------------
-- 6. RLS — fail-closed, default-deny
--------------------------------------------------------------------------------
ALTER TABLE public.learning_resources ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.learning_resource_variants ENABLE ROW LEVEL SECURITY;

-- 6.1. learning_resources SELECT policies
--
-- Admin: xem tất cả active + archived.
CREATE POLICY learning_resources_select_admin
    ON public.learning_resources
    FOR SELECT
    TO authenticated
    USING (public.is_current_user_admin());

-- Teacher active: xem resources (bất kể audience) với status='active'.
-- Teacher cần biết cả bản student để hướng dẫn + bản teacher để soạn giảng.
CREATE POLICY learning_resources_select_teacher
    ON public.learning_resources
    FOR SELECT
    TO authenticated
    USING (
        status = 'active'
        AND public.is_current_user_active()
        AND (SELECT role FROM public.profiles WHERE id = auth.uid()) = 'teacher'
    );

-- Student active: KHÔNG thấy learning_resources ở vòng này (chưa có LCP/LUP
-- cho resource). Policy fail-closed: không có row match → student query trả [].
-- Migration 010 (nếu Codex approve) sẽ thêm policy student khi có mapping qua lessons.
--
-- Chủ ý KHÔNG CREATE POLICY student → row không match → RLS reject.

-- 6.2. learning_resource_variants SELECT policies (JOIN với parent)
--
-- Admin: all.
CREATE POLICY learning_resource_variants_select_admin
    ON public.learning_resource_variants
    FOR SELECT
    TO authenticated
    USING (public.is_current_user_admin());

-- Teacher active: thấy variants của resource mình SELECT được.
CREATE POLICY learning_resource_variants_select_teacher
    ON public.learning_resource_variants
    FOR SELECT
    TO authenticated
    USING (
        public.is_current_user_active()
        AND (SELECT role FROM public.profiles WHERE id = auth.uid()) = 'teacher'
        AND EXISTS (
            SELECT 1 FROM public.learning_resources r
            WHERE r.id = resource_id AND r.status = 'active'
        )
    );

-- Student: KHÔNG có policy → không thấy.

-- 6.3. Mutation (INSERT/UPDATE/DELETE): mặc định không có policy → chỉ
-- cho qua các RPC SECURITY DEFINER sau này (migration 010+ tạo RPC
-- admin_create_resource, admin_add_variant, …). KHÔNG grant INSERT/UPDATE
-- trực tiếp cho authenticated.

--------------------------------------------------------------------------------
-- 7. Grants
--
-- authenticated: SELECT (RLS gác thực thi).
-- anon: KHÔNG grant.
-- service_role: implicit full (postgres owner).
--------------------------------------------------------------------------------
REVOKE ALL ON public.learning_resources FROM PUBLIC, anon;
REVOKE ALL ON public.learning_resource_variants FROM PUBLIC, anon;

GRANT SELECT ON public.learning_resources TO authenticated;
GRANT SELECT ON public.learning_resource_variants TO authenticated;

-- KHÔNG grant INSERT/UPDATE/DELETE cho authenticated — mutation chỉ qua
-- RPC SECURITY DEFINER sau này.

--------------------------------------------------------------------------------
-- END migration 009
--
-- Verify sau apply (chạy ở SQL Editor):
--
--   SELECT COUNT(*) FROM pg_type WHERE typname IN ('resource_audience', 'resource_category_group', 'resource_variant_language');
--     → 3
--
--   SELECT COUNT(*) FROM pg_tables WHERE schemaname='public' AND tablename IN ('learning_resources', 'learning_resource_variants');
--     → 2
--
--   SELECT polname, polrelid::regclass FROM pg_policy
--    WHERE polrelid IN ('public.learning_resources'::regclass, 'public.learning_resource_variants'::regclass);
--     → 4 policies (admin + teacher cho resources, admin + teacher cho variants)
--
--   SELECT has_table_privilege('authenticated', 'public.learning_resources', 'SELECT');
--     → true
--   SELECT has_table_privilege('authenticated', 'public.learning_resources', 'INSERT');
--     → false
--------------------------------------------------------------------------------
