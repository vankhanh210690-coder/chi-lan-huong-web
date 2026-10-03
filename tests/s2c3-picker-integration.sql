--------------------------------------------------------------------------------
-- S2C3.5 Picker Platform — integration test suite (vòng 3 runtime)
--
-- Chạy TOÀN BỘ trong 1 transaction BEGIN/ROLLBACK. Không ghi dữ liệu thật,
-- không chạm tài khoản production. Fixture dùng UUID giả cố định.
--
-- 24 case canonical (xem tests/S2C3_PICKER_INTEGRATION_PLAN.md):
--   A1-A5 (admin positive, 5)
--   T1-T5 (teacher trong scope, 5)
--   X1-X6 (deny / out-of-scope, 6)
--   I1-I4 (input validation, 4)
--   L1-L3 (limit, 3)
--   F1    (field protection + ordering, 1)
--
-- Fail-closed: nếu bất kỳ case FAIL hoặc DEFERRED → RAISE EXCEPTION cuối
-- block. Rollback vẫn chạy sau RAISE.
--------------------------------------------------------------------------------

BEGIN;

-- ============================================================================
-- Khung ghi kết quả
-- ============================================================================
CREATE TEMP TABLE _test_results (
    test_id  TEXT PRIMARY KEY,
    status   TEXT NOT NULL CHECK (status IN ('PASS','FAIL','DEFERRED')),
    note     TEXT
) ON COMMIT DROP;

-- Codex vòng 4 mục 5 (fail-closed hardening): INSERT ONLY — không UPSERT.
-- Nếu test_id được ghi 2 lần (ví dụ do copy-paste, hoặc sub-assert ghi
-- trùng), RAISE unique_violation ngay → không thể "âm thầm" ghi đè FAIL
-- thành PASS. PRIMARY KEY trên test_id đảm bảo điều này.
CREATE OR REPLACE FUNCTION pg_temp.rec(p_id TEXT, p_status TEXT, p_note TEXT DEFAULT NULL)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER AS $$
BEGIN
    INSERT INTO _test_results (test_id, status, note) VALUES (p_id, p_status, p_note);
END;
$$;
CREATE OR REPLACE FUNCTION pg_temp.pass(p_id TEXT, p_note TEXT DEFAULT NULL)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER AS $$ BEGIN PERFORM pg_temp.rec(p_id, 'PASS', p_note); END; $$;
CREATE OR REPLACE FUNCTION pg_temp.fail(p_id TEXT, p_note TEXT DEFAULT NULL)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER AS $$ BEGIN PERFORM pg_temp.rec(p_id, 'FAIL', p_note); END; $$;

DO $$
DECLARE
    v_schema TEXT := (SELECT nspname FROM pg_namespace WHERE oid = pg_my_temp_schema());
BEGIN
    EXECUTE format('GRANT USAGE ON SCHEMA %I TO anon, authenticated', v_schema);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %I.rec(TEXT, TEXT, TEXT), %I.pass(TEXT, TEXT), %I.fail(TEXT, TEXT) TO anon, authenticated',
                   v_schema, v_schema, v_schema);
END $$;

-- ============================================================================
-- SNAPSHOT PRE-FIXTURE: đếm row trước khi insert
-- ============================================================================
CREATE TEMP TABLE _pre_counts AS
SELECT 'auth.users' AS tbl, (SELECT count(*) FROM auth.users) AS cnt UNION ALL
SELECT 'profiles', (SELECT count(*) FROM public.profiles) UNION ALL
SELECT 'classes', (SELECT count(*) FROM public.classes) UNION ALL
SELECT 'class_memberships', (SELECT count(*) FROM public.class_memberships) UNION ALL
SELECT 'lessons', (SELECT count(*) FROM public.lessons) UNION ALL
SELECT 'lesson_class_permissions', (SELECT count(*) FROM public.lesson_class_permissions) UNION ALL
SELECT 'lesson_user_permissions', (SELECT count(*) FROM public.lesson_user_permissions) UNION ALL
SELECT 'audit_logs', (SELECT count(*) FROM public.audit_logs);

