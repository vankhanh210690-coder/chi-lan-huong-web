--------------------------------------------------------------------------------
-- S2C1 integration test suite (Codex S2C1 vòng 1)
--
-- CHƯA CHẠY. Chờ Codex nghiệm thu migration 006 và cho phép apply lên
-- Supabase dev `chi-lan-huong-web-dev` (ref uumqymwawytbfmiryqeo).
--
-- Toàn bộ trong 1 transaction BEGIN/ROLLBACK. Fail-closed 3-way
-- (PASS/FAIL/DEFERRED). Không có FAIL: script chạy tới ROLLBACK cuối.
-- Có FAIL: RAISE EXCEPTION đưa transaction sang aborted và ROLLBACK.
--
-- Không tạo tài khoản Auth thật. Fixture profiles + classes + memberships
-- được INSERT trực tiếp trong transaction (đường ghi hệ thống, không phải
-- giao diện) — mọi bản ghi mất khi rollback.
--
-- Bao phủ theo Codex mục 10:
--   Schema: 3 bảng tồn tại, FK/index/CHECK, RLS ENABLE+FORCE, owner+grants,
--           anon 0 quyền, authenticated 0 quyền ghi trực tiếp.
--   Admin: đọc mọi lesson/permission; không ghi trực tiếp.
--   Teacher: đọc lesson mình tạo, đọc permission phạm vi mình quản lý,
--            không ghi trực tiếp, teacher không phụ trách lớp thì 0 quyền.
--   Student: đọc lesson qua LCP + LUP active, không đọc lesson lớp khác,
--            không đọc LUP của student khác, membership inactive/permission
--            revoked/lesson archived làm mất quyền, 2 quyền chồng lấp OK.
--   Anonymous: đọc 0 dòng, ghi 0 dòng.
--   Toàn vẹn: URL scheme, skill speaking, title/slug rỗng, immutable
--            created_by/granted_by, permission role/target sai, duplicate
--            active, timestamps.
--   Rollback: fixture sạch, function/table production còn nguyên.
--------------------------------------------------------------------------------

BEGIN;

CREATE TEMP TABLE _test_results (
    test_id  TEXT PRIMARY KEY,
    status   TEXT NOT NULL CHECK (status IN ('PASS','FAIL','DEFERRED')),
    note     TEXT
) ON COMMIT DROP;

-- Codex vòng 4: pg_temp.* dùng SECURITY DEFINER để ghi _test_results được
-- bất kể role của caller (anon/authenticated cũng gọi qua trong khối SET
-- LOCAL role). Không tăng attack surface vì pg_temp bị drop khi transaction
-- kết thúc.
CREATE OR REPLACE FUNCTION pg_temp.rec(p_id TEXT, p_status TEXT, p_note TEXT DEFAULT NULL)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER AS $$
BEGIN
    INSERT INTO _test_results (test_id, status, note) VALUES (p_id, p_status, p_note)
    ON CONFLICT (test_id) DO UPDATE SET status = EXCLUDED.status, note = EXCLUDED.note;
END;
$$;
CREATE OR REPLACE FUNCTION pg_temp.pass(p_id TEXT, p_note TEXT DEFAULT NULL)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER AS $$
BEGIN PERFORM pg_temp.rec(p_id, 'PASS', p_note); END; $$;
CREATE OR REPLACE FUNCTION pg_temp.fail(p_id TEXT, p_note TEXT DEFAULT NULL)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER AS $$
BEGIN PERFORM pg_temp.rec(p_id, 'FAIL', p_note); END; $$;
CREATE OR REPLACE FUNCTION pg_temp.defer(p_id TEXT, p_note TEXT DEFAULT NULL)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER AS $$
BEGIN PERFORM pg_temp.rec(p_id, 'DEFERRED', p_note); END; $$;

-- Cấp EXECUTE + USAGE cho anon/authenticated (transaction-scoped, không
-- ảnh hưởng production sau ROLLBACK). Cần cả USAGE trên pg_temp_* schema
-- (schema owner sẽ được suy ra bằng cách gọi function pg_my_temp_schema()).
DO $$
DECLARE
    v_schema TEXT := (SELECT nspname FROM pg_namespace WHERE oid = pg_my_temp_schema());
BEGIN
    EXECUTE format('GRANT USAGE ON SCHEMA %I TO anon, authenticated', v_schema);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %I.rec(TEXT, TEXT, TEXT), %I.pass(TEXT, TEXT), %I.fail(TEXT, TEXT), %I.defer(TEXT, TEXT) TO anon, authenticated',
                   v_schema, v_schema, v_schema, v_schema);
END $$;

-- Mốc thời gian bắt đầu test (Codex S2B1 vòng 4 — dùng
-- `transaction_timestamp()`, KHÔNG dùng `clock_timestamp()` để đồng bộ
-- với `audit_logs.created_at DEFAULT now()`).
CREATE TEMP TABLE _test_epoch (
    marker      TEXT PRIMARY KEY,
    started_at  TIMESTAMPTZ NOT NULL
) ON COMMIT DROP;
INSERT INTO _test_epoch VALUES ('s2c1', transaction_timestamp());

-- Fixture UUID cố định để dễ trace nếu có FAIL.
DO $$
DECLARE
    v_admin_a   UUID := '11111111-1111-1111-1111-111111111111';
    v_teacher_1 UUID := '22222222-2222-2222-2222-222222222222';
    v_teacher_2 UUID := '33333333-3333-3333-3333-333333333333';
    -- Teacher 3: KHÔNG phụ trách lớp nào, KHÔNG là creator của lesson nào —
    -- dùng cho TS3 (Codex vòng 3 mục II — negative test out-of-scope teacher).
    v_teacher_3 UUID := '77777777-7777-7777-7777-777777777777';
    v_student_a UUID := '44444444-4444-4444-4444-444444444444';
    v_student_b UUID := '55555555-5555-5555-5555-555555555555';
    v_student_locked UUID := '66666666-6666-6666-6666-666666666666';

    v_class_1   UUID := 'a1111111-1111-1111-1111-111111111111';
    v_class_2   UUID := 'a2222222-2222-2222-2222-222222222222';
    v_class_archived UUID := 'a3333333-3333-3333-3333-333333333333';

    v_lesson_1  UUID := 'b1111111-1111-1111-1111-111111111111';
    v_lesson_2  UUID := 'b2222222-2222-2222-2222-222222222222';
    v_lesson_archived UUID := 'b3333333-3333-3333-3333-333333333333';

    v_lcp_1     UUID;
    v_lup_a     UUID;
    v_temp_id   UUID;   -- dùng cho fixture UUID
    v_fn_oid    OID;    -- dùng cho vòng lặp pg_proc.oid
    v_count     INT;
    v_msg       TEXT;
    v_state     TEXT;
BEGIN

-- =============================================================================
-- SETUP FIXTURES
-- =============================================================================

-- auth.users (đủ để FK profiles thoả) — INSERT bằng owner
INSERT INTO auth.users (id, instance_id, email, encrypted_password, aud, role, created_at, updated_at)
VALUES
    (v_admin_a,   '00000000-0000-0000-0000-000000000000', 'admin@test.local',   '', 'authenticated', 'authenticated', now(), now()),
    (v_teacher_1, '00000000-0000-0000-0000-000000000000', 'teacher1@test.local','', 'authenticated', 'authenticated', now(), now()),
    (v_teacher_2, '00000000-0000-0000-0000-000000000000', 'teacher2@test.local','', 'authenticated', 'authenticated', now(), now()),
    (v_teacher_3, '00000000-0000-0000-0000-000000000000', 'teacher3@test.local','', 'authenticated', 'authenticated', now(), now()),
    (v_student_a, '00000000-0000-0000-0000-000000000000', 'student_a@test.local','', 'authenticated', 'authenticated', now(), now()),
    (v_student_b, '00000000-0000-0000-0000-000000000000', 'student_b@test.local','', 'authenticated', 'authenticated', now(), now()),
    (v_student_locked, '00000000-0000-0000-0000-000000000000', 'student_locked@test.local','', 'authenticated', 'authenticated', now(), now())
ON CONFLICT (id) DO NOTHING;

-- profiles (trigger `on_auth_user_created` sẽ tạo bản ghi role='student';
-- ta UPDATE để đặt role/is_active mong muốn).
UPDATE public.profiles SET role='admin',   is_active=true,  full_name='Admin A'   WHERE id=v_admin_a;
UPDATE public.profiles SET role='teacher', is_active=true,  full_name='Teacher 1' WHERE id=v_teacher_1;
UPDATE public.profiles SET role='teacher', is_active=true,  full_name='Teacher 2' WHERE id=v_teacher_2;
UPDATE public.profiles SET role='teacher', is_active=true,  full_name='Teacher 3' WHERE id=v_teacher_3;
UPDATE public.profiles SET role='student', is_active=true,  full_name='Student A' WHERE id=v_student_a;
UPDATE public.profiles SET role='student', is_active=true,  full_name='Student B' WHERE id=v_student_b;
UPDATE public.profiles SET role='student', is_active=false, full_name='Student Locked' WHERE id=v_student_locked;

-- classes
INSERT INTO public.classes (id, code, name, status, created_by) VALUES
    (v_class_1, 'S2C1-C1', 'Class 1', 'active',   v_admin_a),
    (v_class_2, 'S2C1-C2', 'Class 2', 'active',   v_admin_a);
-- Class archived — bảng `classes` (migration 004) chỉ có cột `status`, không
-- có `archived_at`. Insert active rồi UPDATE archived.
INSERT INTO public.classes (id, code, name, status, created_by) VALUES
    (v_class_archived, 'S2C1-CA', 'Class Archived', 'active', v_admin_a);
UPDATE public.classes SET status='archived' WHERE id = v_class_archived;

-- class_memberships
--  teacher_1 phụ trách class_1
--  student_a trong class_1
--  student_b trong class_2
INSERT INTO public.class_memberships (class_id, user_id, membership_role, status, created_by) VALUES
    (v_class_1, v_teacher_1, 'teacher', 'active', v_admin_a),
    (v_class_1, v_student_a, 'student', 'active', v_admin_a),
    (v_class_2, v_student_b, 'student', 'active', v_admin_a);

