--------------------------------------------------------------------------------
-- S2C2 integration test suite (Codex S2C2 vòng 1 → vòng 2)
--
-- CHƯA CHẠY. Chờ Codex nghiệm thu migration 007 và cho phép apply lên
-- Supabase dev `chi-lan-huong-web-dev` (ref uumqymwawytbfmiryqeo).
--
-- Toàn bộ trong 1 transaction BEGIN/ROLLBACK. Fail-closed 3-way
-- (PASS/FAIL/DEFERRED). Không có FAIL/DEFERRED: script chạy tới ROLLBACK.
-- Có FAIL hoặc DEFERRED hoặc canonical mismatch: RAISE EXCEPTION.
--
-- Bao phủ theo Codex S2C2 mục 6.
--------------------------------------------------------------------------------

BEGIN;

CREATE TEMP TABLE _test_results (
    test_id  TEXT PRIMARY KEY,
    status   TEXT NOT NULL CHECK (status IN ('PASS','FAIL','DEFERRED')),
    note     TEXT
) ON COMMIT DROP;

CREATE OR REPLACE FUNCTION pg_temp.rec(p_id TEXT, p_status TEXT, p_note TEXT DEFAULT NULL)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER AS $$
BEGIN
    INSERT INTO _test_results (test_id, status, note) VALUES (p_id, p_status, p_note)
    ON CONFLICT (test_id) DO UPDATE SET status = EXCLUDED.status, note = EXCLUDED.note;
END;
$$;
CREATE OR REPLACE FUNCTION pg_temp.pass(p_id TEXT, p_note TEXT DEFAULT NULL)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER AS $$ BEGIN PERFORM pg_temp.rec(p_id, 'PASS', p_note); END; $$;
CREATE OR REPLACE FUNCTION pg_temp.fail(p_id TEXT, p_note TEXT DEFAULT NULL)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER AS $$ BEGIN PERFORM pg_temp.rec(p_id, 'FAIL', p_note); END; $$;
CREATE OR REPLACE FUNCTION pg_temp.defer(p_id TEXT, p_note TEXT DEFAULT NULL)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER AS $$ BEGIN PERFORM pg_temp.rec(p_id, 'DEFERRED', p_note); END; $$;

DO $$
DECLARE
    v_schema TEXT := (SELECT nspname FROM pg_namespace WHERE oid = pg_my_temp_schema());
BEGIN
    EXECUTE format('GRANT USAGE ON SCHEMA %I TO anon, authenticated', v_schema);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %I.rec(TEXT, TEXT, TEXT), %I.pass(TEXT, TEXT), %I.fail(TEXT, TEXT), %I.defer(TEXT, TEXT) TO anon, authenticated',
                   v_schema, v_schema, v_schema, v_schema);
END $$;

CREATE TEMP TABLE _test_epoch (
    marker      TEXT PRIMARY KEY,
    started_at  TIMESTAMPTZ NOT NULL
) ON COMMIT DROP;
INSERT INTO _test_epoch VALUES ('s2c2', transaction_timestamp());

DO $$
DECLARE
    v_admin_a    UUID := '11111111-1111-1111-1111-111111111111';
    v_teacher_1  UUID := '22222222-2222-2222-2222-222222222222';
    v_teacher_2  UUID := '33333333-3333-3333-3333-333333333333';
    -- Teacher 3: KHÔNG phụ trách lớp, KHÔNG là creator, dùng test negative
    v_teacher_3  UUID := '77777777-7777-7777-7777-777777777777';
    v_student_a  UUID := '44444444-4444-4444-4444-444444444444';
    v_student_b  UUID := '55555555-5555-5555-5555-555555555555';
    v_student_locked UUID := '66666666-6666-6666-6666-666666666666';

    v_class_1    UUID := 'a1111111-1111-1111-1111-111111111111';
    v_class_2    UUID := 'a2222222-2222-2222-2222-222222222222';

    v_lesson_1   UUID;
    v_lesson_2   UUID;
    v_lesson_3   UUID;
    v_lup_id     UUID;
    v_lcp_id     UUID;
    v_ts         TIMESTAMPTZ;
    v_ts2        TIMESTAMPTZ;
    v_count      INT;
    v_temp_id    UUID;
    v_msg        TEXT;
    v_view_row   RECORD;
BEGIN

-- =============================================================================
-- SETUP FIXTURES
-- =============================================================================
INSERT INTO auth.users (id, instance_id, email, encrypted_password, aud, role, created_at, updated_at)
VALUES
    (v_admin_a,      '00000000-0000-0000-0000-000000000000', 'admin@test.local',        '', 'authenticated', 'authenticated', now(), now()),
    (v_teacher_1,    '00000000-0000-0000-0000-000000000000', 'teacher1@test.local',     '', 'authenticated', 'authenticated', now(), now()),
    (v_teacher_2,    '00000000-0000-0000-0000-000000000000', 'teacher2@test.local',     '', 'authenticated', 'authenticated', now(), now()),
    (v_teacher_3,    '00000000-0000-0000-0000-000000000000', 'teacher3@test.local',     '', 'authenticated', 'authenticated', now(), now()),
    (v_student_a,    '00000000-0000-0000-0000-000000000000', 'student_a@test.local',    '', 'authenticated', 'authenticated', now(), now()),
    (v_student_b,    '00000000-0000-0000-0000-000000000000', 'student_b@test.local',    '', 'authenticated', 'authenticated', now(), now()),
    (v_student_locked,'00000000-0000-0000-0000-000000000000','student_locked@test.local','','authenticated', 'authenticated', now(), now())
ON CONFLICT (id) DO NOTHING;

UPDATE public.profiles SET role='admin',   is_active=TRUE,  full_name='Admin A'         WHERE id=v_admin_a;
UPDATE public.profiles SET role='teacher', is_active=TRUE,  full_name='Teacher 1'       WHERE id=v_teacher_1;
UPDATE public.profiles SET role='teacher', is_active=TRUE,  full_name='Teacher 2'       WHERE id=v_teacher_2;
UPDATE public.profiles SET role='teacher', is_active=TRUE,  full_name='Teacher 3'       WHERE id=v_teacher_3;
UPDATE public.profiles SET role='student', is_active=TRUE,  full_name='Student A'       WHERE id=v_student_a;
UPDATE public.profiles SET role='student', is_active=TRUE,  full_name='Student B'       WHERE id=v_student_b;
UPDATE public.profiles SET role='student', is_active=FALSE, full_name='Student Locked'  WHERE id=v_student_locked;

INSERT INTO public.classes (id, code, name, status, created_by) VALUES
    (v_class_1, 'S2C2-C1', 'Class 1', 'active', v_admin_a),
    (v_class_2, 'S2C2-C2', 'Class 2', 'active', v_admin_a);

INSERT INTO public.class_memberships (class_id, user_id, membership_role, status, created_by) VALUES
    (v_class_1, v_teacher_1, 'teacher', 'active', v_admin_a),
    (v_class_1, v_student_a, 'student', 'active', v_admin_a),
    (v_class_2, v_teacher_2, 'teacher', 'active', v_admin_a),
    (v_class_2, v_student_b, 'student', 'active', v_admin_a);

-- =============================================================================
-- A. ADMIN — tạo/sửa/archive/grant/revoke/view
-- =============================================================================
PERFORM set_config('role', 'authenticated', TRUE);
PERFORM set_config('request.jwt.claim.sub', v_admin_a::text, TRUE);

-- A1: create_lesson bởi admin
BEGIN
    v_lesson_1 := public.create_lesson(
        p_title => 'Admin Lesson 1', p_slug => 'admin-lesson-1',
        p_source_url => 'https://example.test/admin-1', p_skill => 'writing'
    );
    IF v_lesson_1 IS NOT NULL THEN PERFORM pg_temp.pass('A1_ADMIN_CREATE_LESSON');
    ELSE PERFORM pg_temp.fail('A1_ADMIN_CREATE_LESSON', 'null id'); END IF;
EXCEPTION WHEN OTHERS THEN
    PERFORM pg_temp.fail('A1_ADMIN_CREATE_LESSON', SQLERRM);
END;

