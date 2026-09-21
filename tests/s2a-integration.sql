--------------------------------------------------------------------------------
-- S2A integration test suite — 49 test C1–C49 (Codex S2A vòng 4)
--
-- Chạy trong 1 transaction BEGIN/ROLLBACK để KHÔNG lưu dữ liệu test.
-- Dùng UUID và email giả (@example.local).
-- Kết quả ghi vào `_test_results` tạm với 3 trạng thái:
--   - 'PASS'     : hành vi đúng kỳ vọng.
--   - 'FAIL'     : hành vi sai; runner sẽ RAISE EXCEPTION ở cuối (fail-closed).
--   - 'DEFERRED' : có lý do rõ ràng (ví dụ: cần RPC ở S2B); không tính PASS
--                   nhưng không làm runner fail.
--
-- FAIL-CLOSED (Codex vòng 4 — mục 1):
-- Sau khi chạy toàn bộ test, khối cuối kiểm `count(*) WHERE status='FAIL'`
-- và RAISE EXCEPTION nếu > 0.
--   - Không có FAIL: script chạy tới `ROLLBACK` cuối file.
--   - Có FAIL: `RAISE EXCEPTION` làm transaction rơi vào trạng thái aborted;
--     SQL runner/API kết thúc truy vấn với lỗi. Câu lệnh `ROLLBACK` sau
--     `RAISE EXCEPTION` KHÔNG được thực thi trực tiếp. Transaction chưa
--     commit được rollback khi request/connection kết thúc.
-- Kết quả thử nghiệm đã xác nhận cả hai trường hợp đều không làm rò rỉ
-- fixture.
--
-- Ngữ cảnh: query chạy dưới role postgres/service_role. RLS test giả lập:
--   - `anon`           → SET LOCAL role TO anon
--   - `authenticated`  → SET LOCAL role TO authenticated + set_config
--                         'request.jwt.claim.sub' → auth.uid() = <fixture>
--
-- LƯU Ý QUAN TRỌNG (Codex vòng 4 — mục 3):
-- Các test dùng INSERT/UPDATE trực tiếp qua postgres (đường "trusted writer")
-- CHỈ chứng minh trigger/constraint chấp nhận. KHÔNG kiểm quyền của phiên
-- đăng nhập admin — điều đó thuộc S2B (RPC admin có kiểm quyền + audit).
--------------------------------------------------------------------------------

BEGIN;

CREATE TEMP TABLE _test_results (
    test_id  TEXT PRIMARY KEY,
    status   TEXT NOT NULL CHECK (status IN ('PASS', 'FAIL', 'DEFERRED')),
    note     TEXT
) ON COMMIT DROP;

-- Helper ghi kết quả 3-way. Bỏ pass boolean cũ; dùng status text.
CREATE OR REPLACE FUNCTION pg_temp.rec(p_id TEXT, p_status TEXT, p_note TEXT DEFAULT NULL)
RETURNS void LANGUAGE sql AS $$
    INSERT INTO _test_results (test_id, status, note) VALUES (p_id, p_status, p_note)
    ON CONFLICT (test_id) DO UPDATE SET status = EXCLUDED.status, note = EXCLUDED.note;
$$;

-- Wrapper thân thiện: pass(id, note) / fail(id, note) / defer(id, note).
CREATE OR REPLACE FUNCTION pg_temp.pass(p_id TEXT, p_note TEXT DEFAULT NULL)
RETURNS void LANGUAGE sql AS $$ SELECT pg_temp.rec(p_id, 'PASS', p_note); $$;
CREATE OR REPLACE FUNCTION pg_temp.fail(p_id TEXT, p_note TEXT DEFAULT NULL)
RETURNS void LANGUAGE sql AS $$ SELECT pg_temp.rec(p_id, 'FAIL', p_note); $$;
CREATE OR REPLACE FUNCTION pg_temp.defer(p_id TEXT, p_note TEXT DEFAULT NULL)
RETURNS void LANGUAGE sql AS $$ SELECT pg_temp.rec(p_id, 'DEFERRED', p_note); $$;

--------------------------------------------------------------------------------
-- Fixtures — 8 profiles + 2 classes (tạo trong transaction, rollback cuối)
--------------------------------------------------------------------------------
DO $$
DECLARE
    v_admin_a       UUID := '33333333-3333-3333-3333-333333333333';
    v_admin_b       UUID := '44444444-4444-4444-4444-444444444444';
    v_admin_locked  UUID := 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
    v_teacher_t1    UUID := '55555555-5555-5555-5555-555555555555';
    v_teacher_t2    UUID := '66666666-6666-6666-6666-666666666666';
    v_student_s1    UUID := '77777777-7777-7777-7777-777777777777';
    v_student_s2    UUID := '88888888-8888-8888-8888-888888888888';
    v_student_lock  UUID := '99999999-9999-9999-9999-999999999999';
BEGIN
    INSERT INTO auth.users (id, email, raw_user_meta_data, aud, role, created_at, updated_at)
    VALUES
      (v_admin_a,      'admin-a@example.local',  '{"full_name":"Admin A"}'::jsonb,      'authenticated', 'authenticated', now(), now()),
      (v_admin_b,      'admin-b@example.local',  '{"full_name":"Admin B"}'::jsonb,      'authenticated', 'authenticated', now(), now()),
      (v_admin_locked, 'admin-c@example.local',  '{"full_name":"Admin C (locked)"}'::jsonb, 'authenticated', 'authenticated', now(), now()),
      (v_teacher_t1,   'teacher1@example.local', '{"full_name":"Teacher T1"}'::jsonb,   'authenticated', 'authenticated', now(), now()),
      (v_teacher_t2,   'teacher2@example.local', '{"full_name":"Teacher T2"}'::jsonb,   'authenticated', 'authenticated', now(), now()),
      (v_student_s1,   'student1@example.local', '{"full_name":"Student S1"}'::jsonb,   'authenticated', 'authenticated', now(), now()),
      (v_student_s2,   'student2@example.local', '{"full_name":"Student S2"}'::jsonb,   'authenticated', 'authenticated', now(), now()),
      (v_student_lock, 'studentx@example.local', '{"full_name":"Student S locked"}'::jsonb, 'authenticated', 'authenticated', now(), now());

    UPDATE public.profiles SET role='admin',   is_active=TRUE  WHERE id = v_admin_a;
    UPDATE public.profiles SET role='admin',   is_active=TRUE  WHERE id = v_admin_b;
    UPDATE public.profiles SET role='admin',   is_active=FALSE WHERE id = v_admin_locked;
    UPDATE public.profiles SET role='teacher', is_active=TRUE  WHERE id = v_teacher_t1;
    UPDATE public.profiles SET role='teacher', is_active=TRUE  WHERE id = v_teacher_t2;
    UPDATE public.profiles SET role='student', is_active=TRUE  WHERE id = v_student_s1;
    UPDATE public.profiles SET role='student', is_active=TRUE  WHERE id = v_student_s2;
    UPDATE public.profiles SET role='student', is_active=FALSE WHERE id = v_student_lock;