-- ============================================================================
-- FIXTURE SETUP
-- ============================================================================
DO $outer$
DECLARE
    -- Admins
    v_admin_a    UUID := 'c0000000-0000-0000-0000-00000000a001';
    v_admin_inactive UUID := 'c0000000-0000-0000-0000-00000000a002';
    -- Teachers
    v_teacher_x  UUID := 'c0000000-0000-0000-0000-00000000b001'; -- teach class A
    v_teacher_y  UUID := 'c0000000-0000-0000-0000-00000000b002'; -- teach class B
    v_teacher_none UUID := 'c0000000-0000-0000-0000-00000000b003'; -- không teach gì
    v_teacher_inactive UUID := 'c0000000-0000-0000-0000-00000000b004';
    -- Students
    v_student_1  UUID := 'c0000000-0000-0000-0000-00000000c001'; -- in A
    v_student_2  UUID := 'c0000000-0000-0000-0000-00000000c002'; -- in A
    v_student_3  UUID := 'c0000000-0000-0000-0000-00000000c003'; -- in A
    v_student_4  UUID := 'c0000000-0000-0000-0000-00000000c004'; -- in B
    v_student_5  UUID := 'c0000000-0000-0000-0000-00000000c005'; -- in B
    v_student_6  UUID := 'c0000000-0000-0000-0000-00000000c006'; -- in A + B (DISTINCT)
    v_student_orphan UUID := 'c0000000-0000-0000-0000-00000000c007'; -- CHƯA vào lớp
    v_student_inactive UUID := 'c0000000-0000-0000-0000-00000000c008'; -- có membership A nhưng inactive profile
    v_student_in_archived UUID := 'c0000000-0000-0000-0000-00000000c009'; -- chỉ có membership trong class C (archived)
    v_student_inactive_mem UUID := 'c0000000-0000-0000-0000-00000000c00a'; -- membership inactive ở A

    v_class_a    UUID := 'c0000000-0000-0000-0000-00000000d001'; -- active, teacher_x
    v_class_b    UUID := 'c0000000-0000-0000-0000-00000000d002'; -- active, teacher_y
    v_class_c    UUID := 'c0000000-0000-0000-0000-00000000d003'; -- archived
    v_class_d    UUID := 'c0000000-0000-0000-0000-00000000d004'; -- active, không teacher nào teach active

    v_count      INT;
    v_arr_count  INT;
    v_msg        TEXT;
    v_err        TEXT;
BEGIN

-- auth.users (dùng ON CONFLICT DO NOTHING cho idempotency)
INSERT INTO auth.users (id, instance_id, email, encrypted_password, aud, role, created_at, updated_at)
VALUES
    (v_admin_a,            '00000000-0000-0000-0000-000000000000', 's2c3p-admin-a@test.local',       '', 'authenticated', 'authenticated', now(), now()),
    (v_admin_inactive,     '00000000-0000-0000-0000-000000000000', 's2c3p-admin-inactive@test.local','', 'authenticated', 'authenticated', now(), now()),
    (v_teacher_x,          '00000000-0000-0000-0000-000000000000', 's2c3p-tx@test.local',            '', 'authenticated', 'authenticated', now(), now()),
    (v_teacher_y,          '00000000-0000-0000-0000-000000000000', 's2c3p-ty@test.local',            '', 'authenticated', 'authenticated', now(), now()),
    (v_teacher_none,       '00000000-0000-0000-0000-000000000000', 's2c3p-tnone@test.local',         '', 'authenticated', 'authenticated', now(), now()),
    (v_teacher_inactive,   '00000000-0000-0000-0000-000000000000', 's2c3p-tinactive@test.local',     '', 'authenticated', 'authenticated', now(), now()),
    (v_student_1,          '00000000-0000-0000-0000-000000000000', 's2c3p-s1@test.local',            '', 'authenticated', 'authenticated', now(), now()),
    (v_student_2,          '00000000-0000-0000-0000-000000000000', 's2c3p-s2@test.local',            '', 'authenticated', 'authenticated', now(), now()),
    (v_student_3,          '00000000-0000-0000-0000-000000000000', 's2c3p-s3@test.local',            '', 'authenticated', 'authenticated', now(), now()),
    (v_student_4,          '00000000-0000-0000-0000-000000000000', 's2c3p-s4@test.local',            '', 'authenticated', 'authenticated', now(), now()),
    (v_student_5,          '00000000-0000-0000-0000-000000000000', 's2c3p-s5@test.local',            '', 'authenticated', 'authenticated', now(), now()),
    (v_student_6,          '00000000-0000-0000-0000-000000000000', 's2c3p-s6@test.local',            '', 'authenticated', 'authenticated', now(), now()),
    (v_student_orphan,     '00000000-0000-0000-0000-000000000000', 's2c3p-orphan@test.local',        '', 'authenticated', 'authenticated', now(), now()),
    (v_student_inactive,   '00000000-0000-0000-0000-000000000000', 's2c3p-sinactive@test.local',     '', 'authenticated', 'authenticated', now(), now()),
    (v_student_in_archived,'00000000-0000-0000-0000-000000000000', 's2c3p-sinarchived@test.local',   '', 'authenticated', 'authenticated', now(), now()),
    (v_student_inactive_mem,'00000000-0000-0000-0000-000000000000','s2c3p-sinactivemem@test.local',  '', 'authenticated', 'authenticated', now(), now())
ON CONFLICT (id) DO NOTHING;