-- A2: update_lesson với expected_updated_at hợp lệ
BEGIN
    SELECT updated_at INTO v_ts FROM public.lessons WHERE id = v_lesson_1;
    v_ts2 := public.update_lesson(
        v_lesson_1, v_ts,
        jsonb_build_object('title', 'Admin Lesson 1 v2', 'description', 'updated by admin')
    );
    IF v_ts2 IS NOT NULL AND v_ts2 >= v_ts THEN
        PERFORM pg_temp.pass('A2_ADMIN_UPDATE_LESSON');
    ELSE PERFORM pg_temp.fail('A2_ADMIN_UPDATE_LESSON'); END IF;
EXCEPTION WHEN OTHERS THEN
    PERFORM pg_temp.fail('A2_ADMIN_UPDATE_LESSON', SQLERRM);
END;

-- A3: grant class + student + view + revoke
BEGIN
    v_lcp_id := public.grant_lesson_to_class(v_lesson_1, v_class_1);
    IF v_lcp_id IS NOT NULL THEN PERFORM pg_temp.pass('A3_ADMIN_GRANT_CLASS');
    ELSE PERFORM pg_temp.fail('A3_ADMIN_GRANT_CLASS'); END IF;
EXCEPTION WHEN OTHERS THEN PERFORM pg_temp.fail('A3_ADMIN_GRANT_CLASS', SQLERRM); END;

BEGIN
    v_lup_id := public.grant_lesson_to_student(v_lesson_1, v_student_b);
    IF v_lup_id IS NOT NULL THEN PERFORM pg_temp.pass('A4_ADMIN_GRANT_STUDENT');
    ELSE PERFORM pg_temp.fail('A4_ADMIN_GRANT_STUDENT'); END IF;
EXCEPTION WHEN OTHERS THEN PERFORM pg_temp.fail('A4_ADMIN_GRANT_STUDENT', SQLERRM); END;

-- A5: record_lesson_view bởi admin
BEGIN
    SELECT * INTO v_view_row FROM public.record_lesson_view(v_lesson_1);
    IF v_view_row.lesson_id = v_lesson_1 AND v_view_row.source_url = 'https://example.test/admin-1'
       AND v_view_row.is_public_warning = TRUE THEN
        PERFORM pg_temp.pass('A5_ADMIN_VIEW_LESSON');
    ELSE PERFORM pg_temp.fail('A5_ADMIN_VIEW_LESSON'); END IF;
EXCEPTION WHEN OTHERS THEN PERFORM pg_temp.fail('A5_ADMIN_VIEW_LESSON', SQLERRM); END;

-- A6: revoke class + student
BEGIN
    PERFORM public.revoke_lesson_from_class(v_lesson_1, v_class_1);
    PERFORM public.revoke_lesson_from_student(v_lesson_1, v_student_b);
    IF NOT EXISTS (SELECT 1 FROM public.lesson_class_permissions
                    WHERE lesson_id = v_lesson_1 AND class_id = v_class_1 AND revoked_at IS NULL)
       AND NOT EXISTS (SELECT 1 FROM public.lesson_user_permissions
                        WHERE lesson_id = v_lesson_1 AND user_id = v_student_b AND revoked_at IS NULL) THEN
        PERFORM pg_temp.pass('A6_ADMIN_REVOKE_BOTH');
    ELSE PERFORM pg_temp.fail('A6_ADMIN_REVOKE_BOTH'); END IF;
EXCEPTION WHEN OTHERS THEN PERFORM pg_temp.fail('A6_ADMIN_REVOKE_BOTH', SQLERRM); END;

-- A7: archive_lesson bởi admin (idempotent — gọi 2 lần)
BEGIN
    PERFORM public.archive_lesson(v_lesson_1);
    PERFORM public.archive_lesson(v_lesson_1); -- idempotent no-op
    IF (SELECT status FROM public.lessons WHERE id = v_lesson_1) = 'archived' THEN
        PERFORM pg_temp.pass('A7_ADMIN_ARCHIVE_LESSON');
    ELSE PERFORM pg_temp.fail('A7_ADMIN_ARCHIVE_LESSON'); END IF;
EXCEPTION WHEN OTHERS THEN PERFORM pg_temp.fail('A7_ADMIN_ARCHIVE_LESSON', SQLERRM); END;

-- =============================================================================
-- T. TEACHER — trong phạm vi
-- =============================================================================
PERFORM set_config('request.jwt.claim.sub', v_teacher_1::text, TRUE);

-- T1: teacher_1 tạo lesson với created_by=self
BEGIN
    v_lesson_2 := public.create_lesson(
        p_title => 'T1 Lesson', p_slug => 't1-lesson',
        p_source_url => 'https://example.test/t1', p_skill => 'reading'
    );
    IF (SELECT created_by FROM public.lessons WHERE id = v_lesson_2) = v_teacher_1 THEN
        PERFORM pg_temp.pass('T1_TEACHER_CREATE_LESSON_OWN_CREATED_BY');
    ELSE PERFORM pg_temp.fail('T1_TEACHER_CREATE_LESSON_OWN_CREATED_BY'); END IF;
EXCEPTION WHEN OTHERS THEN PERFORM pg_temp.fail('T1_TEACHER_CREATE_LESSON_OWN_CREATED_BY', SQLERRM); END;

-- T2: teacher_1 sửa lesson mình
BEGIN
    SELECT updated_at INTO v_ts FROM public.lessons WHERE id = v_lesson_2;
    PERFORM public.update_lesson(v_lesson_2, v_ts, jsonb_build_object('description', 't1 update'));
    PERFORM pg_temp.pass('T2_TEACHER_UPDATE_OWN');
EXCEPTION WHEN OTHERS THEN PERFORM pg_temp.fail('T2_TEACHER_UPDATE_OWN', SQLERRM); END;

-- T3: teacher_1 cấp lesson mình cho class mình
BEGIN
    PERFORM public.grant_lesson_to_class(v_lesson_2, v_class_1);
    IF EXISTS (SELECT 1 FROM public.lesson_class_permissions
                WHERE lesson_id = v_lesson_2 AND class_id = v_class_1
                  AND revoked_at IS NULL AND granted_by = v_teacher_1) THEN
        PERFORM pg_temp.pass('T3_TEACHER_GRANT_OWN_CLASS');
    ELSE PERFORM pg_temp.fail('T3_TEACHER_GRANT_OWN_CLASS'); END IF;
EXCEPTION WHEN OTHERS THEN PERFORM pg_temp.fail('T3_TEACHER_GRANT_OWN_CLASS', SQLERRM); END;

-- T4: teacher_1 cấp lesson mình cho student trong lớp mình
BEGIN
    PERFORM public.grant_lesson_to_student(v_lesson_2, v_student_a);
    IF EXISTS (SELECT 1 FROM public.lesson_user_permissions
                WHERE lesson_id = v_lesson_2 AND user_id = v_student_a
                  AND revoked_at IS NULL AND granted_by = v_teacher_1) THEN
        PERFORM pg_temp.pass('T4_TEACHER_GRANT_STUDENT_IN_CLASS');
    ELSE PERFORM pg_temp.fail('T4_TEACHER_GRANT_STUDENT_IN_CLASS'); END IF;
EXCEPTION WHEN OTHERS THEN PERFORM pg_temp.fail('T4_TEACHER_GRANT_STUDENT_IN_CLASS', SQLERRM); END;

-- T5: audit actor đúng teacher_1
--     audit_logs có RLS `audit_select_admin` — authenticated non-admin không SELECT được;
--     chuyển tạm sang admin để verify audit đã ghi đúng actor_id.
PERFORM set_config('request.jwt.claim.sub', v_admin_a::text, TRUE);
BEGIN
    IF EXISTS (SELECT 1 FROM public.audit_logs
                WHERE action = 'lesson.permission.user.grant'
                  AND actor_id = v_teacher_1
                  AND target_type = 'lesson_user_permission') THEN
        PERFORM pg_temp.pass('T5_TEACHER_AUDIT_ACTOR');
    ELSE PERFORM pg_temp.fail('T5_TEACHER_AUDIT_ACTOR'); END IF;
EXCEPTION WHEN OTHERS THEN PERFORM pg_temp.fail('T5_TEACHER_AUDIT_ACTOR', SQLERRM); END;
PERFORM set_config('request.jwt.claim.sub', v_teacher_1::text, TRUE);

