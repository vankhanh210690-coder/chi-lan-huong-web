--------------------------------------------------------------------------------
-- Migration 004 — Lớp học và membership (Codex S2A vòng 2)
--
-- 2 bảng nền tảng cho quản lý lớp:
--   1. classes             — thông tin lớp (mã, tên, mô tả, trạng thái).
--   2. class_memberships   — quan hệ user ↔ lớp, phân vai (teacher/student).
--
-- MÔ HÌNH QUYỀN (Codex S2A):
--   - Admin active: quản lý toàn bộ (SELECT/INSERT/UPDATE — KHÔNG hard delete).
--   - Teacher active: SELECT lớp mình phụ trách + membership của lớp đó.
--   - Student active: SELECT lớp mình học + membership của chính mình.
--   - Inactive / anonymous: 0 quyền qua authenticated / anon client.
--   - Không cấp DELETE cho bất kỳ role client nào (archive/inactive thay xoá).
--
-- ĐƯỜNG GHI CHÍNH THỨC (Codex S2A vòng 2 — mục 4):
--   - Ghi dữ liệu lớp/membership qua RPC admin (S2B), không dùng service_role
--     làm đường ghi thường xuyên của giao diện. RPC gọi `log_audit()` trong
--     cùng transaction để `auth.uid()` trong audit phản ánh đúng người
--     thực hiện. Service role chỉ dành cho các tác vụ hệ thống được kiểm
--     soát rõ ràng.
--   - S2A chưa có RPC — file này chỉ dựng schema, RLS, helper an toàn.
--
-- CHỐNG RECURSION RLS:
--   Policy trên `classes` cần biết caller có membership tương ứng trong
--   `class_memberships`. Policy trên `class_memberships` cần biết class nào
--   caller đang phụ trách. Truy vấn trực tiếp bảng kia trong policy sẽ tạo
--   vòng RLS — cách xử lý là dùng helper SECURITY DEFINER `is_class_teacher`
--   và `is_class_student` với `SET search_path` cứng. Function bypass RLS
--   khi đọc `class_memberships` (chạy như owner), có `STABLE` để tối ưu, và
--   chỉ trả BOOLEAN — không lộ dữ liệu.
--
-- CHỐNG PRIVILEGE ESCALATION:
--   - authenticated KHÔNG có INSERT/UPDATE/DELETE trực tiếp trên 2 bảng.
--   - `created_by` phải trỏ tới admin đang active (trigger validate) và
--     KHÔNG được thay đổi sau khi tạo (trigger immutable).
--   - Trigger validate `profile.role` + `profile.is_active` khi INSERT/UPDATE
--     `class_memberships` — chặn gán admin vào membership hoặc gán học viên
--     bị khoá.
--   - Không tin `raw_user_meta_data` làm nguồn phân quyền.
--
-- KHÔNG SỬA migration 001/002/003. Ba SHA đã Codex nghiệm thu:
--   001: d97e67d4198dc4870204852b80c23c66aa064ce117cc4c5e30a38f4bc3a61cc4
--   002: 3f9aacef561e420871bca8a1e31f2e3a20427a58de55a8a7732a786493dfb11b
--   003: a8e320e711fee9e228e983a30b34a66adba4b5f1b7967bc0f97f175bee223ebb
--------------------------------------------------------------------------------