-- Giai đoạn 1: profiles đều active trước khi INSERT membership (trigger
-- tg_class_memberships_validate migration 004 chặn mem active với profile
-- inactive). Final state sẽ UPDATE lại inactive sau khi INSERT xong.
UPDATE public.profiles SET role='admin',   is_active=TRUE, full_name='Admin A s2c3p'          WHERE id=v_admin_a;
UPDATE public.profiles SET role='admin',   is_active=TRUE, full_name='Admin Inactive s2c3p'   WHERE id=v_admin_inactive;
UPDATE public.profiles SET role='teacher', is_active=TRUE, full_name='Teacher X s2c3p'        WHERE id=v_teacher_x;
UPDATE public.profiles SET role='teacher', is_active=TRUE, full_name='Teacher Y s2c3p'        WHERE id=v_teacher_y;
UPDATE public.profiles SET role='teacher', is_active=TRUE, full_name='Teacher None s2c3p'     WHERE id=v_teacher_none;
UPDATE public.profiles SET role='teacher', is_active=TRUE, full_name='Teacher Inactive s2c3p' WHERE id=v_teacher_inactive;
UPDATE public.profiles SET role='student', is_active=TRUE, full_name='Nguyễn Văn S1 s2c3p'    WHERE id=v_student_1;
UPDATE public.profiles SET role='student', is_active=TRUE, full_name='Student 2 s2c3p'        WHERE id=v_student_2;
UPDATE public.profiles SET role='student', is_active=TRUE, full_name='Student 3 s2c3p'        WHERE id=v_student_3;
UPDATE public.profiles SET role='student', is_active=TRUE, full_name='Student 4 s2c3p'        WHERE id=v_student_4;
UPDATE public.profiles SET role='student', is_active=TRUE, full_name='Student 5 s2c3p'        WHERE id=v_student_5;
UPDATE public.profiles SET role='student', is_active=TRUE, full_name='Student 6 s2c3p'        WHERE id=v_student_6;
UPDATE public.profiles SET role='student', is_active=TRUE, full_name='Orphan Student s2c3p'   WHERE id=v_student_orphan;
UPDATE public.profiles SET role='student', is_active=TRUE, full_name='Inactive Student s2c3p' WHERE id=v_student_inactive;
UPDATE public.profiles SET role='student', is_active=TRUE, full_name='In Archived s2c3p'      WHERE id=v_student_in_archived;
UPDATE public.profiles SET role='student', is_active=TRUE, full_name='Inactive Mem s2c3p'     WHERE id=v_student_inactive_mem;

-- Classes
INSERT INTO public.classes (id, code, name, status, created_by) VALUES
    (v_class_a, 'S2C3P-A', 'Class A', 'active',   v_admin_a),
    (v_class_b, 'S2C3P-B', 'Class B', 'active',   v_admin_a),
    (v_class_c, 'S2C3P-C', 'Class C', 'archived', v_admin_a),
    (v_class_d, 'S2C3P-D', 'Class D', 'active',   v_admin_a);

-- Memberships (TẤT CẢ profiles đang active → không trigger)
INSERT INTO public.class_memberships (class_id, user_id, membership_role, status, created_by) VALUES
    -- Teachers
    (v_class_a, v_teacher_x, 'teacher', 'active', v_admin_a),
    (v_class_b, v_teacher_y, 'teacher', 'active', v_admin_a),
    -- Students in A
    (v_class_a, v_student_1, 'student', 'active', v_admin_a),
    (v_class_a, v_student_2, 'student', 'active', v_admin_a),
    (v_class_a, v_student_3, 'student', 'active', v_admin_a),
    -- Students in B
    (v_class_b, v_student_4, 'student', 'active', v_admin_a),
    (v_class_b, v_student_5, 'student', 'active', v_admin_a),
    -- Student in A + B (DISTINCT test)
    (v_class_a, v_student_6, 'student', 'active', v_admin_a),
    (v_class_b, v_student_6, 'student', 'active', v_admin_a),
    -- Student profile sẽ inactive sau, với membership active ở A (test X5)
    (v_class_a, v_student_inactive, 'student', 'active', v_admin_a),
    -- Student chỉ ở class archived (X6)
    (v_class_c, v_student_in_archived, 'student', 'active', v_admin_a),
    -- Student sẽ update membership → inactive sau (X6b).
    (v_class_a, v_student_inactive_mem, 'student', 'active', v_admin_a);

-- Giai đoạn 2a: UPDATE membership → inactive (constraint lifecycle cấm INSERT thẳng).
UPDATE public.class_memberships
   SET status='inactive', ended_at=now()
 WHERE class_id=v_class_a AND user_id=v_student_inactive_mem;

-- Giai đoạn 2: UPDATE profiles về inactive state cuối (sau khi membership
-- đã INSERT xong). Trigger không fire ở profiles.
UPDATE public.profiles SET is_active=FALSE WHERE id=v_admin_inactive;
UPDATE public.profiles SET is_active=FALSE WHERE id=v_teacher_inactive;
UPDATE public.profiles SET is_active=FALSE WHERE id=v_student_inactive;

-- Set client to authenticated role for RPC calls
PERFORM set_config('role', 'authenticated', TRUE);

-- ============================================================================
-- A1 — Admin + search='s2c3p' → CHÍNH XÁC 8 student fixture active
--      (Codex vòng 4 mục 4: search theo marker thay vì count toàn hệ thống).
--      Fixture 8 student active:
--        s1 (Nguyễn Văn S1), s2, s3, s4, s5, s6, orphan, in_archived (profile active).
--      Loại trừ: s_inactive (profile FALSE), s_inactive_mem (mem inactive — vẫn
--      xuất hiện vì profile active + có class_a; nhưng membership_active=NULL
--      trong aggregate). Thực tế orphan + s_inactive_mem đều active profile
--      → nằm trong 8. Final 8 student active match 's2c3p'.
-- ============================================================================
PERFORM set_config('request.jwt.claim.sub', v_admin_a::text, TRUE);