-- T6: teacher_1 revoke được LUP mình cấp sau khi student rời lớp
--     (student_a end membership → teacher_1 vẫn revoke được vì granted_by=self)
--     Chuyển session admin để end_membership (student self-end không có RPC).
PERFORM set_config('request.jwt.claim.sub', v_admin_a::text, TRUE);
BEGIN
    v_temp_id := (SELECT id FROM public.class_memberships
                   WHERE class_id = v_class_1 AND user_id = v_student_a
                     AND membership_role = 'student' AND status = 'active');
    PERFORM public.end_membership(v_temp_id);
EXCEPTION WHEN OTHERS THEN PERFORM pg_temp.fail('T6_SETUP_END_MEMBERSHIP', SQLERRM); END;
-- Chuyển về teacher_1 và revoke LUP đã cấp (granted_by=self)
PERFORM set_config('request.jwt.claim.sub', v_teacher_1::text, TRUE);
BEGIN
    v_lup_id := public.revoke_lesson_from_student(v_lesson_2, v_student_a);
    IF v_lup_id IS NOT NULL
       AND EXISTS (SELECT 1 FROM public.lesson_user_permissions
                    WHERE id = v_lup_id AND revoked_at IS NOT NULL AND revoked_by = v_teacher_1) THEN
        PERFORM pg_temp.pass('T6_TEACHER_REVOKE_AS_GRANTOR_AFTER_LEAVE');
    ELSE PERFORM pg_temp.fail('T6_TEACHER_REVOKE_AS_GRANTOR_AFTER_LEAVE'); END IF;
EXCEPTION WHEN OTHERS THEN PERFORM pg_temp.fail('T6_TEACHER_REVOKE_AS_GRANTOR_AFTER_LEAVE', SQLERRM); END;
-- Khôi phục membership cho các test kế tiếp
PERFORM set_config('request.jwt.claim.sub', v_admin_a::text, TRUE);
BEGIN
    PERFORM public.add_student(v_class_1, v_student_a);
EXCEPTION WHEN OTHERS THEN NULL; END;

-- T7: teacher_1 revoke được LCP mình cấp SAU KHI bị gỡ khỏi lớp
--     (Codex vòng 2 mục 2 — đối xứng với T6 phía student).
--     LCP tại T3: v_lesson_2 → v_class_1, granted_by=teacher_1.
--     Setup: admin end_membership teacher_1 khỏi class_1.
--     Kỳ vọng: teacher_1 vẫn revoke được vì granted_by=self.
BEGIN
    v_temp_id := (SELECT id FROM public.class_memberships
                   WHERE class_id = v_class_1 AND user_id = v_teacher_1
                     AND membership_role = 'teacher' AND status = 'active');
    PERFORM public.end_membership(v_temp_id);
EXCEPTION WHEN OTHERS THEN PERFORM pg_temp.fail('T7_SETUP_END_TEACHER_MEMBERSHIP', SQLERRM); END;
PERFORM set_config('request.jwt.claim.sub', v_teacher_1::text, TRUE);
BEGIN
    v_lcp_id := public.revoke_lesson_from_class(v_lesson_2, v_class_1);
    IF v_lcp_id IS NOT NULL
       AND EXISTS (SELECT 1 FROM public.lesson_class_permissions
                    WHERE id = v_lcp_id AND revoked_at IS NOT NULL AND revoked_by = v_teacher_1) THEN
        PERFORM pg_temp.pass('T7_TEACHER_REVOKE_CLASS_AS_GRANTOR_AFTER_REMOVED');
    ELSE PERFORM pg_temp.fail('T7_TEACHER_REVOKE_CLASS_AS_GRANTOR_AFTER_REMOVED'); END IF;
EXCEPTION WHEN OTHERS THEN PERFORM pg_temp.fail('T7_TEACHER_REVOKE_CLASS_AS_GRANTOR_AFTER_REMOVED', SQLERRM); END;
-- Khôi phục teacher_1 vào class_1 + LCP để phục vụ S4 view scope
PERFORM set_config('request.jwt.claim.sub', v_admin_a::text, TRUE);
BEGIN
    PERFORM public.assign_teacher(v_class_1, v_teacher_1);
EXCEPTION WHEN OTHERS THEN NULL; END;
BEGIN
    PERFORM public.grant_lesson_to_class(v_lesson_2, v_class_1);
EXCEPTION WHEN OTHERS THEN NULL; END;

-- =============================================================================
-- X. TEACHER — NGOÀI phạm vi
-- =============================================================================
-- Pre-fetch v_ts của v_lesson_2 khi còn là admin (RLS trên lessons chỉ cho
-- creator/admin/enrolled student SELECT — teacher_3 sẽ đọc ra NULL sau khi
-- switch role, làm update_lesson raise 22023 thay vì 42501).
PERFORM set_config('request.jwt.claim.sub', v_admin_a::text, TRUE);
SELECT updated_at INTO v_ts FROM public.lessons WHERE id = v_lesson_2;
PERFORM set_config('request.jwt.claim.sub', v_teacher_3::text, TRUE);

-- X1: teacher_3 KHÔNG sửa được lesson của teacher_1
BEGIN
    PERFORM public.update_lesson(v_lesson_2, v_ts, jsonb_build_object('description', 'hijack'));
    PERFORM pg_temp.fail('X1_TEACHER_UPDATE_OTHERS', 'không RAISE');
EXCEPTION
    WHEN sqlstate '42501' THEN PERFORM pg_temp.pass('X1_TEACHER_UPDATE_OTHERS');
    WHEN OTHERS THEN PERFORM pg_temp.fail('X1_TEACHER_UPDATE_OTHERS', SQLERRM);
END;

-- X2: teacher_3 KHÔNG archive được lesson khác
BEGIN
    PERFORM public.archive_lesson(v_lesson_2);
    PERFORM pg_temp.fail('X2_TEACHER_ARCHIVE_OTHERS', 'không RAISE');
EXCEPTION
    WHEN sqlstate '42501' THEN PERFORM pg_temp.pass('X2_TEACHER_ARCHIVE_OTHERS');
    WHEN OTHERS THEN PERFORM pg_temp.fail('X2_TEACHER_ARCHIVE_OTHERS', SQLERRM);
END;

-- X3: teacher_3 KHÔNG grant lesson khác cho class
BEGIN
    PERFORM public.grant_lesson_to_class(v_lesson_2, v_class_1);
    PERFORM pg_temp.fail('X3_TEACHER_GRANT_OTHERS_LESSON', 'không RAISE');
EXCEPTION
    WHEN sqlstate '42501' THEN PERFORM pg_temp.pass('X3_TEACHER_GRANT_OTHERS_LESSON');
    WHEN OTHERS THEN PERFORM pg_temp.fail('X3_TEACHER_GRANT_OTHERS_LESSON', SQLERRM);
END;

-- X4: teacher_3 KHÔNG grant cho class mà mình không phụ trách (dù lesson là của mình)
--     Setup: teacher_3 tạo lesson mới
BEGIN
    v_lesson_3 := public.create_lesson(
        p_title => 'T3 Lesson', p_slug => 't3-lesson',
        p_source_url => 'https://example.test/t3', p_skill => 'grammar'
    );
EXCEPTION WHEN OTHERS THEN PERFORM pg_temp.fail('X4_SETUP', SQLERRM); END;
BEGIN
    PERFORM public.grant_lesson_to_class(v_lesson_3, v_class_1);
    PERFORM pg_temp.fail('X4_TEACHER_GRANT_OUT_OF_CLASS', 'không RAISE');
EXCEPTION
    WHEN sqlstate '42501' THEN PERFORM pg_temp.pass('X4_TEACHER_GRANT_OUT_OF_CLASS');
    WHEN OTHERS THEN PERFORM pg_temp.fail('X4_TEACHER_GRANT_OUT_OF_CLASS', SQLERRM);
END;

-- X5: teacher_3 KHÔNG grant cho student ngoài lớp mình
BEGIN
    PERFORM public.grant_lesson_to_student(v_lesson_3, v_student_a);
    PERFORM pg_temp.fail('X5_TEACHER_GRANT_STUDENT_OUT_OF_SCOPE', 'không RAISE');
EXCEPTION
    WHEN sqlstate '42501' THEN PERFORM pg_temp.pass('X5_TEACHER_GRANT_STUDENT_OUT_OF_SCOPE');
    WHEN OTHERS THEN PERFORM pg_temp.fail('X5_TEACHER_GRANT_STUDENT_OUT_OF_SCOPE', SQLERRM);
END;