END $$;

--------------------------------------------------------------------------------
-- NHÓM A — 18 case gốc S2A vòng 1
--------------------------------------------------------------------------------

-- C1: Trigger + constraint chấp nhận INSERT lớp có `created_by` là admin đang
-- hoạt động, khi thao tác được thực hiện qua "trusted writer" (postgres).
-- KHÔNG kiểm quyền của phiên đăng nhập admin — điều đó thuộc S2B (RPC admin).
DO $$
DECLARE v_cnt INT;
BEGIN
    INSERT INTO public.classes (code, name, created_by)
    VALUES ('LOP-A', 'Lớp A', '33333333-3333-3333-3333-333333333333');
    SELECT count(*) INTO v_cnt FROM public.classes WHERE code = 'LOP-A';
    IF v_cnt = 1 THEN
        PERFORM pg_temp.pass('C1', 'trigger+constraint chấp nhận lớp có created_by=admin active');
    ELSE
        PERFORM pg_temp.fail('C1', format('count = %s (kỳ vọng 1)', v_cnt));
    END IF;
END $$;

-- C2: Admin thêm teacher đúng role (trusted writer).
DO $$
DECLARE v_class UUID;
BEGIN
    SELECT id INTO v_class FROM public.classes WHERE code = 'LOP-A';
    INSERT INTO public.class_memberships (class_id, user_id, membership_role, created_by)
    VALUES (v_class, '55555555-5555-5555-5555-555555555555', 'teacher',
            '33333333-3333-3333-3333-333333333333');
    PERFORM pg_temp.pass('C2', 'Teacher T1 thêm vào LOP-A');
EXCEPTION WHEN OTHERS THEN
    PERFORM pg_temp.fail('C2', format('SQLSTATE=%s: %s', SQLSTATE, SQLERRM));
END $$;

-- C3: Admin thêm student đúng role.
DO $$
DECLARE v_class UUID;
BEGIN
    SELECT id INTO v_class FROM public.classes WHERE code = 'LOP-A';
    INSERT INTO public.class_memberships (class_id, user_id, membership_role, created_by)
    VALUES (v_class, '77777777-7777-7777-7777-777777777777', 'student',
            '33333333-3333-3333-3333-333333333333');
    PERFORM pg_temp.pass('C3', 'Student S1 thêm vào LOP-A');
EXCEPTION WHEN OTHERS THEN
    PERFORM pg_temp.fail('C3', format('SQLSTATE=%s: %s', SQLSTATE, SQLERRM));
END $$;

-- C4: Không thể thêm admin vào membership.
DO $$
DECLARE v_class UUID;
BEGIN
    SELECT id INTO v_class FROM public.classes WHERE code = 'LOP-A';
    BEGIN
        INSERT INTO public.class_memberships (class_id, user_id, membership_role, created_by)
        VALUES (v_class, '33333333-3333-3333-3333-333333333333', 'teacher',
                '33333333-3333-3333-3333-333333333333');
        PERFORM pg_temp.fail('C4', 'BUG: INSERT admin=teacher thành công');
    EXCEPTION
        WHEN check_violation THEN PERFORM pg_temp.pass('C4', SQLERRM);
        WHEN OTHERS THEN PERFORM pg_temp.fail('C4', format('SQLSTATE=%s: %s', SQLSTATE, SQLERRM));
    END;
END $$;

-- C5: Không thể thêm profile inactive.
DO $$
DECLARE v_class UUID;
BEGIN
    SELECT id INTO v_class FROM public.classes WHERE code = 'LOP-A';
    BEGIN
        INSERT INTO public.class_memberships (class_id, user_id, membership_role, created_by)
        VALUES (v_class, '99999999-9999-9999-9999-999999999999', 'student',
                '33333333-3333-3333-3333-333333333333');
        PERFORM pg_temp.fail('C5', 'BUG: INSERT membership active cho profile bị khoá thành công');
    EXCEPTION
        WHEN check_violation THEN PERFORM pg_temp.pass('C5', SQLERRM);
        WHEN OTHERS THEN PERFORM pg_temp.fail('C5', format('SQLSTATE=%s: %s', SQLSTATE, SQLERRM));
    END;
END $$;

-- Fixture bổ sung: Class C2 với T2 + S2.
DO $$
DECLARE v_class UUID;
BEGIN
    INSERT INTO public.classes (code, name, created_by)
    VALUES ('LOP-B', 'Lớp B', '33333333-3333-3333-3333-333333333333');
    SELECT id INTO v_class FROM public.classes WHERE code = 'LOP-B';
    INSERT INTO public.class_memberships (class_id, user_id, membership_role, created_by)
    VALUES
        (v_class, '66666666-6666-6666-6666-666666666666', 'teacher',
         '33333333-3333-3333-3333-333333333333'),
        (v_class, '88888888-8888-8888-8888-888888888888', 'student',
         '33333333-3333-3333-3333-333333333333');
END $$;