-- =============================================================================
-- H1. Schema tồn tại đúng cấu trúc
-- =============================================================================
SELECT COUNT(*) INTO v_count FROM information_schema.tables
 WHERE table_schema='public' AND table_name IN ('lessons','lesson_class_permissions','lesson_user_permissions');
IF v_count = 3 THEN PERFORM pg_temp.pass('H1_TABLES','3 bảng tồn tại');
ELSE PERFORM pg_temp.fail('H1_TABLES', format('found %s tables', v_count)); END IF;

-- RLS enable + force
SELECT COUNT(*) INTO v_count FROM pg_class
 WHERE relnamespace = 'public'::regnamespace
   AND relname IN ('lessons','lesson_class_permissions','lesson_user_permissions')
   AND relrowsecurity = TRUE
   AND relforcerowsecurity = TRUE;
IF v_count = 3 THEN PERFORM pg_temp.pass('H1_RLS_ENABLE_FORCE');
ELSE PERFORM pg_temp.fail('H1_RLS_ENABLE_FORCE', format('found %s tables with RLS+FORCE', v_count)); END IF;

-- Partial unique index active
SELECT COUNT(*) INTO v_count FROM pg_indexes
 WHERE schemaname='public'
   AND indexname IN ('lcp_unique_active_pair','lup_unique_active_pair','lessons_slug_lower_key');
IF v_count = 3 THEN PERFORM pg_temp.pass('H1_UNIQUE_INDEXES');
ELSE PERFORM pg_temp.fail('H1_UNIQUE_INDEXES', format('found %s indexes', v_count)); END IF;

-- Trigger validate
SELECT COUNT(*) INTO v_count FROM pg_trigger
 WHERE tgname IN ('lessons_validate_creator','lessons_touch_updated_at','lcp_validate','lup_validate')
   AND NOT tgisinternal;
IF v_count = 4 THEN PERFORM pg_temp.pass('H1_TRIGGERS');
ELSE PERFORM pg_temp.fail('H1_TRIGGERS', format('found %s triggers', v_count)); END IF;

-- H1_FUNCTION_COUNT (Codex vòng 4 mục 2.1): đếm CHÍNH XÁC số function tồn tại.
-- Trước đó H1_HELPER_PUBLIC_LEAK dùng vòng FOR ... LOOP nên nếu function bị
-- thiếu, vòng lặp chỉ duyệt qua function tồn tại (không FAIL). Ta phải đếm
-- riêng: 3 helper + 4 trigger = 7 tất cả phải hiện diện.
DECLARE
    v_helper_count INT;
    v_trigger_count INT;
    v_names TEXT;
BEGIN
    SELECT COUNT(*) INTO v_helper_count FROM pg_proc p
      JOIN pg_namespace n ON n.oid = p.pronamespace
     WHERE n.nspname = 'public'
       AND p.proname IN ('is_lesson_creator','can_current_user_view_lesson','is_teacher_of_student');

    SELECT COUNT(*) INTO v_trigger_count FROM pg_proc p
      JOIN pg_namespace n ON n.oid = p.pronamespace
     WHERE n.nspname = 'public'
       AND p.proname IN ('tg_validate_lesson_creator','tg_validate_lcp','tg_validate_lup','tg_lessons_touch_updated_at');

    IF v_helper_count = 3 AND v_trigger_count = 4 THEN
        PERFORM pg_temp.pass('H1_FUNCTION_COUNT','3 helper + 4 trigger = 7 function tồn tại');
    ELSE
        SELECT string_agg(name || '?', ',') INTO v_names
          FROM (VALUES
              ('is_lesson_creator'),('can_current_user_view_lesson'),('is_teacher_of_student'),
              ('tg_validate_lesson_creator'),('tg_validate_lcp'),('tg_validate_lup'),
              ('tg_lessons_touch_updated_at')
          ) AS req(name)
         WHERE NOT EXISTS (
             SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
              WHERE n.nspname = 'public' AND p.proname = req.name
         );
        PERFORM pg_temp.fail('H1_FUNCTION_COUNT',
            format('helper=%s (kỳ vọng 3) trigger=%s (kỳ vọng 4). Thiếu: %s',
                v_helper_count, v_trigger_count, COALESCE(v_names, '(không có)')));
    END IF;
END;

-- Codex vòng 3 mục IV: H1 kiểm ĐỦ 3 helper + 4 trigger function = 7 function.
-- Trước vòng 3 chỉ sweep 2 helper — thiếu `is_teacher_of_student` (vòng 2).

-- H1_HELPER_PUBLIC_LEAK: 3 helper không cấp EXECUTE cho PUBLIC/anon.
FOR v_fn_oid IN
    SELECT p.oid FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
     WHERE n.nspname='public'
       AND p.proname IN ('is_lesson_creator','can_current_user_view_lesson','is_teacher_of_student')
LOOP
    IF EXISTS (
        SELECT 1 FROM pg_proc pp
          CROSS JOIN LATERAL aclexplode(COALESCE(pp.proacl, acldefault('f', pp.proowner))) ax
         WHERE pp.oid = v_fn_oid
           AND ax.grantee = 0 AND ax.privilege_type = 'EXECUTE'
    ) THEN
        PERFORM pg_temp.fail('H1_HELPER_PUBLIC_LEAK', format('%s cấp EXECUTE cho PUBLIC', v_fn_oid::regprocedure));
    END IF;
    -- anon cũng không được EXECUTE
    IF EXISTS (
        SELECT 1 FROM pg_proc pp
          CROSS JOIN LATERAL aclexplode(COALESCE(pp.proacl, acldefault('f', pp.proowner))) ax
         WHERE pp.oid = v_fn_oid
           AND ax.grantee = 'anon'::regrole::oid AND ax.privilege_type = 'EXECUTE'
    ) THEN
        PERFORM pg_temp.fail('H1_HELPER_PUBLIC_LEAK', format('%s cấp EXECUTE cho anon', v_fn_oid::regprocedure));
    END IF;
END LOOP;
IF NOT EXISTS (SELECT 1 FROM _test_results WHERE test_id='H1_HELPER_PUBLIC_LEAK' AND status='FAIL')
   THEN PERFORM pg_temp.pass('H1_HELPER_PUBLIC_LEAK','3 helper không cấp PUBLIC/anon'); END IF;

-- H1_HELPER_AUTH_EXEC (Codex vòng 3 mục IV): authenticated có EXECUTE trên
-- ĐÚNG 3 helper được phép. Trigger function KHÔNG grant.
FOR v_fn_oid IN
    SELECT p.oid FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
     WHERE n.nspname='public'
       AND p.proname IN ('is_lesson_creator','can_current_user_view_lesson','is_teacher_of_student')
LOOP
    IF NOT EXISTS (
        SELECT 1 FROM pg_proc pp
          CROSS JOIN LATERAL aclexplode(COALESCE(pp.proacl, acldefault('f', pp.proowner))) ax
         WHERE pp.oid = v_fn_oid
           AND ax.grantee = 'authenticated'::regrole::oid
           AND ax.privilege_type = 'EXECUTE'
    ) THEN
        PERFORM pg_temp.fail('H1_HELPER_AUTH_EXEC', format('%s KHÔNG cấp EXECUTE cho authenticated', v_fn_oid::regprocedure));
    END IF;
END LOOP;
-- Trigger function KHÔNG được cấp EXECUTE cho authenticated (chúng chạy nội bộ).
FOR v_fn_oid IN
    SELECT p.oid FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
     WHERE n.nspname='public'
       AND p.proname IN ('tg_validate_lesson_creator','tg_validate_lcp','tg_validate_lup',
                         'tg_lessons_touch_updated_at')
LOOP
    IF EXISTS (
        SELECT 1 FROM pg_proc pp
          CROSS JOIN LATERAL aclexplode(COALESCE(pp.proacl, acldefault('f', pp.proowner))) ax
         WHERE pp.oid = v_fn_oid
           AND ax.grantee IN (0, 'anon'::regrole::oid, 'authenticated'::regrole::oid)
           AND ax.privilege_type = 'EXECUTE'
    ) THEN
        PERFORM pg_temp.fail('H1_HELPER_AUTH_EXEC', format('trigger %s bị cấp EXECUTE cho PUBLIC/anon/authenticated', v_fn_oid::regprocedure));
    END IF;
END LOOP;
IF NOT EXISTS (SELECT 1 FROM _test_results WHERE test_id='H1_HELPER_AUTH_EXEC' AND status='FAIL')
   THEN PERFORM pg_temp.pass('H1_HELPER_AUTH_EXEC','3 helper GRANT authenticated + 4 trigger không grant'); END IF;

-- H1_SECDEF_SEARCH_PATH (Codex vòng 3 mục IV): 7 function = 3 helper + 4 trigger
-- phải có prosecdef=TRUE + search_path=public, pg_catalog.
FOR v_fn_oid IN
    SELECT p.oid FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
     WHERE n.nspname='public'
       AND p.proname IN ('is_lesson_creator','can_current_user_view_lesson','is_teacher_of_student',
                         'tg_validate_lesson_creator','tg_validate_lcp','tg_validate_lup',
                         'tg_lessons_touch_updated_at')
LOOP
    IF NOT EXISTS (
        SELECT 1 FROM pg_proc pp
         WHERE pp.oid = v_fn_oid
           AND pp.prosecdef = TRUE
           AND EXISTS (SELECT 1 FROM unnest(pp.proconfig) c WHERE c = 'search_path=public, pg_catalog')
    ) THEN
        PERFORM pg_temp.fail('H1_SECDEF_SEARCH_PATH', format('%s thiếu SECURITY DEFINER hoặc search_path', v_fn_oid::regprocedure));
    END IF;
END LOOP;
IF NOT EXISTS (SELECT 1 FROM _test_results WHERE test_id='H1_SECDEF_SEARCH_PATH' AND status='FAIL')
   THEN PERFORM pg_temp.pass('H1_SECDEF_SEARCH_PATH','7 function đúng chuẩn (3 helper + 4 trigger)'); END IF;