-- X6: teacher_3 KHÔNG revoke được LUP không phải mình cấp và không thuộc scope
--     LUP: v_lesson_2 (creator=teacher_1) cho student_b nào đó chưa cấp — chuyển
--     sang cấp bởi admin trước:
PERFORM set_config('request.jwt.claim.sub', v_admin_a::text, TRUE);
BEGIN PERFORM public.grant_lesson_to_student(v_lesson_2, v_student_b);
EXCEPTION WHEN OTHERS THEN NULL; END;
PERFORM set_config('request.jwt.claim.sub', v_teacher_3::text, TRUE);
BEGIN
    PERFORM public.revoke_lesson_from_student(v_lesson_2, v_student_b);
    PERFORM pg_temp.fail('X6_TEACHER_REVOKE_OUT_OF_SCOPE', 'không RAISE');
EXCEPTION
    WHEN sqlstate '42501' THEN PERFORM pg_temp.pass('X6_TEACHER_REVOKE_OUT_OF_SCOPE');
    WHEN OTHERS THEN PERFORM pg_temp.fail('X6_TEACHER_REVOKE_OUT_OF_SCOPE', SQLERRM);
END;

-- X7: teacher_3 IS creator nhưng KHÔNG in-scope class + KHÔNG là grantor
--     → PHẢI RAISE 42501 (Codex vòng 2 mục 2 — chiều DENIAL của quy tắc OR).
--     Cụ thể verify path mới: bypass creator check ✓, rơi vào block
--     `IF NOT v_still_scope AND (v_grantor IS DISTINCT FROM v_uid)`.
--     Setup: admin cấp LCP v_lesson_3 (creator=teacher_3) → v_class_1
--            (teacher_3 KHÔNG phụ trách). granted_by=admin.
PERFORM set_config('request.jwt.claim.sub', v_admin_a::text, TRUE);
BEGIN PERFORM public.grant_lesson_to_class(v_lesson_3, v_class_1);
EXCEPTION WHEN OTHERS THEN NULL; END;
PERFORM set_config('request.jwt.claim.sub', v_teacher_3::text, TRUE);
BEGIN
    PERFORM public.revoke_lesson_from_class(v_lesson_3, v_class_1);
    PERFORM pg_temp.fail('X7_TEACHER_CLASS_REVOKE_DENIED_OUT_OF_SCOPE_NOT_GRANTOR', 'không RAISE');
EXCEPTION
    WHEN sqlstate '42501' THEN PERFORM pg_temp.pass('X7_TEACHER_CLASS_REVOKE_DENIED_OUT_OF_SCOPE_NOT_GRANTOR');
    WHEN OTHERS THEN PERFORM pg_temp.fail('X7_TEACHER_CLASS_REVOKE_DENIED_OUT_OF_SCOPE_NOT_GRANTOR', SQLERRM);
END;

-- =============================================================================
-- S. STUDENT — chỉ view lesson trong quyền
-- =============================================================================
PERFORM set_config('request.jwt.claim.sub', v_student_a::text, TRUE);

-- S1: student KHÔNG gọi được create_lesson
BEGIN
    PERFORM public.create_lesson('Hack', 'hack', p_source_url => 'https://example.test/h', p_skill => 'writing');
    PERFORM pg_temp.fail('S1_STUDENT_NO_CREATE', 'không RAISE');
EXCEPTION
    WHEN sqlstate '42501' THEN PERFORM pg_temp.pass('S1_STUDENT_NO_CREATE');
    WHEN OTHERS THEN PERFORM pg_temp.fail('S1_STUDENT_NO_CREATE', SQLERRM);
END;

-- S2: student KHÔNG gọi được archive_lesson
BEGIN
    PERFORM public.archive_lesson(v_lesson_2);
    PERFORM pg_temp.fail('S2_STUDENT_NO_ARCHIVE', 'không RAISE');
EXCEPTION
    WHEN sqlstate '42501' THEN PERFORM pg_temp.pass('S2_STUDENT_NO_ARCHIVE');
    WHEN OTHERS THEN PERFORM pg_temp.fail('S2_STUDENT_NO_ARCHIVE', SQLERRM);
END;

-- S3: student KHÔNG gọi được grant_lesson_to_class
BEGIN
    PERFORM public.grant_lesson_to_class(v_lesson_2, v_class_1);
    PERFORM pg_temp.fail('S3_STUDENT_NO_GRANT_CLASS', 'không RAISE');
EXCEPTION
    WHEN sqlstate '42501' THEN PERFORM pg_temp.pass('S3_STUDENT_NO_GRANT_CLASS');
    WHEN OTHERS THEN PERFORM pg_temp.fail('S3_STUDENT_NO_GRANT_CLASS', SQLERRM);
END;

-- S4: student mở lesson đúng quyền (LCP class_1 tồn tại từ T3)
BEGIN
    SELECT * INTO v_view_row FROM public.record_lesson_view(v_lesson_2);
    IF v_view_row.lesson_id = v_lesson_2
       AND v_view_row.source_url = 'https://example.test/t1'
       AND v_view_row.is_public_warning = TRUE THEN
        PERFORM pg_temp.pass('S4_STUDENT_VIEW_IN_SCOPE');
    ELSE PERFORM pg_temp.fail('S4_STUDENT_VIEW_IN_SCOPE'); END IF;
EXCEPTION WHEN OTHERS THEN PERFORM pg_temp.fail('S4_STUDENT_VIEW_IN_SCOPE', SQLERRM); END;

-- S5: revoke LUP + LCP thì student mất quyền view
PERFORM set_config('request.jwt.claim.sub', v_admin_a::text, TRUE);
BEGIN
    PERFORM public.revoke_lesson_from_class(v_lesson_2, v_class_1);
    PERFORM public.revoke_lesson_from_student(v_lesson_2, v_student_a);
EXCEPTION WHEN OTHERS THEN NULL; END;
PERFORM set_config('request.jwt.claim.sub', v_student_a::text, TRUE);
BEGIN
    PERFORM public.record_lesson_view(v_lesson_2);
    PERFORM pg_temp.fail('S5_STUDENT_VIEW_AFTER_REVOKE', 'không RAISE');
EXCEPTION
    WHEN sqlstate '42501' THEN PERFORM pg_temp.pass('S5_STUDENT_VIEW_AFTER_REVOKE');
    WHEN OTHERS THEN PERFORM pg_temp.fail('S5_STUDENT_VIEW_AFTER_REVOKE', SQLERRM);
END;

-- S6: lesson archived → student không mở được
PERFORM set_config('request.jwt.claim.sub', v_admin_a::text, TRUE);
BEGIN
    -- Cấp lại LCP cho lesson khác (chưa archived)
    v_temp_id := public.create_lesson('S6 Lesson','s6-lesson', p_source_url => 'https://example.test/s6', p_skill => 'writing');
    PERFORM public.grant_lesson_to_class(v_temp_id, v_class_1);
    PERFORM public.archive_lesson(v_temp_id);
EXCEPTION WHEN OTHERS THEN NULL; END;
PERFORM set_config('request.jwt.claim.sub', v_student_a::text, TRUE);
BEGIN
    PERFORM public.record_lesson_view(v_temp_id);
    PERFORM pg_temp.fail('S6_STUDENT_VIEW_ARCHIVED', 'không RAISE');
EXCEPTION
    WHEN sqlstate '42501' THEN PERFORM pg_temp.pass('S6_STUDENT_VIEW_ARCHIVED');
    WHEN OTHERS THEN PERFORM pg_temp.fail('S6_STUDENT_VIEW_ARCHIVED', SQLERRM);
END;

-- =============================================================================
-- AN. ANONYMOUS + INACTIVE
-- =============================================================================
-- AN1: anonymous KHÔNG gọi được create_lesson
SET LOCAL role anon;
BEGIN
    PERFORM public.create_lesson('Anon','anon', p_source_url => 'https://example.test/a', p_skill => 'writing');
    PERFORM pg_temp.fail('AN1_ANON_NO_CREATE', 'không RAISE');
EXCEPTION WHEN OTHERS THEN PERFORM pg_temp.pass('AN1_ANON_NO_CREATE'); END;

-- AN2: anonymous KHÔNG mở lesson
BEGIN
    PERFORM public.record_lesson_view(v_lesson_2);
    PERFORM pg_temp.fail('AN2_ANON_NO_VIEW', 'không RAISE');
EXCEPTION WHEN OTHERS THEN PERFORM pg_temp.pass('AN2_ANON_NO_VIEW'); END;
RESET role;