-- C6: Teacher T1 xem được LOP-A (kiểm phiên đăng nhập authenticated + jwt sub).
DO $$
DECLARE v_cnt INT;
BEGIN
    SET LOCAL role authenticated;
    PERFORM set_config('request.jwt.claim.sub', '55555555-5555-5555-5555-555555555555', true);
    IF auth.uid()::text <> '55555555-5555-5555-5555-555555555555' THEN
        RESET role;
        PERFORM pg_temp.fail('C6', format('auth.uid()=%s (kỳ vọng T1)', auth.uid()));
    ELSE
        SELECT count(*) INTO v_cnt FROM public.classes WHERE code = 'LOP-A';
        RESET role;
        IF v_cnt = 1 THEN
            PERFORM pg_temp.pass('C6', 'T1 thấy LOP-A');
        ELSE
            PERFORM pg_temp.fail('C6', format('T1 thấy %s row LOP-A (kỳ vọng 1)', v_cnt));
        END IF;
    END IF;
END $$;

-- C7: Teacher T1 KHÔNG xem được LOP-B.
DO $$
DECLARE v_cnt INT;
BEGIN
    SET LOCAL role authenticated;
    PERFORM set_config('request.jwt.claim.sub', '55555555-5555-5555-5555-555555555555', true);
    SELECT count(*) INTO v_cnt FROM public.classes WHERE code = 'LOP-B';
    RESET role;
    IF v_cnt = 0 THEN
        PERFORM pg_temp.pass('C7', 'T1 không thấy LOP-B');
    ELSE
        PERFORM pg_temp.fail('C7', format('T1 thấy %s row LOP-B (kỳ vọng 0)', v_cnt));
    END IF;
END $$;

-- C8: Student S1 xem được LOP-A.
DO $$
DECLARE v_cnt INT;
BEGIN
    SET LOCAL role authenticated;
    PERFORM set_config('request.jwt.claim.sub', '77777777-7777-7777-7777-777777777777', true);
    SELECT count(*) INTO v_cnt FROM public.classes WHERE code = 'LOP-A';
    RESET role;
    IF v_cnt = 1 THEN
        PERFORM pg_temp.pass('C8', 'S1 thấy LOP-A');
    ELSE
        PERFORM pg_temp.fail('C8', format('S1 thấy %s row (kỳ vọng 1)', v_cnt));
    END IF;
END $$;

-- C9: Student S1 KHÔNG xem lớp khác.
DO $$
DECLARE v_cnt INT;
BEGIN
    SET LOCAL role authenticated;
    PERFORM set_config('request.jwt.claim.sub', '77777777-7777-7777-7777-777777777777', true);
    SELECT count(*) INTO v_cnt FROM public.classes WHERE code = 'LOP-B';
    RESET role;
    IF v_cnt = 0 THEN
        PERFORM pg_temp.pass('C9', 'S1 không thấy LOP-B');
    ELSE
        PERFORM pg_temp.fail('C9', format('S1 thấy %s row (kỳ vọng 0)', v_cnt));
    END IF;
END $$;

-- C10: Student S1 chỉ xem membership của mình.
DO $$
DECLARE v_own INT; v_others INT;
BEGIN
    SET LOCAL role authenticated;
    PERFORM set_config('request.jwt.claim.sub', '77777777-7777-7777-7777-777777777777', true);
    SELECT count(*) INTO v_own    FROM public.class_memberships
     WHERE user_id = '77777777-7777-7777-7777-777777777777';
    SELECT count(*) INTO v_others FROM public.class_memberships
     WHERE user_id <> '77777777-7777-7777-7777-777777777777';
    RESET role;
    IF v_own >= 1 AND v_others = 0 THEN
        PERFORM pg_temp.pass('C10', format('own=%s others=%s', v_own, v_others));
    ELSE
        PERFORM pg_temp.fail('C10', format('own=%s others=%s (kỳ vọng >=1 và 0)', v_own, v_others));
    END IF;
END $$;

-- C11: Anonymous không đọc được classes.
DO $$
BEGIN
    SET LOCAL role anon;
    BEGIN
        PERFORM * FROM public.classes LIMIT 1;
        RESET role;
        PERFORM pg_temp.fail('C11', 'anon SELECT không bị chặn (kỳ vọng permission denied)');
    EXCEPTION
        WHEN insufficient_privilege THEN RESET role; PERFORM pg_temp.pass('C11', 'permission denied');
        WHEN OTHERS THEN RESET role; PERFORM pg_temp.fail('C11', format('SQLSTATE=%s: %s', SQLSTATE, SQLERRM));
    END;
END $$;

-- C12: Teacher T1 không tự tạo membership.
DO $$
DECLARE v_class UUID;
BEGIN
    SELECT id INTO v_class FROM public.classes WHERE code = 'LOP-B';
    SET LOCAL role authenticated;
    PERFORM set_config('request.jwt.claim.sub', '55555555-5555-5555-5555-555555555555', true);
    BEGIN
        INSERT INTO public.class_memberships (class_id, user_id, membership_role, created_by)
        VALUES (v_class, '55555555-5555-5555-5555-555555555555', 'teacher',
                '33333333-3333-3333-3333-333333333333');
        RESET role;
        PERFORM pg_temp.fail('C12', 'BUG: T1 INSERT thành công');
    EXCEPTION
        WHEN insufficient_privilege THEN RESET role; PERFORM pg_temp.pass('C12', 'permission denied');
        WHEN OTHERS THEN RESET role; PERFORM pg_temp.fail('C12', format('SQLSTATE=%s: %s', SQLSTATE, SQLERRM));
    END;
END $$;

-- C13: Không hard delete qua authenticated.
DO $$
BEGIN
    SET LOCAL role authenticated;
    PERFORM set_config('request.jwt.claim.sub', '33333333-3333-3333-3333-333333333333', true);
    BEGIN
        DELETE FROM public.classes WHERE code = 'LOP-A';
        RESET role;
        PERFORM pg_temp.fail('C13', 'BUG: DELETE thành công');
    EXCEPTION
        WHEN insufficient_privilege THEN RESET role; PERFORM pg_temp.pass('C13', 'permission denied');
        WHEN OTHERS THEN RESET role; PERFORM pg_temp.fail('C13', format('SQLSTATE=%s: %s', SQLSTATE, SQLERRM));
    END;
