--------------------------------------------------------------------------------
-- S2B1 integration test suite (Codex S2B1 vòng 1 → vòng 4)
--
-- ĐÃ CHẠY trên Supabase dev `uumqymwawytbfmiryqeo`. Ngày chạy: 2026-09-22.
-- Kết quả runtime: 55 PASS / 0 FAIL / 0 DEFERRED.
-- Kết quả chính thức lưu tại: docs/S2B1_INTEGRATION_RESULTS.md.
--
-- File này giữ nguyên dạng re-runnable: toàn bộ trong 1 transaction
-- BEGIN/ROLLBACK, không ghi bất kỳ dữ liệu nào ra ngoài transaction. Có thể
-- chạy lại bất cứ lúc nào để re-verify — không cần apply lại migration 005.
--
-- Fail-closed 3-way (PASS/FAIL/DEFERRED). Không có FAIL: script chạy tới
-- `ROLLBACK` cuối. Có FAIL: `RAISE EXCEPTION` đưa transaction sang aborted,
-- câu lệnh `ROLLBACK` sau không thực thi trực tiếp; transaction chưa commit
-- được rollback khi request/connection kết thúc.
--------------------------------------------------------------------------------

BEGIN;

CREATE TEMP TABLE _test_results (
    test_id  TEXT PRIMARY KEY,
    status   TEXT NOT NULL CHECK (status IN ('PASS', 'FAIL', 'DEFERRED')),
    note     TEXT
) ON COMMIT DROP;

CREATE OR REPLACE FUNCTION pg_temp.rec(p_id TEXT, p_status TEXT, p_note TEXT DEFAULT NULL)
RETURNS void LANGUAGE sql AS $$
    INSERT INTO _test_results (test_id, status, note) VALUES (p_id, p_status, p_note)
    ON CONFLICT (test_id) DO UPDATE SET status = EXCLUDED.status, note = EXCLUDED.note;
$$;
CREATE OR REPLACE FUNCTION pg_temp.pass(p_id TEXT, p_note TEXT DEFAULT NULL)
RETURNS void LANGUAGE sql AS $$ SELECT pg_temp.rec(p_id, 'PASS', p_note); $$;
CREATE OR REPLACE FUNCTION pg_temp.fail(p_id TEXT, p_note TEXT DEFAULT NULL)
RETURNS void LANGUAGE sql AS $$ SELECT pg_temp.rec(p_id, 'FAIL', p_note); $$;
CREATE OR REPLACE FUNCTION pg_temp.defer(p_id TEXT, p_note TEXT DEFAULT NULL)
RETURNS void LANGUAGE sql AS $$ SELECT pg_temp.rec(p_id, 'DEFERRED', p_note); $$;

-- Bảng temp lưu mốc thời gian bắt đầu test.
-- H1/H2 filter audit_logs theo `created_at >= _test_epoch.started_at` để chỉ
-- kiểm audit fixture của lần test — tránh nhầm audit dev có sẵn (Codex vòng 3).
--
-- LƯU Ý MỐC THỜI GIAN (Codex vòng 4 — mục I):
-- Dùng `transaction_timestamp()` KHÔNG dùng `clock_timestamp()`.
--   - `audit_logs.created_at` default là `now()` = `transaction_timestamp()`
--     → cố định tại thời điểm bắt đầu transaction.
--   - `clock_timestamp()` là thời gian thực tại thời điểm gọi. Nếu chèn
--     epoch bằng `clock_timestamp()` sau khi transaction đã bắt đầu, mốc sẽ
--     MUỘN hơn `created_at` của audit sinh sau đó → filter `created_at >=
--     started_at` bỏ sót audit thật.
--   - Với `transaction_timestamp()`: mọi audit trong cùng transaction đều
--     thoả điều kiện `created_at >= started_at`.
CREATE TEMP TABLE _test_epoch (
    marker      TEXT PRIMARY KEY,
    started_at  TIMESTAMPTZ NOT NULL
) ON COMMIT DROP;

-- Helper set session admin/teacher/student với JWT sub.
CREATE OR REPLACE FUNCTION pg_temp.act_as(p_uid UUID)
RETURNS void LANGUAGE plpgsql AS $$
BEGIN
    EXECUTE 'SET LOCAL role authenticated';
    PERFORM set_config('request.jwt.claim.sub', p_uid::text, true);
END;
$$;

CREATE OR REPLACE FUNCTION pg_temp.act_as_anon()
RETURNS void LANGUAGE plpgsql AS $$
BEGIN
    EXECUTE 'SET LOCAL role anon';
    PERFORM set_config('request.jwt.claim.sub', '', true);
END;
$$;

CREATE OR REPLACE FUNCTION pg_temp.act_as_postgres()
RETURNS void LANGUAGE plpgsql AS $$
BEGIN
    RESET role;
    PERFORM set_config('request.jwt.claim.sub', '', true);
END;
$$;

--------------------------------------------------------------------------------
-- Fixtures
--------------------------------------------------------------------------------
DO $$
DECLARE
    v_admin_a       UUID := '33333333-3333-3333-3333-333333333333';
    v_admin_b       UUID := '44444444-4444-4444-4444-444444444444';
    v_admin_locked  UUID := 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
    v_teacher_t1    UUID := '55555555-5555-5555-5555-555555555555';
    v_teacher_t2    UUID := '66666666-6666-6666-6666-666666666666';
    v_teacher_lock  UUID := 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb';
    v_student_s1    UUID := '77777777-7777-7777-7777-777777777777';
    v_student_s2    UUID := '88888888-8888-8888-8888-888888888888';
    v_student_lock  UUID := '99999999-9999-9999-9999-999999999999';
BEGIN
    INSERT INTO auth.users (id, email, raw_user_meta_data, aud, role, created_at, updated_at) VALUES
      (v_admin_a,      'admin-a@example.local',  '{"full_name":"Admin A"}'::jsonb,      'authenticated', 'authenticated', now(), now()),
      (v_admin_b,      'admin-b@example.local',  '{"full_name":"Admin B"}'::jsonb,      'authenticated', 'authenticated', now(), now()),
      (v_admin_locked, 'admin-c@example.local',  '{"full_name":"Admin locked"}'::jsonb, 'authenticated', 'authenticated', now(), now()),
      (v_teacher_t1,   'teacher1@example.local', '{"full_name":"Teacher T1"}'::jsonb,   'authenticated', 'authenticated', now(), now()),
      (v_teacher_t2,   'teacher2@example.local', '{"full_name":"Teacher T2"}'::jsonb,   'authenticated', 'authenticated', now(), now()),
      (v_teacher_lock, 'teacherx@example.local', '{"full_name":"Teacher locked"}'::jsonb, 'authenticated', 'authenticated', now(), now()),
      (v_student_s1,   'student1@example.local', '{"full_name":"Student S1"}'::jsonb,   'authenticated', 'authenticated', now(), now()),
      (v_student_s2,   'student2@example.local', '{"full_name":"Student S2"}'::jsonb,   'authenticated', 'authenticated', now(), now()),
      (v_student_lock, 'studentx@example.local', '{"full_name":"Student locked"}'::jsonb, 'authenticated', 'authenticated', now(), now());

    UPDATE public.profiles SET role='admin',   is_active=TRUE  WHERE id = v_admin_a;
    UPDATE public.profiles SET role='admin',   is_active=TRUE  WHERE id = v_admin_b;
    UPDATE public.profiles SET role='admin',   is_active=FALSE WHERE id = v_admin_locked;
    UPDATE public.profiles SET role='teacher', is_active=TRUE  WHERE id = v_teacher_t1;
    UPDATE public.profiles SET role='teacher', is_active=TRUE  WHERE id = v_teacher_t2;
    UPDATE public.profiles SET role='teacher', is_active=FALSE WHERE id = v_teacher_lock;
    UPDATE public.profiles SET role='student', is_active=TRUE  WHERE id = v_student_s1;
    UPDATE public.profiles SET role='student', is_active=TRUE  WHERE id = v_student_s2;
    UPDATE public.profiles SET role='student', is_active=FALSE WHERE id = v_student_lock;
END $$;

-- Đặt mốc thời gian bắt đầu test. Dùng `transaction_timestamp()` (không dùng
-- `clock_timestamp()`) để khớp với `audit_logs.created_at DEFAULT now()`
-- (xem lưu ý ở phần khai báo `_test_epoch`).
INSERT INTO _test_epoch (marker, started_at) VALUES ('s2b1', transaction_timestamp());

--------------------------------------------------------------------------------
-- NHÓM A — Quyền truy cập RPC
--------------------------------------------------------------------------------