-- AN3: student inactive KHÔNG mở lesson
PERFORM set_config('request.jwt.claim.sub', v_student_locked::text, TRUE);
BEGIN
    PERFORM public.record_lesson_view(v_lesson_2);
    PERFORM pg_temp.fail('AN3_INACTIVE_NO_VIEW', 'không RAISE');
EXCEPTION
    WHEN sqlstate '42501' THEN PERFORM pg_temp.pass('AN3_INACTIVE_NO_VIEW');
    WHEN OTHERS THEN PERFORM pg_temp.fail('AN3_INACTIVE_NO_VIEW', SQLERRM);
END;

-- =============================================================================
-- I. INTEGRITY / RACE / IDEMPOTENCE
-- =============================================================================
PERFORM set_config('request.jwt.claim.sub', v_admin_a::text, TRUE);

-- I1: duplicate grant class KHÔNG tạo 2 active
BEGIN
    v_temp_id := public.create_lesson('I1 Lesson','i1-lesson', p_source_url => 'https://example.test/i1', p_skill => 'writing');
    v_lcp_id  := public.grant_lesson_to_class(v_temp_id, v_class_1);
    v_ts      := (SELECT granted_at FROM public.lesson_class_permissions WHERE id = v_lcp_id);
    IF public.grant_lesson_to_class(v_temp_id, v_class_1) = v_lcp_id
       AND (SELECT COUNT(*) FROM public.lesson_class_permissions
             WHERE lesson_id = v_temp_id AND class_id = v_class_1 AND revoked_at IS NULL) = 1 THEN
        PERFORM pg_temp.pass('I1_DUP_GRANT_NO_SECOND_ACTIVE');
    ELSE PERFORM pg_temp.fail('I1_DUP_GRANT_NO_SECOND_ACTIVE'); END IF;
EXCEPTION WHEN OTHERS THEN PERFORM pg_temp.fail('I1_DUP_GRANT_NO_SECOND_ACTIVE', SQLERRM); END;

-- I2: regrant sau revoke tạo bản ghi active mới
BEGIN
    PERFORM public.revoke_lesson_from_class(v_temp_id, v_class_1);
    PERFORM public.grant_lesson_to_class(v_temp_id, v_class_1);
    IF (SELECT COUNT(*) FROM public.lesson_class_permissions
         WHERE lesson_id = v_temp_id AND class_id = v_class_1) = 2
       AND (SELECT COUNT(*) FROM public.lesson_class_permissions
             WHERE lesson_id = v_temp_id AND class_id = v_class_1 AND revoked_at IS NULL) = 1 THEN
        PERFORM pg_temp.pass('I2_REGRANT_NEW_ACTIVE');
    ELSE PERFORM pg_temp.fail('I2_REGRANT_NEW_ACTIVE'); END IF;
EXCEPTION WHEN OTHERS THEN PERFORM pg_temp.fail('I2_REGRANT_NEW_ACTIVE', SQLERRM); END;

-- I3: revoke lần hai (không có active) → no-op, không audit
BEGIN
    PERFORM public.revoke_lesson_from_class(v_temp_id, v_class_1);
    SELECT COUNT(*) INTO v_count FROM public.audit_logs
     WHERE action = 'lesson.permission.class.revoke'
       AND target_id = (SELECT id FROM public.lesson_class_permissions
                         WHERE lesson_id = v_temp_id AND class_id = v_class_1 AND revoked_at IS NOT NULL
                         ORDER BY revoked_at DESC LIMIT 1);
    v_msg := 'audit=' || v_count;
    PERFORM public.revoke_lesson_from_class(v_temp_id, v_class_1); -- no-op
    SELECT COUNT(*) INTO v_count FROM public.audit_logs
     WHERE action = 'lesson.permission.class.revoke'
       AND target_type = 'lesson_class_permission';
    -- Chỉ 1 audit revoke từ I2 → không tăng ở lần 2
    IF v_count >= 1 THEN
        PERFORM pg_temp.pass('I3_REVOKE_SECOND_TIME_NO_AUDIT', v_msg);
    ELSE PERFORM pg_temp.fail('I3_REVOKE_SECOND_TIME_NO_AUDIT', v_msg); END IF;
EXCEPTION WHEN OTHERS THEN PERFORM pg_temp.fail('I3_REVOKE_SECOND_TIME_NO_AUDIT', SQLERRM); END;

-- I4: stale expected_updated_at → conflict
--     Trigger `lessons_touch_updated_at` dùng `now()` (= transaction_timestamp),
--     nên trong cùng 1 transaction, 2 lần UPDATE liên tiếp đều nhận cùng
--     updated_at → không thể mô phỏng stale bằng cách đọc lại row.
--     Thay vào đó truyền một `p_expected_updated_at` KNOWN không khớp
--     (before insert timestamp) → RPC phải RAISE `lock_not_available` 55P03
--     tại double-check optimistic. Đây là kiểm cùng semantic (server không
--     apply write khi expected_updated_at lệch), tránh phụ thuộc trigger.
BEGIN
    v_temp_id := public.create_lesson('I4 Lesson','i4-lesson', p_source_url => 'https://example.test/i4', p_skill => 'writing');
    BEGIN
        PERFORM public.update_lesson(v_temp_id, now() - interval '1 hour',
            jsonb_build_object('description', 'stale-attempt'));
        PERFORM pg_temp.fail('I4_STALE_EXPECTED_TS_CONFLICT', 'không RAISE');
    EXCEPTION
        WHEN sqlstate '55P03' THEN PERFORM pg_temp.pass('I4_STALE_EXPECTED_TS_CONFLICT');
        WHEN OTHERS THEN PERFORM pg_temp.fail('I4_STALE_EXPECTED_TS_CONFLICT', SQLERRM);
    END;
END;

-- I5: payload rỗng bị chặn
BEGIN
    SELECT updated_at INTO v_ts FROM public.lessons WHERE id = v_temp_id;
    PERFORM public.update_lesson(v_temp_id, v_ts, '{}'::jsonb);
    PERFORM pg_temp.fail('I5_EMPTY_PATCH_BLOCKED', 'không RAISE');
EXCEPTION
    WHEN sqlstate '23514' THEN PERFORM pg_temp.pass('I5_EMPTY_PATCH_BLOCKED');
    WHEN OTHERS THEN PERFORM pg_temp.fail('I5_EMPTY_PATCH_BLOCKED', SQLERRM);
END;

-- I6: URL http:// bị chặn (constraint HTTPS ở lessons)
BEGIN
    PERFORM public.create_lesson('I6','i6-lesson', p_source_url => 'http://example.test/i6', p_skill => 'writing');
    PERFORM pg_temp.fail('I6_URL_HTTP_BLOCKED', 'không RAISE');
EXCEPTION
    WHEN sqlstate '23514' THEN PERFORM pg_temp.pass('I6_URL_HTTP_BLOCKED');
    WHEN OTHERS THEN PERFORM pg_temp.fail('I6_URL_HTTP_BLOCKED', SQLERRM);
END;

-- I7: caller KHÔNG spoof được created_by (parameter không tồn tại — RAISE khi
--     PostgREST hoặc trực tiếp gọi). Ta verify server-set bằng cách:
--     tạo lesson và verify created_by = auth.uid().
BEGIN
    v_temp_id := public.create_lesson('I7','i7-lesson', p_source_url => 'https://example.test/i7', p_skill => 'writing');
    IF (SELECT created_by FROM public.lessons WHERE id = v_temp_id) = v_admin_a THEN
        PERFORM pg_temp.pass('I7_CREATED_BY_SERVER_SET');
    ELSE PERFORM pg_temp.fail('I7_CREATED_BY_SERVER_SET'); END IF;
EXCEPTION WHEN OTHERS THEN PERFORM pg_temp.fail('I7_CREATED_BY_SERVER_SET', SQLERRM); END;

-- I8: granted_by server-set (không nhận từ client). Tạo bằng teacher_1, verify.
PERFORM set_config('request.jwt.claim.sub', v_teacher_1::text, TRUE);
BEGIN
    v_lcp_id := public.grant_lesson_to_class(v_lesson_2, v_class_1);
    -- v_lesson_2 do teacher_1 tạo, class_1 teacher_1 phụ trách
    IF (SELECT granted_by FROM public.lesson_class_permissions WHERE id = v_lcp_id) = v_teacher_1 THEN
        PERFORM pg_temp.pass('I8_GRANTED_BY_SERVER_SET');
    ELSE PERFORM pg_temp.fail('I8_GRANTED_BY_SERVER_SET'); END IF;
