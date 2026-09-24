--------------------------------------------------------------------------------
-- Migration 006 — Bài giảng và phân quyền bài giảng (Codex S2C1 vòng 1)
--
-- 3 bảng nền tảng cho thư viện bài giảng + kiểm soát quyền xem:
--   1. lessons                    — metadata bài giảng (external link, MVP).
--   2. lesson_class_permissions   — quyền xem theo lớp (mọi student trong lớp).
--   3. lesson_user_permissions    — quyền xem cá nhân (1 student cụ thể).
--
-- BỐI CẢNH QUYẾT ĐỊNH (đối chiếu DECISIONS.md):
--   - Q008: chưa chốt phương án bảo vệ nội dung; MVP mặc định Phương án 1
--     (link GitHub Pages công khai) + cảnh báo UI + audit view. S2C1 KHÔNG
--     tuyên bố "bảo vệ hoàn toàn" nội dung bài giảng.
--   - Q028 (Codex A6): tách bảng thay vì polymorphic — 2 bảng permission
--     độc lập, FK đầy đủ.
--   - Q035: skill KHÔNG có 'speaking' (Codex Q002 loại Speaking khỏi phạm vi).
--   - Q043: MVP KHÔNG có `lesson_error_links` (liên kết lỗi Writing với bài
--     giảng chuyển Post-MVP) — migration này KHÔNG tạo bảng đó.
--   - Q044: chấp nhận link GH Pages công khai cho MVP (đã chốt, không "chưa
--     chốt" nữa) với cảnh báo UI + audit.
--
-- ĐƯỜNG GHI CHÍNH THỨC (Codex S2A vòng 2 §3.1g áp dụng chung):
--   - Ghi 3 bảng qua RPC admin/teacher (S2C2) — gọi `log_audit()` cùng
--     transaction. S2C1 chưa có RPC → file này chỉ dựng schema, RLS, helper,
--     validate trigger. authenticated KHÔNG có INSERT/UPDATE/DELETE trực
--     tiếp; service_role chỉ dùng cho tác vụ hệ thống được duyệt riêng.
--
-- CHỐNG RECURSION RLS:
--   - Policy `lessons_select_student_via_permission` cần biết caller có
--     permission active nào (qua bảng permission + class_memberships). Nếu
--     query trực tiếp trong USING sẽ tạo vòng RLS.
--   - Xử lý bằng helper `can_current_user_view_lesson(uuid)` SECURITY DEFINER
--     + SET search_path — chạy như owner, bypass RLS khi đọc bảng phụ, chỉ
--     trả BOOLEAN.
--
-- CHỐNG PRIVILEGE ESCALATION:
--   - authenticated KHÔNG có INSERT/UPDATE/DELETE trên 3 bảng.
--   - `created_by` và `granted_by` là immutable (trigger).
--   - Trigger validate:
--       * `tg_validate_lesson_creator` — INSERT: admin hoặc teacher active.
--       * `tg_validate_lesson_permission` (chung 2 bảng permission):
--           - lesson đích phải `status='active'` khi INSERT active permission;
--           - class đích phải `status='active'` (LCP);
--           - user đích phải `role='student' AND is_active=TRUE` (LUP) —
--             CHẶN gán quyền trực tiếp cho admin/teacher/inactive;
--           - `granted_by` là admin/teacher active;
--           - lifecycle: `revoked_at` chỉ được set khi UPDATE (không được
--             set thẳng ở INSERT), một khi đã set không được unset.
--
-- LIFECYCLE PERMISSION (không dùng cột `status` để không nhân đôi):
--   - active   = `revoked_at IS NULL`.
--   - revoked  = `revoked_at IS NOT NULL`.
--   - Partial unique index `(lesson_id, class_id) WHERE revoked_at IS NULL`
--     (tương tự cho user) → cấp lại sau khi revoke: OK; hai active cùng
--     cặp: chặn.
--
-- URL VALIDATION (MVP, Q044):
--   - `source_type` MVP CHỈ chấp nhận 'external_link'. Không tạo enum giả
--     `internal_html`/`packaged` (Codex mục 4 "Không giữ chỗ giả cho tính
--     năng chưa triển khai"). Sau này bổ sung bằng migration mới.
--   - `source_url` bắt buộc khi external_link. CHECK regex chỉ chấp nhận
--     `https://` — chặn `http:`, `javascript:`, `data:`, `file:`, `//`
--     protocol-relative, và URL chứa credential (`user:pass@`).
--   - KHÔNG hard-code allowlist `github.io` — tài liệu chưa chốt allowlist;
--     thiết kế cho phép bổ sung allowlist bằng migration/RPC sau.
--   - KHÔNG lưu HTML từ nguồn ngoài vào DB.
--
-- KHÔNG SỬA migration 001-005. Năm SHA đã Codex nghiệm thu:
--   001: d97e67d4198dc4870204852b80c23c66aa064ce117cc4c5e30a38f4bc3a61cc4
--   002: 3f9aacef561e420871bca8a1e31f2e3a20427a58de55a8a7732a786493dfb11b
--   003: a8e320e711fee9e228e983a30b34a66adba4b5f1b7967bc0f97f175bee223ebb
--   004: 927825b45058aecda6f622ee404dcc534a4f3f53f13a05b8a80766955580d6ad
--   005: 7647f33cb44cac6eaad6f2379572f31c51f90ef7dd104feffb6bb646d5bd6817
--------------------------------------------------------------------------------

--------------------------------------------------------------------------------
-- 1. Bảng `lessons`
--
-- Ghi chú thiết kế:
--   - `title` và `slug` phải bằng `btrim` — không cho khoảng trắng đầu/cuối.
--   - `slug` unique case-insensitive qua `LOWER(slug)` (giống pattern
--     `classes.code` S2A vòng 2).
--   - `skill` phải nằm trong nhóm được duyệt; KHÔNG chấp nhận 'speaking'
--     (Q002 + Q035).
--   - `source_type` MVP CHỈ chấp nhận 'external_link' — CHECK cứng, không
--     có `internal_html`/`packaged` giả.
--   - `source_url` NOT NULL khi external_link, bắt buộc HTTPS, chặn URL độc.
--   - `is_public_warning` mặc định TRUE cho link công khai (badge UI).
--   - `status` ∈ {'active','archived'} — soft archive; KHÔNG hard-delete.
--   - `created_by` FK profiles RESTRICT (bảo toàn lịch sử).
--------------------------------------------------------------------------------
CREATE TABLE public.lessons (
    id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    title             TEXT NOT NULL,
    slug              TEXT NOT NULL,
    description       TEXT,
    program           TEXT,
    level             TEXT,
    skill             TEXT NOT NULL,
    topic             TEXT,
    order_no          INT,
    source_type       TEXT NOT NULL DEFAULT 'external_link',
    source_url        TEXT NOT NULL,
    is_public_warning BOOLEAN NOT NULL DEFAULT TRUE,
    status            TEXT NOT NULL DEFAULT 'active',
    archived_at       TIMESTAMPTZ,
    created_by        UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
    created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at        TIMESTAMPTZ NOT NULL DEFAULT now(),

    CONSTRAINT lessons_title_btrim CHECK (title = btrim(title) AND char_length(title) BETWEEN 1 AND 200),
    CONSTRAINT lessons_slug_btrim  CHECK (slug  = btrim(slug)  AND char_length(slug)  BETWEEN 1 AND 120),
    CONSTRAINT lessons_slug_charset CHECK (slug ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$'),
    CONSTRAINT lessons_description_len CHECK (description IS NULL OR char_length(description) <= 4000),
    CONSTRAINT lessons_skill_whitelist CHECK (
        skill IN ('writing','vocabulary','grammar','listening','reading')
    ),
    CONSTRAINT lessons_source_type_mvp CHECK (source_type = 'external_link'),
    -- HTTPS-only + chặn URL độc + chặn credential dạng `https://user:pass@host`.
    -- Regex chấp nhận: `https://` + host (ký tự an toàn, không có `@` trước
    -- host) + đường dẫn tuỳ ý. Chặn `http://`, `//host`, `javascript:`,
    -- `data:`, `file:` — do phải bắt đầu bằng `https://` mới match.
    CONSTRAINT lessons_source_url_https CHECK (
        source_url ~ '^https://[A-Za-z0-9._~%+-]+(:\d{1,5})?(/[A-Za-z0-9._~%!$&''()*+,;=:@/-]*)?(\?[A-Za-z0-9._~%!$&''()*+,;=:@/?-]*)?(#[A-Za-z0-9._~%!$&''()*+,;=:@/?-]*)?$'
    ),
    CONSTRAINT lessons_source_url_no_userinfo CHECK (
        position('@' in split_part(source_url, '/', 3)) = 0
    ),
    CONSTRAINT lessons_source_url_len CHECK (char_length(source_url) BETWEEN 12 AND 2048),
    CONSTRAINT lessons_status_whitelist CHECK (status IN ('active','archived')),
    CONSTRAINT lessons_archived_lifecycle CHECK (
        (status = 'active'   AND archived_at IS NULL)
        OR
        (status = 'archived' AND archived_at IS NOT NULL)
    ),
    CONSTRAINT lessons_order_no_positive CHECK (order_no IS NULL OR order_no >= 0)
);

-- slug unique case-insensitive.
CREATE UNIQUE INDEX lessons_slug_lower_key ON public.lessons (LOWER(slug));

-- Chỉ mục thường dùng: filter status + list theo tạo mới.
CREATE INDEX lessons_status_created_idx    ON public.lessons (status, created_at DESC);
CREATE INDEX lessons_created_by_idx        ON public.lessons (created_by);
CREATE INDEX lessons_skill_status_idx      ON public.lessons (skill, status);

COMMENT ON TABLE public.lessons
    IS 'Thư viện bài giảng — MVP chỉ external link (Q044). Soft archive qua status.';

--------------------------------------------------------------------------------
-- 2. Bảng `lesson_class_permissions`  (LCP)
--------------------------------------------------------------------------------
CREATE TABLE public.lesson_class_permissions (
    id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    lesson_id  UUID NOT NULL REFERENCES public.lessons(id) ON DELETE RESTRICT,
    class_id   UUID NOT NULL REFERENCES public.classes(id) ON DELETE RESTRICT,
    granted_by UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
    granted_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    revoked_at TIMESTAMPTZ,
    revoked_by UUID REFERENCES public.profiles(id) ON DELETE RESTRICT,

    CONSTRAINT lcp_revoked_lifecycle CHECK (
        (revoked_at IS NULL     AND revoked_by IS NULL)
        OR
        (revoked_at IS NOT NULL AND revoked_by IS NOT NULL AND revoked_at >= granted_at)
    )
);

-- Cấp lại sau khi revoke: OK. Hai active cùng cặp: chặn.
CREATE UNIQUE INDEX lcp_unique_active_pair
    ON public.lesson_class_permissions (lesson_id, class_id)
    WHERE revoked_at IS NULL;

CREATE INDEX lcp_lesson_active_idx ON public.lesson_class_permissions (lesson_id) WHERE revoked_at IS NULL;
CREATE INDEX lcp_class_active_idx  ON public.lesson_class_permissions (class_id)  WHERE revoked_at IS NULL;

COMMENT ON TABLE public.lesson_class_permissions
    IS 'Quyền xem lesson theo lớp — mọi student active trong lớp thấy được.';

--------------------------------------------------------------------------------
-- 3. Bảng `lesson_user_permissions`  (LUP)
--------------------------------------------------------------------------------
CREATE TABLE public.lesson_user_permissions (
    id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    lesson_id  UUID NOT NULL REFERENCES public.lessons(id) ON DELETE RESTRICT,
    user_id    UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
    granted_by UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
    granted_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    revoked_at TIMESTAMPTZ,
    revoked_by UUID REFERENCES public.profiles(id) ON DELETE RESTRICT,

    CONSTRAINT lup_revoked_lifecycle CHECK (
        (revoked_at IS NULL     AND revoked_by IS NULL)
        OR
        (revoked_at IS NOT NULL AND revoked_by IS NOT NULL AND revoked_at >= granted_at)
    )
);

CREATE UNIQUE INDEX lup_unique_active_pair
    ON public.lesson_user_permissions (lesson_id, user_id)
    WHERE revoked_at IS NULL;

CREATE INDEX lup_lesson_active_idx ON public.lesson_user_permissions (lesson_id) WHERE revoked_at IS NULL;
CREATE INDEX lup_user_active_idx   ON public.lesson_user_permissions (user_id)   WHERE revoked_at IS NULL;

COMMENT ON TABLE public.lesson_user_permissions
    IS 'Quyền xem lesson cá nhân — cấp cho 1 student cụ thể ngoài lớp.';

--------------------------------------------------------------------------------
-- 4. Trigger `updated_at` cho `lessons`
--    (LCP/LUP không có updated_at — lifecycle chỉ qua revoked_at.)
--------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.tg_lessons_touch_updated_at()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_catalog
AS $$
BEGIN
    NEW.updated_at := now();
    RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.tg_lessons_touch_updated_at() FROM PUBLIC;

CREATE TRIGGER lessons_touch_updated_at
    BEFORE UPDATE ON public.lessons
    FOR EACH ROW EXECUTE FUNCTION public.tg_lessons_touch_updated_at();

--------------------------------------------------------------------------------
-- 5. Trigger `tg_validate_lesson_creator`
--    INSERT: created_by phải là admin/teacher đang active.
--    UPDATE: created_by immutable.
--    Đồng thời chặn lịch sử revoke bất thường trên lesson (không có).
--------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.tg_validate_lesson_creator()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_catalog
AS $$
DECLARE
    v_role   TEXT;
    v_active BOOLEAN;
BEGIN
    IF TG_OP = 'INSERT' THEN
        SELECT role, is_active INTO v_role, v_active
          FROM public.profiles WHERE id = NEW.created_by;
        IF NOT FOUND THEN
            RAISE EXCEPTION 'created_by không tồn tại trong profiles.'
                USING ERRCODE = 'foreign_key_violation';
        END IF;
        IF v_role NOT IN ('admin','teacher') THEN
            RAISE EXCEPTION 'Người tạo bài giảng phải là admin hoặc teacher.'
                USING ERRCODE = 'check_violation';
        END IF;
        IF v_active IS DISTINCT FROM TRUE THEN
            RAISE EXCEPTION 'Người tạo bài giảng phải đang active.'
                USING ERRCODE = 'check_violation';
        END IF;
        -- Không cho INSERT trực tiếp trạng thái archived
        IF NEW.status = 'archived' THEN
            RAISE EXCEPTION 'Không tạo bài giảng ở trạng thái archived.'
                USING ERRCODE = 'check_violation';
        END IF;
        RETURN NEW;
    ELSIF TG_OP = 'UPDATE' THEN
        IF NEW.created_by IS DISTINCT FROM OLD.created_by THEN
            RAISE EXCEPTION 'Không được thay đổi created_by.'
                USING ERRCODE = 'check_violation';
        END IF;
        IF NEW.created_at IS DISTINCT FROM OLD.created_at THEN
            RAISE EXCEPTION 'Không được thay đổi created_at.'
                USING ERRCODE = 'check_violation';
        END IF;
        -- Không cho un-archive trực tiếp qua UPDATE (chỉ qua RPC nếu có)
        IF OLD.status = 'archived' AND NEW.status = 'active' THEN
            RAISE EXCEPTION 'Không cho un-archive trực tiếp qua UPDATE.'
                USING ERRCODE = 'check_violation';
        END IF;
        -- Archive: server LUÔN đặt archived_at (Codex vòng 2 mục IV — không
        -- tin timestamp do client truyền, kể cả khi client gửi một giá trị
        -- không NULL trong tương lai/quá khứ).
        IF OLD.status = 'active' AND NEW.status = 'archived' THEN
            NEW.archived_at := now();
        END IF;
        -- Khi vẫn archived (đã archive từ trước), archived_at là immutable —
        -- caller không được đổi timestamp đã ghi.
        IF OLD.status = 'archived' AND NEW.status = 'archived'
           AND NEW.archived_at IS DISTINCT FROM OLD.archived_at THEN
            RAISE EXCEPTION 'Không được thay đổi archived_at đã ghi.'
                USING ERRCODE = 'check_violation';
        END IF;
        RETURN NEW;
    END IF;
    RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.tg_validate_lesson_creator() FROM PUBLIC;

CREATE TRIGGER lessons_validate_creator
    BEFORE INSERT OR UPDATE ON public.lessons
    FOR EACH ROW EXECUTE FUNCTION public.tg_validate_lesson_creator();

--------------------------------------------------------------------------------
-- 6. Trigger validate cho `lesson_class_permissions`
--
--   INSERT (active): lesson.status='active', class.status='active',
--                    granted_by là admin/teacher active,
--                    revoked_at/revoked_by phải NULL.
--   UPDATE: chỉ cho set revoked_at + revoked_by (từ NULL→NOT NULL).
--           granted_by/granted_at/lesson_id/class_id immutable.
--           Không cho unset revoked_at.
--------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.tg_validate_lcp()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_catalog
AS $$
DECLARE
    v_lesson_status TEXT;
    v_class_status  TEXT;
    v_grantor_role  TEXT;
    v_grantor_active BOOLEAN;
    v_revoker_role  TEXT;
    v_revoker_active BOOLEAN;
BEGIN
    IF TG_OP = 'INSERT' THEN
        IF NEW.revoked_at IS NOT NULL OR NEW.revoked_by IS NOT NULL THEN
            RAISE EXCEPTION 'INSERT không được set revoked_at/revoked_by.'
                USING ERRCODE = 'check_violation';
        END IF;
        SELECT status INTO v_lesson_status FROM public.lessons WHERE id = NEW.lesson_id;
        IF NOT FOUND OR v_lesson_status <> 'active' THEN
            RAISE EXCEPTION 'Không cấp quyền cho bài giảng không active.'
                USING ERRCODE = 'check_violation';
        END IF;
        SELECT status INTO v_class_status FROM public.classes WHERE id = NEW.class_id;
        IF NOT FOUND OR v_class_status <> 'active' THEN
            RAISE EXCEPTION 'Không cấp quyền cho lớp không active.'
                USING ERRCODE = 'check_violation';
        END IF;
        SELECT role, is_active INTO v_grantor_role, v_grantor_active
          FROM public.profiles WHERE id = NEW.granted_by;
        IF NOT FOUND OR v_grantor_role NOT IN ('admin','teacher') OR v_grantor_active IS DISTINCT FROM TRUE THEN
            RAISE EXCEPTION 'granted_by phải là admin/teacher đang active.'
                USING ERRCODE = 'check_violation';
        END IF;
        RETURN NEW;
    ELSIF TG_OP = 'UPDATE' THEN
        IF NEW.lesson_id  IS DISTINCT FROM OLD.lesson_id
        OR NEW.class_id   IS DISTINCT FROM OLD.class_id
        OR NEW.granted_by IS DISTINCT FROM OLD.granted_by
        OR NEW.granted_at IS DISTINCT FROM OLD.granted_at THEN
            RAISE EXCEPTION 'Không thay đổi lesson_id/class_id/granted_by/granted_at.'
                USING ERRCODE = 'check_violation';
        END IF;

        -- Codex vòng 2 mục III: chỉ 1 transition duy nhất active→revoked.
        -- Sau khi revoke, revoked_at + revoked_by immutable (cấm mọi thay
        -- đổi timestamp hay revoker, cấm unset để "un-revoke", cấm đổi
        -- ngược active→revoked bằng cặp giá trị khác).
        IF OLD.revoked_at IS NOT NULL THEN
            -- Đã revoke: revoked_at + revoked_by immutable.
            IF NEW.revoked_at IS DISTINCT FROM OLD.revoked_at THEN
                RAISE EXCEPTION 'revoked_at đã ghi là immutable — không được thay đổi hoặc unset.'
                    USING ERRCODE = 'check_violation';
            END IF;
            IF NEW.revoked_by IS DISTINCT FROM OLD.revoked_by THEN
                RAISE EXCEPTION 'revoked_by đã ghi là immutable — không được thay đổi.'
                    USING ERRCODE = 'check_violation';
            END IF;
        ELSE
            -- OLD.revoked_at IS NULL — còn active. Chỉ chấp nhận 2 kịch bản:
            --   (a) không đổi 2 trường revoke (NEW IS NULL, IS NULL);
            --   (b) transition active→revoked (NEW cả 2 trường NOT NULL, hợp lệ).
            IF NEW.revoked_at IS NULL AND NEW.revoked_by IS NULL THEN
                -- (a): không transition — OK.
                NULL;
            ELSIF NEW.revoked_at IS NOT NULL AND NEW.revoked_by IS NOT NULL THEN
                -- (b): transition. Kiểm tính hợp lệ.
                SELECT role, is_active INTO v_revoker_role, v_revoker_active
                  FROM public.profiles WHERE id = NEW.revoked_by;
                IF NOT FOUND OR v_revoker_role NOT IN ('admin','teacher') OR v_revoker_active IS DISTINCT FROM TRUE THEN
                    RAISE EXCEPTION 'revoked_by phải là admin/teacher đang active.'
                        USING ERRCODE = 'check_violation';
                END IF;
            ELSE
                -- Set 1 trong 2 không đồng bộ → sai.
                RAISE EXCEPTION 'revoked_at và revoked_by phải cùng NULL (active) hoặc cùng NOT NULL (revoke transition).'
                    USING ERRCODE = 'check_violation';
            END IF;
        END IF;
        RETURN NEW;
    END IF;
    RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.tg_validate_lcp() FROM PUBLIC;

CREATE TRIGGER lcp_validate
    BEFORE INSERT OR UPDATE ON public.lesson_class_permissions
    FOR EACH ROW EXECUTE FUNCTION public.tg_validate_lcp();

--------------------------------------------------------------------------------
-- 7. Trigger validate cho `lesson_user_permissions`
--
--   Giống LCP, thêm: user_id đích PHẢI role='student' AND is_active=TRUE.
--   Chặn: cấp trực tiếp cho admin/teacher (Codex mục 5 "quyền cá nhân chỉ
--   dành cho student active") + cấp cho profile inactive.
--------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.tg_validate_lup()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_catalog
AS $$
DECLARE
    v_lesson_status  TEXT;
    v_target_role    TEXT;
    v_target_active  BOOLEAN;
    v_grantor_role   TEXT;
    v_grantor_active BOOLEAN;
    v_revoker_role   TEXT;
    v_revoker_active BOOLEAN;
BEGIN
    IF TG_OP = 'INSERT' THEN
        IF NEW.revoked_at IS NOT NULL OR NEW.revoked_by IS NOT NULL THEN
            RAISE EXCEPTION 'INSERT không được set revoked_at/revoked_by.'
                USING ERRCODE = 'check_violation';
        END IF;
        SELECT status INTO v_lesson_status FROM public.lessons WHERE id = NEW.lesson_id;
        IF NOT FOUND OR v_lesson_status <> 'active' THEN
            RAISE EXCEPTION 'Không cấp quyền cho bài giảng không active.'
                USING ERRCODE = 'check_violation';
        END IF;
        SELECT role, is_active INTO v_target_role, v_target_active
          FROM public.profiles WHERE id = NEW.user_id;
        IF NOT FOUND THEN
            RAISE EXCEPTION 'user_id không tồn tại trong profiles.'
                USING ERRCODE = 'foreign_key_violation';
        END IF;
        IF v_target_role <> 'student' THEN
            RAISE EXCEPTION 'Quyền cá nhân chỉ cấp cho student.'
                USING ERRCODE = 'check_violation';
        END IF;
        IF v_target_active IS DISTINCT FROM TRUE THEN
            RAISE EXCEPTION 'Không cấp quyền cho tài khoản không active.'
                USING ERRCODE = 'check_violation';
        END IF;
        SELECT role, is_active INTO v_grantor_role, v_grantor_active
          FROM public.profiles WHERE id = NEW.granted_by;
        IF NOT FOUND OR v_grantor_role NOT IN ('admin','teacher') OR v_grantor_active IS DISTINCT FROM TRUE THEN
            RAISE EXCEPTION 'granted_by phải là admin/teacher đang active.'
                USING ERRCODE = 'check_violation';
        END IF;
        RETURN NEW;
    ELSIF TG_OP = 'UPDATE' THEN
        IF NEW.lesson_id  IS DISTINCT FROM OLD.lesson_id
        OR NEW.user_id    IS DISTINCT FROM OLD.user_id
        OR NEW.granted_by IS DISTINCT FROM OLD.granted_by
        OR NEW.granted_at IS DISTINCT FROM OLD.granted_at THEN
            RAISE EXCEPTION 'Không thay đổi lesson_id/user_id/granted_by/granted_at.'
                USING ERRCODE = 'check_violation';
        END IF;

        -- Codex vòng 2 mục III (đối xứng LCP): chỉ 1 transition duy nhất
        -- active→revoked. Sau khi revoke, revoked_at + revoked_by immutable.
        IF OLD.revoked_at IS NOT NULL THEN
            IF NEW.revoked_at IS DISTINCT FROM OLD.revoked_at THEN
                RAISE EXCEPTION 'revoked_at đã ghi là immutable — không được thay đổi hoặc unset.'
                    USING ERRCODE = 'check_violation';
            END IF;
            IF NEW.revoked_by IS DISTINCT FROM OLD.revoked_by THEN
                RAISE EXCEPTION 'revoked_by đã ghi là immutable — không được thay đổi.'
                    USING ERRCODE = 'check_violation';
            END IF;
        ELSE
            IF NEW.revoked_at IS NULL AND NEW.revoked_by IS NULL THEN
                NULL; -- không transition — OK.
            ELSIF NEW.revoked_at IS NOT NULL AND NEW.revoked_by IS NOT NULL THEN
                SELECT role, is_active INTO v_revoker_role, v_revoker_active
                  FROM public.profiles WHERE id = NEW.revoked_by;
                IF NOT FOUND OR v_revoker_role NOT IN ('admin','teacher') OR v_revoker_active IS DISTINCT FROM TRUE THEN
                    RAISE EXCEPTION 'revoked_by phải là admin/teacher đang active.'
                        USING ERRCODE = 'check_violation';
                END IF;
            ELSE
                RAISE EXCEPTION 'revoked_at và revoked_by phải cùng NULL (active) hoặc cùng NOT NULL (revoke transition).'
                    USING ERRCODE = 'check_violation';
            END IF;
        END IF;
        RETURN NEW;
    END IF;
    RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.tg_validate_lup() FROM PUBLIC;

CREATE TRIGGER lup_validate
    BEFORE INSERT OR UPDATE ON public.lesson_user_permissions
    FOR EACH ROW EXECUTE FUNCTION public.tg_validate_lup();

--------------------------------------------------------------------------------
-- 8. Helpers phân quyền (SECURITY DEFINER + STABLE)
--
--   is_lesson_creator(uuid)         — caller là creator của lesson?
--   can_current_user_view_lesson(uuid)
--       — TRUE nếu: caller active + lesson active + có ít nhất 1 đường
--         quyền active (qua LCP + class_memberships active với role student
--         active, HOẶC qua LUP active).
--       — Được dùng ở policy `lessons_select_student_via_permission` để
--         tránh recursion RLS (function bypass RLS khi đọc bảng phụ, chỉ
--         trả BOOLEAN).
--------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.is_lesson_creator(p_lesson_id UUID)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_catalog
STABLE
AS $$
DECLARE
    v_creator UUID;
    v_uid     UUID := auth.uid();
BEGIN
    IF v_uid IS NULL THEN RETURN FALSE; END IF;
    SELECT created_by INTO v_creator FROM public.lessons WHERE id = p_lesson_id;
    IF NOT FOUND THEN RETURN FALSE; END IF;
    RETURN v_creator = v_uid;
END;
$$;

REVOKE ALL ON FUNCTION public.is_lesson_creator(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_lesson_creator(UUID) TO authenticated;

CREATE OR REPLACE FUNCTION public.can_current_user_view_lesson(p_lesson_id UUID)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_catalog
STABLE
AS $$
DECLARE
    v_uid           UUID := auth.uid();
    v_active        BOOLEAN;
    v_role          TEXT;
    v_lesson_status TEXT;
BEGIN
    IF v_uid IS NULL THEN RETURN FALSE; END IF;

    SELECT is_active, role INTO v_active, v_role
      FROM public.profiles WHERE id = v_uid;
    IF NOT FOUND OR v_active IS DISTINCT FROM TRUE THEN
        RETURN FALSE;
    END IF;

    SELECT status INTO v_lesson_status FROM public.lessons WHERE id = p_lesson_id;
    IF NOT FOUND OR v_lesson_status <> 'active' THEN
        RETURN FALSE;
    END IF;

    -- Admin thấy tất cả — vẫn kiểm ở đây để dùng chung helper (policy admin
    -- riêng dùng `is_current_user_admin()`; giữ helper nhất quán cho student).
    IF v_role = 'admin' THEN RETURN TRUE; END IF;

    -- Teacher: nếu là creator thì thấy (không cần permission). Policy
    -- teacher-own dùng riêng `is_lesson_creator`; ở đây không cần.
    IF v_role = 'teacher' THEN
        RETURN COALESCE((SELECT TRUE FROM public.lessons
                        WHERE id = p_lesson_id AND created_by = v_uid), FALSE);
    END IF;

    -- Student: qua LUP active
    IF EXISTS (
        SELECT 1 FROM public.lesson_user_permissions lup
         WHERE lup.lesson_id = p_lesson_id
           AND lup.user_id   = v_uid
           AND lup.revoked_at IS NULL
    ) THEN
        RETURN TRUE;
    END IF;

    -- Student: qua LCP active + membership active của lớp
    IF EXISTS (
        SELECT 1
          FROM public.lesson_class_permissions lcp
          JOIN public.class_memberships cm
            ON cm.class_id = lcp.class_id
           AND cm.user_id  = v_uid
           AND cm.status   = 'active'
           AND cm.membership_role = 'student'
         WHERE lcp.lesson_id  = p_lesson_id
           AND lcp.revoked_at IS NULL
    ) THEN
        RETURN TRUE;
    END IF;

    RETURN FALSE;
END;
$$;

REVOKE ALL ON FUNCTION public.can_current_user_view_lesson(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.can_current_user_view_lesson(UUID) TO authenticated;

--------------------------------------------------------------------------------
-- 8b. Helper `is_teacher_of_student` (Codex vòng 2 mục V)
--
-- TRUE nếu caller (auth.uid()) là teacher active có membership teacher active
-- trong ít nhất 1 lớp active mà target student cũng có membership student
-- active. Dùng cho policy `lup_select_teacher_of_student` — cho phép teacher
-- xem LUP của student thuộc lớp mình phụ trách, kể cả khi lesson do teacher
-- khác tạo.
--
-- SECURITY DEFINER (bypass RLS khi đọc profiles + class_memberships + classes),
-- STABLE, SET search_path. REVOKE PUBLIC. GRANT authenticated.
-- Chỉ trả BOOLEAN, không lộ dữ liệu.
--------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.is_teacher_of_student(p_student_id UUID)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_catalog
STABLE
AS $$
DECLARE
    v_uid          UUID := auth.uid();
    v_role         TEXT;
    v_active       BOOLEAN;
    v_target_role  TEXT;
    v_target_active BOOLEAN;
BEGIN
    IF v_uid IS NULL OR p_student_id IS NULL THEN RETURN FALSE; END IF;
    IF v_uid = p_student_id THEN RETURN FALSE; END IF;

    -- Caller phải là teacher active.
    SELECT role, is_active INTO v_role, v_active
      FROM public.profiles WHERE id = v_uid;
    IF NOT FOUND OR v_active IS DISTINCT FROM TRUE OR v_role <> 'teacher' THEN
        RETURN FALSE;
    END IF;

    -- Codex vòng 3 mục III: xác minh trạng thái HIỆN TẠI của target profile.
    -- Tài khoản học viên có thể bị khoá SAU KHI permission/membership tạo;
    -- helper phải trả FALSE nếu profile không còn student active, không chỉ
    -- dựa vào cột `membership_role` của bảng `class_memberships`.
    SELECT role, is_active INTO v_target_role, v_target_active
      FROM public.profiles WHERE id = p_student_id;
    IF NOT FOUND OR v_target_active IS DISTINCT FROM TRUE OR v_target_role <> 'student' THEN
        RETURN FALSE;
    END IF;

    -- Tồn tại ít nhất 1 lớp active mà caller là teacher active + target là
    -- student active trong cùng lớp đó.
    RETURN EXISTS (
        SELECT 1
          FROM public.class_memberships cm_t
          JOIN public.class_memberships cm_s
            ON cm_s.class_id = cm_t.class_id
           AND cm_s.user_id  = p_student_id
           AND cm_s.status = 'active'
           AND cm_s.membership_role = 'student'
          JOIN public.classes cl
            ON cl.id = cm_t.class_id
           AND cl.status = 'active'
         WHERE cm_t.user_id = v_uid
           AND cm_t.status = 'active'
           AND cm_t.membership_role = 'teacher'
    );
END;
$$;

REVOKE ALL ON FUNCTION public.is_teacher_of_student(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_teacher_of_student(UUID) TO authenticated;

--------------------------------------------------------------------------------
-- 9. Enable + FORCE RLS
--------------------------------------------------------------------------------
ALTER TABLE public.lessons                    ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.lesson_class_permissions   ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.lesson_user_permissions    ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.lessons                    FORCE ROW LEVEL SECURITY;
ALTER TABLE public.lesson_class_permissions   FORCE ROW LEVEL SECURITY;
ALTER TABLE public.lesson_user_permissions    FORCE ROW LEVEL SECURITY;

--------------------------------------------------------------------------------
-- 10. RLS policies — lessons
--
--   Admin: tất cả (kể cả archived).
--   Teacher: chỉ lesson do mình tạo (kể cả archived — để review).
--   Student: chỉ lesson `status='active'` VÀ có ít nhất 1 đường quyền active.
--------------------------------------------------------------------------------
CREATE POLICY lessons_select_admin
    ON public.lessons FOR SELECT TO authenticated
    USING (public.is_current_user_admin());

CREATE POLICY lessons_select_teacher_own
    ON public.lessons FOR SELECT TO authenticated
    USING (
        public.is_current_user_active()
        AND public.is_lesson_creator(id)
    );

CREATE POLICY lessons_select_student_via_permission
    ON public.lessons FOR SELECT TO authenticated
    USING (
        public.is_current_user_active()
        AND status = 'active'
        AND public.can_current_user_view_lesson(id)
    );

--------------------------------------------------------------------------------
-- 11. RLS policies — lesson_class_permissions (LCP)
--
--   Admin: tất cả.
--   Teacher of class: xem LCP của lớp mình đang teacher active.
--   Teacher lesson creator: xem LCP của lesson mình tạo (để quản lý phân quyền).
--   Student: xem LCP của lớp mình đang student active (chỉ khi lesson active
--            + permission active). Student KHÔNG thấy LCP của lesson archived
--            hay của lớp khác.
--------------------------------------------------------------------------------
CREATE POLICY lcp_select_admin
    ON public.lesson_class_permissions FOR SELECT TO authenticated
    USING (public.is_current_user_admin());

CREATE POLICY lcp_select_teacher_of_class
    ON public.lesson_class_permissions FOR SELECT TO authenticated
    USING (
        public.is_current_user_active()
        AND public.is_class_teacher(class_id)
    );

CREATE POLICY lcp_select_teacher_lesson_creator
    ON public.lesson_class_permissions FOR SELECT TO authenticated
    USING (
        public.is_current_user_active()
        AND public.is_lesson_creator(lesson_id)
    );

CREATE POLICY lcp_select_student_in_class
    ON public.lesson_class_permissions FOR SELECT TO authenticated
    USING (
        public.is_current_user_active()
        AND revoked_at IS NULL
        AND public.is_class_student(class_id)
        AND EXISTS (
            SELECT 1 FROM public.lessons l
             WHERE l.id = lesson_id AND l.status = 'active'
        )
    );

--------------------------------------------------------------------------------
-- 12. RLS policies — lesson_user_permissions (LUP)
--
--   Admin: tất cả.
--   Teacher lesson creator: xem LUP của lesson mình tạo.
--   Teacher of student (Codex vòng 2 mục V): xem LUP của student đang active
--     trong lớp mình đang phụ trách, KỂ CẢ khi lesson do teacher khác tạo.
--   Student: chỉ xem LUP của chính mình (không thấy LUP của student khác).
--------------------------------------------------------------------------------
CREATE POLICY lup_select_admin
    ON public.lesson_user_permissions FOR SELECT TO authenticated
    USING (public.is_current_user_admin());

CREATE POLICY lup_select_teacher_lesson_creator
    ON public.lesson_user_permissions FOR SELECT TO authenticated
    USING (
        public.is_current_user_active()
        AND public.is_lesson_creator(lesson_id)
    );

CREATE POLICY lup_select_teacher_of_student
    ON public.lesson_user_permissions FOR SELECT TO authenticated
    USING (
        public.is_current_user_active()
        AND public.is_teacher_of_student(user_id)
    );

CREATE POLICY lup_select_own
    ON public.lesson_user_permissions FOR SELECT TO authenticated
    USING (
        public.is_current_user_active()
        AND user_id = auth.uid()
        AND revoked_at IS NULL
        AND EXISTS (
            SELECT 1 FROM public.lessons l
             WHERE l.id = lesson_id AND l.status = 'active'
        )
    );

--------------------------------------------------------------------------------
-- 13. GRANT / REVOKE
--
--   PUBLIC / anon: không có gì.
--   authenticated: chỉ SELECT (theo policy trên).
--   INSERT/UPDATE/DELETE: KHÔNG cấp cho authenticated — sẽ đi qua RPC S2C2.
--   service_role: giữ mặc định Supabase (kênh máy chủ tin cậy).
--------------------------------------------------------------------------------
REVOKE ALL ON public.lessons                  FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.lesson_class_permissions FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.lesson_user_permissions  FROM PUBLIC, anon, authenticated;

GRANT SELECT ON public.lessons                  TO authenticated;
GRANT SELECT ON public.lesson_class_permissions TO authenticated;
GRANT SELECT ON public.lesson_user_permissions  TO authenticated;

--------------------------------------------------------------------------------
-- 14. COMMENT tổng kết
--------------------------------------------------------------------------------
COMMENT ON FUNCTION public.tg_lessons_touch_updated_at()
    IS 'BEFORE UPDATE lessons — cập nhật updated_at server-side.';
COMMENT ON FUNCTION public.tg_validate_lesson_creator()
    IS 'BEFORE INSERT/UPDATE lessons — created_by admin/teacher active, immutable, không un-archive.';
COMMENT ON FUNCTION public.tg_validate_lcp()
    IS 'BEFORE INSERT/UPDATE LCP — chặn cấp cho lesson/class không active, granted_by admin/teacher active, revoke immutable.';
COMMENT ON FUNCTION public.tg_validate_lup()
    IS 'BEFORE INSERT/UPDATE LUP — chỉ cấp cho student active, chặn admin/teacher target, revoke immutable.';
COMMENT ON FUNCTION public.is_lesson_creator(UUID)
    IS 'Kiểm caller (auth.uid()) là creator của lesson.';
COMMENT ON FUNCTION public.can_current_user_view_lesson(UUID)
    IS 'Helper chống recursion RLS — TRUE nếu caller có đường quyền xem lesson.';
COMMENT ON FUNCTION public.is_teacher_of_student(UUID)
    IS 'TRUE nếu caller (teacher active) cùng ít nhất 1 lớp active với target student active.';