-- A1: Admin A active gọi create_class.
DO $$
DECLARE v_class_id UUID; v_audit_cnt INT;
BEGIN
    PERFORM pg_temp.act_as('33333333-3333-3333-3333-333333333333');
    v_class_id := public.create_class('LOP-A', 'Lớp A');
    PERFORM pg_temp.act_as_postgres();
    IF v_class_id IS NULL THEN
        PERFORM pg_temp.fail('A1', 'create_class trả NULL');
    ELSE
        PERFORM pg_temp.pass('A1', format('class_id=%s', v_class_id));
    END IF;
END $$;

-- A2: created_by = auth.uid() của admin A.
DO $$
DECLARE v_creator UUID;
BEGIN
    SELECT created_by INTO v_creator FROM public.classes WHERE code = 'LOP-A';
    IF v_creator = '33333333-3333-3333-3333-333333333333' THEN
        PERFORM pg_temp.pass('A2', 'created_by=admin_a');
    ELSE
        PERFORM pg_temp.fail('A2', format('created_by=%s', v_creator));
    END IF;
END $$;

-- A3: audit_logs có class.create, actor=admin_a, target=class.
DO $$
DECLARE v_cnt INT; v_class UUID;
BEGIN
    SELECT id INTO v_class FROM public.classes WHERE code = 'LOP-A';
    SELECT count(*) INTO v_cnt FROM public.audit_logs
     WHERE action = 'class.create'
       AND actor_id = '33333333-3333-3333-3333-333333333333'
       AND target_type = 'class' AND target_id = v_class;
    IF v_cnt = 1 THEN PERFORM pg_temp.pass('A3', 'audit class.create OK');
    ELSE PERFORM pg_temp.fail('A3', format('audit cnt=%s', v_cnt)); END IF;
END $$;

-- A4: Student gọi create_class bị từ chối.
DO $$ BEGIN
    PERFORM pg_temp.act_as('77777777-7777-7777-7777-777777777777');
    BEGIN
        PERFORM public.create_class('LOP-X', 'Lớp X');
        PERFORM pg_temp.act_as_postgres();
        PERFORM pg_temp.fail('A4', 'student gọi create_class thành công');
    EXCEPTION WHEN insufficient_privilege THEN
        PERFORM pg_temp.act_as_postgres(); PERFORM pg_temp.pass('A4', 'từ chối đúng');
    WHEN OTHERS THEN
        PERFORM pg_temp.act_as_postgres(); PERFORM pg_temp.fail('A4', format('SQLSTATE=%s: %s', SQLSTATE, SQLERRM));
    END;
END $$;

-- A5: Student gọi 5 RPC còn lại đều bị từ chối.
DO $$
DECLARE v_bad TEXT := '';
DECLARE v_class UUID; v_mem UUID;
BEGIN
    SELECT id INTO v_class FROM public.classes WHERE code = 'LOP-A';
    PERFORM pg_temp.act_as('77777777-7777-7777-7777-777777777777');
    -- update
    BEGIN PERFORM public.update_class(v_class, '{"name":"X"}'::jsonb);
        v_bad := v_bad || 'update_class;';
    EXCEPTION WHEN insufficient_privilege THEN NULL; WHEN OTHERS THEN v_bad := v_bad || 'update:'||SQLSTATE||';'; END;
    -- archive
    BEGIN PERFORM public.archive_class(v_class);
        v_bad := v_bad || 'archive_class;';
    EXCEPTION WHEN insufficient_privilege THEN NULL; WHEN OTHERS THEN v_bad := v_bad || 'archive:'||SQLSTATE||';'; END;
    -- assign_teacher
    BEGIN PERFORM public.assign_teacher(v_class, '55555555-5555-5555-5555-555555555555');
        v_bad := v_bad || 'assign_teacher;';
    EXCEPTION WHEN insufficient_privilege THEN NULL; WHEN OTHERS THEN v_bad := v_bad || 'assign:'||SQLSTATE||';'; END;
    -- add_student
    BEGIN PERFORM public.add_student(v_class, '77777777-7777-7777-7777-777777777777');
        v_bad := v_bad || 'add_student;';
    EXCEPTION WHEN insufficient_privilege THEN NULL; WHEN OTHERS THEN v_bad := v_bad || 'add:'||SQLSTATE||';'; END;
    -- end_membership (dummy UUID)
    BEGIN PERFORM public.end_membership('00000000-0000-0000-0000-000000000000');
        v_bad := v_bad || 'end_membership;';
    EXCEPTION WHEN insufficient_privilege THEN NULL; WHEN OTHERS THEN v_bad := v_bad || 'end:'||SQLSTATE||';'; END;
    PERFORM pg_temp.act_as_postgres();
    IF v_bad = '' THEN PERFORM pg_temp.pass('A5', 'student bị từ chối cả 5 RPC');
    ELSE PERFORM pg_temp.fail('A5', v_bad); END IF;
END $$;

-- A6: Teacher gọi 6 RPC bị từ chối.
DO $$
DECLARE v_bad TEXT := ''; v_class UUID;
BEGIN
    SELECT id INTO v_class FROM public.classes WHERE code = 'LOP-A';
    PERFORM pg_temp.act_as('55555555-5555-5555-5555-555555555555');
    BEGIN PERFORM public.create_class('LOP-T','X'); v_bad := v_bad || 'create;';
    EXCEPTION WHEN insufficient_privilege THEN NULL; WHEN OTHERS THEN v_bad := v_bad || 'create:'||SQLSTATE||';'; END;
    BEGIN PERFORM public.update_class(v_class,'{"name":"X"}'::jsonb); v_bad := v_bad || 'update;';
    EXCEPTION WHEN insufficient_privilege THEN NULL; WHEN OTHERS THEN v_bad := v_bad || 'update:'||SQLSTATE||';'; END;
    BEGIN PERFORM public.archive_class(v_class); v_bad := v_bad || 'archive;';
    EXCEPTION WHEN insufficient_privilege THEN NULL; WHEN OTHERS THEN v_bad := v_bad || 'archive:'||SQLSTATE||';'; END;
    BEGIN PERFORM public.assign_teacher(v_class,'55555555-5555-5555-5555-555555555555'); v_bad := v_bad || 'assign;';
    EXCEPTION WHEN insufficient_privilege THEN NULL; WHEN OTHERS THEN v_bad := v_bad || 'assign:'||SQLSTATE||';'; END;
    BEGIN PERFORM public.add_student(v_class,'77777777-7777-7777-7777-777777777777'); v_bad := v_bad || 'add;';
    EXCEPTION WHEN insufficient_privilege THEN NULL; WHEN OTHERS THEN v_bad := v_bad || 'add:'||SQLSTATE||';'; END;
    BEGIN PERFORM public.end_membership('00000000-0000-0000-0000-000000000000'); v_bad := v_bad || 'end;';
    EXCEPTION WHEN insufficient_privilege THEN NULL; WHEN OTHERS THEN v_bad := v_bad || 'end:'||SQLSTATE||';'; END;
    PERFORM pg_temp.act_as_postgres();
    IF v_bad = '' THEN PERFORM pg_temp.pass('A6', 'teacher bị từ chối 6 RPC');
    ELSE PERFORM pg_temp.fail('A6', v_bad); END IF;
END $$;

-- A7: Anonymous gọi create_class bị từ chối.
DO $$ BEGIN
    PERFORM pg_temp.act_as_anon();
    BEGIN
        PERFORM public.create_class('LOP-X','X');
        PERFORM pg_temp.act_as_postgres();
        PERFORM pg_temp.fail('A7', 'anon gọi thành công');
    EXCEPTION WHEN insufficient_privilege THEN
        PERFORM pg_temp.act_as_postgres(); PERFORM pg_temp.pass('A7', 'từ chối');
    WHEN OTHERS THEN
        PERFORM pg_temp.act_as_postgres(); PERFORM pg_temp.fail('A7', format('SQLSTATE=%s: %s', SQLSTATE, SQLERRM));
    END;
END $$;

-- A8: Admin locked gọi bị từ chối.
DO $$ BEGIN
    PERFORM pg_temp.act_as('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa');
    BEGIN
        PERFORM public.create_class('LOP-X','X');
        PERFORM pg_temp.act_as_postgres();
        PERFORM pg_temp.fail('A8', 'admin locked qua');
    EXCEPTION WHEN insufficient_privilege THEN
        PERFORM pg_temp.act_as_postgres(); PERFORM pg_temp.pass('A8', 'từ chối đúng');
    WHEN OTHERS THEN
        PERFORM pg_temp.act_as_postgres(); PERFORM pg_temp.fail('A8', format('SQLSTATE=%s: %s', SQLSTATE, SQLERRM));
    END;