SELECT count(*) INTO v_count FROM public.search_lesson_student_candidates('s2c3p', NULL, 20);
IF v_count = 9 THEN
    -- 8 fixture student active + 1 s_inactive_mem (profile active, mem inactive
    -- vẫn hiển thị vì admin thấy toàn bộ student active profile).
    PERFORM pg_temp.pass('A1', 'exact 9 fixture student active match s2c3p marker');
ELSE
    PERFORM pg_temp.fail('A1', format('expected 9 fixture active, got %s', v_count));
END IF;

-- ============================================================================
-- A2 — Admin + search='Nguyễn' → chỉ student có full_name match ILIKE unicode
-- ============================================================================
SELECT count(*) INTO v_count FROM public.search_lesson_student_candidates('Nguyễn', NULL, 50);
-- Chỉ s1 có 'Nguyễn Văn S1 s2c3p'
IF v_count = 1 THEN
    PERFORM pg_temp.pass('A2');
ELSE
    PERFORM pg_temp.fail('A2', format('expected 1 (Nguyễn), got %s', v_count));
END IF;

-- ============================================================================
-- A3 — Admin + p_class_id = class_a → chỉ student thuộc A
--      (fixture: s1, s2, s3, s6, s_inactive, s_inactive_mem)
--      Active: s1, s2, s3, s6 (4 student); s_inactive bị loại (profile inactive);
--      s_inactive_mem bị loại (membership inactive)
-- ============================================================================
SELECT count(*) INTO v_count FROM public.search_lesson_student_candidates('', v_class_a, 50);
IF v_count = 4 THEN
    PERFORM pg_temp.pass('A3', 'class_a → 4 student active');
ELSE
    PERFORM pg_temp.fail('A3', format('expected 4, got %s', v_count));
END IF;

-- ============================================================================
-- A4 — Admin + p_class_id = class_c (archived) → trả []
-- ============================================================================
SELECT count(*) INTO v_count FROM public.search_lesson_student_candidates('', v_class_c, 50);
IF v_count = 0 THEN
    PERFORM pg_temp.pass('A4', 'archived class → 0');
ELSE
    PERFORM pg_temp.fail('A4', format('expected 0, got %s', v_count));
END IF;

-- ============================================================================
-- A5 — Admin thấy student_orphan (chưa thuộc lớp nào). class_ids=[], class_codes=[]
--      Codex vòng 4 mục 1: assert ĐỒNG THỜI chính xác 1 row + cardinality = 0
--      cả 2 array. Dùng SELECT INTO + ROW_COUNT + cardinality explicit.
-- ============================================================================
DECLARE
    v_row_count     INT;
    v_arr_ids_card  INT;
    v_arr_codes_card INT;
    v_match_id      UUID;
BEGIN
    -- Lấy fully qualified để assert đồng thời 3 điều kiện.
    SELECT student_id, cardinality(class_ids), cardinality(class_codes)
      INTO v_match_id, v_arr_ids_card, v_arr_codes_card
      FROM public.search_lesson_student_candidates('Orphan', NULL, 10)
     WHERE student_id = v_student_orphan;

    GET DIAGNOSTICS v_row_count = ROW_COUNT;

    IF v_row_count = 1
       AND v_match_id = v_student_orphan
       AND v_arr_ids_card = 0
       AND v_arr_codes_card = 0 THEN
        PERFORM pg_temp.pass('A5',
            format('exact 1 row, cardinality(class_ids)=%s, cardinality(class_codes)=%s',
                   v_arr_ids_card, v_arr_codes_card));
    ELSE
        PERFORM pg_temp.fail('A5',
            format('rows=%s, match_id=%s, ids_card=%s, codes_card=%s',
                   v_row_count, v_match_id, v_arr_ids_card, v_arr_codes_card));
    END IF;
END;

-- ============================================================================
-- T1 — Teacher X (teach class A) + search='' + class_id=NULL
--      Thấy student trong A: s1, s2, s3, s6 = 4 student
-- ============================================================================
PERFORM set_config('request.jwt.claim.sub', v_teacher_x::text, TRUE);

SELECT count(*) INTO v_count FROM public.search_lesson_student_candidates('', NULL, 50);
IF v_count = 4 THEN
    PERFORM pg_temp.pass('T1', 'teacher_x no filter → 4 students in A');
ELSE
    PERFORM pg_temp.fail('T1', format('expected 4, got %s', v_count));
END IF;

-- ============================================================================
-- T2 — Teacher X + p_class_id = class_a → chỉ student A (= 4)
-- ============================================================================
SELECT count(*) INTO v_count FROM public.search_lesson_student_candidates('', v_class_a, 50);
IF v_count = 4 THEN
    PERFORM pg_temp.pass('T2');
ELSE
    PERFORM pg_temp.fail('T2', format('expected 4, got %s', v_count));
END IF;