--------------------------------------------------------------------------------
-- 1. Bảng classes
--   - `code` phải bằng `btrim(code)` — không cho khoảng trắng đầu/cuối
--     (Codex vòng 2 — mục 1). Cho phép khoảng trắng ở giữa; chưa ép uppercase.
--   - Độ dài code 1–32 sau trim.
--   - `name` phải bằng `btrim(name)`, độ dài 1–150.
--   - `status` chỉ `active` | `archived` (không hard delete).
--   - `end_date >= start_date` khi có cả hai.
--   - FK `created_by` → profiles ON DELETE RESTRICT (không kéo mất lớp khi
--     profile admin bị xoá; bảo toàn lịch sử). Role admin + active được
--     kiểm bằng trigger `tg_validate_admin_creator`.
--------------------------------------------------------------------------------
CREATE TABLE public.classes (
    id            UUID PRIMARY KEY DEFAULT extensions.gen_random_uuid(),
    code          TEXT NOT NULL
                  CHECK (
                      code = btrim(code)
                      AND char_length(code) BETWEEN 1 AND 32
                  ),
    name          TEXT NOT NULL
                  CHECK (
                      name = btrim(name)
                      AND char_length(name) BETWEEN 1 AND 150
                  ),
    description   TEXT
                  CHECK (description IS NULL OR char_length(description) <= 2000),
    status        TEXT NOT NULL DEFAULT 'active'
                  CHECK (status IN ('active', 'archived')),
    start_date    DATE,
    end_date      DATE,
    created_by    UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
    created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT classes_dates_ordered
        CHECK (start_date IS NULL OR end_date IS NULL OR end_date >= start_date)
);

-- Unique case-insensitive trên `code` (Codex S2A — quy tắc hoa/thường rõ ràng).
-- Vì code đã bị buộc bằng btrim(code), unique này luôn áp trên giá trị chuẩn hoá.
CREATE UNIQUE INDEX classes_code_ci_key
    ON public.classes (LOWER(code));

-- Chỉ mục hỗ trợ lọc theo trạng thái.
CREATE INDEX classes_status_idx
    ON public.classes (status);

COMMENT ON TABLE  public.classes
    IS 'Lớp học. authenticated chỉ SELECT theo policy; ghi qua RPC admin (S2B).';
COMMENT ON COLUMN public.classes.code
    IS 'Mã lớp; unique case-insensitive (LOWER(code)); buộc = btrim(code).';
COMMENT ON COLUMN public.classes.status
    IS 'Trạng thái: active hoặc archived. Không hard delete — archive để giữ lịch sử.';

--------------------------------------------------------------------------------
-- 2. Bảng class_memberships
--   - FK class_id + user_id → RESTRICT (bảo toàn lịch sử).
--   - `membership_role` phải khớp `profile.role` (kiểm bằng trigger vì
--     PostgreSQL CHECK không thể tham chiếu bảng khác).
--   - `status` chỉ `active` | `inactive`.
--   - LIFECYCLE 2 CHIỀU (Codex vòng 2 — mục 2):
--       status='active'   ⇒ ended_at IS NULL
--       status='inactive' ⇒ ended_at IS NOT NULL
--     Ưu tiên CHECK constraint khai báo trực tiếp; trigger validate chỉ
--     kiểm tra ràng buộc CROSS-TABLE (profile.role, profile.is_active).
--   - `ended_at >= joined_at` khi có ended_at.
--   - Partial unique index (class_id, user_id) WHERE status='active' — mỗi
--     người 1 membership active/lớp; cho phép N inactive lịch sử.
--   - Không hard delete membership qua client (không cấp DELETE quyền).
--------------------------------------------------------------------------------
CREATE TABLE public.class_memberships (
    id                UUID PRIMARY KEY DEFAULT extensions.gen_random_uuid(),
    class_id          UUID NOT NULL REFERENCES public.classes(id) ON DELETE RESTRICT,
    user_id           UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
    membership_role   TEXT NOT NULL
                      CHECK (membership_role IN ('teacher', 'student')),
    status            TEXT NOT NULL DEFAULT 'active'
                      CHECK (status IN ('active', 'inactive')),
    joined_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
    ended_at          TIMESTAMPTZ,
    created_by        UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
    created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT class_memberships_ended_after_joined
        CHECK (ended_at IS NULL OR ended_at >= joined_at),
    CONSTRAINT class_memberships_status_lifecycle
        CHECK (
            (status = 'active'   AND ended_at IS NULL)
            OR
            (status = 'inactive' AND ended_at IS NOT NULL)
        )
);