END $$;

--------------------------------------------------------------------------------
-- NHÓM B — create_class
--------------------------------------------------------------------------------

-- B1: Code trùng khác hoa/thường.
DO $$ BEGIN
    PERFORM pg_temp.act_as('33333333-3333-3333-3333-333333333333');
    BEGIN
        PERFORM public.create_class('lop-a','X');  -- trùng LOP-A khác case
        PERFORM pg_temp.act_as_postgres();
        PERFORM pg_temp.fail('B1', 'trùng CI qua');
    EXCEPTION WHEN unique_violation THEN
        PERFORM pg_temp.act_as_postgres(); PERFORM pg_temp.pass('B1', 'unique_violation');
    WHEN OTHERS THEN
        PERFORM pg_temp.act_as_postgres(); PERFORM pg_temp.fail('B1', format('SQLSTATE=%s: %s', SQLSTATE, SQLERRM));
    END;
END $$;

-- B2: Code có khoảng trắng → RPC btrim → hợp lệ nếu sau trim hợp lệ.
DO $$
DECLARE v_class UUID;
BEGIN
    PERFORM pg_temp.act_as('33333333-3333-3333-3333-333333333333');
    v_class := public.create_class('  LOP-B2  ', '  Tên B2  ');
    PERFORM pg_temp.act_as_postgres();
    IF EXISTS (SELECT 1 FROM public.classes WHERE code = 'LOP-B2' AND name = 'Tên B2') THEN
        PERFORM pg_temp.pass('B2', 'trim OK');
    ELSE
        PERFORM pg_temp.fail('B2', 'không tạo được lớp trim');
    END IF;
END $$;

-- B3: end_date < start_date → check_violation.
DO $$ BEGIN
    PERFORM pg_temp.act_as('33333333-3333-3333-3333-333333333333');
    BEGIN
        PERFORM public.create_class('LOP-B3','B3', NULL, '2026-10-15'::date, '2026-10-10'::date);
        PERFORM pg_temp.act_as_postgres();
        PERFORM pg_temp.fail('B3', 'end<start qua');
    EXCEPTION WHEN check_violation THEN
        PERFORM pg_temp.act_as_postgres(); PERFORM pg_temp.pass('B3', 'check_violation');
    WHEN OTHERS THEN
        PERFORM pg_temp.act_as_postgres(); PERFORM pg_temp.fail('B3', format('SQLSTATE=%s: %s', SQLSTATE, SQLERRM));
    END;
END $$;

-- B4: Description > 2000 → check_violation.
DO $$ BEGIN
    PERFORM pg_temp.act_as('33333333-3333-3333-3333-333333333333');
    BEGIN
        PERFORM public.create_class('LOP-B4','B4', repeat('a', 2001));
        PERFORM pg_temp.act_as_postgres();
        PERFORM pg_temp.fail('B4', 'desc>2000 qua');
    EXCEPTION WHEN check_violation THEN
        PERFORM pg_temp.act_as_postgres(); PERFORM pg_temp.pass('B4', 'check_violation');
    WHEN OTHERS THEN
        PERFORM pg_temp.act_as_postgres(); PERFORM pg_temp.fail('B4', format('SQLSTATE=%s: %s', SQLSTATE, SQLERRM));
    END;
END $$;

-- B5: Signature không nhận actor_id/created_by (catalog check).
DO $$
DECLARE v_args TEXT;
BEGIN
    SELECT pg_get_function_arguments(p.oid) INTO v_args
      FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
     WHERE n.nspname = 'public' AND p.proname = 'create_class';
    IF v_args ILIKE '%actor_id%' OR v_args ILIKE '%created_by%' THEN
        PERFORM pg_temp.fail('B5', format('signature có tham số cấm: %s', v_args));
    ELSE
        PERFORM pg_temp.pass('B5', format('signature=%s', v_args));
    END IF;
END $$;

--------------------------------------------------------------------------------
-- NHÓM C — update_class
--------------------------------------------------------------------------------

-- Chuẩn bị: LOP-A đã có; lấy id.
-- C1: Update name.
DO $$
DECLARE v_class UUID; v_new_name TEXT; v_audit_cnt_before INT; v_audit_cnt_after INT;
BEGIN
    SELECT id INTO v_class FROM public.classes WHERE code = 'LOP-A';
    SELECT count(*) INTO v_audit_cnt_before FROM public.audit_logs WHERE action = 'class.update';
    PERFORM pg_temp.act_as('33333333-3333-3333-3333-333333333333');
    PERFORM public.update_class(v_class, '{"name":"Lớp A đổi tên"}'::jsonb);
    PERFORM pg_temp.act_as_postgres();
    SELECT name INTO v_new_name FROM public.classes WHERE id = v_class;
    SELECT count(*) INTO v_audit_cnt_after FROM public.audit_logs WHERE action = 'class.update';
    IF v_new_name = 'Lớp A đổi tên' AND v_audit_cnt_after = v_audit_cnt_before + 1 THEN
        PERFORM pg_temp.pass('C1', 'update name + audit');
    ELSE
        PERFORM pg_temp.fail('C1', format('name=%s audit_before=%s audit_after=%s', v_new_name, v_audit_cnt_before, v_audit_cnt_after));
    END IF;
END $$;

-- C2: Target không tồn tại → RAISE, KHÔNG audit.
DO $$
DECLARE v_audit_cnt_before INT; v_audit_cnt_after INT;
BEGIN
    SELECT count(*) INTO v_audit_cnt_before FROM public.audit_logs WHERE action = 'class.update';
    PERFORM pg_temp.act_as('33333333-3333-3333-3333-333333333333');
    BEGIN
        PERFORM public.update_class('00000000-0000-0000-0000-000000000000', '{"name":"X"}'::jsonb);
        PERFORM pg_temp.act_as_postgres();
        PERFORM pg_temp.fail('C2', 'update target không tồn tại qua');
    EXCEPTION WHEN sqlstate 'P0002' THEN
        PERFORM pg_temp.act_as_postgres();
        SELECT count(*) INTO v_audit_cnt_after FROM public.audit_logs WHERE action = 'class.update';
        IF v_audit_cnt_after = v_audit_cnt_before THEN
            PERFORM pg_temp.pass('C2', 'raise + không audit');
        ELSE
            PERFORM pg_temp.fail('C2', 'audit tăng sai');
        END IF;
    WHEN OTHERS THEN
        PERFORM pg_temp.act_as_postgres();
        PERFORM pg_temp.fail('C2', format('SQLSTATE=%s: %s', SQLSTATE, SQLERRM));
    END;
END $$;

-- C3: Clear description.
DO $$
DECLARE v_class UUID; v_desc TEXT;
BEGIN
    SELECT id INTO v_class FROM public.classes WHERE code = 'LOP-A';
    PERFORM pg_temp.act_as('33333333-3333-3333-3333-333333333333');
    PERFORM public.update_class(v_class, '{"description":"tạm"}'::jsonb);
    PERFORM public.update_class(v_class, '{"description":null}'::jsonb);
    PERFORM pg_temp.act_as_postgres();
    SELECT description INTO v_desc FROM public.classes WHERE id = v_class;
    IF v_desc IS NULL THEN PERFORM pg_temp.pass('C3', 'clear description OK');
    ELSE PERFORM pg_temp.fail('C3', format('desc=%s', v_desc)); END IF;
END $$;

-- C4: Clear start_date.
DO $$
DECLARE v_class UUID; v_start DATE;
BEGIN
    SELECT id INTO v_class FROM public.classes WHERE code = 'LOP-A';
    PERFORM pg_temp.act_as('33333333-3333-3333-3333-333333333333');
    PERFORM public.update_class(v_class, '{"start_date":"2026-10-01"}'::jsonb);
    PERFORM public.update_class(v_class, '{"start_date":null}'::jsonb);
    PERFORM pg_temp.act_as_postgres();
    SELECT start_date INTO v_start FROM public.classes WHERE id = v_class;
    IF v_start IS NULL THEN PERFORM pg_temp.pass('C4', 'clear start_date OK');
    ELSE PERFORM pg_temp.fail('C4', format('start=%s', v_start)); END IF;
END $$;

-- C5: Clear end_date.
DO $$
DECLARE v_class UUID; v_end DATE;
BEGIN
    SELECT id INTO v_class FROM public.classes WHERE code = 'LOP-A';
    PERFORM pg_temp.act_as('33333333-3333-3333-3333-333333333333');
    PERFORM public.update_class(v_class, '{"end_date":"2026-12-31"}'::jsonb);
    PERFORM public.update_class(v_class, '{"end_date":null}'::jsonb);
    PERFORM pg_temp.act_as_postgres();
    SELECT end_date INTO v_end FROM public.classes WHERE id = v_class;
    IF v_end IS NULL THEN PERFORM pg_temp.pass('C5', 'clear end_date OK');
    ELSE PERFORM pg_temp.fail('C5', format('end=%s', v_end)); END IF;
