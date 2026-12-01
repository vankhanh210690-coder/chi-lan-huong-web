-- Migration S2C3.12 — class_memberships.student_code + add_student RPC v2
-- =============================================================================
-- MỤC TIÊU:
--   Mỗi học viên trong 1 lớp thi (CK1-51) có "mã slot" riêng (A1, A2, B9, …)
--   mà cô Hương dùng để đặt tên URL kết quả (`vstep-ck1-51-task1-result-A1-…`).
--   Day 1 đã lưu student_code trên `lessons` (bên kết quả). Day 2 cần map:
--     "A1 trong lớp CK1-51 là user_id nào?"  → giải bằng cột
--     `class_memberships.student_code` + partial unique (class_id, student_code)
--     khi status='active'.
--
-- PHẠM VI:
--   1. ADD cột `class_memberships.student_code TEXT` nullable.
--   2. CHECK pattern [A-Z][0-9]{1,9} or NULL — khớp lessons.student_code_pattern.
--   3. Partial UNIQUE (class_id, student_code) WHERE active + non-null.
--   4. DROP + CREATE add_student RPC với param p_student_code (default NULL).
--   5. Audit meta mở rộng student_code trong jsonb.
--
-- NGUYÊN TẮC:
--   - Nullable → membership cũ không bị động.
--   - CHECK tương đồng lessons.student_code_pattern → đảm bảo match 2 phía.
--   - RPC vẫn SECURITY DEFINER + _require_admin() + log_audit.
-- =============================================================================

BEGIN;

--------------------------------------------------------------------------------
-- 1. Thêm cột student_code vào class_memberships.
--------------------------------------------------------------------------------
ALTER TABLE public.class_memberships
    ADD COLUMN student_code TEXT;

ALTER TABLE public.class_memberships
    ADD CONSTRAINT class_memberships_student_code_pattern CHECK (
        student_code IS NULL OR student_code ~ '^[A-Z][0-9]{1,9}$'
    );

--------------------------------------------------------------------------------
-- 2. Partial unique: 1 slot/lớp — chỉ ràng buộc khi active + non-null.
--    (Lịch sử membership inactive có thể trùng slot sau khi học viên rời lớp.)
--------------------------------------------------------------------------------
CREATE UNIQUE INDEX class_memberships_class_student_code_active
    ON public.class_memberships (class_id, student_code)
    WHERE status = 'active' AND student_code IS NOT NULL;

--------------------------------------------------------------------------------
-- 3. DROP old add_student signature (2 param).
--------------------------------------------------------------------------------
DROP FUNCTION IF EXISTS public.add_student(UUID, UUID);

--------------------------------------------------------------------------------
-- 4. CREATE new add_student với 3 param (p_student_code DEFAULT NULL).
--------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.add_student(
    p_class_id     UUID,
    p_student_id   UUID,
    p_student_code TEXT DEFAULT NULL
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_catalog
AS $$
DECLARE
    v_class_status   TEXT;
    v_profile_role   TEXT;
    v_profile_active BOOLEAN;
    v_mem_id         UUID;
    v_code           TEXT;
BEGIN
    PERFORM public._require_admin();

    IF p_class_id IS NULL OR p_student_id IS NULL THEN
        RAISE EXCEPTION 'Thiếu class_id hoặc student_id.' USING ERRCODE = 'invalid_parameter_value';
    END IF;

    SELECT status INTO v_class_status FROM public.classes WHERE id = p_class_id;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Không tìm thấy lớp.' USING ERRCODE = 'no_data_found';
    END IF;
    IF v_class_status <> 'active' THEN
        RAISE EXCEPTION 'Lớp không ở trạng thái active.' USING ERRCODE = 'check_violation';
    END IF;

    SELECT role, is_active INTO v_profile_role, v_profile_active
      FROM public.profiles WHERE id = p_student_id;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Không tìm thấy tài khoản đích.' USING ERRCODE = 'no_data_found';
    END IF;
    IF v_profile_role <> 'student' THEN
        RAISE EXCEPTION 'Tài khoản đích không phải học viên.' USING ERRCODE = 'check_violation';
    END IF;
    IF v_profile_active IS DISTINCT FROM TRUE THEN
        RAISE EXCEPTION 'Tài khoản đích đang bị khoá.' USING ERRCODE = 'check_violation';
    END IF;

    IF EXISTS (
        SELECT 1 FROM public.class_memberships
         WHERE class_id = p_class_id AND user_id = p_student_id AND status = 'active'
    ) THEN
        RAISE EXCEPTION 'Đã có membership active cho cặp lớp/người dùng này.'
            USING ERRCODE = 'unique_violation';
    END IF;

    -- Normalize student_code: btrim + uppercase + empty → NULL. CHECK sẽ raise
    -- nếu pattern sai (không duplicate validate ở đây).
    v_code := CASE
        WHEN p_student_code IS NULL THEN NULL
        WHEN char_length(btrim(p_student_code)) = 0 THEN NULL
        ELSE upper(btrim(p_student_code))
    END;

    BEGIN
        INSERT INTO public.class_memberships
            (class_id, user_id, membership_role, created_by, student_code)
        VALUES
            (p_class_id, p_student_id, 'student', auth.uid(), v_code)
        RETURNING id INTO v_mem_id;
    EXCEPTION WHEN unique_violation THEN
        -- Chỉ có thể do student_code trùng slot active trong lớp (partial unique
        -- mới). Ca trùng cặp lớp/user đã chặn bằng EXISTS ở trên.
        RAISE EXCEPTION 'Mã học viên (%) đã được dùng trong lớp này.', v_code
            USING ERRCODE = 'unique_violation';
    END;

    PERFORM public.log_audit(
        'membership.add_student',
        'membership',
        v_mem_id,
        jsonb_build_object(
            'class_id',       p_class_id,
            'user_id',        p_student_id,
            'membership_role', 'student',
            'student_code',   v_code
        )
    );

    RETURN v_mem_id;
END;
$$;

REVOKE ALL ON FUNCTION public.add_student(UUID, UUID, TEXT) FROM PUBLIC, anon, authenticated;
GRANT  EXECUTE ON FUNCTION public.add_student(UUID, UUID, TEXT) TO authenticated;

COMMENT ON FUNCTION public.add_student(UUID, UUID, TEXT) IS
'S2C3.12 — Thêm 1 học viên vào lớp active, optional student_code (slot) [A-Z][0-9]{1,9}.
Trả membership_id. Audit meta: class_id, user_id, role, student_code.';

--------------------------------------------------------------------------------
-- 5. Sanity.
--------------------------------------------------------------------------------
DO $$
BEGIN
    IF NOT has_function_privilege('authenticated', 'public.add_student(UUID, UUID, TEXT)', 'EXECUTE') THEN
        RAISE EXCEPTION 'S2C3.12 sanity fail: authenticated không EXECUTE add_student 3-param';
    END IF;
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
         WHERE conname = 'class_memberships_student_code_pattern'
           AND conrelid = 'public.class_memberships'::regclass
    ) THEN
        RAISE EXCEPTION 'S2C3.12 sanity fail: constraint student_code_pattern chưa attach';
    END IF;
    IF NOT EXISTS (
        SELECT 1 FROM pg_indexes
         WHERE schemaname = 'public'
           AND tablename  = 'class_memberships'
           AND indexname  = 'class_memberships_class_student_code_active'
    ) THEN
        RAISE EXCEPTION 'S2C3.12 sanity fail: partial unique chưa tạo';
    END IF;
    RAISE NOTICE 'S2C3.12 sanity OK: class_memberships.student_code + add_student v2 hiệu lực.';
END
$$;

COMMIT;