-- Partial unique — mỗi user chỉ có 1 membership `active` cho 1 lớp.
CREATE UNIQUE INDEX class_memberships_unique_active_per_pair
    ON public.class_memberships (class_id, user_id)
    WHERE status = 'active';

-- Index hỗ trợ truy vấn thường gặp.
CREATE INDEX class_memberships_class_idx
    ON public.class_memberships (class_id, status);
CREATE INDEX class_memberships_user_idx
    ON public.class_memberships (user_id, status);
CREATE INDEX class_memberships_class_role_idx
    ON public.class_memberships (class_id, membership_role, status);

COMMENT ON TABLE  public.class_memberships
    IS 'Quan hệ user ↔ lớp, phân vai teacher/student. authenticated chỉ SELECT.';
COMMENT ON COLUMN public.class_memberships.status
    IS 'active hoặc inactive. Kết thúc membership: đổi sang inactive + ended_at (CHECK 2 chiều).';

--------------------------------------------------------------------------------
-- 3. Trigger updated_at (tái sử dụng `tg_set_updated_at` của migration 001).
--------------------------------------------------------------------------------
CREATE TRIGGER classes_set_updated_at
BEFORE UPDATE ON public.classes
FOR EACH ROW EXECUTE FUNCTION public.tg_set_updated_at();

CREATE TRIGGER class_memberships_set_updated_at
BEFORE UPDATE ON public.class_memberships
FOR EACH ROW EXECUTE FUNCTION public.tg_set_updated_at();

--------------------------------------------------------------------------------
-- 4. Trigger validate membership: cross-table role/is_active check.
--    (Codex vòng 2: bỏ phần lifecycle status↔ended_at — CHECK constraint
--    trên bảng đã bao phủ; tránh 2 nguồn logic.)
--
--    Trigger kiểm:
--      - profile.role khớp membership_role.
--      - Nếu tạo/duy trì membership `active`, profile.is_active = TRUE.
--    `SET search_path` cứng, không dynamic SQL, REVOKE PUBLIC.
--------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.tg_class_memberships_validate()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_catalog
AS $$
DECLARE
    v_profile_role   TEXT;
    v_profile_active BOOLEAN;
BEGIN
    SELECT p.role, p.is_active
      INTO v_profile_role, v_profile_active
      FROM public.profiles p
     WHERE p.id = NEW.user_id;

    IF v_profile_role IS NULL THEN
        RAISE EXCEPTION
            'Không tìm thấy profile cho user_id %', NEW.user_id
            USING ERRCODE = 'foreign_key_violation';
    END IF;

    IF v_profile_role <> NEW.membership_role THEN
        RAISE EXCEPTION
            'membership_role (%) phải khớp profile.role (%)',
            NEW.membership_role, v_profile_role
            USING ERRCODE = 'check_violation';
    END IF;

    IF NEW.status = 'active' AND v_profile_active IS DISTINCT FROM TRUE THEN
        RAISE EXCEPTION
            'Không thể tạo hoặc duy trì membership active cho profile bị khoá'
            USING ERRCODE = 'check_violation';
    END IF;

    RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.tg_class_memberships_validate() FROM PUBLIC;

CREATE TRIGGER class_memberships_validate
BEFORE INSERT OR UPDATE ON public.class_memberships
FOR EACH ROW EXECUTE FUNCTION public.tg_class_memberships_validate();