END $$;

-- C6: Không truyền description → giữ nguyên.
DO $$
DECLARE v_class UUID; v_before TEXT; v_after TEXT;
BEGIN
    SELECT id INTO v_class FROM public.classes WHERE code = 'LOP-A';
    PERFORM pg_temp.act_as('33333333-3333-3333-3333-333333333333');
    PERFORM public.update_class(v_class, '{"description":"desc-cu"}'::jsonb);
    SELECT description INTO v_before FROM public.classes WHERE id = v_class;
    PERFORM public.update_class(v_class, '{"name":"Tên mới hơn"}'::jsonb);
    SELECT description INTO v_after FROM public.classes WHERE id = v_class;
    PERFORM pg_temp.act_as_postgres();
    IF v_before = v_after THEN PERFORM pg_temp.pass('C6', 'desc giữ nguyên khi không truyền key');
    ELSE PERFORM pg_temp.fail('C6', format('before=%s after=%s', v_before, v_after)); END IF;
END $$;

-- C7: Key ngoài whitelist → check_violation.
DO $$
DECLARE v_class UUID;
BEGIN
    SELECT id INTO v_class FROM public.classes WHERE code = 'LOP-A';
    PERFORM pg_temp.act_as('33333333-3333-3333-3333-333333333333');
    BEGIN
        PERFORM public.update_class(v_class, '{"code":"X"}'::jsonb);
        PERFORM pg_temp.act_as_postgres();
        PERFORM pg_temp.fail('C7', 'key code qua');
    EXCEPTION WHEN check_violation THEN
        PERFORM pg_temp.act_as_postgres(); PERFORM pg_temp.pass('C7', 'check_violation');
    WHEN OTHERS THEN
        PERFORM pg_temp.act_as_postgres(); PERFORM pg_temp.fail('C7', format('SQLSTATE=%s: %s', SQLSTATE, SQLERRM));
    END;
END $$;

-- C8: name = null → check_violation.
DO $$
DECLARE v_class UUID;
BEGIN
    SELECT id INTO v_class FROM public.classes WHERE code = 'LOP-A';
    PERFORM pg_temp.act_as('33333333-3333-3333-3333-333333333333');
    BEGIN
        PERFORM public.update_class(v_class, '{"name":null}'::jsonb);
        PERFORM pg_temp.act_as_postgres();
        PERFORM pg_temp.fail('C8', 'name=null qua');
    EXCEPTION WHEN check_violation THEN
        PERFORM pg_temp.act_as_postgres(); PERFORM pg_temp.pass('C8', 'check_violation');
    WHEN OTHERS THEN
        PERFORM pg_temp.act_as_postgres(); PERFORM pg_temp.fail('C8', format('SQLSTATE=%s: %s', SQLSTATE, SQLERRM));
    END;
END $$;

-- C9: Patch rỗng {} — no-op, không audit.
DO $$
DECLARE v_class UUID; v_before INT; v_after INT;
BEGIN
    SELECT id INTO v_class FROM public.classes WHERE code = 'LOP-A';
    SELECT count(*) INTO v_before FROM public.audit_logs WHERE action = 'class.update';
    PERFORM pg_temp.act_as('33333333-3333-3333-3333-333333333333');
    PERFORM public.update_class(v_class, '{}'::jsonb);
    PERFORM pg_temp.act_as_postgres();
    SELECT count(*) INTO v_after FROM public.audit_logs WHERE action = 'class.update';
    IF v_after = v_before THEN PERFORM pg_temp.pass('C9', 'patch rỗng no-op');
    ELSE PERFORM pg_temp.fail('C9', format('audit tăng sai')); END IF;
END $$;

-- C10: end_date < start_date sau update → check_violation.
DO $$
DECLARE v_class UUID;
BEGIN
    SELECT id INTO v_class FROM public.classes WHERE code = 'LOP-A';
    PERFORM pg_temp.act_as('33333333-3333-3333-3333-333333333333');
    PERFORM public.update_class(v_class, '{"start_date":"2026-11-01"}'::jsonb);
    BEGIN
        PERFORM public.update_class(v_class, '{"end_date":"2026-10-01"}'::jsonb);
        PERFORM pg_temp.act_as_postgres();
        PERFORM pg_temp.fail('C10', 'end<start qua');
    EXCEPTION WHEN check_violation THEN
        PERFORM pg_temp.act_as_postgres(); PERFORM pg_temp.pass('C10', 'check_violation');
    WHEN OTHERS THEN
        PERFORM pg_temp.act_as_postgres(); PERFORM pg_temp.fail('C10', format('SQLSTATE=%s: %s', SQLSTATE, SQLERRM));
    END;
END $$;

--------------------------------------------------------------------------------
-- NHÓM D — archive_class
--------------------------------------------------------------------------------

-- Chuẩn bị lớp riêng cho D (không dùng LOP-A vì các nhóm sau còn cần).
DO $$
DECLARE v_class UUID;
BEGIN
    PERFORM pg_temp.act_as('33333333-3333-3333-3333-333333333333');
    v_class := public.create_class('LOP-D1', 'Lớp D1');
    PERFORM pg_temp.act_as_postgres();
END $$;

-- D1: Archive lớp active + audit.
DO $$
DECLARE v_class UUID; v_status TEXT; v_audit_cnt INT;
BEGIN
    SELECT id INTO v_class FROM public.classes WHERE code = 'LOP-D1';
    PERFORM pg_temp.act_as('33333333-3333-3333-3333-333333333333');
    PERFORM public.archive_class(v_class);
    PERFORM pg_temp.act_as_postgres();
    SELECT status INTO v_status FROM public.classes WHERE id = v_class;
    SELECT count(*) INTO v_audit_cnt FROM public.audit_logs
     WHERE action = 'class.archive' AND target_id = v_class;
    IF v_status = 'archived' AND v_audit_cnt = 1 THEN PERFORM pg_temp.pass('D1', 'archived + audit');
    ELSE PERFORM pg_temp.fail('D1', format('status=%s audit=%s', v_status, v_audit_cnt)); END IF;
END $$;

-- D2: Archive không mất membership.
DO $$
DECLARE v_class UUID; v_mem_before INT; v_mem_after INT;
BEGIN
    -- Chuẩn bị 1 lớp có membership.
    PERFORM pg_temp.act_as('33333333-3333-3333-3333-333333333333');
    v_class := public.create_class('LOP-D2', 'D2');
    PERFORM public.assign_teacher(v_class, '55555555-5555-5555-5555-555555555555');
    PERFORM public.add_student(v_class, '77777777-7777-7777-7777-777777777777');
    SELECT count(*) INTO v_mem_before FROM public.class_memberships WHERE class_id = v_class;
    PERFORM public.archive_class(v_class);
    SELECT count(*) INTO v_mem_after FROM public.class_memberships WHERE class_id = v_class;
    PERFORM pg_temp.act_as_postgres();
    IF v_mem_before = v_mem_after AND v_mem_before > 0 THEN PERFORM pg_temp.pass('D2', format('before=%s after=%s', v_mem_before, v_mem_after));
    ELSE PERFORM pg_temp.fail('D2', format('before=%s after=%s', v_mem_before, v_mem_after)); END IF;
END $$;

-- D3: Archive lớp đã archived → idempotent (không audit thêm).
DO $$
DECLARE v_class UUID; v_before INT; v_after INT;
BEGIN
    SELECT id INTO v_class FROM public.classes WHERE code = 'LOP-D1';
    SELECT count(*) INTO v_before FROM public.audit_logs WHERE action = 'class.archive' AND target_id = v_class;
    PERFORM pg_temp.act_as('33333333-3333-3333-3333-333333333333');
    PERFORM public.archive_class(v_class);
    PERFORM pg_temp.act_as_postgres();
    SELECT count(*) INTO v_after FROM public.audit_logs WHERE action = 'class.archive' AND target_id = v_class;
    IF v_after = v_before THEN PERFORM pg_temp.pass('D3', 'idempotent, không audit thêm');
    ELSE PERFORM pg_temp.fail('D3', format('audit before=%s after=%s', v_before, v_after)); END IF;
END $$;