-- ============================================================================
-- T3 — Teacher teach BOTH A and B (ad-hoc: add teacher_x teach B)
--      Verify student_6 (in A+B) → DISTINCT 1 row, class_codes có cả A và B
-- ============================================================================
-- Reset role sang postgres để INSERT ad-hoc (role authenticated bị RLS chặn)
PERFORM set_config('role', 'postgres', TRUE);
INSERT INTO public.class_memberships (class_id, user_id, membership_role, status, created_by)
VALUES (v_class_b, v_teacher_x, 'teacher', 'active', v_admin_a);
-- Reset về authenticated cho RPC call
PERFORM set_config('role', 'authenticated', TRUE);
PERFORM set_config('request.jwt.claim.sub', v_teacher_x::text, TRUE);

SELECT array_length(class_codes, 1) INTO v_arr_count
FROM public.search_lesson_student_candidates('', NULL, 50)
WHERE student_id = v_student_6;
IF v_arr_count = 2 THEN
    PERFORM pg_temp.pass('T3', 'student_6 DISTINCT with class_codes=2');
ELSE
    PERFORM pg_temp.fail('T3', format('expected 2 class_codes, got %s', v_arr_count));
END IF;

-- Rollback T3 ad-hoc
PERFORM set_config('role', 'postgres', TRUE);
DELETE FROM public.class_memberships
 WHERE class_id = v_class_b AND user_id = v_teacher_x AND membership_role = 'teacher';
PERFORM set_config('role', 'authenticated', TRUE);
PERFORM set_config('request.jwt.claim.sub', v_teacher_x::text, TRUE);

-- ============================================================================
-- T4 — Teacher X search 'Nguyễn' → s1 match (unicode OK)
-- ============================================================================
SELECT count(*) INTO v_count FROM public.search_lesson_student_candidates('Nguyễn', NULL, 50);
IF v_count = 1 THEN
    PERFORM pg_temp.pass('T4', 'teacher_x Nguyễn → 1');
ELSE
    PERFORM pg_temp.fail('T4', format('expected 1, got %s', v_count));
END IF;

-- ============================================================================
-- T5 — Teacher X KHÔNG thấy student_orphan (chưa thuộc lớp)
-- ============================================================================
SELECT count(*) INTO v_count FROM public.search_lesson_student_candidates('Orphan', NULL, 50);
IF v_count = 0 THEN
    PERFORM pg_temp.pass('T5', 'teacher does not see orphan');
ELSE
    PERFORM pg_temp.fail('T5', format('expected 0, got %s', v_count));
END IF;

-- ============================================================================
-- X1 — Student gọi RPC → 42501
-- ============================================================================
PERFORM set_config('request.jwt.claim.sub', v_student_1::text, TRUE);
BEGIN
    SELECT count(*) INTO v_count FROM public.search_lesson_student_candidates('', NULL, 10);
    PERFORM pg_temp.fail('X1', 'should have raised');
EXCEPTION
    WHEN insufficient_privilege THEN
        PERFORM pg_temp.pass('X1', 'student → 42501');
    WHEN OTHERS THEN
        GET STACKED DIAGNOSTICS v_err = MESSAGE_TEXT;
        PERFORM pg_temp.fail('X1', format('wrong error: %s', v_err));
END;

-- ============================================================================
-- X2 — Teacher không teach gì → trả []
-- ============================================================================
PERFORM set_config('request.jwt.claim.sub', v_teacher_none::text, TRUE);
SELECT count(*) INTO v_count FROM public.search_lesson_student_candidates('', NULL, 50);
IF v_count = 0 THEN
    PERFORM pg_temp.pass('X2', 'teacher_none → 0');
ELSE
    PERFORM pg_temp.fail('X2', format('expected 0, got %s', v_count));
END IF;

-- ============================================================================
-- X3 — Teacher X truyền p_class_id = class_b (teacher_x KHÔNG teach B) → 42501
-- ============================================================================
PERFORM set_config('request.jwt.claim.sub', v_teacher_x::text, TRUE);
BEGIN
    SELECT count(*) INTO v_count FROM public.search_lesson_student_candidates('', v_class_b, 50);
    PERFORM pg_temp.fail('X3', 'should have raised, got count=' || v_count);
EXCEPTION
    WHEN insufficient_privilege THEN
        PERFORM pg_temp.pass('X3', 'teacher_x + class_b → 42501');
    WHEN OTHERS THEN
        GET STACKED DIAGNOSTICS v_err = MESSAGE_TEXT;
        PERFORM pg_temp.fail('X3', format('wrong error: %s', v_err));
END;

-- ============================================================================
-- X4 — Teacher inactive → 42501
-- ============================================================================
PERFORM set_config('request.jwt.claim.sub', v_teacher_inactive::text, TRUE);
BEGIN
    SELECT count(*) INTO v_count FROM public.search_lesson_student_candidates('', NULL, 10);
    PERFORM pg_temp.fail('X4', 'should have raised');
EXCEPTION
    WHEN insufficient_privilege THEN
        PERFORM pg_temp.pass('X4', 'teacher_inactive → 42501');
    WHEN OTHERS THEN
        GET STACKED DIAGNOSTICS v_err = MESSAGE_TEXT;
        PERFORM pg_temp.fail('X4', format('wrong error: %s', v_err));