-- =============================================================================
-- SETUP LESSONS + PERMISSIONS (từ session admin/teacher, đường ghi hệ thống)
-- =============================================================================
INSERT INTO public.lessons (id, title, slug, skill, source_url, created_by, status)
VALUES
    (v_lesson_1, 'Lesson 1', 'lesson-1', 'writing', 'https://example.test/lesson-1', v_teacher_1, 'active'),
    (v_lesson_2, 'Lesson 2', 'lesson-2', 'reading', 'https://example.test/lesson-2', v_teacher_2, 'active');

-- Fix Codex vòng 2 mục II: KHÔNG INSERT trực tiếp status='archived'
-- (trigger tg_validate_lesson_creator sẽ RAISE 'Không tạo bài giảng ở
-- trạng thái archived'). Cách đúng theo lifecycle: tạo active rồi
-- UPDATE archived để trigger tự set archived_at.
INSERT INTO public.lessons (id, title, slug, skill, source_url, created_by, status)
VALUES
    (v_lesson_archived, 'Lesson Archived', 'lesson-archived', 'grammar', 'https://example.test/archived', v_teacher_1, 'active');
UPDATE public.lessons SET status='archived' WHERE id = v_lesson_archived;
-- H_SETUP_ARCHIVE_LIFECYCLE (Codex vòng 3 mục V): case thật, PASS khi archived
-- lesson được tạo qua active → archived VÀ archived_at do trigger đặt.
-- Trước vòng 3 đây là SETUP_ARCHIVE_LIFECYCLE chỉ ghi khi FAIL — Codex flag.
IF EXISTS (
    SELECT 1 FROM public.lessons
     WHERE id = v_lesson_archived
       AND status = 'archived'
       AND archived_at IS NOT NULL
) THEN
    PERFORM pg_temp.pass('H_SETUP_ARCHIVE_LIFECYCLE');
ELSE
    PERFORM pg_temp.fail('H_SETUP_ARCHIVE_LIFECYCLE',
        'archived_at không được trigger đặt sau UPDATE');
END IF;

-- LCP: lesson_1 mở cho class_1 (student_a thấy được)
INSERT INTO public.lesson_class_permissions (lesson_id, class_id, granted_by)
VALUES (v_lesson_1, v_class_1, v_teacher_1) RETURNING id INTO v_lcp_1;

-- LUP: lesson_2 mở cá nhân cho student_a (chồng lấp trong 1 số case)
INSERT INTO public.lesson_user_permissions (lesson_id, user_id, granted_by)
VALUES (v_lesson_2, v_student_a, v_teacher_2) RETURNING id INTO v_lup_a;

-- =============================================================================
-- H2. Anonymous đọc 0 dòng qua RLS (Codex vòng 3 mục V — mỗi test_id có
-- đúng một trạng thái. Nếu 1 SELECT RAISE do RLS/GRANT thì cả 3 case
-- coi như PASS cùng ý nghĩa "anon 0 quyền").
SET LOCAL role anon;
DECLARE
    v_h2_lessons INT;
    v_h2_lcp     INT;
    v_h2_lup     INT;
    v_h2_all_denied BOOLEAN := FALSE;
BEGIN
    BEGIN
        SELECT COUNT(*) INTO v_h2_lessons FROM public.lessons;
    EXCEPTION WHEN OTHERS THEN v_h2_all_denied := TRUE; v_h2_lessons := 0; END;
    BEGIN
        SELECT COUNT(*) INTO v_h2_lcp FROM public.lesson_class_permissions;
    EXCEPTION WHEN OTHERS THEN v_h2_all_denied := TRUE; v_h2_lcp := 0; END;
    BEGIN
        SELECT COUNT(*) INTO v_h2_lup FROM public.lesson_user_permissions;
    EXCEPTION WHEN OTHERS THEN v_h2_all_denied := TRUE; v_h2_lup := 0; END;

    IF v_h2_lessons = 0 THEN PERFORM pg_temp.pass('H2_ANON_LESSONS',
        CASE WHEN v_h2_all_denied THEN 'RLS/GRANT cấm SELECT anon' ELSE '0 rows' END);
    ELSE PERFORM pg_temp.fail('H2_ANON_LESSONS', format('%s rows', v_h2_lessons)); END IF;
    IF v_h2_lcp = 0 THEN PERFORM pg_temp.pass('H2_ANON_LCP',
        CASE WHEN v_h2_all_denied THEN 'RLS/GRANT cấm SELECT anon' ELSE '0 rows' END);
    ELSE PERFORM pg_temp.fail('H2_ANON_LCP', format('%s rows', v_h2_lcp)); END IF;
    IF v_h2_lup = 0 THEN PERFORM pg_temp.pass('H2_ANON_LUP',
        CASE WHEN v_h2_all_denied THEN 'RLS/GRANT cấm SELECT anon' ELSE '0 rows' END);
    ELSE PERFORM pg_temp.fail('H2_ANON_LUP', format('%s rows', v_h2_lup)); END IF;
END;
RESET role;

-- =============================================================================
-- H3. Anonymous và authenticated không ghi trực tiếp
-- =============================================================================
SET LOCAL role anon;
BEGIN
    INSERT INTO public.lessons (title, slug, skill, source_url, created_by)
    VALUES ('anon', 'anon', 'writing', 'https://example.test/x', v_teacher_1);
    PERFORM pg_temp.fail('H3_ANON_INSERT_LESSON', 'anon INSERT lessons thành công — sai');
EXCEPTION WHEN OTHERS THEN
    PERFORM pg_temp.pass('H3_ANON_INSERT_LESSON');
END;
RESET role;

SET LOCAL role authenticated;
PERFORM set_config('request.jwt.claim.sub', v_admin_a::text, TRUE);
BEGIN
    INSERT INTO public.lessons (title, slug, skill, source_url, created_by)
    VALUES ('authX', 'authx', 'writing', 'https://example.test/x', v_admin_a);
    PERFORM pg_temp.fail('H3_AUTH_INSERT_LESSON', 'authenticated INSERT trực tiếp — sai');
EXCEPTION WHEN OTHERS THEN
    PERFORM pg_temp.pass('H3_AUTH_INSERT_LESSON');
END;
BEGIN
    INSERT INTO public.lesson_class_permissions (lesson_id, class_id, granted_by)
    VALUES (v_lesson_1, v_class_1, v_admin_a);
    PERFORM pg_temp.fail('H3_AUTH_INSERT_LCP', 'authenticated INSERT LCP — sai');
EXCEPTION WHEN OTHERS THEN
    PERFORM pg_temp.pass('H3_AUTH_INSERT_LCP');
END;
BEGIN
    INSERT INTO public.lesson_user_permissions (lesson_id, user_id, granted_by)
    VALUES (v_lesson_2, v_student_b, v_admin_a);
    PERFORM pg_temp.fail('H3_AUTH_INSERT_LUP', 'authenticated INSERT LUP — sai');
EXCEPTION WHEN OTHERS THEN
    PERFORM pg_temp.pass('H3_AUTH_INSERT_LUP');
END;
RESET role;

-- =============================================================================
-- A. Admin đọc mọi lesson/permission
-- =============================================================================
SET LOCAL role authenticated;
PERFORM set_config('request.jwt.claim.sub', v_admin_a::text, TRUE);

SELECT COUNT(*) INTO v_count FROM public.lessons;
IF v_count >= 3 THEN PERFORM pg_temp.pass('A_ADMIN_LESSONS', format('%s', v_count));
ELSE PERFORM pg_temp.fail('A_ADMIN_LESSONS', format('%s', v_count)); END IF;

SELECT COUNT(*) INTO v_count FROM public.lesson_class_permissions;
IF v_count >= 1 THEN PERFORM pg_temp.pass('A_ADMIN_LCP');
ELSE PERFORM pg_temp.fail('A_ADMIN_LCP', format('%s', v_count)); END IF;

SELECT COUNT(*) INTO v_count FROM public.lesson_user_permissions;
IF v_count >= 1 THEN PERFORM pg_temp.pass('A_ADMIN_LUP');
ELSE PERFORM pg_temp.fail('A_ADMIN_LUP', format('%s', v_count)); END IF;

-- Admin thấy lesson archived
SELECT COUNT(*) INTO v_count FROM public.lessons WHERE status='archived';
IF v_count = 1 THEN PERFORM pg_temp.pass('A_ADMIN_SEE_ARCHIVED');
ELSE PERFORM pg_temp.fail('A_ADMIN_SEE_ARCHIVED', format('%s', v_count)); END IF;
RESET role;

-- =============================================================================
-- T. Teacher đọc đúng scope
-- =============================================================================
SET LOCAL role authenticated;
PERFORM set_config('request.jwt.claim.sub', v_teacher_1::text, TRUE);

-- Teacher 1 chỉ thấy lesson mình tạo (v_lesson_1 + v_lesson_archived)
SELECT COUNT(*) INTO v_count FROM public.lessons WHERE id IN (v_lesson_1, v_lesson_archived);
IF v_count = 2 THEN PERFORM pg_temp.pass('T_TEACHER_OWN_LESSONS');
ELSE PERFORM pg_temp.fail('T_TEACHER_OWN_LESSONS', format('%s', v_count)); END IF;

-- Teacher 1 KHÔNG thấy lesson_2 (của teacher_2)
SELECT COUNT(*) INTO v_count FROM public.lessons WHERE id = v_lesson_2;
IF v_count = 0 THEN PERFORM pg_temp.pass('T_TEACHER_NOT_SEE_OTHER');
ELSE PERFORM pg_temp.fail('T_TEACHER_NOT_SEE_OTHER'); END IF;

-- Teacher 1 thấy LCP của lesson_1 (mình tạo) và của class_1 (mình phụ trách)
SELECT COUNT(*) INTO v_count FROM public.lesson_class_permissions WHERE id = v_lcp_1;
IF v_count = 1 THEN PERFORM pg_temp.pass('T_TEACHER_LCP_OWN_CLASS');
ELSE PERFORM pg_temp.fail('T_TEACHER_LCP_OWN_CLASS'); END IF;

-- Teacher 2 KHÔNG thấy LCP của class_1 (không phụ trách + không tạo lesson đó)
PERFORM set_config('request.jwt.claim.sub', v_teacher_2::text, TRUE);
SELECT COUNT(*) INTO v_count FROM public.lesson_class_permissions WHERE id = v_lcp_1;
IF v_count = 0 THEN PERFORM pg_temp.pass('T_TEACHER2_NOT_SEE_OTHER_LCP');
ELSE PERFORM pg_temp.fail('T_TEACHER2_NOT_SEE_OTHER_LCP'); END IF;

-- Teacher 2 thấy LUP mình tạo
SELECT COUNT(*) INTO v_count FROM public.lesson_user_permissions WHERE id = v_lup_a;
IF v_count = 1 THEN PERFORM pg_temp.pass('T_TEACHER2_LUP_OWN');
ELSE PERFORM pg_temp.fail('T_TEACHER2_LUP_OWN'); END IF;

RESET role;

-- =============================================================================
-- S. Student đọc đúng
-- =============================================================================
SET LOCAL role authenticated;
PERFORM set_config('request.jwt.claim.sub', v_student_a::text, TRUE);

-- Student A có LCP qua class_1 → thấy lesson_1
-- Student A có LUP cho lesson_2 → thấy lesson_2
-- KHÔNG thấy lesson_archived (bị student không đọc archived)
SELECT COUNT(*) INTO v_count FROM public.lessons WHERE id IN (v_lesson_1, v_lesson_2);
IF v_count = 2 THEN PERFORM pg_temp.pass('S_STUDENT_A_SEE_BOTH_PATHS');
ELSE PERFORM pg_temp.fail('S_STUDENT_A_SEE_BOTH_PATHS', format('%s', v_count)); END IF;

SELECT COUNT(*) INTO v_count FROM public.lessons WHERE id = v_lesson_archived;
IF v_count = 0 THEN PERFORM pg_temp.pass('S_STUDENT_NOT_SEE_ARCHIVED');
ELSE PERFORM pg_temp.fail('S_STUDENT_NOT_SEE_ARCHIVED'); END IF;

-- Student A chỉ thấy LUP của chính mình
SELECT COUNT(*) INTO v_count FROM public.lesson_user_permissions WHERE user_id = v_student_a;
IF v_count = 1 THEN PERFORM pg_temp.pass('S_STUDENT_A_LUP_OWN');
ELSE PERFORM pg_temp.fail('S_STUDENT_A_LUP_OWN', format('%s', v_count)); END IF;
SELECT COUNT(*) INTO v_count FROM public.lesson_user_permissions WHERE user_id <> v_student_a;
IF v_count = 0 THEN PERFORM pg_temp.pass('S_STUDENT_A_LUP_NOT_OTHER');
ELSE PERFORM pg_temp.fail('S_STUDENT_A_LUP_NOT_OTHER', format('%s', v_count)); END IF;

-- Student B trong class_2 (không có LCP nào) → không thấy lesson nào
PERFORM set_config('request.jwt.claim.sub', v_student_b::text, TRUE);
SELECT COUNT(*) INTO v_count FROM public.lessons;
IF v_count = 0 THEN PERFORM pg_temp.pass('S_STUDENT_B_NO_LESSON');
ELSE PERFORM pg_temp.fail('S_STUDENT_B_NO_LESSON', format('%s', v_count)); END IF;

-- Student locked (inactive) → 0 quyền
PERFORM set_config('request.jwt.claim.sub', v_student_locked::text, TRUE);
SELECT COUNT(*) INTO v_count FROM public.lessons;
IF v_count = 0 THEN PERFORM pg_temp.pass('S_STUDENT_LOCKED_NO_LESSON');
ELSE PERFORM pg_temp.fail('S_STUDENT_LOCKED_NO_LESSON', format('%s', v_count)); END IF;
SELECT COUNT(*) INTO v_count FROM public.lesson_user_permissions;
IF v_count = 0 THEN PERFORM pg_temp.pass('S_STUDENT_LOCKED_NO_LUP');
ELSE PERFORM pg_temp.fail('S_STUDENT_LOCKED_NO_LUP'); END IF;

RESET role;

-- =============================================================================
-- OV. Quyền chồng lấp — revoke 1 đường vẫn còn đường kia
-- =============================================================================
-- Cấp LUP cho student_a lesson_1 (đã có LCP qua class_1)
INSERT INTO public.lesson_user_permissions (lesson_id, user_id, granted_by)
VALUES (v_lesson_1, v_student_a, v_teacher_1);

-- Revoke LCP → student_a vẫn thấy lesson_1 qua LUP
UPDATE public.lesson_class_permissions SET revoked_at = now(), revoked_by = v_teacher_1 WHERE id = v_lcp_1;
SET LOCAL role authenticated;
PERFORM set_config('request.jwt.claim.sub', v_student_a::text, TRUE);
SELECT COUNT(*) INTO v_count FROM public.lessons WHERE id = v_lesson_1;
IF v_count = 1 THEN PERFORM pg_temp.pass('OV_REVOKE_LCP_STILL_LUP');
ELSE PERFORM pg_temp.fail('OV_REVOKE_LCP_STILL_LUP', format('%s', v_count)); END IF;
RESET role;

-- Revoke luôn LUP → student_a mất quyền lesson_1
UPDATE public.lesson_user_permissions SET revoked_at = now(), revoked_by = v_teacher_1
 WHERE lesson_id = v_lesson_1 AND user_id = v_student_a AND revoked_at IS NULL;
SET LOCAL role authenticated;
PERFORM set_config('request.jwt.claim.sub', v_student_a::text, TRUE);
SELECT COUNT(*) INTO v_count FROM public.lessons WHERE id = v_lesson_1;
IF v_count = 0 THEN PERFORM pg_temp.pass('OV_REVOKE_BOTH_LOST');
ELSE PERFORM pg_temp.fail('OV_REVOKE_BOTH_LOST', format('%s', v_count)); END IF;
RESET role;

-- Cấp lại LCP sau khi đã revoke → OK (partial unique WHERE revoked_at IS NULL)
INSERT INTO public.lesson_class_permissions (lesson_id, class_id, granted_by)
VALUES (v_lesson_1, v_class_1, v_teacher_1);
SET LOCAL role authenticated;
PERFORM set_config('request.jwt.claim.sub', v_student_a::text, TRUE);
SELECT COUNT(*) INTO v_count FROM public.lessons WHERE id = v_lesson_1;
IF v_count = 1 THEN PERFORM pg_temp.pass('OV_REGRANT_LCP_OK');
ELSE PERFORM pg_temp.fail('OV_REGRANT_LCP_OK'); END IF;
RESET role;

-- =============================================================================
-- I. Toàn vẹn dữ liệu
-- =============================================================================
-- I1. URL HTTP bị chặn
BEGIN
    INSERT INTO public.lessons (title, slug, skill, source_url, created_by)
    VALUES ('bad http', 'bad-http', 'writing', 'http://example.test/x', v_teacher_1);
    PERFORM pg_temp.fail('I1_HTTP_URL', 'INSERT http:// thành công');
EXCEPTION WHEN check_violation THEN PERFORM pg_temp.pass('I1_HTTP_URL');
    WHEN others THEN PERFORM pg_temp.fail('I1_HTTP_URL', SQLERRM); END;

-- I2. URL javascript
BEGIN
    INSERT INTO public.lessons (title, slug, skill, source_url, created_by)
    VALUES ('bad js', 'bad-js', 'writing', 'javascript:alert(1)', v_teacher_1);
    PERFORM pg_temp.fail('I2_JS_URL','INSERT javascript: thành công');
EXCEPTION WHEN check_violation THEN PERFORM pg_temp.pass('I2_JS_URL');
    WHEN others THEN PERFORM pg_temp.fail('I2_JS_URL', SQLERRM); END;

-- I3. URL data:
BEGIN
    INSERT INTO public.lessons (title, slug, skill, source_url, created_by)
    VALUES ('bad data', 'bad-data', 'writing', 'data:text/html,<script>', v_teacher_1);
    PERFORM pg_temp.fail('I3_DATA_URL','INSERT data: thành công');
EXCEPTION WHEN check_violation THEN PERFORM pg_temp.pass('I3_DATA_URL');
    WHEN others THEN PERFORM pg_temp.fail('I3_DATA_URL', SQLERRM); END;

-- I4. URL file:
BEGIN
    INSERT INTO public.lessons (title, slug, skill, source_url, created_by)
    VALUES ('bad file', 'bad-file', 'writing', 'file:///etc/passwd', v_teacher_1);
    PERFORM pg_temp.fail('I4_FILE_URL','INSERT file: thành công');
EXCEPTION WHEN check_violation THEN PERFORM pg_temp.pass('I4_FILE_URL');
    WHEN others THEN PERFORM pg_temp.fail('I4_FILE_URL', SQLERRM); END;

-- I5. URL protocol-relative //
BEGIN
    INSERT INTO public.lessons (title, slug, skill, source_url, created_by)
    VALUES ('bad rel', 'bad-rel', 'writing', '//example.test/x', v_teacher_1);
    PERFORM pg_temp.fail('I5_PROTOCOL_REL','INSERT // thành công');
EXCEPTION WHEN check_violation THEN PERFORM pg_temp.pass('I5_PROTOCOL_REL');
    WHEN others THEN PERFORM pg_temp.fail('I5_PROTOCOL_REL', SQLERRM); END;

-- I6. URL credential user:pass@
BEGIN
    INSERT INTO public.lessons (title, slug, skill, source_url, created_by)
    VALUES ('bad cred', 'bad-cred', 'writing', 'https://user:pass@example.test/x', v_teacher_1);
    PERFORM pg_temp.fail('I6_URL_CREDENTIAL','INSERT https://user:pass@ thành công');
EXCEPTION WHEN check_violation THEN PERFORM pg_temp.pass('I6_URL_CREDENTIAL');
    WHEN others THEN PERFORM pg_temp.fail('I6_URL_CREDENTIAL', SQLERRM); END;

-- I7. Skill 'speaking' bị chặn
BEGIN
    INSERT INTO public.lessons (title, slug, skill, source_url, created_by)
    VALUES ('sp', 'sp', 'speaking', 'https://example.test/x', v_teacher_1);
    PERFORM pg_temp.fail('I7_SPEAKING','INSERT speaking thành công');
EXCEPTION WHEN check_violation THEN PERFORM pg_temp.pass('I7_SPEAKING');
    WHEN others THEN PERFORM pg_temp.fail('I7_SPEAKING', SQLERRM); END;

-- I8. Title trống hoặc có khoảng trắng đầu/cuối
BEGIN
    INSERT INTO public.lessons (title, slug, skill, source_url, created_by)
    VALUES ('  space-title  ', 'space-t', 'writing', 'https://example.test/x', v_teacher_1);
    PERFORM pg_temp.fail('I8_TITLE_SPACE','INSERT title có space thành công');
EXCEPTION WHEN check_violation THEN PERFORM pg_temp.pass('I8_TITLE_SPACE');
    WHEN others THEN PERFORM pg_temp.fail('I8_TITLE_SPACE', SQLERRM); END;

-- I9. Slug với ký tự lạ
BEGIN
    INSERT INTO public.lessons (title, slug, skill, source_url, created_by)
    VALUES ('t', 'Slug With Space', 'writing', 'https://example.test/x', v_teacher_1);
    PERFORM pg_temp.fail('I9_SLUG_CHARSET','INSERT slug có space thành công');
EXCEPTION WHEN check_violation THEN PERFORM pg_temp.pass('I9_SLUG_CHARSET');
    WHEN others THEN PERFORM pg_temp.fail('I9_SLUG_CHARSET', SQLERRM); END;

-- I10. created_by immutable
BEGIN
    UPDATE public.lessons SET created_by = v_teacher_2 WHERE id = v_lesson_1;
    PERFORM pg_temp.fail('I10_CREATED_BY_IMMUTABLE','UPDATE created_by thành công');
EXCEPTION WHEN check_violation THEN PERFORM pg_temp.pass('I10_CREATED_BY_IMMUTABLE');
    WHEN others THEN PERFORM pg_temp.fail('I10_CREATED_BY_IMMUTABLE', SQLERRM); END;

-- I11. INSERT LUP cho admin/teacher bị chặn
BEGIN
    INSERT INTO public.lesson_user_permissions (lesson_id, user_id, granted_by)
    VALUES (v_lesson_2, v_admin_a, v_teacher_2);
    PERFORM pg_temp.fail('I11_LUP_ADMIN','INSERT LUP cho admin thành công');
EXCEPTION WHEN check_violation THEN PERFORM pg_temp.pass('I11_LUP_ADMIN');
    WHEN others THEN PERFORM pg_temp.fail('I11_LUP_ADMIN', SQLERRM); END;

BEGIN
    INSERT INTO public.lesson_user_permissions (lesson_id, user_id, granted_by)
    VALUES (v_lesson_2, v_teacher_1, v_teacher_2);
    PERFORM pg_temp.fail('I11B_LUP_TEACHER','INSERT LUP cho teacher thành công');
EXCEPTION WHEN check_violation THEN PERFORM pg_temp.pass('I11B_LUP_TEACHER');
    WHEN others THEN PERFORM pg_temp.fail('I11B_LUP_TEACHER', SQLERRM); END;

-- I12. INSERT LUP cho student inactive bị chặn
BEGIN
    INSERT INTO public.lesson_user_permissions (lesson_id, user_id, granted_by)
    VALUES (v_lesson_2, v_student_locked, v_teacher_2);
    PERFORM pg_temp.fail('I12_LUP_INACTIVE','INSERT LUP cho student inactive thành công');
EXCEPTION WHEN check_violation THEN PERFORM pg_temp.pass('I12_LUP_INACTIVE');
    WHEN others THEN PERFORM pg_temp.fail('I12_LUP_INACTIVE', SQLERRM); END;

-- I13. INSERT LCP cho lesson archived bị chặn
BEGIN
    INSERT INTO public.lesson_class_permissions (lesson_id, class_id, granted_by)
    VALUES (v_lesson_archived, v_class_1, v_teacher_1);
    PERFORM pg_temp.fail('I13_LCP_LESSON_ARCHIVED','INSERT LCP cho lesson archived thành công');
EXCEPTION WHEN check_violation THEN PERFORM pg_temp.pass('I13_LCP_LESSON_ARCHIVED');
    WHEN others THEN PERFORM pg_temp.fail('I13_LCP_LESSON_ARCHIVED', SQLERRM); END;

-- I14. INSERT LCP cho class archived bị chặn
BEGIN
    INSERT INTO public.lesson_class_permissions (lesson_id, class_id, granted_by)
    VALUES (v_lesson_1, v_class_archived, v_teacher_1);
    PERFORM pg_temp.fail('I14_LCP_CLASS_ARCHIVED','INSERT LCP cho class archived thành công');
EXCEPTION WHEN check_violation THEN PERFORM pg_temp.pass('I14_LCP_CLASS_ARCHIVED');
    WHEN others THEN PERFORM pg_temp.fail('I14_LCP_CLASS_ARCHIVED', SQLERRM); END;

-- I15. granted_by immutable trên LCP
BEGIN
    UPDATE public.lesson_class_permissions SET granted_by = v_admin_a WHERE lesson_id = v_lesson_1 AND revoked_at IS NULL;
    PERFORM pg_temp.fail('I15_LCP_GRANTED_BY_IMMUTABLE','UPDATE granted_by thành công');
EXCEPTION WHEN check_violation THEN PERFORM pg_temp.pass('I15_LCP_GRANTED_BY_IMMUTABLE');
    WHEN others THEN PERFORM pg_temp.fail('I15_LCP_GRANTED_BY_IMMUTABLE', SQLERRM); END;

-- I16. Không cho unset revoked_at
INSERT INTO public.lesson_class_permissions (lesson_id, class_id, granted_by)
VALUES (v_lesson_2, v_class_2, v_teacher_2) RETURNING id INTO v_temp_id;
UPDATE public.lesson_class_permissions SET revoked_at = now(), revoked_by = v_teacher_2 WHERE id = v_temp_id;
BEGIN
    UPDATE public.lesson_class_permissions SET revoked_at = NULL, revoked_by = NULL WHERE id = v_temp_id;
    PERFORM pg_temp.fail('I16_UNSET_REVOKED','UPDATE unset revoked_at thành công');
EXCEPTION WHEN check_violation THEN PERFORM pg_temp.pass('I16_UNSET_REVOKED');
    WHEN others THEN PERFORM pg_temp.fail('I16_UNSET_REVOKED', SQLERRM); END;

-- I17. Duplicate active LCP bị chặn
BEGIN
    INSERT INTO public.lesson_class_permissions (lesson_id, class_id, granted_by)
    VALUES (v_lesson_1, v_class_1, v_teacher_1);
    PERFORM pg_temp.fail('I17_DUP_ACTIVE_LCP','INSERT trùng active thành công');
EXCEPTION WHEN unique_violation THEN PERFORM pg_temp.pass('I17_DUP_ACTIVE_LCP');
    WHEN others THEN PERFORM pg_temp.fail('I17_DUP_ACTIVE_LCP', SQLERRM); END;

-- I18. Un-archive trực tiếp UPDATE bị chặn
BEGIN
    UPDATE public.lessons SET status = 'active', archived_at = NULL WHERE id = v_lesson_archived;
    PERFORM pg_temp.fail('I18_UNARCHIVE_LESSON','UPDATE un-archive thành công');
EXCEPTION WHEN check_violation THEN PERFORM pg_temp.pass('I18_UNARCHIVE_LESSON');
    WHEN others THEN PERFORM pg_temp.fail('I18_UNARCHIVE_LESSON', SQLERRM); END;

-- =============================================================================
-- R. Revoke fields immutable sau lần revoke đầu (Codex vòng 2 mục III)
-- =============================================================================
-- Setup: tạo LCP + LUP mới, revoke, rồi thử sửa.
DECLARE
    v_r_lcp UUID;
    v_r_lup UUID;
    v_r_ts  TIMESTAMPTZ;
BEGIN
    -- Tạo lesson mới cho R block để tránh xung đột với case OV trước đó
    INSERT INTO public.lessons (title, slug, skill, source_url, created_by)
    VALUES ('R Lesson', 'r-lesson', 'writing', 'https://example.test/r', v_teacher_1)
    RETURNING id INTO v_temp_id;

    -- LCP + LUP mới → revoke ngay
    INSERT INTO public.lesson_class_permissions (lesson_id, class_id, granted_by)
    VALUES (v_temp_id, v_class_1, v_teacher_1) RETURNING id INTO v_r_lcp;
    INSERT INTO public.lesson_user_permissions (lesson_id, user_id, granted_by)
    VALUES (v_temp_id, v_student_a, v_teacher_1) RETURNING id INTO v_r_lup;

    UPDATE public.lesson_class_permissions
       SET revoked_at = now(), revoked_by = v_teacher_1 WHERE id = v_r_lcp;
    UPDATE public.lesson_user_permissions
       SET revoked_at = now(), revoked_by = v_teacher_1 WHERE id = v_r_lup;

    SELECT revoked_at INTO v_r_ts FROM public.lesson_class_permissions WHERE id = v_r_lcp;

    -- R1. LCP: đổi revoked_at khác giá trị → chặn
    BEGIN
        UPDATE public.lesson_class_permissions
           SET revoked_at = v_r_ts + INTERVAL '1 hour' WHERE id = v_r_lcp;
        PERFORM pg_temp.fail('R1_LCP_CHANGE_REVOKED_AT','Đổi revoked_at đã ghi thành công');
    EXCEPTION WHEN check_violation THEN PERFORM pg_temp.pass('R1_LCP_CHANGE_REVOKED_AT');
        WHEN others THEN PERFORM pg_temp.fail('R1_LCP_CHANGE_REVOKED_AT', SQLERRM); END;

    -- R2. LCP: đổi revoked_by sau khi đã revoke → chặn
    BEGIN
        UPDATE public.lesson_class_permissions SET revoked_by = v_teacher_2 WHERE id = v_r_lcp;
        PERFORM pg_temp.fail('R2_LCP_CHANGE_REVOKED_BY','Đổi revoked_by đã ghi thành công');
    EXCEPTION WHEN check_violation THEN PERFORM pg_temp.pass('R2_LCP_CHANGE_REVOKED_BY');
        WHEN others THEN PERFORM pg_temp.fail('R2_LCP_CHANGE_REVOKED_BY', SQLERRM); END;

    -- R3. LCP: unset revoked_at → chặn
    BEGIN
        UPDATE public.lesson_class_permissions
           SET revoked_at = NULL, revoked_by = NULL WHERE id = v_r_lcp;
        PERFORM pg_temp.fail('R3_LCP_UNSET_BOTH','Unset revoked_at/by thành công');
    EXCEPTION WHEN check_violation THEN PERFORM pg_temp.pass('R3_LCP_UNSET_BOTH');
        WHEN others THEN PERFORM pg_temp.fail('R3_LCP_UNSET_BOTH', SQLERRM); END;

    -- R4. LCP: chỉ unset revoked_by (giữ revoked_at) — vẫn phải chặn (immutable)
    BEGIN
        UPDATE public.lesson_class_permissions SET revoked_by = NULL WHERE id = v_r_lcp;
        PERFORM pg_temp.fail('R4_LCP_UNSET_REVOKED_BY','Unset revoked_by sau revoke thành công');
    EXCEPTION WHEN check_violation THEN PERFORM pg_temp.pass('R4_LCP_UNSET_REVOKED_BY');
        WHEN others THEN PERFORM pg_temp.fail('R4_LCP_UNSET_REVOKED_BY', SQLERRM); END;

    -- R5. LUP: đổi revoked_at khác giá trị → chặn
    BEGIN
        UPDATE public.lesson_user_permissions
           SET revoked_at = v_r_ts + INTERVAL '1 hour' WHERE id = v_r_lup;
        PERFORM pg_temp.fail('R5_LUP_CHANGE_REVOKED_AT','Đổi revoked_at LUP thành công');
    EXCEPTION WHEN check_violation THEN PERFORM pg_temp.pass('R5_LUP_CHANGE_REVOKED_AT');
        WHEN others THEN PERFORM pg_temp.fail('R5_LUP_CHANGE_REVOKED_AT', SQLERRM); END;

    -- R6. LUP: đổi revoked_by → chặn
    BEGIN
        UPDATE public.lesson_user_permissions SET revoked_by = v_admin_a WHERE id = v_r_lup;
        PERFORM pg_temp.fail('R6_LUP_CHANGE_REVOKED_BY','Đổi revoked_by LUP thành công');
    EXCEPTION WHEN check_violation THEN PERFORM pg_temp.pass('R6_LUP_CHANGE_REVOKED_BY');
        WHEN others THEN PERFORM pg_temp.fail('R6_LUP_CHANGE_REVOKED_BY', SQLERRM); END;

    -- R7. LUP: unset revoked_at → chặn
    BEGIN
        UPDATE public.lesson_user_permissions
           SET revoked_at = NULL, revoked_by = NULL WHERE id = v_r_lup;
        PERFORM pg_temp.fail('R7_LUP_UNSET_BOTH','Unset revoked_at/by LUP thành công');
    EXCEPTION WHEN check_violation THEN PERFORM pg_temp.pass('R7_LUP_UNSET_BOTH');
        WHEN others THEN PERFORM pg_temp.fail('R7_LUP_UNSET_BOTH', SQLERRM); END;

    -- R8. LCP + LUP: cấp lại bằng bản ghi MỚI sau revoke → OK (partial unique
    --     WHERE revoked_at IS NULL). Cả 2 bảng.
    BEGIN
        INSERT INTO public.lesson_class_permissions (lesson_id, class_id, granted_by)
        VALUES (v_temp_id, v_class_1, v_teacher_1);
        INSERT INTO public.lesson_user_permissions (lesson_id, user_id, granted_by)
        VALUES (v_temp_id, v_student_a, v_teacher_1);
        PERFORM pg_temp.pass('R8_REGRANT_AFTER_REVOKE');
    EXCEPTION WHEN others THEN
        PERFORM pg_temp.fail('R8_REGRANT_AFTER_REVOKE', SQLERRM);
    END;

    -- R9. Set revoked_at nhưng không set revoked_by → chặn (không đồng bộ)
    DECLARE v_r2 UUID;
    BEGIN
        INSERT INTO public.lesson_class_permissions (lesson_id, class_id, granted_by)
        VALUES (v_temp_id, v_class_2, v_teacher_1) RETURNING id INTO v_r2;
        BEGIN
            UPDATE public.lesson_class_permissions SET revoked_at = now() WHERE id = v_r2;
            PERFORM pg_temp.fail('R9_LCP_REVOKED_AT_WITHOUT_BY','Set revoked_at không revoked_by thành công');
        EXCEPTION WHEN check_violation THEN PERFORM pg_temp.pass('R9_LCP_REVOKED_AT_WITHOUT_BY');
            WHEN others THEN PERFORM pg_temp.fail('R9_LCP_REVOKED_AT_WITHOUT_BY', SQLERRM); END;
    END;
END;

-- =============================================================================
-- ARC. Archive server-set timestamp (Codex vòng 2 mục IV)
-- =============================================================================
DECLARE
    v_arc_lesson UUID;
    v_client_ts  TIMESTAMPTZ := timestamptz '2099-01-01 00:00:00+00';  -- giá trị tương lai giả
    v_stored_ts  TIMESTAMPTZ;
    v_before_ts  TIMESTAMPTZ;
    v_after_ts   TIMESTAMPTZ;
BEGIN
    INSERT INTO public.lessons (title, slug, skill, source_url, created_by)
    VALUES ('Arc Lesson', 'arc-lesson', 'writing', 'https://example.test/arc', v_teacher_1)
    RETURNING id INTO v_arc_lesson;

    v_before_ts := clock_timestamp();
    -- Client truyền archived_at giả (2099) khi archive → server phải overwrite bằng now().
    UPDATE public.lessons SET status = 'archived', archived_at = v_client_ts WHERE id = v_arc_lesson;
    v_after_ts := clock_timestamp();

    SELECT archived_at INTO v_stored_ts FROM public.lessons WHERE id = v_arc_lesson;

    -- ARC1: archived_at KHÔNG giữ giá trị client (2099).
    IF v_stored_ts IS DISTINCT FROM v_client_ts THEN
        PERFORM pg_temp.pass('ARC1_ARCHIVED_AT_NOT_CLIENT');
    ELSE
        PERFORM pg_temp.fail('ARC1_ARCHIVED_AT_NOT_CLIENT','Server giữ giá trị client giả');
    END IF;

    -- ARC2: archived_at do server đặt trong khoảng [before, after] của lời gọi UPDATE.
    IF v_stored_ts BETWEEN v_before_ts - INTERVAL '5 seconds' AND v_after_ts + INTERVAL '5 seconds' THEN
        PERFORM pg_temp.pass('ARC2_ARCHIVED_AT_SERVER_NOW');
    ELSE
        PERFORM pg_temp.fail('ARC2_ARCHIVED_AT_SERVER_NOW',
            format('archived_at %s ngoài khoảng cho phép [%s, %s]', v_stored_ts, v_before_ts, v_after_ts));
    END IF;

    -- ARC3: archived_at đã ghi là immutable — không được đổi khi vẫn archived.
    BEGIN
        UPDATE public.lessons SET archived_at = now() + INTERVAL '1 day' WHERE id = v_arc_lesson;
        PERFORM pg_temp.fail('ARC3_ARCHIVED_AT_IMMUTABLE','UPDATE archived_at đã ghi thành công');
    EXCEPTION WHEN check_violation THEN PERFORM pg_temp.pass('ARC3_ARCHIVED_AT_IMMUTABLE');
        WHEN others THEN PERFORM pg_temp.fail('ARC3_ARCHIVED_AT_IMMUTABLE', SQLERRM); END;
END;

-- =============================================================================
-- TS. Teacher xem LUP của student trong lớp mình (Codex vòng 2 mục V)
-- =============================================================================
-- Fixture bổ sung: LUP cho lesson_2 (creator teacher_2) → student_a
-- (đã có ở SETUP). Teacher_1 phụ trách class_1 chứa student_a — phải thấy
-- LUP này. Teacher_2 không phụ trách class_1 và không phải creator lesson
-- có LUP cho student_a khi test cross-check → không thấy.

-- TS1. Teacher_1 thấy LUP của student_a (dù lesson_2 do teacher_2 tạo).
SET LOCAL role authenticated;
PERFORM set_config('request.jwt.claim.sub', v_teacher_1::text, TRUE);
SELECT COUNT(*) INTO v_count FROM public.lesson_user_permissions
 WHERE user_id = v_student_a AND revoked_at IS NULL;
IF v_count >= 1 THEN PERFORM pg_temp.pass('TS1_TEACHER1_SEES_STUDENT_A_LUP');
ELSE PERFORM pg_temp.fail('TS1_TEACHER1_SEES_STUDENT_A_LUP', format('%s', v_count)); END IF;

-- TS2. Teacher_1 KHÔNG thấy LUP của student_b (Class 2, không phụ trách).
--     Cần fixture LUP cho student_b — tạo tạm.
RESET role;
DECLARE
    v_ts_lup_b UUID;
BEGIN
    -- lesson_2 do teacher_2 tạo; cấp LUP cho student_b từ teacher_2
    INSERT INTO public.lesson_user_permissions (lesson_id, user_id, granted_by)
    VALUES (v_lesson_2, v_student_b, v_teacher_2) RETURNING id INTO v_ts_lup_b;

    SET LOCAL role authenticated;
    PERFORM set_config('request.jwt.claim.sub', v_teacher_1::text, TRUE);
    SELECT COUNT(*) INTO v_count FROM public.lesson_user_permissions WHERE id = v_ts_lup_b;
    IF v_count = 0 THEN PERFORM pg_temp.pass('TS2_TEACHER1_NOT_SEE_STUDENT_B_LUP');
    ELSE PERFORM pg_temp.fail('TS2_TEACHER1_NOT_SEE_STUDENT_B_LUP', format('%s', v_count)); END IF;
    RESET role;
END;

-- TS3_OUT_OF_SCOPE_TEACHER_NOT_SEE_LUP (Codex vòng 3 mục II).
-- Teacher 3 (fixture mới vòng 3):
--   - active TRUE, role=teacher.
--   - KHÔNG phụ trách Class 1/Class 2 (không có membership teacher active).
--   - KHÔNG là creator của lesson_1/lesson_2/lesson_archived.
-- Mục tiêu: verify teacher_3 KHÔNG thấy LUP cụ thể (theo `id`) của
-- student_a trên lesson_2 (creator teacher_2).
-- KHÔNG dùng pass() để ghi chú; PASS chỉ khi COUNT = 0.
DECLARE
    v_ts3_lup_id UUID;
BEGIN
    -- Chuẩn bị: cấp LUP mới cho student_a trên lesson_2 (grantor teacher_2)
    -- nếu chưa có active. Không dùng ON CONFLICT DO NOTHING — cần id chắc chắn.
    SELECT id INTO v_ts3_lup_id FROM public.lesson_user_permissions
     WHERE lesson_id = v_lesson_2 AND user_id = v_student_a AND revoked_at IS NULL LIMIT 1;
    IF v_ts3_lup_id IS NULL THEN
        INSERT INTO public.lesson_user_permissions (lesson_id, user_id, granted_by)
        VALUES (v_lesson_2, v_student_a, v_teacher_2) RETURNING id INTO v_ts3_lup_id;
    END IF;

    SET LOCAL role authenticated;
    PERFORM set_config('request.jwt.claim.sub', v_teacher_3::text, TRUE);
    -- Kiểm SELECT theo id (assertion thật)
    SELECT COUNT(*) INTO v_count FROM public.lesson_user_permissions WHERE id = v_ts3_lup_id;
    IF v_count = 0 THEN
        PERFORM pg_temp.pass('TS3_OUT_OF_SCOPE_TEACHER_NOT_SEE_LUP');
    ELSE
        PERFORM pg_temp.fail('TS3_OUT_OF_SCOPE_TEACHER_NOT_SEE_LUP',
            format('teacher_3 thấy %s bản ghi LUP không thuộc scope', v_count));
    END IF;
    RESET role;
END;

-- TS4. Teacher_1 phụ trách Class 1 nhưng membership INACTIVE → không thấy.
DECLARE
    v_ts_mem_id UUID;
BEGIN
    -- Tạm inactive membership của teacher_1 tại Class 1
    UPDATE public.class_memberships SET status='inactive', ended_at=now()
     WHERE class_id = v_class_1 AND user_id = v_teacher_1 AND membership_role='teacher';

    SET LOCAL role authenticated;
    PERFORM set_config('request.jwt.claim.sub', v_teacher_1::text, TRUE);
    -- Không thấy LUP của student_a qua đường teacher_of_student
    -- (nhưng vẫn thấy LUP của lesson mình tạo nếu có — do đó chỉ đếm qua policy scope).
    -- Đặc biệt: LUP student_a với lesson_2 (teacher_2 tạo) — teacher_1 không phải
    -- creator → không thấy.
    SELECT COUNT(*) INTO v_count FROM public.lesson_user_permissions
     WHERE lesson_id = v_lesson_2 AND user_id = v_student_a;
    IF v_count = 0 THEN PERFORM pg_temp.pass('TS4_TEACHER_INACTIVE_MEMBER_NOT_SEE');
    ELSE PERFORM pg_temp.fail('TS4_TEACHER_INACTIVE_MEMBER_NOT_SEE', format('%s', v_count)); END IF;
    RESET role;

    -- Khôi phục
    UPDATE public.class_memberships SET status='active', ended_at=NULL
     WHERE class_id = v_class_1 AND user_id = v_teacher_1 AND membership_role='teacher';
END;

-- TS5. Student membership inactive → teacher không thấy LUP của student đó qua đường lớp.
DECLARE
BEGIN
    UPDATE public.class_memberships SET status='inactive', ended_at=now()
     WHERE class_id = v_class_1 AND user_id = v_student_a AND membership_role='student';

    SET LOCAL role authenticated;
    PERFORM set_config('request.jwt.claim.sub', v_teacher_1::text, TRUE);
    -- Cho lesson_2 (teacher_1 KHÔNG phải creator) — chỉ có 1 đường thấy = teacher_of_student
    -- Vì student_a inactive membership → 0.
    SELECT COUNT(*) INTO v_count FROM public.lesson_user_permissions
     WHERE lesson_id = v_lesson_2 AND user_id = v_student_a;
    IF v_count = 0 THEN PERFORM pg_temp.pass('TS5_STUDENT_INACTIVE_MEMBER_NOT_SEE');
    ELSE PERFORM pg_temp.fail('TS5_STUDENT_INACTIVE_MEMBER_NOT_SEE', format('%s', v_count)); END IF;
    RESET role;

    UPDATE public.class_memberships SET status='active', ended_at=NULL
     WHERE class_id = v_class_1 AND user_id = v_student_a AND membership_role='student';
END;

-- TS6. Class archived → teacher không thấy LUP của student qua đường lớp.
DECLARE
BEGIN
    -- Archive Class 1 (dùng trực tiếp UPDATE + trigger set archived_at của classes)
    -- Classes (migration 004) chỉ có cột `status`, không có `archived_at`.
    UPDATE public.classes SET status='archived' WHERE id = v_class_1;

    SET LOCAL role authenticated;
    PERFORM set_config('request.jwt.claim.sub', v_teacher_1::text, TRUE);
    SELECT COUNT(*) INTO v_count FROM public.lesson_user_permissions
     WHERE lesson_id = v_lesson_2 AND user_id = v_student_a;
    IF v_count = 0 THEN PERFORM pg_temp.pass('TS6_CLASS_ARCHIVED_NOT_SEE');
    ELSE PERFORM pg_temp.fail('TS6_CLASS_ARCHIVED_NOT_SEE', format('%s', v_count)); END IF;
    RESET role;

    -- Khôi phục cho các test khác
    UPDATE public.classes SET status='active' WHERE id = v_class_1;
END;

-- TS7_HELPER_GRANTS (Codex vòng 3 mục IV — gộp existence + grants).
-- Helper `is_teacher_of_student` tồn tại + PUBLIC/anon không EXECUTE +
-- authenticated có EXECUTE. Chỉ MỘT test_id.
DECLARE
    v_fn OID;
    v_pub_leak  BOOL;
    v_anon_leak BOOL;
    v_auth_ok   BOOL;
BEGIN
    SELECT p.oid INTO v_fn FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
     WHERE n.nspname = 'public' AND p.proname = 'is_teacher_of_student';
    IF v_fn IS NULL THEN
        PERFORM pg_temp.fail('TS7_HELPER_GRANTS','is_teacher_of_student không tồn tại');
    ELSE
        v_pub_leak := EXISTS (
            SELECT 1 FROM pg_proc pp
              CROSS JOIN LATERAL aclexplode(COALESCE(pp.proacl, acldefault('f', pp.proowner))) ax
             WHERE pp.oid = v_fn AND ax.grantee = 0 AND ax.privilege_type = 'EXECUTE'
        );
        v_anon_leak := EXISTS (
            SELECT 1 FROM pg_proc pp
              CROSS JOIN LATERAL aclexplode(COALESCE(pp.proacl, acldefault('f', pp.proowner))) ax
             WHERE pp.oid = v_fn AND ax.grantee = 'anon'::regrole::oid AND ax.privilege_type = 'EXECUTE'
        );
        v_auth_ok := EXISTS (
            SELECT 1 FROM pg_proc pp
              CROSS JOIN LATERAL aclexplode(COALESCE(pp.proacl, acldefault('f', pp.proowner))) ax
             WHERE pp.oid = v_fn AND ax.grantee = 'authenticated'::regrole::oid AND ax.privilege_type = 'EXECUTE'
        );
        IF NOT v_pub_leak AND NOT v_anon_leak AND v_auth_ok THEN
            PERFORM pg_temp.pass('TS7_HELPER_GRANTS','tồn tại + PUBLIC/anon 0 + authenticated EXECUTE');
        ELSE
            PERFORM pg_temp.fail('TS7_HELPER_GRANTS',
                format('pub_leak=%s anon_leak=%s auth_ok=%s', v_pub_leak, v_anon_leak, v_auth_ok));
        END IF;
    END IF;
END;

-- TS8_TARGET_PROFILE_INACTIVE (Codex vòng 3 mục III).
-- Target student có membership active nhưng profile.is_active chuyển FALSE.
-- Helper `is_teacher_of_student` phải kiểm trạng thái HIỆN TẠI của target
-- profile (không chỉ dựa vào cột `membership_role` của bảng
-- `class_memberships`). Teacher không được thấy LUP qua đường
-- teacher-of-student.
DECLARE
    v_ts8_lup_id UUID;
BEGIN
    -- Cấp LUP mới cho student_a trên lesson_2 (grantor teacher_2) nếu chưa có.
    SELECT id INTO v_ts8_lup_id FROM public.lesson_user_permissions
     WHERE lesson_id = v_lesson_2 AND user_id = v_student_a AND revoked_at IS NULL LIMIT 1;
    IF v_ts8_lup_id IS NULL THEN
        INSERT INTO public.lesson_user_permissions (lesson_id, user_id, granted_by)
        VALUES (v_lesson_2, v_student_a, v_teacher_2) RETURNING id INTO v_ts8_lup_id;
    END IF;

    -- Khoá profile student_a (giữ membership active — mấu chốt kiểm tra
    -- helper có verify profile.is_active hay không).
    UPDATE public.profiles SET is_active = FALSE WHERE id = v_student_a;

    SET LOCAL role authenticated;
    PERFORM set_config('request.jwt.claim.sub', v_teacher_1::text, TRUE);
    -- Teacher_1 phụ trách Class 1 chứa student_a; nhưng student_a inactive.
    -- Nếu helper KHÔNG kiểm profile.is_active → teacher_1 vẫn thấy → FAIL.
    -- Nếu helper kiểm đúng → 0 rows → PASS.
    -- Lesson_2 do teacher_2 tạo → teacher_1 KHÔNG có đường creator; nếu policy
    -- teacher-of-student trả FALSE thì 0 rows.
    SELECT COUNT(*) INTO v_count FROM public.lesson_user_permissions WHERE id = v_ts8_lup_id;
    IF v_count = 0 THEN
        PERFORM pg_temp.pass('TS8_TARGET_PROFILE_INACTIVE');
    ELSE
        PERFORM pg_temp.fail('TS8_TARGET_PROFILE_INACTIVE',
            format('teacher_1 thấy LUP của student_a inactive: %s rows', v_count));
    END IF;
    RESET role;

    -- Khôi phục fixture cho các test kế tiếp (nếu có).
    UPDATE public.profiles SET is_active = TRUE WHERE id = v_student_a;
END;

-- =============================================================================
-- TỔNG KẾT + canonical case check (Codex vòng 3 mục V)
-- =============================================================================
--
-- Canonical list: mỗi test_id có ĐÚNG một trạng thái PASS/FAIL/DEFERRED.
-- Số case dự kiến sau vòng 4: 74 =
--     1  (H_SETUP_ARCHIVE_LIFECYCLE)
--   + 5  (H1_TABLES, H1_RLS_ENABLE_FORCE, H1_UNIQUE_INDEXES, H1_TRIGGERS, H1_FUNCTION_COUNT)
--        + 3 (H1_HELPER_PUBLIC_LEAK, H1_HELPER_AUTH_EXEC, H1_SECDEF_SEARCH_PATH)
--   + 3  (H2_ANON_LESSONS, H2_ANON_LCP, H2_ANON_LUP)
--   + 4  (H3_ANON_INSERT_LESSON, H3_AUTH_INSERT_LESSON, H3_AUTH_INSERT_LCP, H3_AUTH_INSERT_LUP)
--   + 4  (A_ADMIN_LESSONS, A_ADMIN_LCP, A_ADMIN_LUP, A_ADMIN_SEE_ARCHIVED)
--   + 5  (T_TEACHER_OWN_LESSONS, T_TEACHER_NOT_SEE_OTHER, T_TEACHER_LCP_OWN_CLASS,
--        T_TEACHER2_NOT_SEE_OTHER_LCP, T_TEACHER2_LUP_OWN)
--   + 7  (S_STUDENT_A_SEE_BOTH_PATHS, S_STUDENT_NOT_SEE_ARCHIVED, S_STUDENT_A_LUP_OWN,
--        S_STUDENT_A_LUP_NOT_OTHER, S_STUDENT_B_NO_LESSON, S_STUDENT_LOCKED_NO_LESSON,
--        S_STUDENT_LOCKED_NO_LUP)
--   + 3  (OV_REVOKE_LCP_STILL_LUP, OV_REVOKE_BOTH_LOST, OV_REGRANT_LCP_OK)
--   + 18 (I1-I18) — I1-I17 individual + I18 → chi tiết trong plan.
--   + 9  (R1-R9)
--   + 3  (ARC1-ARC3)
--   + 8  (TS1, TS2, TS3, TS4, TS5, TS6, TS7, TS8)
-- Tổng: 1+8+3+4+4+5+7+3+18+9+3+8 = 74.
DECLARE
    v_pass INT; v_fail INT; v_defer INT; v_total INT;
    v_fail_list TEXT;
    v_expected_count CONSTANT INT := 74;
    v_canonical CONSTANT TEXT[] := ARRAY[
        'H_SETUP_ARCHIVE_LIFECYCLE',
        'H1_TABLES','H1_RLS_ENABLE_FORCE','H1_UNIQUE_INDEXES','H1_TRIGGERS',
        'H1_FUNCTION_COUNT',
        'H1_HELPER_PUBLIC_LEAK','H1_HELPER_AUTH_EXEC','H1_SECDEF_SEARCH_PATH',
        'H2_ANON_LESSONS','H2_ANON_LCP','H2_ANON_LUP',
        'H3_ANON_INSERT_LESSON','H3_AUTH_INSERT_LESSON','H3_AUTH_INSERT_LCP','H3_AUTH_INSERT_LUP',
        'A_ADMIN_LESSONS','A_ADMIN_LCP','A_ADMIN_LUP','A_ADMIN_SEE_ARCHIVED',
        'T_TEACHER_OWN_LESSONS','T_TEACHER_NOT_SEE_OTHER','T_TEACHER_LCP_OWN_CLASS',
            'T_TEACHER2_NOT_SEE_OTHER_LCP','T_TEACHER2_LUP_OWN',
        'S_STUDENT_A_SEE_BOTH_PATHS','S_STUDENT_NOT_SEE_ARCHIVED','S_STUDENT_A_LUP_OWN',
            'S_STUDENT_A_LUP_NOT_OTHER','S_STUDENT_B_NO_LESSON','S_STUDENT_LOCKED_NO_LESSON',
            'S_STUDENT_LOCKED_NO_LUP',
        'OV_REVOKE_LCP_STILL_LUP','OV_REVOKE_BOTH_LOST','OV_REGRANT_LCP_OK',
        'I1_HTTP_URL','I2_JS_URL','I3_DATA_URL','I4_FILE_URL','I5_PROTOCOL_REL',
            'I6_URL_CREDENTIAL','I7_SPEAKING','I8_TITLE_SPACE','I9_SLUG_CHARSET',
            'I10_CREATED_BY_IMMUTABLE','I11_LUP_ADMIN','I11B_LUP_TEACHER','I12_LUP_INACTIVE',
            'I13_LCP_LESSON_ARCHIVED','I14_LCP_CLASS_ARCHIVED','I15_LCP_GRANTED_BY_IMMUTABLE',
            'I16_UNSET_REVOKED','I17_DUP_ACTIVE_LCP','I18_UNARCHIVE_LESSON',
        'R1_LCP_CHANGE_REVOKED_AT','R2_LCP_CHANGE_REVOKED_BY','R3_LCP_UNSET_BOTH',
            'R4_LCP_UNSET_REVOKED_BY','R5_LUP_CHANGE_REVOKED_AT','R6_LUP_CHANGE_REVOKED_BY',
            'R7_LUP_UNSET_BOTH','R8_REGRANT_AFTER_REVOKE','R9_LCP_REVOKED_AT_WITHOUT_BY',
        'ARC1_ARCHIVED_AT_NOT_CLIENT','ARC2_ARCHIVED_AT_SERVER_NOW','ARC3_ARCHIVED_AT_IMMUTABLE',
        'TS1_TEACHER1_SEES_STUDENT_A_LUP','TS2_TEACHER1_NOT_SEE_STUDENT_B_LUP',
            'TS3_OUT_OF_SCOPE_TEACHER_NOT_SEE_LUP','TS4_TEACHER_INACTIVE_MEMBER_NOT_SEE',
            'TS5_STUDENT_INACTIVE_MEMBER_NOT_SEE','TS6_CLASS_ARCHIVED_NOT_SEE',
            'TS7_HELPER_GRANTS','TS8_TARGET_PROFILE_INACTIVE'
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

    RAISE NOTICE 'S2C1 integration: TOTAL=% PASS=% FAIL=% DEFERRED=% (expected total=%)',
        v_total, v_pass, v_fail, v_defer, v_expected_count;

    -- Canonical: mỗi ID trong danh sách phải tồn tại đúng 1 lần.
    SELECT string_agg(t, ', ') INTO v_missing
      FROM unnest(v_canonical) AS t
     WHERE t NOT IN (SELECT test_id FROM _test_results);

    SELECT string_agg(test_id, ', ') INTO v_extra
      FROM _test_results
     WHERE test_id NOT IN (SELECT unnest(v_canonical));

    IF v_missing IS NOT NULL THEN
        RAISE EXCEPTION 'S2C1 canonical MISSING IDs: %', v_missing;
    END IF;
    IF v_extra IS NOT NULL THEN
        RAISE EXCEPTION 'S2C1 canonical EXTRA IDs (không có trong danh sách): %', v_extra;
    END IF;
    IF v_total <> v_expected_count THEN
        RAISE EXCEPTION 'S2C1 canonical COUNT mismatch: got % expected %', v_total, v_expected_count;
    END IF;

    IF v_fail > 0 THEN
        RAISE EXCEPTION 'S2C1 integration FAILED (% FAIL / % PASS / % DEFERRED). Failing: %',
            v_fail, v_pass, v_defer, v_fail_list;
    END IF;

    -- Codex vòng 4 mục 2.2: DEFERRED cũng phải là 0. Điều kiện chuyển S2C2
    -- yêu cầu tất cả canonical case PASS runtime, không chấp nhận DEFERRED.
    IF v_defer > 0 THEN
        RAISE EXCEPTION 'S2C1 integration có % case DEFERRED — không được chấp nhận cho điều kiện chuyển S2C2', v_defer;
    END IF;

    -- Fail-safe cuối cùng: PASS phải bằng đúng expected_count.
    IF v_pass <> v_expected_count THEN
        RAISE EXCEPTION 'S2C1 PASS=% không khớp expected=% (FAIL=%, DEFERRED=%)',
            v_pass, v_expected_count, v_fail, v_defer;
    END IF;
END;

END;
$$ LANGUAGE plpgsql;

-- Post-rollback sanity: ROLLBACK cuối đảm bảo không leak fixture ra ngoài.
ROLLBACK;