END $$;

-- C14: Archive lớp không làm mất lịch sử membership.
DO $$
DECLARE v_class UUID; v_before INT; v_after INT;
BEGIN
    SELECT id INTO v_class FROM public.classes WHERE code = 'LOP-A';
    SELECT count(*) INTO v_before FROM public.class_memberships WHERE class_id = v_class;
    UPDATE public.classes SET status = 'archived' WHERE id = v_class;
    SELECT count(*) INTO v_after FROM public.class_memberships WHERE class_id = v_class;
    UPDATE public.classes SET status = 'active' WHERE id = v_class;
    IF v_before = v_after AND v_before > 0 THEN
        PERFORM pg_temp.pass('C14', format('before=%s after=%s', v_before, v_after));
    ELSE
        PERFORM pg_temp.fail('C14', format('before=%s after=%s', v_before, v_after));
    END IF;
END $$;

-- C15: Kết thúc membership không làm mất lịch sử.
DO $$
DECLARE v_class UUID; v_mem UUID;
BEGIN
    SELECT id INTO v_class FROM public.classes WHERE code = 'LOP-A';
    SELECT id INTO v_mem FROM public.class_memberships
     WHERE class_id = v_class AND user_id = '77777777-7777-7777-7777-777777777777';
    UPDATE public.class_memberships SET status = 'inactive', ended_at = now() WHERE id = v_mem;
    IF EXISTS (SELECT 1 FROM public.class_memberships WHERE id = v_mem AND status = 'inactive') THEN
        UPDATE public.class_memberships SET status = 'active', ended_at = NULL WHERE id = v_mem;
        PERFORM pg_temp.pass('C15', 'Membership inactive lưu lại');
    ELSE
        PERFORM pg_temp.fail('C15', 'row biến mất sau UPDATE inactive');
    END IF;
END $$;

-- C16: DEFERRED_S2B — audit qua RPC admin chưa có; không tính PASS.
DO $$
BEGIN
    PERFORM pg_temp.defer('C16', 'audit qua RPC admin chưa có (S2B) — không tính PASS');
END $$;

-- C17: RLS không recursion.
DO $$
DECLARE v_cnt INT;
BEGIN
    SET LOCAL role authenticated;
    PERFORM set_config('request.jwt.claim.sub', '55555555-5555-5555-5555-555555555555', true);
    SELECT count(*) INTO v_cnt
      FROM public.classes c
      JOIN public.class_memberships m ON m.class_id = c.id
     WHERE c.code = 'LOP-A';
    RESET role;
    IF v_cnt >= 1 THEN
        PERFORM pg_temp.pass('C17', format('JOIN OK, %s row', v_cnt));
    ELSE
        PERFORM pg_temp.fail('C17', format('JOIN trả %s row (kỳ vọng >=1)', v_cnt));
    END IF;
EXCEPTION WHEN OTHERS THEN
    RESET role;
    PERFORM pg_temp.fail('C17', format('recursion/error: %s', SQLERRM));
END $$;

-- C18: Function privilege matrix.
DO $$
DECLARE
    v_bad TEXT := '';
BEGIN
    IF has_function_privilege('anon',          'public.is_class_teacher(uuid)',          'EXECUTE') THEN v_bad := v_bad || 'anon-teacher;'; END IF;
    IF has_function_privilege('anon',          'public.is_class_student(uuid)',          'EXECUTE') THEN v_bad := v_bad || 'anon-student;'; END IF;
    IF has_function_privilege('anon',          'public.is_class_member(uuid)',           'EXECUTE') THEN v_bad := v_bad || 'anon-member;'; END IF;
    IF has_function_privilege('anon',          'public.tg_class_memberships_validate()', 'EXECUTE') THEN v_bad := v_bad || 'anon-tg_val;'; END IF;
    IF has_function_privilege('anon',          'public.tg_validate_admin_creator()',     'EXECUTE') THEN v_bad := v_bad || 'anon-tg_creator;'; END IF;
    IF NOT has_function_privilege('authenticated', 'public.is_class_teacher(uuid)', 'EXECUTE') THEN v_bad := v_bad || 'missing-teacher;'; END IF;
    IF NOT has_function_privilege('authenticated', 'public.is_class_student(uuid)', 'EXECUTE') THEN v_bad := v_bad || 'missing-student;'; END IF;
    IF NOT has_function_privilege('authenticated', 'public.is_class_member(uuid)',  'EXECUTE') THEN v_bad := v_bad || 'missing-member;'; END IF;
    IF has_function_privilege('authenticated', 'public.tg_class_memberships_validate()', 'EXECUTE') THEN v_bad := v_bad || 'auth-tg_val;'; END IF;
    IF has_function_privilege('authenticated', 'public.tg_validate_admin_creator()',     'EXECUTE') THEN v_bad := v_bad || 'auth-tg_creator;'; END IF;
    IF v_bad = '' THEN
        PERFORM pg_temp.pass('C18', 'privilege matrix OK');
    ELSE
        PERFORM pg_temp.fail('C18', v_bad);
    END IF;
END $$;

--------------------------------------------------------------------------------
-- NHÓM B1 — Chuẩn hoá code/name (C19-C25)
--------------------------------------------------------------------------------

DO $$ BEGIN
    INSERT INTO public.classes (code, name, created_by)
    VALUES ('ABC', 'Lớp ABC', '33333333-3333-3333-3333-333333333333');
    PERFORM pg_temp.pass('C19', 'code=ABC OK');
EXCEPTION WHEN OTHERS THEN PERFORM pg_temp.fail('C19', format('SQLSTATE=%s: %s', SQLSTATE, SQLERRM)); END $$;

DO $$ BEGIN
    BEGIN
        INSERT INTO public.classes (code, name, created_by)
        VALUES ('abc', 'Lớp abc', '33333333-3333-3333-3333-333333333333');
        PERFORM pg_temp.fail('C20', 'BUG: unique CI không hoạt động');
    EXCEPTION
        WHEN unique_violation THEN PERFORM pg_temp.pass('C20', 'unique_violation');
        WHEN OTHERS THEN PERFORM pg_temp.fail('C20', format('SQLSTATE=%s: %s', SQLSTATE, SQLERRM));
    END;