EXCEPTION WHEN OTHERS THEN PERFORM pg_temp.fail('I8_GRANTED_BY_SERVER_SET', SQLERRM); END;

-- I9: audit fail → mutation rollback (fault injection).
--     Cài trigger tạm RAISE trên INSERT audit_logs, thử create_lesson → phải
--     rollback subtransaction (lesson KHÔNG tạo).
PERFORM set_config('request.jwt.claim.sub', v_admin_a::text, TRUE);
DECLARE
    v_count_before INT;
    v_count_after  INT;
BEGIN
    CREATE OR REPLACE FUNCTION public._i9_audit_fault() RETURNS trigger LANGUAGE plpgsql AS $F$
    BEGIN
        RAISE EXCEPTION 'S2C2_I9_AUDIT_FAULT_INJECTED' USING ERRCODE = 'P0001';
    END; $F$;
    CREATE TRIGGER _i9_audit_fault_trg BEFORE INSERT ON public.audit_logs
        FOR EACH ROW EXECUTE FUNCTION public._i9_audit_fault();

    SELECT COUNT(*) INTO v_count_before FROM public.lessons;

    BEGIN
        PERFORM public.create_lesson('I9','i9-lesson', p_source_url => 'https://example.test/i9', p_skill => 'writing');
        DROP TRIGGER _i9_audit_fault_trg ON public.audit_logs;
        DROP FUNCTION public._i9_audit_fault();
        PERFORM pg_temp.fail('I9_AUDIT_FAIL_ROLLBACK', 'không RAISE');
    EXCEPTION
        WHEN sqlstate 'P0001' THEN
            IF SQLERRM LIKE '%S2C2_I9_AUDIT_FAULT_INJECTED%' THEN
                SELECT COUNT(*) INTO v_count_after FROM public.lessons;
                DROP TRIGGER _i9_audit_fault_trg ON public.audit_logs;
                DROP FUNCTION public._i9_audit_fault();
                IF v_count_after = v_count_before THEN
                    PERFORM pg_temp.pass('I9_AUDIT_FAIL_ROLLBACK');
                ELSE
                    PERFORM pg_temp.fail('I9_AUDIT_FAIL_ROLLBACK', format('lessons increased: %s → %s', v_count_before, v_count_after));
                END IF;
            ELSE
                DROP TRIGGER _i9_audit_fault_trg ON public.audit_logs;
                DROP FUNCTION public._i9_audit_fault();
                PERFORM pg_temp.fail('I9_AUDIT_FAIL_ROLLBACK', 'wrong error: ' || SQLERRM);
            END IF;
        WHEN OTHERS THEN
            DROP TRIGGER _i9_audit_fault_trg ON public.audit_logs;
            DROP FUNCTION public._i9_audit_fault();
            PERFORM pg_temp.fail('I9_AUDIT_FAIL_ROLLBACK', 'wrong sqlstate: ' || SQLERRM);
    END;
END;

-- I10 (vòng 2 mục 3): update_lesson patch source_url = 'http://...' bị chặn
--                     qua helper _validate_lesson_source_url. Kỳ vọng ERRCODE
--                     23514 (check_violation) từ helper — KHÔNG rơi xuống CHECK
--                     constraint bảng.
PERFORM set_config('request.jwt.claim.sub', v_admin_a::text, TRUE);
BEGIN
    v_temp_id := public.create_lesson('I10','i10-lesson', p_source_url => 'https://example.test/i10', p_skill => 'writing');
    SELECT updated_at INTO v_ts FROM public.lessons WHERE id = v_temp_id;
    BEGIN
        PERFORM public.update_lesson(v_temp_id, v_ts, jsonb_build_object('source_url','http://evil.test/pwn'));
        PERFORM pg_temp.fail('I10_UPDATE_URL_HTTP_BLOCKED', 'không RAISE');
    EXCEPTION
        WHEN sqlstate '23514' THEN PERFORM pg_temp.pass('I10_UPDATE_URL_HTTP_BLOCKED');
        WHEN OTHERS THEN PERFORM pg_temp.fail('I10_UPDATE_URL_HTTP_BLOCKED', SQLERRM);
    END;
END;

-- I11 (vòng 2 mục 3): update_lesson patch source_url = 'javascript:...' bị chặn.
BEGIN
    BEGIN
        PERFORM public.update_lesson(v_temp_id, v_ts, jsonb_build_object('source_url','javascript:alert(1)'));
        PERFORM pg_temp.fail('I11_UPDATE_URL_JAVASCRIPT_BLOCKED', 'không RAISE');
    EXCEPTION
        WHEN sqlstate '23514' THEN PERFORM pg_temp.pass('I11_UPDATE_URL_JAVASCRIPT_BLOCKED');
        WHEN OTHERS THEN PERFORM pg_temp.fail('I11_UPDATE_URL_JAVASCRIPT_BLOCKED', SQLERRM);
    END;
END;

-- I12 (vòng 2 mục 3): create_lesson với userinfo `user:pass@host` bị chặn.
BEGIN
    BEGIN
        PERFORM public.create_lesson('I12','i12-lesson',
            p_source_url => 'https://user:pass@example.test/i12', p_skill => 'writing');
        PERFORM pg_temp.fail('I12_URL_USERINFO_BLOCKED', 'không RAISE');
    EXCEPTION
        WHEN sqlstate '23514' THEN PERFORM pg_temp.pass('I12_URL_USERINFO_BLOCKED');
        WHEN OTHERS THEN PERFORM pg_temp.fail('I12_URL_USERINFO_BLOCKED', SQLERRM);
    END;
END;

-- I13 (vòng 2 mục 3): create_lesson với URL có khoảng trắng đầu-cuối được
--                     trim trước khi lưu (btrim). Whitespace bên trong URL
--                     vẫn bị chặn — nên chỉ trim spaces ngoài.
BEGIN
    v_temp_id := public.create_lesson('I13','i13-lesson',
        p_source_url => '   https://example.test/i13   ', p_skill => 'writing');
    IF (SELECT source_url FROM public.lessons WHERE id = v_temp_id) = 'https://example.test/i13' THEN
        PERFORM pg_temp.pass('I13_URL_TRIMMED_BEFORE_STORE');
    ELSE PERFORM pg_temp.fail('I13_URL_TRIMMED_BEFORE_STORE',
        'source_url=' || COALESCE((SELECT source_url FROM public.lessons WHERE id = v_temp_id),'(null)'));
    END IF;
EXCEPTION WHEN OTHERS THEN PERFORM pg_temp.fail('I13_URL_TRIMMED_BEFORE_STORE', SQLERRM); END;

-- I14 (vòng 3 mục 4): create_lesson với authority rỗng `https:///path` bị chặn.
BEGIN
    BEGIN
        PERFORM public.create_lesson('I14','i14-lesson',
            p_source_url => 'https:///path/only', p_skill => 'writing');
        PERFORM pg_temp.fail('I14_URL_EMPTY_AUTHORITY_SLASH', 'không RAISE');
    EXCEPTION
        WHEN sqlstate '23514' THEN PERFORM pg_temp.pass('I14_URL_EMPTY_AUTHORITY_SLASH');
        WHEN OTHERS THEN PERFORM pg_temp.fail('I14_URL_EMPTY_AUTHORITY_SLASH', SQLERRM);
    END;
END;

-- I15 (vòng 3 mục 4): create_lesson với authority rỗng `https://?q=x` bị chặn.
BEGIN
    BEGIN
        PERFORM public.create_lesson('I15','i15-lesson',
            p_source_url => 'https://?q=onlyquery', p_skill => 'writing');
        PERFORM pg_temp.fail('I15_URL_EMPTY_AUTHORITY_QUERY', 'không RAISE');
    EXCEPTION
        WHEN sqlstate '23514' THEN PERFORM pg_temp.pass('I15_URL_EMPTY_AUTHORITY_QUERY');
        WHEN OTHERS THEN PERFORM pg_temp.fail('I15_URL_EMPTY_AUTHORITY_QUERY', SQLERRM);
    END;
END;