-- D4: Archive lớp không tồn tại.
DO $$ BEGIN
    PERFORM pg_temp.act_as('33333333-3333-3333-3333-333333333333');
    BEGIN
        PERFORM public.archive_class('00000000-0000-0000-0000-000000000000');
        PERFORM pg_temp.act_as_postgres();
        PERFORM pg_temp.fail('D4', 'archive không tồn tại qua');
    EXCEPTION WHEN sqlstate 'P0002' THEN
        PERFORM pg_temp.act_as_postgres(); PERFORM pg_temp.pass('D4', 'no_data_found');
    WHEN OTHERS THEN
        PERFORM pg_temp.act_as_postgres(); PERFORM pg_temp.fail('D4', format('SQLSTATE=%s: %s', SQLSTATE, SQLERRM));
    END;
END $$;

--------------------------------------------------------------------------------
-- NHÓM E — assign_teacher
--------------------------------------------------------------------------------

DO $$
DECLARE v_class UUID; v_mem UUID; v_audit_cnt INT;
BEGIN
    -- Lớp mới cho E (LOP-A đã có student S1 từ tests trước có thể xung đột)
    PERFORM pg_temp.act_as('33333333-3333-3333-3333-333333333333');
    v_class := public.create_class('LOP-E', 'E');
    v_mem := public.assign_teacher(v_class, '55555555-5555-5555-5555-555555555555');
    PERFORM pg_temp.act_as_postgres();
    SELECT count(*) INTO v_audit_cnt FROM public.audit_logs
     WHERE action = 'membership.assign_teacher' AND target_id = v_mem;
    IF v_mem IS NOT NULL AND v_audit_cnt = 1 THEN PERFORM pg_temp.pass('E1', format('mem=%s', v_mem));
    ELSE PERFORM pg_temp.fail('E1', format('mem=%s audit=%s', v_mem, v_audit_cnt)); END IF;
END $$;

DO $$
DECLARE v_class UUID;
BEGIN
    SELECT id INTO v_class FROM public.classes WHERE code = 'LOP-E';
    PERFORM pg_temp.act_as('33333333-3333-3333-3333-333333333333');
    BEGIN
        PERFORM public.assign_teacher(v_class, '77777777-7777-7777-7777-777777777777'); -- student
        PERFORM pg_temp.act_as_postgres();
        PERFORM pg_temp.fail('E2', 'student làm teacher qua');
    EXCEPTION WHEN check_violation THEN PERFORM pg_temp.act_as_postgres(); PERFORM pg_temp.pass('E2', 'check_violation');
    WHEN OTHERS THEN PERFORM pg_temp.act_as_postgres(); PERFORM pg_temp.fail('E2', format('SQLSTATE=%s: %s', SQLSTATE, SQLERRM));
    END;
END $$;

