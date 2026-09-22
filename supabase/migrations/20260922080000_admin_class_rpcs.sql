--------------------------------------------------------------------------------
-- Migration 005 — RPC admin cho quản lý lớp + audit (Codex S2B1 vòng 1)
--
-- 6 RPC theo Codex mục IV:
--   1. create_class(code, name, description, start_date, end_date)   → UUID
--   2. update_class(class_id, patch JSONB)                            → void
--   3. archive_class(class_id)                                        → void
--   4. assign_teacher(class_id, teacher_id)                           → UUID
--   5. add_student(class_id, student_id)                              → UUID
--   6. end_membership(membership_id)                                  → UUID
--
-- NGUYÊN TẮC (Codex mục III):
--   - SECURITY DEFINER + SET search_path = public, pg_catalog.
--   - Tự lấy actor từ auth.uid(); từ chối anonymous, non-admin, admin bị khoá.
--   - Không nhận actor_id/created_by/timestamp từ client.
--   - Nghiệp vụ + log_audit() cùng transaction. Lỗi bất kỳ → rollback.
--   - Không hard-delete. Kiểm ROW_COUNT/RETURNING — không audit giả.
--   - REVOKE ALL FROM PUBLIC, anon. GRANT EXECUTE authenticated đúng signature.
--   - `log_audit()` KHÔNG được cấp EXECUTE cho authenticated — SECURITY DEFINER
--     tự có quyền vì chạy như owner postgres.
--   - Không làm yếu migration 002/003 (default privilege của app owner).
--
-- IDEMPOTENCY (Codex mục IV — chọn hành vi nhất quán):
--   - archive_class:  IDEMPOTENT. Đã archived → no-op, không audit.
--   - end_membership: IDEMPOTENT. Đã inactive → no-op, không audit.
--
-- HỢP ĐỒNG update_class (Codex mục IV.2):
--   Dùng JSONB patch để phân biệt "không truyền" vs "clear thành NULL":
--   - Key có trong patch  → ghi đè (kể cả null).
--   - Key không có        → giữ nguyên.
--   - Whitelist keys: name, description, start_date, end_date.
--   - Không chấp nhận: id, code, created_by, created_at, updated_at, status.
--   - name không được null; nếu null hoặc trim rỗng → RAISE.
--
-- KHÔNG SỬA migration 001-004; 4 SHA đã Codex nghiệm thu.
--------------------------------------------------------------------------------

--------------------------------------------------------------------------------
-- Helper nội bộ: kiểm caller là admin đang active. RAISE nếu không.
-- Dùng chung cho cả 6 RPC — giảm nhân bản; SECURITY DEFINER + REVOKE PUBLIC.
--------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public._require_admin()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_catalog
STABLE
AS $$
BEGIN
    IF auth.uid() IS NULL THEN
        RAISE EXCEPTION 'Chưa đăng nhập.'
            USING ERRCODE = 'insufficient_privilege';
    END IF;
    IF NOT public.is_current_user_admin() THEN
        RAISE EXCEPTION 'Chỉ admin đang hoạt động được thực hiện thao tác này.'
            USING ERRCODE = 'insufficient_privilege';
    END IF;
END;
$$;

REVOKE ALL ON FUNCTION public._require_admin() FROM PUBLIC, anon, authenticated;