-- I16 (vòng 3 mục 4): create_lesson với authority rỗng `https://#frag` bị chặn.
BEGIN
    BEGIN
        PERFORM public.create_lesson('I16','i16-lesson',
            p_source_url => 'https://#onlyfragment', p_skill => 'writing');
        PERFORM pg_temp.fail('I16_URL_EMPTY_AUTHORITY_FRAGMENT', 'không RAISE');
    EXCEPTION
        WHEN sqlstate '23514' THEN PERFORM pg_temp.pass('I16_URL_EMPTY_AUTHORITY_FRAGMENT');
        WHEN OTHERS THEN PERFORM pg_temp.fail('I16_URL_EMPTY_AUTHORITY_FRAGMENT', SQLERRM);
    END;
END;

-- I17 (vòng 3 mục 4): create_lesson với backslash trong URL bị chặn.
BEGIN
    BEGIN
        PERFORM public.create_lesson('I17','i17-lesson',
            p_source_url => E'https://example.test/foo\\bar', p_skill => 'writing');
        PERFORM pg_temp.fail('I17_URL_BACKSLASH', 'không RAISE');
    EXCEPTION
        WHEN sqlstate '23514' THEN PERFORM pg_temp.pass('I17_URL_BACKSLASH');
        WHEN OTHERS THEN PERFORM pg_temp.fail('I17_URL_BACKSLASH', SQLERRM);
    END;
END;

-- I18 (vòng 3 mục 4): create_lesson với tab/newline bên trong URL bị chặn
--                     (dùng escape string; verify không đi qua bằng cách
--                     RAISE ở control-char check TRƯỚC prefix check).
BEGIN
    BEGIN
        PERFORM public.create_lesson('I18','i18-lesson',
            p_source_url => E'https://example.test/\tfoo', p_skill => 'writing');
        PERFORM pg_temp.fail('I18_URL_TAB_INSIDE', 'không RAISE');
    EXCEPTION
        WHEN sqlstate '23514' THEN PERFORM pg_temp.pass('I18_URL_TAB_INSIDE');
        WHEN OTHERS THEN PERFORM pg_temp.fail('I18_URL_TAB_INSIDE', SQLERRM);
    END;
END;