END $$;

DO $$ BEGIN
    BEGIN
        INSERT INTO public.classes (code, name, created_by)
        VALUES (' ABC ', 'Lớp có khoảng trắng', '33333333-3333-3333-3333-333333333333');
        PERFORM pg_temp.fail('C21', 'BUG: lách unique bằng khoảng trắng');
    EXCEPTION
        WHEN check_violation THEN PERFORM pg_temp.pass('C21', 'check_violation btrim');
        WHEN OTHERS THEN PERFORM pg_temp.fail('C21', format('SQLSTATE=%s: %s', SQLSTATE, SQLERRM));
    END;
END $$;

DO $$ BEGIN
    BEGIN
        INSERT INTO public.classes (code, name, created_by)
        VALUES ('', 'Rỗng', '33333333-3333-3333-3333-333333333333');
        PERFORM pg_temp.fail('C22', 'BUG: code rỗng qua');
    EXCEPTION
        WHEN check_violation THEN PERFORM pg_temp.pass('C22', 'check_violation');
        WHEN OTHERS THEN PERFORM pg_temp.fail('C22', format('SQLSTATE=%s: %s', SQLSTATE, SQLERRM));
    END;
END $$;

DO $$ BEGIN
    BEGIN
        INSERT INTO public.classes (code, name, created_by)
        VALUES ('   ', 'Rỗng sau trim', '33333333-3333-3333-3333-333333333333');
        PERFORM pg_temp.fail('C23', 'BUG: code toàn khoảng trắng qua');
    EXCEPTION
        WHEN check_violation THEN PERFORM pg_temp.pass('C23', 'check_violation');
        WHEN OTHERS THEN PERFORM pg_temp.fail('C23', format('SQLSTATE=%s: %s', SQLSTATE, SQLERRM));
    END;
END $$;

DO $$ BEGIN
    BEGIN
        INSERT INTO public.classes (code, name, created_by)
        VALUES ('LOP-C24', ' Lớp A', '33333333-3333-3333-3333-333333333333');
        PERFORM pg_temp.fail('C24', 'BUG: name có leading space qua');
    EXCEPTION
        WHEN check_violation THEN PERFORM pg_temp.pass('C24', 'check_violation btrim name');
        WHEN OTHERS THEN PERFORM pg_temp.fail('C24', format('SQLSTATE=%s: %s', SQLSTATE, SQLERRM));
    END;
END $$;

DO $$ BEGIN
    INSERT INTO public.classes (code, name, created_by)
    VALUES ('LOP-C25', 'Lớp có 2 từ', '33333333-3333-3333-3333-333333333333');
    PERFORM pg_temp.pass('C25', 'name giữa có khoảng trắng OK');
EXCEPTION WHEN OTHERS THEN PERFORM pg_temp.fail('C25', format('SQLSTATE=%s: %s', SQLSTATE, SQLERRM)); END $$;

--------------------------------------------------------------------------------
-- NHÓM B2 — Lifecycle status ↔ ended_at (C26-C33)
--------------------------------------------------------------------------------

DO $$
DECLARE v_class UUID;
BEGIN
    INSERT INTO public.classes (code, name, created_by)
    VALUES ('LOP-LC', 'Lớp lifecycle', '33333333-3333-3333-3333-333333333333');
    SELECT id INTO v_class FROM public.classes WHERE code = 'LOP-LC';
    INSERT INTO public.class_memberships (class_id, user_id, membership_role, status, ended_at, created_by)
    VALUES (v_class, '77777777-7777-7777-7777-777777777777', 'student', 'active', NULL,
            '33333333-3333-3333-3333-333333333333');
    PERFORM pg_temp.pass('C26', 'active + ended_at=NULL OK');
EXCEPTION WHEN OTHERS THEN PERFORM pg_temp.fail('C26', format('SQLSTATE=%s: %s', SQLSTATE, SQLERRM)); END $$;

DO $$
DECLARE v_class UUID;
BEGIN
    SELECT id INTO v_class FROM public.classes WHERE code = 'LOP-LC';
    BEGIN
        INSERT INTO public.class_memberships (class_id, user_id, membership_role, status, ended_at, created_by)
        VALUES (v_class, '88888888-8888-8888-8888-888888888888', 'student', 'active', now(),
                '33333333-3333-3333-3333-333333333333');
        PERFORM pg_temp.fail('C27', 'BUG: active + ended_at NOT NULL qua');
    EXCEPTION
        WHEN check_violation THEN PERFORM pg_temp.pass('C27', 'check_violation lifecycle');
        WHEN OTHERS THEN PERFORM pg_temp.fail('C27', format('SQLSTATE=%s: %s', SQLSTATE, SQLERRM));
    END;
END $$;

DO $$
DECLARE v_class UUID;
BEGIN
    SELECT id INTO v_class FROM public.classes WHERE code = 'LOP-LC';
    BEGIN
        INSERT INTO public.class_memberships (class_id, user_id, membership_role, status, ended_at, created_by)
        VALUES (v_class, '88888888-8888-8888-8888-888888888888', 'student', 'inactive', NULL,
                '33333333-3333-3333-3333-333333333333');
        PERFORM pg_temp.fail('C28', 'BUG: inactive + ended_at NULL qua');
    EXCEPTION
        WHEN check_violation THEN PERFORM pg_temp.pass('C28', 'check_violation lifecycle');
        WHEN OTHERS THEN PERFORM pg_temp.fail('C28', format('SQLSTATE=%s: %s', SQLSTATE, SQLERRM));
    END;
END $$;

DO $$
DECLARE v_class UUID;
BEGIN
    SELECT id INTO v_class FROM public.classes WHERE code = 'LOP-LC';
    INSERT INTO public.class_memberships (class_id, user_id, membership_role, status, ended_at, created_by)
    VALUES (v_class, '88888888-8888-8888-8888-888888888888', 'student', 'inactive', now(),
            '33333333-3333-3333-3333-333333333333');
    PERFORM pg_temp.pass('C29', 'inactive + ended_at OK');