--------------------------------------------------------------------------------
-- 5. Trigger validate `created_by`: dùng chung cho classes + class_memberships.
--    (Codex vòng 2 — mục 3)
--
--    INSERT:
--      - `created_by` profile phải tồn tại.
--      - Profile phải có role='admin'.
--      - Profile phải is_active=TRUE.
--    UPDATE:
--      - Không cho phép thay đổi `created_by` (immutable).
--      - KHÔNG kiểm active của admin cũ (admin cũ có thể đã bị khoá về sau;
--        RPC của admin khác vẫn phải cập nhật được các trường khác).
--
--    SECURITY DEFINER + SET search_path. Không dynamic SQL. REVOKE PUBLIC.
--    Không grant anon/authenticated (chỉ trigger gọi được).
--------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.tg_validate_admin_creator()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_catalog
AS $$
DECLARE
    v_role   TEXT;
    v_active BOOLEAN;
BEGIN
    IF TG_OP = 'UPDATE' THEN
        IF NEW.created_by IS DISTINCT FROM OLD.created_by THEN
            RAISE EXCEPTION
                'created_by là immutable — không được thay đổi sau khi tạo'
                USING ERRCODE = 'check_violation';
        END IF;
        RETURN NEW;
    END IF;

    -- INSERT: profile phải là admin đang active.
    SELECT p.role, p.is_active
      INTO v_role, v_active
      FROM public.profiles p
     WHERE p.id = NEW.created_by;

    IF v_role IS NULL THEN
        RAISE EXCEPTION
            'created_by (%) không trỏ tới profile hợp lệ', NEW.created_by
            USING ERRCODE = 'foreign_key_violation';
    END IF;

    IF v_role <> 'admin' THEN
        RAISE EXCEPTION
            'created_by phải là admin (profile.role = %)', v_role
            USING ERRCODE = 'check_violation';
    END IF;

    IF v_active IS DISTINCT FROM TRUE THEN
        RAISE EXCEPTION
            'created_by phải là admin đang active'
            USING ERRCODE = 'check_violation';
    END IF;

    RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.tg_validate_admin_creator() FROM PUBLIC;

CREATE TRIGGER classes_validate_admin_creator
BEFORE INSERT OR UPDATE ON public.classes
FOR EACH ROW EXECUTE FUNCTION public.tg_validate_admin_creator();

CREATE TRIGGER class_memberships_validate_admin_creator
BEFORE INSERT OR UPDATE ON public.class_memberships
FOR EACH ROW EXECUTE FUNCTION public.tg_validate_admin_creator();