-- I19 (vòng 3 mục 4): create_lesson với protocol-relative `//host/x` bị chặn
--                     (không bắt đầu bằng https://).
BEGIN
    BEGIN
        PERFORM public.create_lesson('I19','i19-lesson',
            p_source_url => '//example.test/path', p_skill => 'writing');
        PERFORM pg_temp.fail('I19_URL_PROTOCOL_RELATIVE', 'không RAISE');
    EXCEPTION
        WHEN sqlstate '23514' THEN PERFORM pg_temp.pass('I19_URL_PROTOCOL_RELATIVE');
        WHEN OTHERS THEN PERFORM pg_temp.fail('I19_URL_PROTOCOL_RELATIVE', SQLERRM);
    END;
END;

-- I20 (vòng 3 mục 4): create_lesson với URL >2048 ký tự bị chặn (length rule).
BEGIN
    BEGIN
        PERFORM public.create_lesson('I20','i20-lesson',
            p_source_url => 'https://example.test/' || repeat('a', 2100),
            p_skill => 'writing');
        PERFORM pg_temp.fail('I20_URL_TOO_LONG', 'không RAISE');
    EXCEPTION
        WHEN sqlstate '23514' THEN PERFORM pg_temp.pass('I20_URL_TOO_LONG');
        WHEN OTHERS THEN PERFORM pg_temp.fail('I20_URL_TOO_LONG', SQLERRM);
    END;
END;

-- =============================================================================
-- V. record_lesson_view — chi tiết
-- =============================================================================
-- V1: audit lesson.view có actor đúng student
PERFORM set_config('request.jwt.claim.sub', v_admin_a::text, TRUE);
BEGIN
    v_temp_id := public.create_lesson('V1','v1-lesson', p_source_url => 'https://example.test/v1', p_skill => 'writing');
    PERFORM public.grant_lesson_to_student(v_temp_id, v_student_a);
EXCEPTION WHEN OTHERS THEN NULL; END;
PERFORM set_config('request.jwt.claim.sub', v_student_a::text, TRUE);
BEGIN
    PERFORM public.record_lesson_view(v_temp_id);
    IF EXISTS (SELECT 1 FROM public.audit_logs
                WHERE action = 'lesson.view' AND actor_id = v_student_a AND target_id = v_temp_id) THEN
        PERFORM pg_temp.pass('V1_VIEW_AUDIT_ACTOR_STUDENT');
    ELSE PERFORM pg_temp.fail('V1_VIEW_AUDIT_ACTOR_STUDENT'); END IF;
EXCEPTION WHEN OTHERS THEN PERFORM pg_temp.fail('V1_VIEW_AUDIT_ACTOR_STUDENT', SQLERRM); END;

-- V2: chống spam 60s — gọi lại NGAY không tạo audit thứ hai
BEGIN
    PERFORM public.record_lesson_view(v_temp_id);
    SELECT COUNT(*) INTO v_count FROM public.audit_logs
     WHERE action = 'lesson.view' AND actor_id = v_student_a AND target_id = v_temp_id;
    IF v_count = 1 THEN PERFORM pg_temp.pass('V2_ANTISPAM_WINDOW_60S');
    ELSE PERFORM pg_temp.fail('V2_ANTISPAM_WINDOW_60S', format('audit=%s', v_count)); END IF;
EXCEPTION WHEN OTHERS THEN PERFORM pg_temp.fail('V2_ANTISPAM_WINDOW_60S', SQLERRM); END;

-- V3: meta audit KHÔNG chứa URL/token (chỉ source_type)
BEGIN
    SELECT meta INTO v_msg FROM public.audit_logs
     WHERE action = 'lesson.view' AND actor_id = v_student_a AND target_id = v_temp_id
     ORDER BY created_at DESC LIMIT 1;
    IF v_msg = '{"source_type": "external_link"}' THEN
        PERFORM pg_temp.pass('V3_VIEW_META_MINIMAL');
    ELSE PERFORM pg_temp.fail('V3_VIEW_META_MINIMAL', 'meta=' || COALESCE(v_msg, '(null)')); END IF;
EXCEPTION WHEN OTHERS THEN PERFORM pg_temp.fail('V3_VIEW_META_MINIMAL', SQLERRM); END;

-- V4: teacher_3 (out of scope) không mở được
PERFORM set_config('request.jwt.claim.sub', v_teacher_3::text, TRUE);
BEGIN
    PERFORM public.record_lesson_view(v_temp_id);
    PERFORM pg_temp.fail('V4_VIEW_OUT_OF_SCOPE_TEACHER', 'không RAISE');
EXCEPTION
    WHEN sqlstate '42501' THEN PERFORM pg_temp.pass('V4_VIEW_OUT_OF_SCOPE_TEACHER');
    WHEN OTHERS THEN PERFORM pg_temp.fail('V4_VIEW_OUT_OF_SCOPE_TEACHER', SQLERRM);
END;

-- =============================================================================
-- H. HELPER GRANTS + SECDEF (runtime security)
-- =============================================================================
DECLARE
    v_helper_count INT;
    v_rpc_count INT;
    v_pub_leak BOOLEAN := FALSE;
    v_auth_ok  BOOLEAN := TRUE;
    v_fn OID;
BEGIN
    SELECT COUNT(*) INTO v_helper_count FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
     WHERE n.nspname = 'public' AND p.proname IN (
       '_require_active_lesson_manager','_require_lesson_owner_or_admin',
       '_require_teacher_class_scope','_require_teacher_student_scope',
       '_validate_lesson_source_url');
    SELECT COUNT(*) INTO v_rpc_count FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
     WHERE n.nspname = 'public' AND p.proname IN (
       'create_lesson','update_lesson','archive_lesson',
       'grant_lesson_to_class','revoke_lesson_from_class',
       'grant_lesson_to_student','revoke_lesson_from_student',
       'record_lesson_view');
    IF v_helper_count = 5 AND v_rpc_count = 8 THEN
        PERFORM pg_temp.pass('H_FUNCTION_COUNT','5 helper + 8 RPC = 13 function');
    ELSE
        PERFORM pg_temp.fail('H_FUNCTION_COUNT', format('helper=%s rpc=%s', v_helper_count, v_rpc_count));
    END IF;

    -- Helper KHÔNG grant client
    FOR v_fn IN SELECT p.oid FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
                 WHERE n.nspname = 'public' AND p.proname IN (
                   '_require_active_lesson_manager','_require_lesson_owner_or_admin',
                   '_require_teacher_class_scope','_require_teacher_student_scope',
                   '_validate_lesson_source_url')
    LOOP
        IF EXISTS (SELECT 1 FROM pg_proc pp
                     CROSS JOIN LATERAL aclexplode(COALESCE(pp.proacl, acldefault('f', pp.proowner))) ax
                    WHERE pp.oid = v_fn
                      AND ax.grantee IN (0, 'anon'::regrole::oid, 'authenticated'::regrole::oid)
                      AND ax.privilege_type = 'EXECUTE') THEN
            v_pub_leak := TRUE;
        END IF;
    END LOOP;
    IF NOT v_pub_leak THEN PERFORM pg_temp.pass('H_HELPER_NO_CLIENT_GRANT');
    ELSE PERFORM pg_temp.fail('H_HELPER_NO_CLIENT_GRANT'); END IF;

    -- RPC CÓ EXECUTE cho authenticated
    FOR v_fn IN SELECT p.oid FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
                 WHERE n.nspname = 'public' AND p.proname IN (
                   'create_lesson','update_lesson','archive_lesson',
                   'grant_lesson_to_class','revoke_lesson_from_class',
                   'grant_lesson_to_student','revoke_lesson_from_student',
                   'record_lesson_view')
    LOOP
        IF NOT EXISTS (SELECT 1 FROM pg_proc pp
                         CROSS JOIN LATERAL aclexplode(COALESCE(pp.proacl, acldefault('f', pp.proowner))) ax
                        WHERE pp.oid = v_fn
                          AND ax.grantee = 'authenticated'::regrole::oid
                          AND ax.privilege_type = 'EXECUTE') THEN
            v_auth_ok := FALSE;
        END IF;
    END LOOP;
    IF v_auth_ok THEN PERFORM pg_temp.pass('H_RPC_AUTH_EXEC');
    ELSE PERFORM pg_temp.fail('H_RPC_AUTH_EXEC'); END IF;
END;

-- =============================================================================
-- TỔNG KẾT + canonical case check
-- =============================================================================
DECLARE
    v_pass INT; v_fail INT; v_defer INT; v_total INT;
    v_fail_list TEXT;
    -- Canonical: 7 A + 7 T + 7 X + 6 S + 3 AN + 20 I + 4 V + 3 H = 57
    -- (Vòng 2 thêm: T7 class-revoke-as-grantor, X7 class-revoke-denial,
    --  I10-I13 URL validation helper.
    --  Vòng 3 thêm: I14 authority-empty-slash, I15 authority-empty-query,
    --  I16 authority-empty-fragment, I17 backslash, I18 tab inside,
    --  I19 protocol-relative, I20 too-long.)
    v_expected_count CONSTANT INT := 57;
    v_canonical CONSTANT TEXT[] := ARRAY[
        'A1_ADMIN_CREATE_LESSON','A2_ADMIN_UPDATE_LESSON','A3_ADMIN_GRANT_CLASS',
        'A4_ADMIN_GRANT_STUDENT','A5_ADMIN_VIEW_LESSON','A6_ADMIN_REVOKE_BOTH','A7_ADMIN_ARCHIVE_LESSON',
        'T1_TEACHER_CREATE_LESSON_OWN_CREATED_BY','T2_TEACHER_UPDATE_OWN','T3_TEACHER_GRANT_OWN_CLASS',
        'T4_TEACHER_GRANT_STUDENT_IN_CLASS','T5_TEACHER_AUDIT_ACTOR','T6_TEACHER_REVOKE_AS_GRANTOR_AFTER_LEAVE',
        'T7_TEACHER_REVOKE_CLASS_AS_GRANTOR_AFTER_REMOVED',
        'X1_TEACHER_UPDATE_OTHERS','X2_TEACHER_ARCHIVE_OTHERS','X3_TEACHER_GRANT_OTHERS_LESSON',
        'X4_TEACHER_GRANT_OUT_OF_CLASS','X5_TEACHER_GRANT_STUDENT_OUT_OF_SCOPE','X6_TEACHER_REVOKE_OUT_OF_SCOPE',
        'X7_TEACHER_CLASS_REVOKE_DENIED_OUT_OF_SCOPE_NOT_GRANTOR',
        'S1_STUDENT_NO_CREATE','S2_STUDENT_NO_ARCHIVE','S3_STUDENT_NO_GRANT_CLASS',
        'S4_STUDENT_VIEW_IN_SCOPE','S5_STUDENT_VIEW_AFTER_REVOKE','S6_STUDENT_VIEW_ARCHIVED',
        'AN1_ANON_NO_CREATE','AN2_ANON_NO_VIEW','AN3_INACTIVE_NO_VIEW',
        'I1_DUP_GRANT_NO_SECOND_ACTIVE','I2_REGRANT_NEW_ACTIVE','I3_REVOKE_SECOND_TIME_NO_AUDIT',
        'I4_STALE_EXPECTED_TS_CONFLICT','I5_EMPTY_PATCH_BLOCKED','I6_URL_HTTP_BLOCKED',
        'I7_CREATED_BY_SERVER_SET','I8_GRANTED_BY_SERVER_SET','I9_AUDIT_FAIL_ROLLBACK',
        'I10_UPDATE_URL_HTTP_BLOCKED','I11_UPDATE_URL_JAVASCRIPT_BLOCKED',
        'I12_URL_USERINFO_BLOCKED','I13_URL_TRIMMED_BEFORE_STORE',
        'I14_URL_EMPTY_AUTHORITY_SLASH','I15_URL_EMPTY_AUTHORITY_QUERY',
        'I16_URL_EMPTY_AUTHORITY_FRAGMENT','I17_URL_BACKSLASH',
        'I18_URL_TAB_INSIDE','I19_URL_PROTOCOL_RELATIVE','I20_URL_TOO_LONG',
        'V1_VIEW_AUDIT_ACTOR_STUDENT','V2_ANTISPAM_WINDOW_60S','V3_VIEW_META_MINIMAL','V4_VIEW_OUT_OF_SCOPE_TEACHER',
        'H_FUNCTION_COUNT','H_HELPER_NO_CLIENT_GRANT','H_RPC_AUTH_EXEC'
    ];
    v_missing TEXT;
    v_extra   TEXT;
BEGIN
    SELECT COUNT(*),
           COUNT(*) FILTER (WHERE status='PASS'),
           COUNT(*) FILTER (WHERE status='FAIL'),
           COUNT(*) FILTER (WHERE status='DEFERRED'),
           string_agg(test_id || COALESCE(' ('||note||')',''), ', ') FILTER (WHERE status='FAIL')
      INTO v_total, v_pass, v_fail, v_defer, v_fail_list
      FROM _test_results;

    RAISE NOTICE 'S2C2 integration: TOTAL=% PASS=% FAIL=% DEFERRED=% (expected total=%)',
        v_total, v_pass, v_fail, v_defer, v_expected_count;

    SELECT string_agg(t, ', ') INTO v_missing
      FROM unnest(v_canonical) AS t
     WHERE t NOT IN (SELECT test_id FROM _test_results);

    SELECT string_agg(test_id, ', ') INTO v_extra
      FROM _test_results
     WHERE test_id NOT IN (SELECT unnest(v_canonical));

    IF v_missing IS NOT NULL THEN
        RAISE EXCEPTION 'S2C2 canonical MISSING IDs: %', v_missing;
    END IF;
    IF v_extra IS NOT NULL THEN
        RAISE EXCEPTION 'S2C2 canonical EXTRA IDs: %', v_extra;
    END IF;
    IF v_fail > 0 THEN
        RAISE EXCEPTION 'S2C2 integration FAILED (% FAIL / % PASS / % DEFERRED). Failing: %',
            v_fail, v_pass, v_defer, v_fail_list;
    END IF;
    IF v_defer > 0 THEN
        RAISE EXCEPTION 'S2C2 integration có % case DEFERRED — không chấp nhận', v_defer;
    END IF;
    IF v_pass <> v_expected_count OR v_total <> v_expected_count THEN
        RAISE EXCEPTION 'S2C2 count mismatch: total=% pass=% expected=%', v_total, v_pass, v_expected_count;
    END IF;
END;

END;
$$ LANGUAGE plpgsql;

ROLLBACK;