EXCEPTION WHEN OTHERS THEN PERFORM pg_temp.fail('C29', format('SQLSTATE=%s: %s', SQLSTATE, SQLERRM)); END $$;

DO $$
DECLARE v_class UUID;
BEGIN
    SELECT id INTO v_class FROM public.classes WHERE code = 'LOP-LC';
    BEGIN
        INSERT INTO public.class_memberships
            (class_id, user_id, membership_role, status, joined_at, ended_at, created_by)
        VALUES (v_class, '66666666-6666-6666-6666-666666666666', 'teacher', 'inactive',
                now(), now() - interval '1 day',
                '33333333-3333-3333-3333-333333333333');
        PERFORM pg_temp.fail('C30', 'BUG: ended_at < joined_at qua');
    EXCEPTION
        WHEN check_violation THEN PERFORM pg_temp.pass('C30', 'check_violation ended_after_joined');
        WHEN OTHERS THEN PERFORM pg_temp.fail('C30', format('SQLSTATE=%s: %s', SQLSTATE, SQLERRM));
    END;
END $$;

DO $$
DECLARE v_mem UUID;
BEGIN
    SELECT id INTO v_mem FROM public.class_memberships
     WHERE user_id = '88888888-8888-8888-8888-888888888888' AND status = 'inactive' LIMIT 1;
    BEGIN
        UPDATE public.class_memberships SET status = 'active' WHERE id = v_mem;
        PERFORM pg_temp.fail('C31', 'BUG: active nhưng ended_at còn');
    EXCEPTION
        WHEN check_violation THEN PERFORM pg_temp.pass('C31', 'check_violation');
        WHEN OTHERS THEN PERFORM pg_temp.fail('C31', format('SQLSTATE=%s: %s', SQLSTATE, SQLERRM));
    END;
END $$;

DO $$
DECLARE v_class UUID; v_mem UUID;
BEGIN
    SELECT id INTO v_class FROM public.classes WHERE code = 'LOP-LC';
    SELECT id INTO v_mem FROM public.class_memberships
     WHERE class_id = v_class AND user_id = '88888888-8888-8888-8888-888888888888'
       AND status = 'inactive' LIMIT 1;
    UPDATE public.class_memberships SET status = 'active', ended_at = NULL WHERE id = v_mem;
    PERFORM pg_temp.pass('C32', 'kích hoạt lại OK');
EXCEPTION WHEN OTHERS THEN PERFORM pg_temp.fail('C32', format('SQLSTATE=%s: %s', SQLSTATE, SQLERRM)); END $$;

DO $$
DECLARE v_class UUID; v_mem_old UUID;
BEGIN
    SELECT id INTO v_class FROM public.classes WHERE code = 'LOP-LC';
    INSERT INTO public.class_memberships
        (class_id, user_id, membership_role, status, ended_at, created_by)
    VALUES (v_class, '88888888-8888-8888-8888-888888888888', 'student', 'inactive', now(),
            '33333333-3333-3333-3333-333333333333')
    RETURNING id INTO v_mem_old;

    BEGIN
        UPDATE public.class_memberships SET status = 'active', ended_at = NULL WHERE id = v_mem_old;
        PERFORM pg_temp.fail('C33', 'BUG: partial unique không chặn');
    EXCEPTION
        WHEN unique_violation THEN PERFORM pg_temp.pass('C33', 'unique_violation partial');
        WHEN OTHERS THEN PERFORM pg_temp.fail('C33', format('SQLSTATE=%s: %s', SQLSTATE, SQLERRM));
    END;
END $$;

--------------------------------------------------------------------------------
-- NHÓM B3 — tg_validate_admin_creator (C34-C42)
--------------------------------------------------------------------------------

DO $$ BEGIN
    INSERT INTO public.classes (code, name, created_by)
    VALUES ('LOP-C34', 'C34', '44444444-4444-4444-4444-444444444444');
    PERFORM pg_temp.pass('C34', 'active admin làm created_by OK');
EXCEPTION WHEN OTHERS THEN PERFORM pg_temp.fail('C34', format('SQLSTATE=%s: %s', SQLSTATE, SQLERRM)); END $$;

DO $$ BEGIN
    BEGIN
        INSERT INTO public.classes (code, name, created_by)
        VALUES ('LOP-C35', 'C35', '55555555-5555-5555-5555-555555555555');
        PERFORM pg_temp.fail('C35', 'BUG: teacher làm created_by qua');
    EXCEPTION
        WHEN check_violation THEN PERFORM pg_temp.pass('C35', 'check_violation');
        WHEN OTHERS THEN PERFORM pg_temp.fail('C35', format('SQLSTATE=%s: %s', SQLSTATE, SQLERRM));
    END;
END $$;

DO $$ BEGIN
    BEGIN
        INSERT INTO public.classes (code, name, created_by)
        VALUES ('LOP-C36', 'C36', '77777777-7777-7777-7777-777777777777');
        PERFORM pg_temp.fail('C36', 'BUG: student làm created_by qua');
    EXCEPTION
        WHEN check_violation THEN PERFORM pg_temp.pass('C36', 'check_violation');
        WHEN OTHERS THEN PERFORM pg_temp.fail('C36', format('SQLSTATE=%s: %s', SQLSTATE, SQLERRM));
    END;
END $$;