END;

-- ============================================================================
-- X5 — Student inactive KHÔNG xuất hiện trong kết quả admin (dù membership active)
-- ============================================================================
PERFORM set_config('request.jwt.claim.sub', v_admin_a::text, TRUE);
SELECT count(*) INTO v_count FROM public.search_lesson_student_candidates('Inactive Student', NULL, 50);
IF v_count = 0 THEN
    PERFORM pg_temp.pass('X5', 'inactive student excluded');
ELSE
    PERFORM pg_temp.fail('X5', format('expected 0, got %s', v_count));
END IF;

-- ============================================================================
-- X6 — Membership inactive KHÔNG lọt scope + class archived KHÔNG lọt
--      Codex vòng 4 mục 3: ghi 1 canonical case X6 nhưng cần CẢ 2 sub-assert
--      X6a (mem inactive) và X6b (class archived) đồng thời PASS.
-- ============================================================================
DECLARE
    v_x6a_count INT;
    v_x6b_teacher_count INT;
    v_x6b_admin_count   INT;
    v_x6a_ok BOOLEAN;
    v_x6b_ok BOOLEAN;
BEGIN
    -- X6a: student_inactive_mem có mem inactive ở class_a. Admin filter class_a
    -- phải KHÔNG thấy student này (vì membership trong A đã inactive).
    SELECT count(*) INTO v_x6a_count
      FROM public.search_lesson_student_candidates('Inactive Mem', v_class_a, 50);
    v_x6a_ok := (v_x6a_count = 0);

    -- X6b: student_in_archived chỉ có membership trong class C (archived).
    --   b1: teacher scope (teacher_x teach A) KHÔNG thấy student này.
    PERFORM set_config('request.jwt.claim.sub', v_teacher_x::text, TRUE);
    SELECT count(*) INTO v_x6b_teacher_count
      FROM public.search_lesson_student_candidates('In Archived', NULL, 50);

    --   b2: admin filter class_c (archived) phải trả 0 (A4 đã kiểm nhưng
    --       X6b kiểm cụ thể student_in_archived — redundant check).
    PERFORM set_config('request.jwt.claim.sub', v_admin_a::text, TRUE);
    SELECT count(*) INTO v_x6b_admin_count
      FROM public.search_lesson_student_candidates('In Archived', v_class_c, 50);

    v_x6b_ok := (v_x6b_teacher_count = 0 AND v_x6b_admin_count = 0);

    IF v_x6a_ok AND v_x6b_ok THEN
        PERFORM pg_temp.pass('X6',
            format('X6a (mem inactive)=OK; X6b (archived) teacher=%s admin=%s',
                   v_x6b_teacher_count, v_x6b_admin_count));
    ELSE
        PERFORM pg_temp.fail('X6',
            format('X6a mem_inactive_count=%s (expect 0); X6b teacher=%s admin=%s (expect 0 both)',
                   v_x6a_count, v_x6b_teacher_count, v_x6b_admin_count));
    END IF;
END;

-- ============================================================================
-- I1 — p_search chứa control char \t → RAISE 22023
-- ============================================================================
BEGIN
    SELECT count(*) INTO v_count FROM public.search_lesson_student_candidates(E'tab\there', NULL, 10);
    PERFORM pg_temp.fail('I1', 'should have raised');
EXCEPTION
    WHEN invalid_parameter_value THEN
        PERFORM pg_temp.pass('I1', 'tab → 22023');
    WHEN OTHERS THEN
        GET STACKED DIAGNOSTICS v_err = MESSAGE_TEXT;
        PERFORM pg_temp.fail('I1', format('wrong error: %s', v_err));
END;

-- ============================================================================
-- I2 — p_search > 200 byte → RAISE 22023
-- ============================================================================
BEGIN
    SELECT count(*) INTO v_count FROM public.search_lesson_student_candidates(repeat('a', 201), NULL, 10);
    PERFORM pg_temp.fail('I2', 'should have raised');
EXCEPTION
    WHEN invalid_parameter_value THEN
        PERFORM pg_temp.pass('I2', '> 200 bytes → 22023');
    WHEN OTHERS THEN
        GET STACKED DIAGNOSTICS v_err = MESSAGE_TEXT;
        PERFORM pg_temp.fail('I2', format('wrong error: %s', v_err));
END;

-- ============================================================================
-- I3 — p_search='%' → escape, KHÔNG match tất cả. Fixture không có student
--      nào có '%' trong name → trả 0.
-- ============================================================================
SELECT count(*) INTO v_count FROM public.search_lesson_student_candidates('%', NULL, 50);
IF v_count = 0 THEN
    PERFORM pg_temp.pass('I3', '% escape → 0 match');
ELSE
    PERFORM pg_temp.fail('I3', format('expected 0, got %s', v_count));
END IF;

-- ============================================================================
-- I4 — p_search='_' → escape, KHÔNG match 1 ký tự bất kỳ.
-- ============================================================================
SELECT count(*) INTO v_count FROM public.search_lesson_student_candidates('_', NULL, 50);
IF v_count = 0 THEN
    PERFORM pg_temp.pass('I4', '_ escape → 0 match');