--------------------------------------------------------------------------------
-- 1. create_class
--   - Tạo lớp mới với created_by = auth.uid().
--   - Chuẩn hoá code/name qua btrim trước khi INSERT — constraint migration
--     004 vẫn enforce; RPC làm sạch input để error message thân thiện hơn.
--   - Trigger tg_validate_admin_creator kiểm role='admin' + active của
--     created_by (chính là auth.uid() vừa qua _require_admin — kiểm dư đảm bảo
--     an toàn nếu chính sách thay đổi sau).
--   - Trả UUID lớp mới. Audit action='class.create', meta chỉ chứa code + name.
--------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.create_class(
    p_code        TEXT,
    p_name        TEXT,
    p_description TEXT DEFAULT NULL,
    p_start_date  DATE DEFAULT NULL,
    p_end_date    DATE DEFAULT NULL
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_catalog
AS $$
DECLARE
    v_code        TEXT := btrim(coalesce(p_code, ''));
    v_name        TEXT := btrim(coalesce(p_name, ''));
    v_description TEXT := p_description;
    v_class_id    UUID;
BEGIN
    PERFORM public._require_admin();

    IF char_length(v_code) = 0 OR char_length(v_code) > 32 THEN
        RAISE EXCEPTION 'Mã lớp phải có 1-32 ký tự sau khi bỏ khoảng trắng đầu cuối.'
            USING ERRCODE = 'check_violation';
    END IF;
    IF char_length(v_name) = 0 OR char_length(v_name) > 150 THEN
        RAISE EXCEPTION 'Tên lớp phải có 1-150 ký tự sau khi bỏ khoảng trắng đầu cuối.'
            USING ERRCODE = 'check_violation';
    END IF;
    IF v_description IS NOT NULL AND char_length(v_description) > 2000 THEN
        RAISE EXCEPTION 'Mô tả tối đa 2000 ký tự.'
            USING ERRCODE = 'check_violation';
    END IF;
    IF p_start_date IS NOT NULL AND p_end_date IS NOT NULL AND p_end_date < p_start_date THEN
        RAISE EXCEPTION 'Ngày kết thúc phải sau hoặc bằng ngày bắt đầu.'
            USING ERRCODE = 'check_violation';
    END IF;

    BEGIN
        INSERT INTO public.classes (code, name, description, start_date, end_date, created_by)
        VALUES (v_code, v_name, v_description, p_start_date, p_end_date, auth.uid())
        RETURNING id INTO v_class_id;
    EXCEPTION WHEN unique_violation THEN
        RAISE EXCEPTION 'Mã lớp đã tồn tại (không phân biệt hoa/thường).'
            USING ERRCODE = 'unique_violation';
    END;

    PERFORM public.log_audit(
        'class.create',
        'class',
        v_class_id,
        jsonb_build_object('code', v_code, 'name', v_name)
    );

    RETURN v_class_id;
END;
$$;

REVOKE ALL ON FUNCTION public.create_class(TEXT, TEXT, TEXT, DATE, DATE) FROM PUBLIC, anon, authenticated;
GRANT  EXECUTE ON FUNCTION public.create_class(TEXT, TEXT, TEXT, DATE, DATE) TO authenticated;

--------------------------------------------------------------------------------
-- 2. update_class(p_class_id, p_patch JSONB)
--   - Cập nhật name / description / start_date / end_date theo patch JSONB.
--   - Key trong patch: ghi đè (kể cả null cho description/start_date/end_date).
--   - Key không có: giữ nguyên. Cấm key id/code/created_by/status/timestamp.
--   - name không được null hoặc rỗng.
--   - Target không tồn tại → RAISE, KHÔNG audit.
--   - Audit meta liệt kê keys đã update (không giá trị PII).
--------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.update_class(
    p_class_id UUID,
    p_patch    JSONB
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_catalog
AS $$
DECLARE
    v_allowed_keys TEXT[] := ARRAY['name', 'description', 'start_date', 'end_date'];
    v_key          TEXT;
    v_keys_used    TEXT[] := ARRAY[]::TEXT[];
    v_new_name     TEXT;
    v_new_desc     TEXT;
    v_new_start    DATE;
    v_new_end      DATE;
    v_has_name     BOOLEAN;
    v_has_desc     BOOLEAN;
    v_has_start    BOOLEAN;
    v_has_end      BOOLEAN;
    v_class        public.classes%ROWTYPE;
    v_rowcount     INT;
BEGIN
    PERFORM public._require_admin();

    IF p_class_id IS NULL THEN
        RAISE EXCEPTION 'Thiếu class_id.' USING ERRCODE = 'invalid_parameter_value';
    END IF;
    IF p_patch IS NULL OR jsonb_typeof(p_patch) <> 'object' THEN
        RAISE EXCEPTION 'Patch phải là JSON object.' USING ERRCODE = 'invalid_parameter_value';
    END IF;

    -- Kiểm không có key ngoài whitelist.
    FOR v_key IN SELECT jsonb_object_keys(p_patch) LOOP
        IF NOT (v_key = ANY(v_allowed_keys)) THEN
            RAISE EXCEPTION 'Không được cập nhật trường: %', v_key
                USING ERRCODE = 'check_violation';
        END IF;
    END LOOP;

    -- Kiểm target tồn tại. KHÔNG audit nếu không tồn tại.
    SELECT * INTO v_class FROM public.classes WHERE id = p_class_id;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Không tìm thấy lớp.' USING ERRCODE = 'no_data_found';
    END IF;

    v_has_name  := p_patch ? 'name';
    v_has_desc  := p_patch ? 'description';
    v_has_start := p_patch ? 'start_date';
    v_has_end   := p_patch ? 'end_date';

    v_new_name  := v_class.name;
    v_new_desc  := v_class.description;
    v_new_start := v_class.start_date;
    v_new_end   := v_class.end_date;

    IF v_has_name THEN
        IF jsonb_typeof(p_patch->'name') = 'null' THEN
            RAISE EXCEPTION 'Tên lớp không được để trống.' USING ERRCODE = 'check_violation';
        END IF;
        v_new_name := btrim(p_patch->>'name');
        IF char_length(v_new_name) = 0 OR char_length(v_new_name) > 150 THEN
            RAISE EXCEPTION 'Tên lớp phải có 1-150 ký tự sau trim.' USING ERRCODE = 'check_violation';
        END IF;
        v_keys_used := array_append(v_keys_used, 'name');
    END IF;

    IF v_has_desc THEN
        IF jsonb_typeof(p_patch->'description') = 'null' THEN
            v_new_desc := NULL;
        ELSE
            v_new_desc := p_patch->>'description';
            IF v_new_desc IS NOT NULL AND char_length(v_new_desc) > 2000 THEN
                RAISE EXCEPTION 'Mô tả tối đa 2000 ký tự.' USING ERRCODE = 'check_violation';
            END IF;
        END IF;
        v_keys_used := array_append(v_keys_used, 'description');
    END IF;

    IF v_has_start THEN
        IF jsonb_typeof(p_patch->'start_date') = 'null' THEN
            v_new_start := NULL;
        ELSE
            v_new_start := (p_patch->>'start_date')::DATE;
        END IF;
        v_keys_used := array_append(v_keys_used, 'start_date');
    END IF;

    IF v_has_end THEN
        IF jsonb_typeof(p_patch->'end_date') = 'null' THEN
            v_new_end := NULL;
        ELSE
            v_new_end := (p_patch->>'end_date')::DATE;
        END IF;
        v_keys_used := array_append(v_keys_used, 'end_date');
    END IF;

    IF v_new_start IS NOT NULL AND v_new_end IS NOT NULL AND v_new_end < v_new_start THEN
        RAISE EXCEPTION 'Ngày kết thúc phải sau hoặc bằng ngày bắt đầu.'
            USING ERRCODE = 'check_violation';
    END IF;

    IF array_length(v_keys_used, 1) IS NULL THEN
        -- Patch rỗng → không làm gì, không audit.
        RETURN;
    END IF;

    UPDATE public.classes
       SET name        = v_new_name,
           description = v_new_desc,
           start_date  = v_new_start,
           end_date    = v_new_end
     WHERE id = p_class_id;
    GET DIAGNOSTICS v_rowcount = ROW_COUNT;
    IF v_rowcount <> 1 THEN
        RAISE EXCEPTION 'Không cập nhật được lớp.' USING ERRCODE = 'no_data_found';
    END IF;

    PERFORM public.log_audit(
        'class.update',
        'class',
        p_class_id,
        jsonb_build_object('keys_updated', to_jsonb(v_keys_used))
    );
END;
$$;

REVOKE ALL ON FUNCTION public.update_class(UUID, JSONB) FROM PUBLIC, anon, authenticated;
GRANT  EXECUTE ON FUNCTION public.update_class(UUID, JSONB) TO authenticated;

--------------------------------------------------------------------------------
-- 3. archive_class(p_class_id)
--   - IDEMPOTENT. Đã archived → no-op, không audit.
--   - Không tự kết thúc membership.
--   - Target không tồn tại → RAISE, KHÔNG audit.
--------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.archive_class(p_class_id UUID)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_catalog
AS $$
DECLARE
    v_status   TEXT;
    v_rowcount INT;
BEGIN
    PERFORM public._require_admin();

    IF p_class_id IS NULL THEN
        RAISE EXCEPTION 'Thiếu class_id.' USING ERRCODE = 'invalid_parameter_value';
    END IF;

    SELECT status INTO v_status FROM public.classes WHERE id = p_class_id;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Không tìm thấy lớp.' USING ERRCODE = 'no_data_found';
    END IF;

    IF v_status = 'archived' THEN
        -- Idempotent no-op.
        RETURN;
    END IF;

    UPDATE public.classes SET status = 'archived' WHERE id = p_class_id AND status = 'active';
    GET DIAGNOSTICS v_rowcount = ROW_COUNT;
    IF v_rowcount <> 1 THEN
        RAISE EXCEPTION 'Không archive được lớp.' USING ERRCODE = 'no_data_found';
    END IF;

    PERFORM public.log_audit('class.archive', 'class', p_class_id, '{}'::jsonb);
END;
$$;

REVOKE ALL ON FUNCTION public.archive_class(UUID) FROM PUBLIC, anon, authenticated;
GRANT  EXECUTE ON FUNCTION public.archive_class(UUID) TO authenticated;

--------------------------------------------------------------------------------
-- 4. assign_teacher(p_class_id, p_teacher_id) → membership_id
--   - Lớp active. Teacher role='teacher' + is_active. Không trùng active.
--   - membership_role cố định 'teacher'. created_by = auth.uid().
--------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.assign_teacher(
    p_class_id   UUID,
    p_teacher_id UUID
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_catalog
AS $$
DECLARE
    v_class_status  TEXT;
    v_profile_role  TEXT;
    v_profile_active BOOLEAN;
    v_mem_id        UUID;
BEGIN
    PERFORM public._require_admin();

    IF p_class_id IS NULL OR p_teacher_id IS NULL THEN
        RAISE EXCEPTION 'Thiếu class_id hoặc teacher_id.' USING ERRCODE = 'invalid_parameter_value';
    END IF;

    SELECT status INTO v_class_status FROM public.classes WHERE id = p_class_id;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Không tìm thấy lớp.' USING ERRCODE = 'no_data_found';
    END IF;
    IF v_class_status <> 'active' THEN
        RAISE EXCEPTION 'Lớp không ở trạng thái active.' USING ERRCODE = 'check_violation';
    END IF;

    SELECT role, is_active INTO v_profile_role, v_profile_active
      FROM public.profiles WHERE id = p_teacher_id;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Không tìm thấy tài khoản đích.' USING ERRCODE = 'no_data_found';
    END IF;
    IF v_profile_role <> 'teacher' THEN
        RAISE EXCEPTION 'Tài khoản đích không phải giáo viên.' USING ERRCODE = 'check_violation';
    END IF;
    IF v_profile_active IS DISTINCT FROM TRUE THEN
        RAISE EXCEPTION 'Tài khoản đích đang bị khoá.' USING ERRCODE = 'check_violation';
    END IF;

    IF EXISTS (
        SELECT 1 FROM public.class_memberships
         WHERE class_id = p_class_id AND user_id = p_teacher_id AND status = 'active'
    ) THEN
        RAISE EXCEPTION 'Đã có membership active cho cặp lớp/người dùng này.'
            USING ERRCODE = 'unique_violation';
    END IF;

    INSERT INTO public.class_memberships (class_id, user_id, membership_role, created_by)
    VALUES (p_class_id, p_teacher_id, 'teacher', auth.uid())
    RETURNING id INTO v_mem_id;

    PERFORM public.log_audit(
        'membership.assign_teacher',
        'membership',
        v_mem_id,
        jsonb_build_object(
            'class_id', p_class_id,
            'user_id', p_teacher_id,
            'membership_role', 'teacher'
        )
    );

    RETURN v_mem_id;
END;
$$;

REVOKE ALL ON FUNCTION public.assign_teacher(UUID, UUID) FROM PUBLIC, anon, authenticated;
GRANT  EXECUTE ON FUNCTION public.assign_teacher(UUID, UUID) TO authenticated;

--------------------------------------------------------------------------------
-- 5. add_student(p_class_id, p_student_id) → membership_id
--------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.add_student(
    p_class_id   UUID,
    p_student_id UUID
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_catalog
AS $$
DECLARE
    v_class_status  TEXT;
    v_profile_role  TEXT;
    v_profile_active BOOLEAN;
    v_mem_id        UUID;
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

    INSERT INTO public.class_memberships (class_id, user_id, membership_role, created_by)
    VALUES (p_class_id, p_student_id, 'student', auth.uid())
    RETURNING id INTO v_mem_id;

    PERFORM public.log_audit(
        'membership.add_student',
        'membership',
        v_mem_id,
        jsonb_build_object(
            'class_id', p_class_id,
            'user_id', p_student_id,
            'membership_role', 'student'
        )
    );

    RETURN v_mem_id;
END;
$$;

REVOKE ALL ON FUNCTION public.add_student(UUID, UUID) FROM PUBLIC, anon, authenticated;
GRANT  EXECUTE ON FUNCTION public.add_student(UUID, UUID) TO authenticated;

--------------------------------------------------------------------------------
-- 6. end_membership(p_membership_id) → membership_id
--   - IDEMPOTENT. Đã inactive → no-op, không audit.
--   - `ended_at = now()`. Không nhận thời điểm từ client.
--------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.end_membership(p_membership_id UUID)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_catalog
AS $$
DECLARE
    v_class_id   UUID;
    v_user_id    UUID;
    v_role       TEXT;
    v_status     TEXT;
    v_rowcount   INT;
BEGIN
    PERFORM public._require_admin();

    IF p_membership_id IS NULL THEN
        RAISE EXCEPTION 'Thiếu membership_id.' USING ERRCODE = 'invalid_parameter_value';
    END IF;

    SELECT class_id, user_id, membership_role, status
      INTO v_class_id, v_user_id, v_role, v_status
      FROM public.class_memberships WHERE id = p_membership_id;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Không tìm thấy membership.' USING ERRCODE = 'no_data_found';
    END IF;

    IF v_status = 'inactive' THEN
        -- Idempotent no-op.
        RETURN p_membership_id;
    END IF;

    UPDATE public.class_memberships
       SET status = 'inactive', ended_at = now()
     WHERE id = p_membership_id AND status = 'active';
    GET DIAGNOSTICS v_rowcount = ROW_COUNT;
    IF v_rowcount <> 1 THEN
        RAISE EXCEPTION 'Không kết thúc được membership.' USING ERRCODE = 'no_data_found';
    END IF;

    PERFORM public.log_audit(
        'membership.end',
        'membership',
        p_membership_id,
        jsonb_build_object(
            'class_id', v_class_id,
            'user_id',  v_user_id,
            'membership_role', v_role
        )
    );

    RETURN p_membership_id;
END;
$$;

REVOKE ALL ON FUNCTION public.end_membership(UUID) FROM PUBLIC, anon, authenticated;
GRANT  EXECUTE ON FUNCTION public.end_membership(UUID) TO authenticated;

--------------------------------------------------------------------------------
-- COMMENT tổng kết
--------------------------------------------------------------------------------
COMMENT ON FUNCTION public.create_class(TEXT, TEXT, TEXT, DATE, DATE)
    IS 'RPC admin tạo lớp mới. SECURITY DEFINER. actor=auth.uid(). Audit class.create.';
COMMENT ON FUNCTION public.update_class(UUID, JSONB)
    IS 'RPC admin cập nhật lớp qua JSONB patch (whitelist: name/description/start_date/end_date). Audit class.update.';
COMMENT ON FUNCTION public.archive_class(UUID)
    IS 'RPC admin chuyển lớp sang archived. Idempotent. Audit class.archive.';
COMMENT ON FUNCTION public.assign_teacher(UUID, UUID)
    IS 'RPC admin gán giáo viên vào lớp. Audit membership.assign_teacher.';
COMMENT ON FUNCTION public.add_student(UUID, UUID)
    IS 'RPC admin thêm học viên vào lớp. Audit membership.add_student.';
COMMENT ON FUNCTION public.end_membership(UUID)
    IS 'RPC admin kết thúc membership (soft). Idempotent. Audit membership.end.';