--------------------------------------------------------------------------------
-- 6. Helper SECURITY DEFINER chống recursion RLS
--    is_class_teacher / is_class_student / is_class_member: trả BOOLEAN cho
--    lớp `p_class_id`, dựa trên `auth.uid()` và trạng thái active của cả
--    profile lẫn membership. Function chạy như owner → bypass RLS trên
--    `class_memberships` khi được policy gọi → không recursion.
--
--    Ba function này chỉ trả BOOLEAN, không lộ danh sách hay ID nào.
--------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.is_class_teacher(p_class_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
SECURITY DEFINER
SET search_path = public, pg_catalog
STABLE
AS $$
    SELECT EXISTS (
        SELECT 1
          FROM public.class_memberships m
          JOIN public.profiles p ON p.id = m.user_id
         WHERE m.class_id = p_class_id
           AND m.user_id = auth.uid()
           AND m.membership_role = 'teacher'
           AND m.status = 'active'
           AND p.is_active = TRUE
    );
$$;

REVOKE ALL ON FUNCTION public.is_class_teacher(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_class_teacher(UUID) TO authenticated;

CREATE OR REPLACE FUNCTION public.is_class_student(p_class_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
SECURITY DEFINER
SET search_path = public, pg_catalog
STABLE
AS $$
    SELECT EXISTS (
        SELECT 1
          FROM public.class_memberships m
          JOIN public.profiles p ON p.id = m.user_id
         WHERE m.class_id = p_class_id
           AND m.user_id = auth.uid()
           AND m.membership_role = 'student'
           AND m.status = 'active'
           AND p.is_active = TRUE
    );
$$;

REVOKE ALL ON FUNCTION public.is_class_student(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_class_student(UUID) TO authenticated;

CREATE OR REPLACE FUNCTION public.is_class_member(p_class_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
SECURITY DEFINER
SET search_path = public, pg_catalog
STABLE
AS $$
    SELECT public.is_class_teacher(p_class_id)
        OR public.is_class_student(p_class_id);
$$;

REVOKE ALL ON FUNCTION public.is_class_member(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_class_member(UUID) TO authenticated;

--------------------------------------------------------------------------------
-- 7. Bật + FORCE RLS.
--------------------------------------------------------------------------------
ALTER TABLE public.classes             ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.class_memberships   ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.classes             FORCE ROW LEVEL SECURITY;
ALTER TABLE public.class_memberships   FORCE ROW LEVEL SECURITY;

--------------------------------------------------------------------------------
-- 8. Policy SELECT — dùng helper SECURITY DEFINER để tránh recursion.
--    authenticated KHÔNG có INSERT/UPDATE/DELETE (không cấp policy). Ghi
--    chỉ qua RPC admin (S2B); service role dành cho tác vụ hệ thống được
--    kiểm soát rõ, KHÔNG dùng làm đường ghi thường xuyên của giao diện.
--------------------------------------------------------------------------------

-- classes: admin xem tất cả; teacher/student xem lớp có membership active.
CREATE POLICY classes_select_admin
    ON public.classes
    FOR SELECT TO authenticated
    USING (public.is_current_user_admin());

CREATE POLICY classes_select_teacher
    ON public.classes
    FOR SELECT TO authenticated
    USING (
        public.is_current_user_active()
        AND public.is_class_teacher(id)
    );

CREATE POLICY classes_select_student
    ON public.classes
    FOR SELECT TO authenticated
    USING (
        public.is_current_user_active()
        AND public.is_class_student(id)
    );

-- class_memberships:
--   - Admin xem tất cả.
--   - Student chỉ xem membership của chính mình.
--   - Teacher xem membership của lớp mình phụ trách (kể cả membership của
--     học viên trong lớp đó — phục vụ giảng dạy).
CREATE POLICY memberships_select_admin
    ON public.class_memberships
    FOR SELECT TO authenticated
    USING (public.is_current_user_admin());

CREATE POLICY memberships_select_own
    ON public.class_memberships
    FOR SELECT TO authenticated
    USING (
        user_id = auth.uid()
        AND public.is_current_user_active()
    );

CREATE POLICY memberships_select_teacher_of_class
    ON public.class_memberships
    FOR SELECT TO authenticated
    USING (
        public.is_current_user_active()
        AND public.is_class_teacher(class_id)
    );

--------------------------------------------------------------------------------
-- 9. Thu hồi mọi quyền bảng trực tiếp trên 2 bảng mới.
--    Chỉ SELECT được cấp qua policy khi RLS đánh giá TRUE.
--------------------------------------------------------------------------------
REVOKE ALL ON public.classes             FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.class_memberships   FROM PUBLIC, anon, authenticated;

GRANT SELECT ON public.classes             TO authenticated;
GRANT SELECT ON public.class_memberships   TO authenticated;

--------------------------------------------------------------------------------
-- 10. COMMENT tổng kết phạm vi S2A.
--    S2B (chưa làm): RPC admin `create_class`, `update_class`, `archive_class`,
--    `assign_teacher`, `add_student`, `end_membership` — tất cả sẽ dùng
--    `log_audit()` trong cùng transaction sau khi ghi thành công. Server
--    chỉ gọi RPC bằng session của admin để `auth.uid()` trong audit phản
--    ánh đúng người thực hiện; KHÔNG dùng service_role write trực tiếp
--    làm đường ghi chính của giao diện.
--------------------------------------------------------------------------------
COMMENT ON SCHEMA public IS
    'App function owner default privileges đã khoá (migration 003). '
    'Role hệ thống Supabase như supabase_admin nằm ngoài phạm vi. '
    'Migration 004 thêm classes + class_memberships (Codex S2A vòng 2).';