ELSE
    PERFORM pg_temp.fail('I4', format('expected 0, got %s', v_count));
END IF;

-- ============================================================================
-- CODEX VÒNG 4 MỤC 2 — BỔ SUNG FIXTURE LIMIT
--
-- Base fixture có 9 student active match 's2c3p' (xem A1). Thêm 55 orphan
-- student nữa để tổng > 50 → L1 clamp đúng CHÍNH XÁC 50.
--
-- UUID + email sinh xác định: 'c0000000-0000-0000-0000-0000ff{counter}'.
-- Marker 's2c3p-limit' trong full_name để search theo marker (không ảnh
-- hưởng A1-F1 vì tất cả case trước đã chạy xong).
-- ============================================================================

-- Reset role về postgres để INSERT fixture bổ sung (role authenticated bị RLS chặn)
PERFORM set_config('role', 'postgres', TRUE);

INSERT INTO auth.users (id, instance_id, email, encrypted_password, aud, role, created_at, updated_at)
SELECT
    ('c0000000-0000-0000-0000-0000ff' || lpad(gs::text, 6, '0'))::uuid,
    '00000000-0000-0000-0000-000000000000',
    's2c3p-limit-' || gs || '@test.local',
    '',
    'authenticated',
    'authenticated',
    now(),
    now()
FROM generate_series(1, 55) gs
ON CONFLICT (id) DO NOTHING;

UPDATE public.profiles
   SET role='student', is_active=TRUE,
       full_name='s2c3p-limit ' || substring(id::text, 31)
 WHERE id::text LIKE 'c0000000-0000-0000-0000-0000ff%';

-- Khôi phục role authenticated + admin claim
PERFORM set_config('role', 'authenticated', TRUE);
PERFORM set_config('request.jwt.claim.sub', v_admin_a::text, TRUE);

-- Marker 's2c3p-limit' chỉ match 55 fixture bổ sung. Thêm 9 base = 64 total
-- match 's2c3p' nhưng L case dùng marker 's2c3p-limit' để assert chính xác 55.
-- Codex yêu cầu L1=50 (clamp 55 → 50 vì limit 999 clamp 50), L2=1 (clamp 0→1),
-- L3=20 (default NULL=20). Dùng 's2c3p-limit' để pool chính xác 55.

-- ============================================================================
-- L1 — p_limit=999 → clamp 50; CHÍNH XÁC 50 row (pool 55 limit fixture)
-- ============================================================================
SELECT count(*) INTO v_count FROM public.search_lesson_student_candidates('s2c3p-limit', NULL, 999);
IF v_count = 50 THEN
    PERFORM pg_temp.pass('L1', 'exact 50 (clamp 999→50 từ pool 55 limit fixture)');
ELSE
    PERFORM pg_temp.fail('L1', format('expected EXACT 50, got %s', v_count));
END IF;

-- ============================================================================
-- L2 — p_limit=0 → clamp 1; CHÍNH XÁC 1 row
-- ============================================================================
SELECT count(*) INTO v_count FROM public.search_lesson_student_candidates('s2c3p-limit', NULL, 0);
IF v_count = 1 THEN
    PERFORM pg_temp.pass('L2', 'exact 1 (clamp 0→1)');
ELSE
    PERFORM pg_temp.fail('L2', format('expected EXACT 1, got %s', v_count));
END IF;

-- ============================================================================
-- L3 — p_limit=NULL → default 20; CHÍNH XÁC 20 row
-- ============================================================================
SELECT count(*) INTO v_count FROM public.search_lesson_student_candidates('s2c3p-limit', NULL, NULL);
IF v_count = 20 THEN
    PERFORM pg_temp.pass('L3', 'exact 20 (NULL→default 20)');
ELSE
    PERFORM pg_temp.fail('L3', format('expected EXACT 20, got %s', v_count));
END IF;

-- ============================================================================
-- F1 — Response TABLE chỉ 4 cột (student_id, display_name, class_ids, class_codes).
--      Order ổn định display_name, student_id.
--      Dùng row_to_json trên 1 row result để kiểm shape runtime.
-- ============================================================================
DECLARE
    v_row RECORD;
    v_json JSONB;
    v_keys TEXT[];
    v_last_name TEXT := '';
    v_last_id UUID := '00000000-0000-0000-0000-000000000000';
    v_ordered BOOLEAN := TRUE;
BEGIN
    -- Lấy 1 row bất kỳ để check shape qua row_to_json
    SELECT row_to_json(r.*)::jsonb INTO v_json
    FROM public.search_lesson_student_candidates('', NULL, 50) r
    LIMIT 1;

    IF v_json IS NULL THEN
        PERFORM pg_temp.fail('F1', 'no row returned to check shape');
    ELSE
        SELECT array_agg(k ORDER BY k) INTO v_keys
          FROM jsonb_object_keys(v_json) k;

        IF v_keys = ARRAY['class_codes','class_ids','display_name','student_id']::TEXT[] THEN
            -- Verify ordering (display_name, student_id)
            FOR v_row IN SELECT * FROM public.search_lesson_student_candidates('', NULL, 50) LOOP
                IF v_row.display_name < v_last_name
                   OR (v_row.display_name = v_last_name AND v_row.student_id < v_last_id) THEN
                    v_ordered := FALSE;
                    EXIT;
                END IF;
                v_last_name := v_row.display_name;
                v_last_id := v_row.student_id;
            END LOOP;

            IF v_ordered THEN
                PERFORM pg_temp.pass('F1', 'TABLE 4 cols + order display_name,id');
            ELSE
                PERFORM pg_temp.fail('F1', 'order not stable by (display_name, student_id)');
            END IF;
        ELSE
            PERFORM pg_temp.fail('F1', format('keys=%s', v_keys::text));
        END IF;
    END IF;