DO $$ BEGIN
    BEGIN
        INSERT INTO public.classes (code, name, created_by)
        VALUES ('LOP-C37', 'C37', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa');
        PERFORM pg_temp.fail('C37', 'BUG: admin locked làm created_by qua');
    EXCEPTION
        WHEN check_violation THEN PERFORM pg_temp.pass('C37', 'check_violation');
        WHEN OTHERS THEN PERFORM pg_temp.fail('C37', format('SQLSTATE=%s: %s', SQLSTATE, SQLERRM));
    END;
END $$;

DO $$ BEGIN
    BEGIN
        INSERT INTO public.classes (code, name, created_by)
        VALUES ('LOP-C38', 'C38', '00000000-0000-0000-0000-000000000000');
        PERFORM pg_temp.fail('C38', 'BUG: UUID không tồn tại qua');
    EXCEPTION
        WHEN foreign_key_violation THEN PERFORM pg_temp.pass('C38', 'FK violation');
        WHEN check_violation THEN PERFORM pg_temp.pass('C38', 'check_violation từ trigger');
        WHEN OTHERS THEN PERFORM pg_temp.fail('C38', format('SQLSTATE=%s: %s', SQLSTATE, SQLERRM));
    END;
END $$;

DO $$ BEGIN
    BEGIN
        UPDATE public.classes SET created_by = '44444444-4444-4444-4444-444444444444'
         WHERE code = 'LOP-A';
        PERFORM pg_temp.fail('C39', 'BUG: created_by đổi được');
    EXCEPTION
        WHEN check_violation THEN PERFORM pg_temp.pass('C39', 'immutable check_violation');
        WHEN OTHERS THEN PERFORM pg_temp.fail('C39', format('SQLSTATE=%s: %s', SQLSTATE, SQLERRM));
    END;
END $$;

-- C40: Trusted writer (postgres) vẫn UPDATE được lớp sau khi người tạo lớp bị
-- khoá — trigger UPDATE của `tg_validate_admin_creator` KHÔNG kiểm trạng thái
-- hiện tại của người tạo cũ. Test này KHÔNG chứng minh phiên đăng nhập Admin B
-- có quyền — điều đó thuộc S2B (RPC admin).
DO $$
DECLARE v_class UUID;
BEGIN
    INSERT INTO public.classes (code, name, created_by)
    VALUES ('LOP-C40', 'Ban đầu', '33333333-3333-3333-3333-333333333333')
    RETURNING id INTO v_class;
    UPDATE public.profiles SET is_active = FALSE WHERE id = '33333333-3333-3333-3333-333333333333';
    UPDATE public.classes SET name = 'Đã đổi' WHERE id = v_class;
    UPDATE public.profiles SET is_active = TRUE WHERE id = '33333333-3333-3333-3333-333333333333';
    PERFORM pg_temp.pass('C40', 'trusted writer UPDATE lớp OK sau khi người tạo bị khoá; trigger UPDATE không kiểm active của creator cũ');
EXCEPTION WHEN OTHERS THEN
    UPDATE public.profiles SET is_active = TRUE WHERE id = '33333333-3333-3333-3333-333333333333';
    PERFORM pg_temp.fail('C40', format('SQLSTATE=%s: %s', SQLSTATE, SQLERRM));
END $$;

DO $$
DECLARE v_class UUID;
BEGIN
    SELECT id INTO v_class FROM public.classes WHERE code = 'LOP-A';
    BEGIN
        INSERT INTO public.class_memberships (class_id, user_id, membership_role, created_by)
        VALUES (v_class, '88888888-8888-8888-8888-888888888888', 'student',
                '55555555-5555-5555-5555-555555555555');
        PERFORM pg_temp.fail('C41', 'BUG: teacher created_by qua trên membership');
    EXCEPTION
        WHEN check_violation THEN PERFORM pg_temp.pass('C41', 'check_violation');
        WHEN OTHERS THEN PERFORM pg_temp.fail('C41', format('SQLSTATE=%s: %s', SQLSTATE, SQLERRM));
    END;
END $$;

DO $$
DECLARE v_mem UUID;
BEGIN
    SELECT id INTO v_mem FROM public.class_memberships
     WHERE user_id = '77777777-7777-7777-7777-777777777777' LIMIT 1;
    BEGIN
        UPDATE public.class_memberships SET created_by = '44444444-4444-4444-4444-444444444444'
         WHERE id = v_mem;
        PERFORM pg_temp.fail('C42', 'BUG: created_by membership đổi được');
    EXCEPTION
        WHEN check_violation THEN PERFORM pg_temp.pass('C42', 'immutable check_violation');
        WHEN OTHERS THEN PERFORM pg_temp.fail('C42', format('SQLSTATE=%s: %s', SQLSTATE, SQLERRM));
    END;
END $$;

--------------------------------------------------------------------------------
-- NHÓM B4 — Function owner + default privilege (C43-C49)
--------------------------------------------------------------------------------

DO $$
DECLARE v_owners_new TEXT[]; v_owner_old TEXT;
BEGIN
    SELECT array_agg(DISTINCT r.rolname)
      INTO v_owners_new
      FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
                     JOIN pg_roles     r ON r.oid = p.proowner
     WHERE n.nspname = 'public'
       AND p.proname IN ('tg_class_memberships_validate', 'tg_validate_admin_creator',
                          'is_class_teacher', 'is_class_student', 'is_class_member');
    SELECT r.rolname INTO v_owner_old
      FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
                     JOIN pg_roles     r ON r.oid = p.proowner
     WHERE n.nspname = 'public' AND p.proname = 'is_current_user_admin';
    IF array_length(v_owners_new, 1) = 1 AND v_owners_new[1] = v_owner_old THEN
        PERFORM pg_temp.pass('C43', format('owners_new=%s owner_S1=%s', v_owners_new, v_owner_old));
    ELSE
        PERFORM pg_temp.fail('C43', format('owners_new=%s owner_S1=%s', v_owners_new, v_owner_old));
    END IF;
END $$;

DO $$
DECLARE v_sa INT;
BEGIN
    SELECT count(*) INTO v_sa
      FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
                     JOIN pg_roles     r ON r.oid = p.proowner
     WHERE n.nspname = 'public'
       AND p.proname IN ('tg_class_memberships_validate', 'tg_validate_admin_creator',
                          'is_class_teacher', 'is_class_student', 'is_class_member')
       AND r.rolname = 'supabase_admin';
    IF v_sa = 0 THEN
        PERFORM pg_temp.pass('C44', 'không function nào thuộc supabase_admin');
    ELSE
        PERFORM pg_temp.fail('C44', format('sa_cnt=%s', v_sa));
    END IF;
END $$;

DO $$
DECLARE v_bad TEXT := '';
BEGIN
    IF has_function_privilege('public', 'public.is_class_teacher(uuid)',           'EXECUTE') THEN v_bad := v_bad || 'PUB-teacher;'; END IF;
    IF has_function_privilege('public', 'public.is_class_student(uuid)',           'EXECUTE') THEN v_bad := v_bad || 'PUB-student;'; END IF;
    IF has_function_privilege('public', 'public.is_class_member(uuid)',            'EXECUTE') THEN v_bad := v_bad || 'PUB-member;'; END IF;
    IF has_function_privilege('public', 'public.tg_class_memberships_validate()',  'EXECUTE') THEN v_bad := v_bad || 'PUB-tg_val;'; END IF;
    IF has_function_privilege('public', 'public.tg_validate_admin_creator()',      'EXECUTE') THEN v_bad := v_bad || 'PUB-tg_creator;'; END IF;
    IF v_bad = '' THEN PERFORM pg_temp.pass('C45', 'PUBLIC không EXECUTE');
    ELSE PERFORM pg_temp.fail('C45', v_bad); END IF;
END $$;

DO $$
DECLARE v_bad TEXT := '';
BEGIN
    IF has_function_privilege('anon', 'public.is_class_teacher(uuid)',           'EXECUTE') THEN v_bad := v_bad || 'anon-teacher;'; END IF;
    IF has_function_privilege('anon', 'public.is_class_student(uuid)',           'EXECUTE') THEN v_bad := v_bad || 'anon-student;'; END IF;
    IF has_function_privilege('anon', 'public.is_class_member(uuid)',            'EXECUTE') THEN v_bad := v_bad || 'anon-member;'; END IF;
    IF has_function_privilege('anon', 'public.tg_class_memberships_validate()',  'EXECUTE') THEN v_bad := v_bad || 'anon-tg_val;'; END IF;
    IF has_function_privilege('anon', 'public.tg_validate_admin_creator()',      'EXECUTE') THEN v_bad := v_bad || 'anon-tg_creator;'; END IF;
    IF v_bad = '' THEN PERFORM pg_temp.pass('C46', 'anon không EXECUTE');
    ELSE PERFORM pg_temp.fail('C46', v_bad); END IF;
END $$;

DO $$
DECLARE v_bad TEXT := '';
BEGIN
    IF NOT has_function_privilege('authenticated', 'public.is_class_teacher(uuid)', 'EXECUTE') THEN v_bad := v_bad || 'missing-teacher;'; END IF;
    IF NOT has_function_privilege('authenticated', 'public.is_class_student(uuid)', 'EXECUTE') THEN v_bad := v_bad || 'missing-student;'; END IF;
    IF NOT has_function_privilege('authenticated', 'public.is_class_member(uuid)',  'EXECUTE') THEN v_bad := v_bad || 'missing-member;'; END IF;
    IF v_bad = '' THEN PERFORM pg_temp.pass('C47', 'authenticated EXECUTE 3 helper');
    ELSE PERFORM pg_temp.fail('C47', v_bad); END IF;
END $$;

DO $$
DECLARE v_bad TEXT := '';
BEGIN
    IF has_function_privilege('authenticated', 'public.tg_class_memberships_validate()', 'EXECUTE') THEN v_bad := v_bad || 'auth-tg_val;'; END IF;
    IF has_function_privilege('authenticated', 'public.tg_validate_admin_creator()',     'EXECUTE') THEN v_bad := v_bad || 'auth-tg_creator;'; END IF;
    IF v_bad = '' THEN PERFORM pg_temp.pass('C48', 'authenticated KHÔNG EXECUTE trigger');
    ELSE PERFORM pg_temp.fail('C48', v_bad); END IF;
END $$;

DO $$
DECLARE v_owner_oid oid; v_anon_oid oid; v_auth_oid oid; v_bad_cnt INT;
BEGIN
    SELECT p.proowner INTO v_owner_oid
      FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
     WHERE n.nspname = 'public' AND p.proname = 'is_current_user_admin';
    SELECT oid INTO v_anon_oid FROM pg_roles WHERE rolname = 'anon';
    SELECT oid INTO v_auth_oid FROM pg_roles WHERE rolname = 'authenticated';
    SELECT count(*) INTO v_bad_cnt
      FROM pg_default_acl da,
           LATERAL aclexplode(da.defaclacl) AS ax
     WHERE da.defaclrole = v_owner_oid
       AND da.defaclnamespace = (SELECT oid FROM pg_namespace WHERE nspname = 'public')
       AND da.defaclobjtype = 'f'
       AND ax.privilege_type = 'EXECUTE'
       AND ax.grantee IN (0, v_anon_oid, v_auth_oid);
    IF v_bad_cnt = 0 THEN
        PERFORM pg_temp.pass('C49', 'default ACL app owner không lộ EXECUTE');
    ELSE
        PERFORM pg_temp.fail('C49', format('bad_cnt=%s', v_bad_cnt));
    END IF;
END $$;

--------------------------------------------------------------------------------
-- Kết quả cuối + fail-closed
-- Nếu có bất kỳ FAIL nào → RAISE EXCEPTION để runner báo lỗi thực sự.
--   - Không có FAIL: script chạy tới `ROLLBACK` cuối file (bên dưới).
--   - Có FAIL: `RAISE EXCEPTION` làm transaction rơi vào trạng thái aborted;
--     runner kết thúc truy vấn với lỗi. Câu lệnh `ROLLBACK` sau `RAISE
--     EXCEPTION` KHÔNG được thực thi trực tiếp; transaction chưa commit
--     được rollback khi request/connection kết thúc — fixture không leak.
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

    RAISE NOTICE 'S2A integration summary: PASS=%, FAIL=%, DEFERRED=%',
        v_pass_cnt, v_fail_cnt, v_defer_cnt;

    IF v_fail_cnt > 0 THEN
        SELECT string_agg(test_id || ' — ' || COALESCE(note, ''), E'\n')
          INTO v_fail_list
          FROM _test_results
         WHERE status = 'FAIL';
        RAISE EXCEPTION E'S2A integration FAILED (% FAIL / % PASS / % DEFERRED):\n%',
            v_fail_cnt, v_pass_cnt, v_defer_cnt, v_fail_list;
    END IF;
END $$;

ROLLBACK;