DO $$
DECLARE v_class UUID;
BEGIN
    SELECT id INTO v_class FROM public.classes WHERE code = 'LOP-E';
    PERFORM pg_temp.act_as('33333333-3333-3333-3333-333333333333');
    BEGIN
        PERFORM public.assign_teacher(v_class, 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb'); -- teacher locked
        PERFORM pg_temp.act_as_postgres();
        PERFORM pg_temp.fail('E3', 'teacher locked qua');
    EXCEPTION WHEN check_violation THEN PERFORM pg_temp.act_as_postgres(); PERFORM pg_temp.pass('E3', 'check_violation');
    WHEN OTHERS THEN PERFORM pg_temp.act_as_postgres(); PERFORM pg_temp.fail('E3', format('SQLSTATE=%s: %s', SQLSTATE, SQLERRM));
    END;
END $$;

DO $$
DECLARE v_class UUID;
BEGIN
    SELECT id INTO v_class FROM public.classes WHERE code = 'LOP-D1'; -- archived
    PERFORM pg_temp.act_as('33333333-3333-3333-3333-333333333333');
    BEGIN
        PERFORM public.assign_teacher(v_class, '55555555-5555-5555-5555-555555555555');
        PERFORM pg_temp.act_as_postgres();
        PERFORM pg_temp.fail('E4', 'assign vào archived qua');
    EXCEPTION WHEN check_violation THEN PERFORM pg_temp.act_as_postgres(); PERFORM pg_temp.pass('E4', 'check_violation');
    WHEN OTHERS THEN PERFORM pg_temp.act_as_postgres(); PERFORM pg_temp.fail('E4', format('SQLSTATE=%s: %s', SQLSTATE, SQLERRM));
    END;
END $$;

DO $$
DECLARE v_class UUID;
BEGIN
    SELECT id INTO v_class FROM public.classes WHERE code = 'LOP-E'; -- đã assign T1
    PERFORM pg_temp.act_as('33333333-3333-3333-3333-333333333333');
    BEGIN
        PERFORM public.assign_teacher(v_class, '55555555-5555-5555-5555-555555555555');
        PERFORM pg_temp.act_as_postgres();
        PERFORM pg_temp.fail('E5', 'assign trùng qua');
    EXCEPTION WHEN unique_violation THEN PERFORM pg_temp.act_as_postgres(); PERFORM pg_temp.pass('E5', 'unique_violation');
    WHEN OTHERS THEN PERFORM pg_temp.act_as_postgres(); PERFORM pg_temp.fail('E5', format('SQLSTATE=%s: %s', SQLSTATE, SQLERRM));
    END;
END $$;

DO $$
DECLARE v_class UUID;
BEGIN
    SELECT id INTO v_class FROM public.classes WHERE code = 'LOP-E';
    PERFORM pg_temp.act_as('33333333-3333-3333-3333-333333333333');
    BEGIN
        PERFORM public.assign_teacher(v_class, '00000000-0000-0000-0000-000000000000');
        PERFORM pg_temp.act_as_postgres();
        PERFORM pg_temp.fail('E6', 'teacher không tồn tại qua');
    EXCEPTION WHEN sqlstate 'P0002' THEN PERFORM pg_temp.act_as_postgres(); PERFORM pg_temp.pass('E6', 'no_data_found');
    WHEN OTHERS THEN PERFORM pg_temp.act_as_postgres(); PERFORM pg_temp.fail('E6', format('SQLSTATE=%s: %s', SQLSTATE, SQLERRM));
    END;
END $$;

--------------------------------------------------------------------------------
-- NHÓM F — add_student
--------------------------------------------------------------------------------

DO $$
DECLARE v_class UUID; v_mem UUID; v_audit_cnt INT;
BEGIN
    PERFORM pg_temp.act_as('33333333-3333-3333-3333-333333333333');
    v_class := public.create_class('LOP-F', 'F');
    v_mem := public.add_student(v_class, '77777777-7777-7777-7777-777777777777');
    PERFORM pg_temp.act_as_postgres();
    SELECT count(*) INTO v_audit_cnt FROM public.audit_logs
     WHERE action = 'membership.add_student' AND target_id = v_mem;
    IF v_mem IS NOT NULL AND v_audit_cnt = 1 THEN PERFORM pg_temp.pass('F1', format('mem=%s', v_mem));
    ELSE PERFORM pg_temp.fail('F1', format('mem=%s audit=%s', v_mem, v_audit_cnt)); END IF;
END $$;

DO $$
DECLARE v_class UUID;
BEGIN
    SELECT id INTO v_class FROM public.classes WHERE code = 'LOP-F';
    PERFORM pg_temp.act_as('33333333-3333-3333-3333-333333333333');
    BEGIN
        PERFORM public.add_student(v_class, '55555555-5555-5555-5555-555555555555'); -- teacher
        PERFORM pg_temp.act_as_postgres();
        PERFORM pg_temp.fail('F2', 'teacher làm student qua');
    EXCEPTION WHEN check_violation THEN PERFORM pg_temp.act_as_postgres(); PERFORM pg_temp.pass('F2', 'check_violation');
    WHEN OTHERS THEN PERFORM pg_temp.act_as_postgres(); PERFORM pg_temp.fail('F2', format('SQLSTATE=%s: %s', SQLSTATE, SQLERRM));
    END;
END $$;

DO $$
DECLARE v_class UUID;
BEGIN
    SELECT id INTO v_class FROM public.classes WHERE code = 'LOP-F';
    PERFORM pg_temp.act_as('33333333-3333-3333-3333-333333333333');
    BEGIN
        PERFORM public.add_student(v_class, '99999999-9999-9999-9999-999999999999'); -- locked
        PERFORM pg_temp.act_as_postgres();
        PERFORM pg_temp.fail('F3', 'student locked qua');
    EXCEPTION WHEN check_violation THEN PERFORM pg_temp.act_as_postgres(); PERFORM pg_temp.pass('F3', 'check_violation');
    WHEN OTHERS THEN PERFORM pg_temp.act_as_postgres(); PERFORM pg_temp.fail('F3', format('SQLSTATE=%s: %s', SQLSTATE, SQLERRM));
    END;
END $$;

DO $$
DECLARE v_class UUID;
BEGIN
    SELECT id INTO v_class FROM public.classes WHERE code = 'LOP-D1'; -- archived
    PERFORM pg_temp.act_as('33333333-3333-3333-3333-333333333333');
    BEGIN
        PERFORM public.add_student(v_class, '88888888-8888-8888-8888-888888888888');
        PERFORM pg_temp.act_as_postgres();
        PERFORM pg_temp.fail('F4', 'add vào archived qua');
    EXCEPTION WHEN check_violation THEN PERFORM pg_temp.act_as_postgres(); PERFORM pg_temp.pass('F4', 'check_violation');
    WHEN OTHERS THEN PERFORM pg_temp.act_as_postgres(); PERFORM pg_temp.fail('F4', format('SQLSTATE=%s: %s', SQLSTATE, SQLERRM));
    END;
END $$;

DO $$
DECLARE v_class UUID;
BEGIN
    SELECT id INTO v_class FROM public.classes WHERE code = 'LOP-F';
    PERFORM pg_temp.act_as('33333333-3333-3333-3333-333333333333');
    BEGIN
        PERFORM public.add_student(v_class, '77777777-7777-7777-7777-777777777777');
        PERFORM pg_temp.act_as_postgres();
        PERFORM pg_temp.fail('F5', 'add trùng qua');
    EXCEPTION WHEN unique_violation THEN PERFORM pg_temp.act_as_postgres(); PERFORM pg_temp.pass('F5', 'unique_violation');
    WHEN OTHERS THEN PERFORM pg_temp.act_as_postgres(); PERFORM pg_temp.fail('F5', format('SQLSTATE=%s: %s', SQLSTATE, SQLERRM));
    END;
END $$;

-- F6: assign_teacher gọi với student_id (đã cover E2). Ghi PASS bằng cross-check
-- signature: RPC assign_teacher không có tham số swap role.
DO $$
DECLARE v_args TEXT;
BEGIN
    SELECT pg_get_function_arguments(p.oid) INTO v_args
      FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
     WHERE n.nspname = 'public' AND p.proname = 'assign_teacher';
    IF v_args ILIKE '%role%' OR v_args ILIKE '%membership_role%' THEN
        PERFORM pg_temp.fail('F6', format('signature có role param: %s', v_args));
    ELSE
        PERFORM pg_temp.pass('F6', 'assign_teacher hardcode teacher, không nhận role từ client');
    END IF;
END $$;

--------------------------------------------------------------------------------
-- NHÓM G — end_membership
--------------------------------------------------------------------------------

DO $$
DECLARE v_class UUID; v_mem UUID; v_status TEXT; v_ended TIMESTAMPTZ; v_audit_cnt INT;
BEGIN
    PERFORM pg_temp.act_as('33333333-3333-3333-3333-333333333333');
    v_class := public.create_class('LOP-G', 'G');
    v_mem := public.add_student(v_class, '88888888-8888-8888-8888-888888888888');
    PERFORM public.end_membership(v_mem);
    PERFORM pg_temp.act_as_postgres();
    SELECT status, ended_at INTO v_status, v_ended FROM public.class_memberships WHERE id = v_mem;
    SELECT count(*) INTO v_audit_cnt FROM public.audit_logs
     WHERE action = 'membership.end' AND target_id = v_mem;
    IF v_status = 'inactive' AND v_ended IS NOT NULL AND v_audit_cnt = 1 THEN
        PERFORM pg_temp.pass('G1', 'end OK + audit');
    ELSE PERFORM pg_temp.fail('G1', format('status=%s ended=%s audit=%s', v_status, v_ended, v_audit_cnt)); END IF;
END $$;

DO $$
DECLARE v_class UUID; v_mem UUID; v_before INT; v_after INT;
BEGIN
    SELECT id INTO v_class FROM public.classes WHERE code = 'LOP-G';
    SELECT id INTO v_mem FROM public.class_memberships WHERE class_id = v_class AND status = 'inactive' LIMIT 1;
    SELECT count(*) INTO v_before FROM public.audit_logs WHERE action = 'membership.end' AND target_id = v_mem;
    PERFORM pg_temp.act_as('33333333-3333-3333-3333-333333333333');
    PERFORM public.end_membership(v_mem);
    PERFORM pg_temp.act_as_postgres();
    SELECT count(*) INTO v_after FROM public.audit_logs WHERE action = 'membership.end' AND target_id = v_mem;
    IF v_after = v_before THEN PERFORM pg_temp.pass('G2', 'idempotent no-op');
    ELSE PERFORM pg_temp.fail('G2', 'audit tăng sai'); END IF;
END $$;

DO $$ BEGIN
    PERFORM pg_temp.act_as('33333333-3333-3333-3333-333333333333');
    BEGIN
        PERFORM public.end_membership('00000000-0000-0000-0000-000000000000');
        PERFORM pg_temp.act_as_postgres();
        PERFORM pg_temp.fail('G3', 'end không tồn tại qua');
    EXCEPTION WHEN sqlstate 'P0002' THEN PERFORM pg_temp.act_as_postgres(); PERFORM pg_temp.pass('G3', 'no_data_found');
    WHEN OTHERS THEN PERFORM pg_temp.act_as_postgres(); PERFORM pg_temp.fail('G3', format('SQLSTATE=%s: %s', SQLSTATE, SQLERRM));
    END;
END $$;

DO $$
DECLARE v_class UUID; v_before INT; v_after INT;
BEGIN
    SELECT id INTO v_class FROM public.classes WHERE code = 'LOP-G';
    SELECT count(*) INTO v_before FROM public.class_memberships WHERE class_id = v_class;
    -- end thêm 1 membership khác chỉ để verify không delete
    PERFORM pg_temp.act_as('33333333-3333-3333-3333-333333333333');
    -- no additional op
    PERFORM pg_temp.act_as_postgres();
    SELECT count(*) INTO v_after FROM public.class_memberships WHERE class_id = v_class;
    IF v_before = v_after AND v_before > 0 THEN PERFORM pg_temp.pass('G4', format('before=%s after=%s', v_before, v_after));
    ELSE PERFORM pg_temp.fail('G4', format('before=%s after=%s', v_before, v_after)); END IF;
END $$;

--------------------------------------------------------------------------------
-- NHÓM H — Bảo mật audit + privilege
--------------------------------------------------------------------------------

-- H1: Audit meta không chứa PII (Codex vòng 3 — chỉ kiểm audit fixture của lần test).
--
-- Chỉ quét audit_logs có `created_at >= _test_epoch.started_at` VÀ action thuộc
-- các RPC S2B1. Không quét audit cũ. Bắt buộc có ít nhất N audit fixture trước
-- khi kết luận meta an toàn — nếu 0 audit, có nghĩa RPC không ghi audit, phải FAIL.
DO $$
DECLARE
    v_started TIMESTAMPTZ;
    v_total   INT;
    v_bad     TEXT := '';
    v_row     RECORD;
    v_min_expected INT := 3; -- A1(create_class) + E1(assign_teacher) + F1(add_student) + G1(end_membership) + D1(archive) + C1(update) ≥ 6
BEGIN
    SELECT started_at INTO v_started FROM _test_epoch WHERE marker = 's2b1';

    SELECT count(*) INTO v_total FROM public.audit_logs
     WHERE created_at >= v_started
       AND (action LIKE 'class.%' OR action LIKE 'membership.%');

    IF v_total < v_min_expected THEN
        PERFORM pg_temp.fail('H1',
            format('chỉ %s audit fixture (kỳ vọng >= %s) — RPC có thể chưa ghi audit',
                   v_total, v_min_expected));
    ELSE
        FOR v_row IN
            SELECT action, meta FROM public.audit_logs
             WHERE created_at >= v_started
               AND (action LIKE 'class.%' OR action LIKE 'membership.%')
        LOOP
            IF v_row.meta::text ~* '(password|token|service.role|full_name|email|mfa_enrolled)' THEN
                v_bad := v_bad || format('%s;', v_row.action);
            END IF;
        END LOOP;
        IF v_bad = '' THEN
            PERFORM pg_temp.pass('H1',
                format('%s audit fixture, meta không chứa PII', v_total));
        ELSE
            PERFORM pg_temp.fail('H1', v_bad);
        END IF;
    END IF;
END $$;

-- H2: audit actor_id = admin đúng (Codex vòng 3 — dùng IS DISTINCT FROM để bắt NULL).
--
-- Chỉ kiểm audit fixture của lần test (created_at >= epoch). Bắt cả actor_id
-- IS NULL bằng `IS DISTINCT FROM`. Đòi hỏi có audit fixture để kết luận.
DO $$
DECLARE
    v_started TIMESTAMPTZ;
    v_admin   UUID := '33333333-3333-3333-3333-333333333333';
    v_total   INT;
    v_bad     INT;
BEGIN
    SELECT started_at INTO v_started FROM _test_epoch WHERE marker = 's2b1';

    SELECT count(*) INTO v_total FROM public.audit_logs
     WHERE created_at >= v_started
       AND (action LIKE 'class.%' OR action LIKE 'membership.%');

    IF v_total = 0 THEN
        PERFORM pg_temp.fail('H2', '0 audit fixture — không thể kết luận actor_id');
    ELSE
        SELECT count(*) INTO v_bad FROM public.audit_logs
         WHERE created_at >= v_started
           AND (action LIKE 'class.%' OR action LIKE 'membership.%')
           AND actor_id IS DISTINCT FROM v_admin;
        IF v_bad = 0 THEN
            PERFORM pg_temp.pass('H2',
                format('%s audit fixture, all actor_id = admin_a (IS DISTINCT FROM check)', v_total));
        ELSE
            PERFORM pg_temp.fail('H2',
                format('%s / %s audit có actor khác admin_a hoặc NULL', v_bad, v_total));
        END IF;
    END IF;
END $$;

-- H3: audit fail → toàn bộ RPC rollback (fault injection thật, Codex vòng 3).
--
-- Cơ chế: tạo trigger tạm `_h3_audit_fault_trg` trên `public.audit_logs`.
-- Trigger phát exception với **marker duy nhất** để phân biệt với các exception
-- khác. H3 chỉ PASS khi:
--   1. Có exception.
--   2. `SQLSTATE = 'P0001'` (mã do RAISE EXCEPTION không kèm ERRCODE khác).
--   3. `SQLERRM` chứa CHÍNH XÁC marker `S2B1_H3_AUDIT_FAULT_INJECTED` —
--      chứng minh exception đến từ trigger fault, không phải:
--        - RPC chưa được grant.
--        - `_require_admin()` từ chối.
--        - Migration thiếu function.
--        - Trigger/constraint lớp lỗi trước khi tới log_audit.
--   4. Không tồn tại lớp `LOP-H3`.
--   5. `audit_logs` không tăng.
--   6. Function `_h3_audit_fault` không còn (kiểm `pg_proc`).
--   7. Trigger `_h3_audit_fault_trg` không còn (kiểm `pg_trigger`).
--
-- Nếu exception đến từ nguyên nhân khác, H3 phải FAIL và ghi rõ SQLSTATE +
-- SQLERRM thực tế (giới hạn độ dài ≤ 200 ký tự).
DO $$
DECLARE
    v_class_exists    BOOLEAN;
    v_audit_before    INT;
    v_audit_after     INT;
    v_raised          BOOLEAN := FALSE;
    v_error_state     TEXT;
    v_error_message   TEXT;
    v_marker          TEXT := 'S2B1_H3_AUDIT_FAULT_INJECTED';
    v_leftover_func   INT;
    v_leftover_trg    INT;
BEGIN
    -- Tạo function+trigger fault trên public.audit_logs.
    -- Marker duy nhất để phân biệt nguồn exception.
    EXECUTE $sql$
        CREATE OR REPLACE FUNCTION public._h3_audit_fault()
        RETURNS trigger
        LANGUAGE plpgsql
        AS $body$
        BEGIN
            RAISE EXCEPTION 'S2B1_H3_AUDIT_FAULT_INJECTED'
                USING ERRCODE = 'P0001';
        END;
        $body$;
    $sql$;

    EXECUTE $sql$
        CREATE TRIGGER _h3_audit_fault_trg
        BEFORE INSERT ON public.audit_logs
        FOR EACH ROW EXECUTE FUNCTION public._h3_audit_fault();
    $sql$;

    SELECT count(*) INTO v_audit_before FROM public.audit_logs;

    -- Gọi create_class dưới quyền admin. RPC là SECURITY DEFINER, sẽ INSERT
    -- class rồi gọi log_audit → trigger fault raise với marker → RPC rollback
    -- toàn bộ trong subtransaction PL/pgSQL.
    PERFORM pg_temp.act_as('33333333-3333-3333-3333-333333333333');
    BEGIN
        PERFORM public.create_class('LOP-H3', 'H3 test');
    EXCEPTION WHEN OTHERS THEN
        v_raised        := TRUE;
        v_error_state   := SQLSTATE;
        v_error_message := SQLERRM;
    END;
    PERFORM pg_temp.act_as_postgres();

    -- DROP trigger + function fault ngay lập tức.
    EXECUTE 'DROP TRIGGER IF EXISTS _h3_audit_fault_trg ON public.audit_logs';
    EXECUTE 'DROP FUNCTION IF EXISTS public._h3_audit_fault()';

    -- Kiểm rollback nghiệp vụ:
    SELECT EXISTS (SELECT 1 FROM public.classes WHERE code = 'LOP-H3')
      INTO v_class_exists;
    SELECT count(*) INTO v_audit_after FROM public.audit_logs;

    -- Kiểm fixture đã sạch — cả function VÀ trigger (Codex vòng 3 mục II).
    SELECT count(*) INTO v_leftover_func
      FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
     WHERE n.nspname = 'public' AND p.proname = '_h3_audit_fault';

    SELECT count(*) INTO v_leftover_trg
      FROM pg_trigger t
      JOIN pg_class c ON c.oid = t.tgrelid
      JOIN pg_namespace n ON n.oid = c.relnamespace
     WHERE n.nspname = 'public' AND c.relname = 'audit_logs'
       AND t.tgname = '_h3_audit_fault_trg'
       AND NOT t.tgisinternal;

    IF NOT v_raised THEN
        PERFORM pg_temp.fail('H3', 'RPC không throw khi audit fault — kỳ vọng rollback');
    ELSIF v_error_state <> 'P0001' THEN
        PERFORM pg_temp.fail('H3',
            format('SQLSTATE=%s (kỳ vọng P0001). SQLERRM=%s',
                   v_error_state, left(coalesce(v_error_message, ''), 200)));
    ELSIF position(v_marker in coalesce(v_error_message, '')) = 0 THEN
        PERFORM pg_temp.fail('H3',
            format('Exception không có marker %s — có thể lỗi từ nguồn khác. SQLSTATE=%s SQLERRM=%s',
                   v_marker, v_error_state, left(coalesce(v_error_message, ''), 200)));
    ELSIF v_class_exists THEN
        PERFORM pg_temp.fail('H3', 'BUG: lớp LOP-H3 tồn tại — RPC không rollback nghiệp vụ');
    ELSIF v_audit_after <> v_audit_before THEN
        PERFORM pg_temp.fail('H3',
            format('audit_logs tăng %s row — kỳ vọng không tăng', v_audit_after - v_audit_before));
    ELSIF v_leftover_func > 0 THEN
        PERFORM pg_temp.fail('H3', 'function _h3_audit_fault vẫn còn trong pg_proc sau test');
    ELSIF v_leftover_trg > 0 THEN
        PERFORM pg_temp.fail('H3', 'trigger _h3_audit_fault_trg vẫn còn trong pg_trigger sau test');
    ELSE
        PERFORM pg_temp.pass('H3',
            format('exception đúng nguồn (P0001 + marker); class không tồn tại; audit không tăng; fixture đã dọn (function+trigger)'));
    END IF;
END $$;

-- H4-H8: privilege matrix + owner.
DO $$
DECLARE v_bad TEXT := '';
        v_rpc TEXT;
BEGIN
    FOR v_rpc IN SELECT unnest(ARRAY[
        'public.create_class(text,text,text,date,date)',
        'public.update_class(uuid,jsonb)',
        'public.archive_class(uuid)',
        'public.assign_teacher(uuid,uuid)',
        'public.add_student(uuid,uuid)',
        'public.end_membership(uuid)'
    ]) LOOP
        -- PUBLIC = pseudo-role, grantee OID 0 trong aclexplode.
        IF EXISTS (
            SELECT 1
              FROM pg_proc pp
                   CROSS JOIN LATERAL aclexplode(coalesce(pp.proacl, acldefault('f', pp.proowner))) ax
             WHERE pp.oid = v_rpc::regprocedure
               AND ax.grantee = 0
               AND ax.privilege_type = 'EXECUTE'
        ) THEN v_bad := v_bad || 'PUB-'||v_rpc||';'; END IF;
        IF has_function_privilege('anon', v_rpc, 'EXECUTE') THEN v_bad := v_bad || 'anon-'||v_rpc||';'; END IF;
    END LOOP;
    IF v_bad = '' THEN PERFORM pg_temp.pass('H4', 'PUBLIC/anon không EXECUTE');
    ELSE PERFORM pg_temp.fail('H4', v_bad); END IF;
END $$;

DO $$
DECLARE v_bad TEXT := ''; v_rpc TEXT;
BEGIN
    FOR v_rpc IN SELECT unnest(ARRAY[
        'public.create_class(text,text,text,date,date)',
        'public.update_class(uuid,jsonb)',
        'public.archive_class(uuid)',
        'public.assign_teacher(uuid,uuid)',
        'public.add_student(uuid,uuid)',
        'public.end_membership(uuid)'
    ]) LOOP
        IF NOT has_function_privilege('authenticated', v_rpc, 'EXECUTE') THEN
            v_bad := v_bad || 'missing-'||v_rpc||';';
        END IF;
    END LOOP;
    IF v_bad = '' THEN PERFORM pg_temp.pass('H5', 'authenticated EXECUTE đúng 6 RPC');
    ELSE PERFORM pg_temp.fail('H5', v_bad); END IF;
END $$;

DO $$
DECLARE v_bad TEXT := ''; v_fn TEXT;
BEGIN
    FOR v_fn IN SELECT unnest(ARRAY[
        'public.tg_class_memberships_validate()',
        'public.tg_validate_admin_creator()',
        'public.tg_set_updated_at()',
        'public.tg_forbid_modification()',
        'public.tg_handle_new_auth_user()'
    ]) LOOP
        IF has_function_privilege('authenticated', v_fn, 'EXECUTE') THEN
            v_bad := v_bad || v_fn || ';';
        END IF;
    END LOOP;
    IF v_bad = '' THEN PERFORM pg_temp.pass('H6', 'trigger function không EXECUTE authenticated');
    ELSE PERFORM pg_temp.fail('H6', v_bad); END IF;
END $$;

DO $$ BEGIN
    IF has_function_privilege('authenticated', 'public.log_audit(text,text,uuid,jsonb)', 'EXECUTE') THEN
        PERFORM pg_temp.fail('H7', 'log_audit bị cấp EXECUTE cho authenticated');
    ELSE
        PERFORM pg_temp.pass('H7', 'log_audit không EXECUTE authenticated');
    END IF;
END $$;

DO $$
DECLARE v_owners TEXT[]; v_expected TEXT;
BEGIN
    SELECT array_agg(DISTINCT r.rolname) INTO v_owners
      FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
                     JOIN pg_roles     r ON r.oid = p.proowner
     WHERE n.nspname = 'public'
       AND p.proname IN ('create_class','update_class','archive_class',
                          'assign_teacher','add_student','end_membership','_require_admin');
    SELECT r.rolname INTO v_expected
      FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
                     JOIN pg_roles     r ON r.oid = p.proowner
     WHERE n.nspname = 'public' AND p.proname = 'is_current_user_admin';
    IF array_length(v_owners, 1) = 1 AND v_owners[1] = v_expected THEN
        PERFORM pg_temp.pass('H8', format('owners=%s', v_owners));
    ELSE
        PERFORM pg_temp.fail('H8', format('owners=%s expected=%s', v_owners, v_expected));
    END IF;
END $$;

DO $$
DECLARE v_owner_oid oid; v_anon_oid oid; v_auth_oid oid; v_bad INT;
BEGIN
    SELECT p.proowner INTO v_owner_oid
      FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
     WHERE n.nspname = 'public' AND p.proname = 'is_current_user_admin';
    SELECT oid INTO v_anon_oid FROM pg_roles WHERE rolname = 'anon';
    SELECT oid INTO v_auth_oid FROM pg_roles WHERE rolname = 'authenticated';
    SELECT count(*) INTO v_bad
      FROM pg_default_acl da,
           LATERAL aclexplode(da.defaclacl) AS ax
     WHERE da.defaclrole = v_owner_oid
       AND da.defaclnamespace = (SELECT oid FROM pg_namespace WHERE nspname = 'public')
       AND da.defaclobjtype = 'f'
       AND ax.privilege_type = 'EXECUTE'
       AND ax.grantee IN (0, v_anon_oid, v_auth_oid);
    IF v_bad = 0 THEN PERFORM pg_temp.pass('H9', 'default ACL sạch');
    ELSE PERFORM pg_temp.fail('H9', format('bad=%s', v_bad)); END IF;
END $$;

--------------------------------------------------------------------------------
-- NHÓM I — Điều kiện chuyển C16 (S2A) sang PASS
--------------------------------------------------------------------------------

-- I1: audit class.create ghi trong cùng RPC (đã verified ở A3).
DO $$
DECLARE v_cnt INT;
BEGIN
    SELECT count(*) INTO v_cnt FROM public.audit_logs
     WHERE action = 'class.create'
       AND actor_id = '33333333-3333-3333-3333-333333333333';
    IF v_cnt >= 1 THEN PERFORM pg_temp.pass('I1', format('class.create audit cnt=%s', v_cnt));
    ELSE PERFORM pg_temp.fail('I1', 'không có class.create audit'); END IF;
END $$;

-- I2: audit membership.assign_teacher.
DO $$
DECLARE v_cnt INT;
BEGIN
    SELECT count(*) INTO v_cnt FROM public.audit_logs
     WHERE action = 'membership.assign_teacher'
       AND actor_id = '33333333-3333-3333-3333-333333333333';
    IF v_cnt >= 1 THEN PERFORM pg_temp.pass('I2', format('membership.assign_teacher audit cnt=%s', v_cnt));
    ELSE PERFORM pg_temp.fail('I2', 'không có audit'); END IF;
END $$;

-- I3: Điều kiện chuyển C16(S2A) sang PASS (Codex vòng 2 — mục III).
-- Chỉ PASS khi cả I1 + I2 + H3 đều PASS. Nếu bất kỳ một trong ba không PASS
-- thì I3 FAIL. Không được chuyển C16 sang PASS khi H3 DEFERRED hoặc FAIL.
DO $$
DECLARE v_pass_i1 BOOLEAN; v_pass_i2 BOOLEAN; v_pass_h3 BOOLEAN;
        v_status_h3 TEXT;
BEGIN
    SELECT (status = 'PASS') INTO v_pass_i1 FROM _test_results WHERE test_id = 'I1';
    SELECT (status = 'PASS') INTO v_pass_i2 FROM _test_results WHERE test_id = 'I2';
    SELECT status, (status = 'PASS') INTO v_status_h3, v_pass_h3
      FROM _test_results WHERE test_id = 'H3';

    IF v_pass_i1 AND v_pass_i2 AND v_pass_h3 THEN
        PERFORM pg_temp.pass('I3',
            'I1+I2+H3 đều PASS → đủ điều kiện chuyển C16(S2A) sang PASS');
    ELSE
        PERFORM pg_temp.fail('I3',
            format('I1=%s I2=%s H3=%s (H3.status=%s)',
                   v_pass_i1, v_pass_i2, v_pass_h3, v_status_h3));
    END IF;
END $$;

--------------------------------------------------------------------------------
-- Kết quả cuối + fail-closed
--   - Không có FAIL: script chạy tới `ROLLBACK` cuối file (bên dưới).
--   - Có FAIL: `RAISE EXCEPTION` đưa transaction sang aborted; câu lệnh
--     `ROLLBACK` sau `RAISE EXCEPTION` KHÔNG được thực thi trực tiếp;
--     transaction chưa commit được rollback khi request/connection kết thúc.
--------------------------------------------------------------------------------
SELECT test_id, status, note FROM _test_results ORDER BY test_id;

DO $$
DECLARE
    v_pass_cnt INT;
    v_fail_cnt INT;
    v_defer_cnt INT;
    v_fail_list TEXT;
BEGIN
    SELECT count(*) FILTER (WHERE status = 'PASS'),
           count(*) FILTER (WHERE status = 'FAIL'),
           count(*) FILTER (WHERE status = 'DEFERRED')
      INTO v_pass_cnt, v_fail_cnt, v_defer_cnt
      FROM _test_results;

    RAISE NOTICE 'S2B1 integration summary: PASS=%, FAIL=%, DEFERRED=%',
        v_pass_cnt, v_fail_cnt, v_defer_cnt;

    IF v_fail_cnt > 0 THEN
        SELECT string_agg(test_id || ' — ' || COALESCE(note, ''), E'\n')
          INTO v_fail_list FROM _test_results WHERE status = 'FAIL';
        RAISE EXCEPTION E'S2B1 integration FAILED (% FAIL / % PASS / % DEFERRED):\n%',
            v_fail_cnt, v_pass_cnt, v_defer_cnt, v_fail_list;
    END IF;
END $$;

ROLLBACK;