END;

END $outer$;

-- Reset role về postgres cho summary block (truy cập _test_results).
RESET role;
RESET request.jwt.claim.sub;

-- ============================================================================
-- SUMMARY + FAIL-CLOSED
-- ============================================================================
DO $$
DECLARE
    v_total INT;
    v_pass INT;
    v_fail INT;
    v_defer INT;
    v_fail_list TEXT;
    v_expected INT := 24;
    v_missing TEXT;
    v_extra TEXT;
    v_unique_count INT;
BEGIN
    SELECT count(*) INTO v_total FROM _test_results;
    SELECT count(DISTINCT test_id) INTO v_unique_count FROM _test_results;
    SELECT count(*) INTO v_pass FROM _test_results WHERE status = 'PASS';
    SELECT count(*) INTO v_fail FROM _test_results WHERE status = 'FAIL';
    SELECT count(*) INTO v_defer FROM _test_results WHERE status = 'DEFERRED';

    SELECT string_agg(test_id || ': ' || COALESCE(note, '(no note)'), E'\n') INTO v_fail_list
    FROM _test_results WHERE status != 'PASS';

    -- Missing + extra case detection (Codex vòng 4 mục 5)
    WITH expected(id) AS (
        VALUES ('A1'),('A2'),('A3'),('A4'),('A5'),
               ('T1'),('T2'),('T3'),('T4'),('T5'),
               ('X1'),('X2'),('X3'),('X4'),('X5'),('X6'),
               ('I1'),('I2'),('I3'),('I4'),
               ('L1'),('L2'),('L3'),
               ('F1')
    )
    SELECT string_agg(e.id, ',') INTO v_missing
    FROM expected e LEFT JOIN _test_results r ON r.test_id = e.id
    WHERE r.test_id IS NULL;

    WITH expected(id) AS (
        VALUES ('A1'),('A2'),('A3'),('A4'),('A5'),
               ('T1'),('T2'),('T3'),('T4'),('T5'),
               ('X1'),('X2'),('X3'),('X4'),('X5'),('X6'),
               ('I1'),('I2'),('I3'),('I4'),
               ('L1'),('L2'),('L3'),
               ('F1')
    )
    SELECT string_agg(r.test_id, ',') INTO v_extra
    FROM _test_results r LEFT JOIN expected e ON e.id = r.test_id
    WHERE e.id IS NULL;

    RAISE NOTICE '=== S2C3.5 Picker Integration Summary ===';
    RAISE NOTICE 'TOTAL=% UNIQUE=% PASS=% FAIL=% DEFERRED=%', v_total, v_unique_count, v_pass, v_fail, v_defer;
    IF v_missing IS NOT NULL THEN
        RAISE NOTICE 'Missing: %', v_missing;
    END IF;
    IF v_extra IS NOT NULL THEN
        RAISE NOTICE 'Extra (ngoài whitelist): %', v_extra;
    END IF;
    IF v_fail > 0 OR v_defer > 0 THEN
        RAISE NOTICE 'Non-PASS results:\n%', v_fail_list;
    END IF;

    -- Codex vòng 4 mục 5: fail-closed trên MỌI deviation
    IF v_total != v_expected
       OR v_unique_count != v_expected
       OR v_fail > 0
       OR v_defer > 0
       OR v_missing IS NOT NULL
       OR v_extra IS NOT NULL THEN
        RAISE EXCEPTION 'Integration test did not fully PASS (total=%, unique=%, expected=%, fail=%, defer=%, missing=%, extra=%). Non-PASS: %',
            v_total, v_unique_count, v_expected, v_fail, v_defer,
            COALESCE(v_missing, 'none'), COALESCE(v_extra, 'none'),
            COALESCE(v_fail_list, 'none');
    END IF;
END $$;

-- ============================================================================
-- POST-ROLLBACK CHECK (via NOTICE in transaction before ROLLBACK)
-- Row counts compared via _pre_counts vs current state.
-- ============================================================================
DO $$
DECLARE
    r RECORD;
BEGIN
    RAISE NOTICE '=== Fixture row delta (pre-ROLLBACK) ===';
    FOR r IN
        SELECT tbl, cnt AS pre_cnt FROM _pre_counts
    LOOP
        -- Chỉ in pre vs post sau ROLLBACK (phải chạy riêng sau khi ROLLBACK)
        RAISE NOTICE '  % pre_cnt=%', r.tbl, r.pre_cnt;
    END LOOP;
END $$;

ROLLBACK;
