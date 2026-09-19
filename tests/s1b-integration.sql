--------------------------------------------------------------------------------
-- S1B integration test suite — 49 test I1–I49 (Codex S1B v3)
--
-- Chạy trong 1 transaction BEGIN/ROLLBACK để không lưu dữ liệu test.
-- Dùng UUID và email giả (@example.local).
-- Kết quả PASS/FAIL ghi vào `_test_results` tạm và SELECT ra cuối transaction.
--
-- Ngữ cảnh: query chạy dưới role postgres/service_role của Supabase; giả lập
--   - `anon`           → SET LOCAL role TO anon
--   - `authenticated`  → SET LOCAL role TO authenticated + set_config claim.sub
--   - `service_role`   → SET LOCAL role TO service_role
--   Supabase `auth.uid()` đọc `current_setting('request.jwt.claim.sub')`.
--
-- Yêu cầu Codex:
--   - Không ghi token/service-role/password.
--   - Không email học viên thật.
--   - I36 chứng minh RESTRICT chặn xoá auth.users.
--   - I37–I46 chứng minh is_active=false bị chặn ở RLS/RPC với JWT còn hạn.
--   - Service role mở khoá được.
--------------------------------------------------------------------------------

BEGIN;

-- Bảng thu kết quả (temp, sẽ mất sau ROLLBACK)
CREATE TEMP TABLE _test_results (
    test_id  TEXT PRIMARY KEY,
    passed   BOOLEAN NOT NULL,
    note     TEXT
) ON COMMIT DROP;

-- Helper ghi kết quả gọn
CREATE OR REPLACE FUNCTION pg_temp.rec(p_id TEXT, p_ok BOOLEAN, p_note TEXT DEFAULT NULL)
RETURNS void LANGUAGE sql AS $$
    INSERT INTO _test_results VALUES (p_id, p_ok, p_note)
    ON CONFLICT (test_id) DO UPDATE SET passed = EXCLUDED.passed, note = EXCLUDED.note;
$$;

--------------------------------------------------------------------------------
-- Fixture: 3 user giả (student S, teacher T, admin A)
-- INSERT vào auth.users → trigger tg_handle_new_auth_user tạo profile mặc định
-- role='student'. Bootstrap admin bằng UPDATE trực tiếp (chạy dưới postgres).
--------------------------------------------------------------------------------
DO $$
DECLARE
    v_s UUID := '11111111-1111-1111-1111-111111111111';
    v_t UUID := '22222222-2222-2222-2222-222222222222';
    v_a UUID := '33333333-3333-3333-3333-333333333333';
    v_b UUID := '44444444-4444-4444-4444-444444444444';  -- admin thứ hai
BEGIN
    INSERT INTO auth.users (id, email, raw_user_meta_data, aud, role, created_at, updated_at)
    VALUES
        (v_s, 's.test@example.local', jsonb_build_object('full_name','Student Test'), 'authenticated', 'authenticated', now(), now()),
        (v_t, 't.test@example.local', jsonb_build_object('full_name','Teacher Test'), 'authenticated', 'authenticated', now(), now()),
        (v_a, 'a.test@example.local', jsonb_build_object('full_name','Admin Test'),   'authenticated', 'authenticated', now(), now()),
        (v_b, 'b.test@example.local', jsonb_build_object('full_name','Admin Second'), 'authenticated', 'authenticated', now(), now());

    UPDATE public.profiles SET role = 'teacher' WHERE id = v_t;
    UPDATE public.profiles SET role = 'admin', is_active = TRUE WHERE id IN (v_a, v_b);
END $$;

--------------------------------------------------------------------------------
-- I1  Anon SELECT profiles → permission denied
-- I2  Anon gọi RPC update_own_profile → permission denied
--------------------------------------------------------------------------------
DO $$
DECLARE v_ok boolean := false;
BEGIN
    SET LOCAL role TO anon;
    BEGIN
        PERFORM * FROM public.profiles LIMIT 1;
        v_ok := false;
    EXCEPTION WHEN insufficient_privilege THEN v_ok := true;
    END;
    RESET role;
    PERFORM pg_temp.rec('I1', v_ok, 'anon SELECT profiles');
END $$;

-- I2: chỉ PASS nếu insufficient_privilege (42501); FAIL nếu 28000 vì điều đó
-- chứng minh anon đã vào được function (Codex S1B vòng 2).
DO $$
DECLARE v_ok boolean := false; v_note text;
BEGIN
    SET LOCAL role TO anon;
    BEGIN
        PERFORM public.update_own_profile('X');
        v_ok := false;
        v_note := 'không RAISE — anon gọi được?';
    EXCEPTION
        WHEN insufficient_privilege THEN v_ok := true; v_note := '42501 (permission denied)';
        WHEN OTHERS THEN v_ok := false; v_note := format('SQLSTATE=%s (không phải 42501)', SQLSTATE);
    END;
    RESET role;
    PERFORM pg_temp.rec('I2', v_ok, v_note);
END $$;

--------------------------------------------------------------------------------
-- I3  Student SELECT profiles → chỉ 1 dòng của mình
-- I4  Student UPDATE trực tiếp profiles → permission denied
-- I5  Student INSERT/DELETE profiles → permission denied
--------------------------------------------------------------------------------
DO $$
DECLARE v_ok boolean; v_cnt int; v_s UUID := '11111111-1111-1111-1111-111111111111';
BEGIN
    SET LOCAL role TO authenticated;
    PERFORM set_config('request.jwt.claim.sub', v_s::text, true);
    SELECT count(*) INTO v_cnt FROM public.profiles;
    v_ok := (v_cnt = 1);
    RESET role;
    PERFORM set_config('request.jwt.claim.sub', '', true);
    PERFORM pg_temp.rec('I3', v_ok, format('cnt=%s (kỳ vọng 1)', v_cnt));
END $$;

DO $$
DECLARE v_ok boolean := false; v_s UUID := '11111111-1111-1111-1111-111111111111';
BEGIN
    SET LOCAL role TO authenticated;
    PERFORM set_config('request.jwt.claim.sub', v_s::text, true);
    BEGIN
        UPDATE public.profiles SET full_name = 'x' WHERE id = v_s;
        v_ok := false;
    EXCEPTION WHEN insufficient_privilege THEN v_ok := true;
    END;
    RESET role;
    PERFORM pg_temp.rec('I4', v_ok, 'UPDATE trực tiếp bị permission denied');
END $$;

DO $$
DECLARE v_ok boolean := true; v_s UUID := '11111111-1111-1111-1111-111111111111';
BEGIN
    SET LOCAL role TO authenticated;
    PERFORM set_config('request.jwt.claim.sub', v_s::text, true);
    BEGIN
        INSERT INTO public.profiles (id, full_name) VALUES (v_s, 'x');
        v_ok := false;
    EXCEPTION WHEN insufficient_privilege THEN NULL;
    END;
    BEGIN
        DELETE FROM public.profiles WHERE id = v_s;
        v_ok := false;
    EXCEPTION WHEN insufficient_privilege THEN NULL;
    END;
    RESET role;
    PERFORM pg_temp.rec('I5', v_ok, 'INSERT+DELETE profiles bị chặn');
END $$;

--------------------------------------------------------------------------------
-- I6  Student gọi update_own_profile('New Name') → OK, full_name đổi
-- I7  Student gọi update_own_profile('') → RAISE
-- I8  Student gọi update_own_profile(>150) → RAISE
-- I9  Teacher tương tự (role không đổi sau update_own_profile)
--------------------------------------------------------------------------------
DO $$
DECLARE v_ok boolean; v_name text; v_s UUID := '11111111-1111-1111-1111-111111111111';
BEGIN
    SET LOCAL role TO authenticated;
    PERFORM set_config('request.jwt.claim.sub', v_s::text, true);
    PERFORM public.update_own_profile('Student New');
    SELECT full_name INTO v_name FROM public.profiles WHERE id = v_s;
    v_ok := (v_name = 'Student New');
    RESET role;
    PERFORM pg_temp.rec('I6', v_ok, format('name=%s', v_name));
END $$;

DO $$
DECLARE v_ok boolean := false; v_s UUID := '11111111-1111-1111-1111-111111111111';
BEGIN
    SET LOCAL role TO authenticated;
    PERFORM set_config('request.jwt.claim.sub', v_s::text, true);
    BEGIN
        PERFORM public.update_own_profile('   ');
        v_ok := false;
    EXCEPTION WHEN sqlstate '22023' THEN v_ok := true;
    END;
    RESET role;
    PERFORM pg_temp.rec('I7', v_ok, 'rỗng bị RAISE 22023');
END $$;

DO $$
DECLARE v_ok boolean := false; v_s UUID := '11111111-1111-1111-1111-111111111111';
BEGIN
    SET LOCAL role TO authenticated;
    PERFORM set_config('request.jwt.claim.sub', v_s::text, true);
    BEGIN
        PERFORM public.update_own_profile(repeat('a', 200));
        v_ok := false;
    EXCEPTION WHEN sqlstate '22023' THEN v_ok := true;
    END;
    RESET role;
    PERFORM pg_temp.rec('I8', v_ok, '200 chars bị RAISE 22023');
END $$;

DO $$
DECLARE v_ok boolean; v_role text; v_t UUID := '22222222-2222-2222-2222-222222222222';
BEGIN
    SET LOCAL role TO authenticated;
    PERFORM set_config('request.jwt.claim.sub', v_t::text, true);
    PERFORM public.update_own_profile('Teacher Updated');
    SELECT role INTO v_role FROM public.profiles WHERE id = v_t;
    v_ok := (v_role = 'teacher');
    RESET role;
    PERFORM pg_temp.rec('I9', v_ok, format('role=%s (kỳ vọng teacher)', v_role));
END $$;

--------------------------------------------------------------------------------
-- I10 Student INSERT trực tiếp consent → permission denied
-- I11 Student record_consent 2 lần → idempotent (1 dòng)
-- I12 Student record_consent('') → RAISE
-- I13 Student UPDATE/DELETE consent → trigger RAISE
--------------------------------------------------------------------------------
DO $$
DECLARE v_ok boolean := false; v_s UUID := '11111111-1111-1111-1111-111111111111';
BEGIN
    SET LOCAL role TO authenticated;
    PERFORM set_config('request.jwt.claim.sub', v_s::text, true);
    BEGIN
        INSERT INTO public.consent_records (user_id, consent_type, policy_version)
        VALUES (v_s, 'nd13', 'v1');
        v_ok := false;
    EXCEPTION WHEN insufficient_privilege THEN v_ok := true;
    END;
    RESET role;
    PERFORM pg_temp.rec('I10', v_ok, 'INSERT trực tiếp bị chặn');
END $$;

DO $$
DECLARE v_ok boolean; v_cnt int; v_s UUID := '11111111-1111-1111-1111-111111111111';
BEGIN
    SET LOCAL role TO authenticated;
    PERFORM set_config('request.jwt.claim.sub', v_s::text, true);
    PERFORM public.record_consent('nd13', 'v1');
    PERFORM public.record_consent('nd13', 'v1');
    SELECT count(*) INTO v_cnt FROM public.consent_records WHERE user_id = v_s;
    v_ok := (v_cnt = 1);
    RESET role;
    PERFORM pg_temp.rec('I11', v_ok, format('cnt=%s (idempotent)', v_cnt));
END $$;

DO $$
DECLARE v_ok boolean := false; v_s UUID := '11111111-1111-1111-1111-111111111111';
BEGIN
    SET LOCAL role TO authenticated;
    PERFORM set_config('request.jwt.claim.sub', v_s::text, true);
    BEGIN
        PERFORM public.record_consent('', 'v1');
        v_ok := false;
    EXCEPTION WHEN sqlstate '22023' THEN v_ok := true;
    END;
    RESET role;
    PERFORM pg_temp.rec('I12', v_ok, 'consent_type rỗng bị RAISE');
END $$;

DO $$
DECLARE v_ok_u boolean := false; v_ok_d boolean := false; v_s UUID := '11111111-1111-1111-1111-111111111111';
BEGIN
    SET LOCAL role TO postgres;  -- postgres bypass GRANT nhưng trigger vẫn chạy
    BEGIN
        UPDATE public.consent_records SET consent_type = 'x' WHERE user_id = v_s;
        v_ok_u := false;
    EXCEPTION WHEN sqlstate '42501' THEN v_ok_u := true;
    END;
    BEGIN
        DELETE FROM public.consent_records WHERE user_id = v_s;
        v_ok_d := false;
    EXCEPTION WHEN sqlstate '42501' THEN v_ok_d := true;
    END;
    RESET role;
    PERFORM pg_temp.rec('I13', v_ok_u AND v_ok_d, format('UPDATE=%s DELETE=%s (immutable)', v_ok_u, v_ok_d));
END $$;

--------------------------------------------------------------------------------
-- I14 Student INSERT trực tiếp data_deletion_requests → permission denied
-- I15 Student request_data_deletion → OK
-- I16 Student request_data_deletion lần 2 → RAISE (partial unique)
-- I17 Student SELECT deletion của user khác → 0 rows
--------------------------------------------------------------------------------
DO $$
DECLARE v_ok boolean := false; v_s UUID := '11111111-1111-1111-1111-111111111111';
BEGIN
    SET LOCAL role TO authenticated;
    PERFORM set_config('request.jwt.claim.sub', v_s::text, true);
    BEGIN
        INSERT INTO public.data_deletion_requests (user_id, status) VALUES (v_s, 'received');
        v_ok := false;
    EXCEPTION WHEN insufficient_privilege THEN v_ok := true;
    END;
    RESET role;
    PERFORM pg_temp.rec('I14', v_ok, 'INSERT trực tiếp bị chặn');
END $$;

DO $$
DECLARE v_ok boolean; v_id UUID; v_status text; v_s UUID := '11111111-1111-1111-1111-111111111111';
BEGIN
    SET LOCAL role TO authenticated;
    PERFORM set_config('request.jwt.claim.sub', v_s::text, true);
    v_id := public.request_data_deletion('lý do test');
    SELECT status INTO v_status FROM public.data_deletion_requests WHERE id = v_id;
    v_ok := (v_status = 'received' AND v_id IS NOT NULL);
    RESET role;
    PERFORM pg_temp.rec('I15', v_ok, format('id=%s status=%s', v_id, v_status));
END $$;

DO $$
DECLARE v_ok boolean := false; v_s UUID := '11111111-1111-1111-1111-111111111111';
BEGIN
    SET LOCAL role TO authenticated;
    PERFORM set_config('request.jwt.claim.sub', v_s::text, true);
    BEGIN
        PERFORM public.request_data_deletion('lần 2');
        v_ok := false;
    EXCEPTION WHEN sqlstate '23505' THEN v_ok := true;
    END;
    RESET role;
    PERFORM pg_temp.rec('I16', v_ok, 'yêu cầu thứ 2 bị RAISE 23505');
END $$;

DO $$
DECLARE v_ok boolean; v_cnt int; v_t UUID := '22222222-2222-2222-2222-222222222222';
BEGIN
    SET LOCAL role TO authenticated;
    PERFORM set_config('request.jwt.claim.sub', v_t::text, true);
    SELECT count(*) INTO v_cnt FROM public.data_deletion_requests;
    v_ok := (v_cnt = 0);  -- teacher chưa có request nào của mình
    RESET role;
    PERFORM pg_temp.rec('I17', v_ok, format('teacher thấy %s (kỳ vọng 0)', v_cnt));
END $$;

--------------------------------------------------------------------------------
-- I18 Student gọi admin_update_profile_sensitive → 'Chỉ admin.'
-- I19 Student gọi admin_handle_deletion_request → 'Chỉ admin.'
-- I20 Student gọi is_current_user_admin() → FALSE
--------------------------------------------------------------------------------
DO $$
DECLARE v_ok boolean := false; v_s UUID := '11111111-1111-1111-1111-111111111111';
BEGIN
    SET LOCAL role TO authenticated;
    PERFORM set_config('request.jwt.claim.sub', v_s::text, true);
    BEGIN
        PERFORM public.admin_update_profile_sensitive(v_s, 'admin', NULL, NULL);
        v_ok := false;
    EXCEPTION WHEN sqlstate '42501' THEN v_ok := true;
    END;
    RESET role;
    PERFORM pg_temp.rec('I18', v_ok, 'student không phải admin');
END $$;

DO $$
DECLARE v_ok boolean := false; v_s UUID := '11111111-1111-1111-1111-111111111111';
BEGIN
    SET LOCAL role TO authenticated;
    PERFORM set_config('request.jwt.claim.sub', v_s::text, true);
    BEGIN
        PERFORM public.admin_handle_deletion_request(extensions.gen_random_uuid(), 'completed', NULL);
        v_ok := false;
    EXCEPTION WHEN sqlstate '42501' THEN v_ok := true;
    END;
    RESET role;
    PERFORM pg_temp.rec('I19', v_ok, 'student không phải admin');
END $$;

DO $$
DECLARE v_res boolean; v_s UUID := '11111111-1111-1111-1111-111111111111';
BEGIN
    SET LOCAL role TO authenticated;
    PERFORM set_config('request.jwt.claim.sub', v_s::text, true);
    SELECT public.is_current_user_admin() INTO v_res;
    RESET role;
    PERFORM pg_temp.rec('I20', v_res IS FALSE, format('helper trả %s', v_res));
END $$;

--------------------------------------------------------------------------------
-- I21 Admin gọi admin_update_profile_sensitive với UUID không tồn tại → RAISE P0002 + không audit
-- I22 Admin gọi admin_update_profile_sensitive nâng student→teacher → OK + audit
-- I23 Admin gọi admin_handle_deletion_request với UUID không tồn tại → RAISE + không audit
-- I24 Admin gọi admin_handle_deletion_request với request thật → OK + audit không chứa resolution_note
--------------------------------------------------------------------------------
DO $$
DECLARE v_ok boolean := false; v_a UUID := '33333333-3333-3333-3333-333333333333';
        v_ghost UUID := '99999999-9999-9999-9999-999999999999';
        v_before int; v_after int;
BEGIN
    SET LOCAL role TO authenticated;
    PERFORM set_config('request.jwt.claim.sub', v_a::text, true);
    SELECT count(*) INTO v_before FROM public.audit_logs;
    BEGIN
        PERFORM public.admin_update_profile_sensitive(v_ghost, 'teacher', NULL, NULL);
    EXCEPTION WHEN sqlstate 'P0002' THEN v_ok := true;
    END;
    SELECT count(*) INTO v_after FROM public.audit_logs;
    RESET role;
    PERFORM pg_temp.rec('I21', v_ok AND v_before = v_after, format('audit before=%s after=%s', v_before, v_after));
END $$;

DO $$
DECLARE v_role text; v_ok boolean; v_a UUID := '33333333-3333-3333-3333-333333333333';
        v_s UUID := '11111111-1111-1111-1111-111111111111';
        v_audit int;
BEGIN
    SET LOCAL role TO authenticated;
    PERFORM set_config('request.jwt.claim.sub', v_a::text, true);
    PERFORM public.admin_update_profile_sensitive(v_s, 'teacher', NULL, NULL);
    SELECT count(*) INTO v_audit FROM public.audit_logs
        WHERE action='admin_update_profile_sensitive' AND target_id = v_s;
    RESET role;
    SELECT role INTO v_role FROM public.profiles WHERE id = v_s;
    v_ok := (v_role = 'teacher' AND v_audit >= 1);
    PERFORM pg_temp.rec('I22', v_ok, format('role=%s audit=%s', v_role, v_audit));
END $$;

DO $$
DECLARE v_ok boolean := false; v_a UUID := '33333333-3333-3333-3333-333333333333';
        v_ghost UUID := '99999999-9999-9999-9999-999999999999';
        v_before int; v_after int;
BEGIN
    SET LOCAL role TO authenticated;
    PERFORM set_config('request.jwt.claim.sub', v_a::text, true);
    SELECT count(*) INTO v_before FROM public.audit_logs;
    BEGIN
        PERFORM public.admin_handle_deletion_request(v_ghost, 'completed', NULL);
    EXCEPTION WHEN sqlstate 'P0002' THEN v_ok := true;
    END;
    SELECT count(*) INTO v_after FROM public.audit_logs;
    RESET role;
    PERFORM pg_temp.rec('I23', v_ok AND v_before = v_after, format('audit before=%s after=%s', v_before, v_after));
END $$;

DO $$
DECLARE v_ok boolean; v_a UUID := '33333333-3333-3333-3333-333333333333';
        v_s UUID := '11111111-1111-1111-1111-111111111111';
        v_req UUID; v_meta jsonb;
BEGIN
    SELECT id INTO v_req FROM public.data_deletion_requests WHERE user_id = v_s LIMIT 1;
    SET LOCAL role TO authenticated;
    PERFORM set_config('request.jwt.claim.sub', v_a::text, true);
    PERFORM public.admin_handle_deletion_request(v_req, 'completed', 'note nhạy cảm');
    SELECT meta INTO v_meta FROM public.audit_logs
        WHERE action='admin_handle_deletion_request' AND target_id = v_req
        ORDER BY created_at DESC LIMIT 1;
    v_ok := (v_meta IS NOT NULL AND NOT (v_meta ? 'resolution_note'));
    RESET role;
    PERFORM pg_temp.rec('I24', v_ok, format('meta=%s', v_meta::text));
END $$;

--------------------------------------------------------------------------------
-- I25 Admin SELECT audit_logs → thấy nhiều dòng
-- I26 Student SELECT audit_logs → 0 dòng (không phải admin)
-- I27 Bất kỳ role INSERT trực tiếp audit_logs → permission denied
--------------------------------------------------------------------------------
DO $$
DECLARE v_cnt int; v_ok boolean; v_a UUID := '33333333-3333-3333-3333-333333333333';
BEGIN
    SET LOCAL role TO authenticated;
    PERFORM set_config('request.jwt.claim.sub', v_a::text, true);
    SELECT count(*) INTO v_cnt FROM public.audit_logs;
    v_ok := (v_cnt > 0);
    RESET role;
    PERFORM pg_temp.rec('I25', v_ok, format('admin thấy %s dòng audit', v_cnt));
END $$;

DO $$
DECLARE v_cnt int; v_ok boolean; v_s UUID := '11111111-1111-1111-1111-111111111111';
BEGIN
    SET LOCAL role TO authenticated;
    PERFORM set_config('request.jwt.claim.sub', v_s::text, true);
    SELECT count(*) INTO v_cnt FROM public.audit_logs;
    v_ok := (v_cnt = 0);
    RESET role;
    PERFORM pg_temp.rec('I26', v_ok, format('student thấy %s (kỳ vọng 0)', v_cnt));
END $$;

DO $$
DECLARE v_ok boolean := false; v_s UUID := '11111111-1111-1111-1111-111111111111';
BEGIN
    SET LOCAL role TO authenticated;
    PERFORM set_config('request.jwt.claim.sub', v_s::text, true);
    BEGIN
        INSERT INTO public.audit_logs (actor_id, action) VALUES (v_s, 'x');
        v_ok := false;
    EXCEPTION WHEN insufficient_privilege THEN v_ok := true;
    END;
    RESET role;
    PERFORM pg_temp.rec('I27', v_ok, 'authenticated không INSERT audit');
END $$;

--------------------------------------------------------------------------------
-- I28 Trigger tạo profile: metadata role='admin' bị bỏ qua, role vẫn 'student'
-- I29 Trigger: full_name 500 ký tự bị cắt 150
--------------------------------------------------------------------------------
DO $$
DECLARE v_ok boolean; v_role text; v_x UUID := '55555555-5555-5555-5555-555555555555';
BEGIN
    INSERT INTO auth.users (id, email, raw_user_meta_data, aud, role, created_at, updated_at)
    VALUES (v_x, 'evil@example.local',
            jsonb_build_object('role','admin','is_active',false,'full_name','Evil'),
            'authenticated','authenticated', now(), now());
    SELECT role INTO v_role FROM public.profiles WHERE id = v_x;
    v_ok := (v_role = 'student');
    PERFORM pg_temp.rec('I28', v_ok, format('role=%s (kỳ vọng student)', v_role));
END $$;

DO $$
DECLARE v_ok boolean; v_len int; v_y UUID := '66666666-6666-6666-6666-666666666666';
BEGIN
    INSERT INTO auth.users (id, email, raw_user_meta_data, aud, role, created_at, updated_at)
    VALUES (v_y, 'long@example.local',
            jsonb_build_object('full_name', repeat('N', 500)),
            'authenticated','authenticated', now(), now());
    SELECT char_length(full_name) INTO v_len FROM public.profiles WHERE id = v_y;
    v_ok := (v_len = 150);
    PERFORM pg_temp.rec('I29', v_ok, format('len=%s (kỳ vọng 150)', v_len));
END $$;

--------------------------------------------------------------------------------
-- I30 is_current_user_admin() không recursion khi gọi nhiều lần
-- I31 Update profile của user chưa có profile → RAISE P0002 (edge case)
-- I32 Student gọi log_audit trực tiếp → permission denied
-- I33 Cross-user: student A không thấy consent/deletion của student B
-- I34 Timestamp spoofing runtime: student INSERT consent với accepted_at
--     tương lai dưới role authenticated; PASS chỉ khi insufficient_privilege
--     và số bản ghi consent của student KHÔNG tăng.
-- I35 Role enumeration: helper không nhận UUID, không có API dò role user khác
--------------------------------------------------------------------------------
DO $$
DECLARE v_ok boolean; v_a UUID := '33333333-3333-3333-3333-333333333333';
BEGIN
    SET LOCAL role TO authenticated;
    PERFORM set_config('request.jwt.claim.sub', v_a::text, true);
    -- gọi nhiều lần
    PERFORM public.is_current_user_admin();
    PERFORM public.is_current_user_admin();
    PERFORM public.is_current_user_admin();
    v_ok := true;
    RESET role;
    PERFORM pg_temp.rec('I30', v_ok, 'không recursion');
EXCEPTION WHEN OTHERS THEN
    PERFORM pg_temp.rec('I30', false, SQLERRM);
END $$;

DO $$
DECLARE v_ok boolean := false;
        v_orphan UUID := '77777777-7777-7777-7777-777777777777';
BEGIN
    -- Không tạo profile cho v_orphan (không insert auth.users)
    SET LOCAL role TO authenticated;
    PERFORM set_config('request.jwt.claim.sub', v_orphan::text, true);
    BEGIN
        PERFORM public.update_own_profile('X');
        v_ok := false;
    EXCEPTION
        WHEN sqlstate 'P0002' THEN v_ok := true;
        WHEN sqlstate '42501' THEN v_ok := true; -- account not active cũng chấp nhận
        WHEN OTHERS THEN v_ok := false;
    END;
    RESET role;
    PERFORM pg_temp.rec('I31', v_ok, 'user không có profile bị chặn');
END $$;

DO $$
DECLARE v_ok boolean := false; v_s UUID := '11111111-1111-1111-1111-111111111111';
BEGIN
    SET LOCAL role TO authenticated;
    PERFORM set_config('request.jwt.claim.sub', v_s::text, true);
    BEGIN
        PERFORM public.log_audit('evil', NULL, NULL, '{}'::jsonb);
        v_ok := false;
    EXCEPTION WHEN insufficient_privilege THEN v_ok := true;
    END;
    RESET role;
    PERFORM pg_temp.rec('I32', v_ok, 'authenticated không EXECUTE log_audit');
END $$;

DO $$
DECLARE v_ok boolean; v_cnt int;
        v_x UUID := '55555555-5555-5555-5555-555555555555';  -- evil user (student)
BEGIN
    SET LOCAL role TO authenticated;
    PERFORM set_config('request.jwt.claim.sub', v_x::text, true);
    SELECT count(*) INTO v_cnt FROM public.consent_records;
    v_ok := (v_cnt = 0);
    RESET role;
    PERFORM pg_temp.rec('I33', v_ok, format('cross-user thấy %s', v_cnt));
END $$;

-- I34: Timestamp spoofing runtime (Codex S1B vòng 2).
-- Student cố INSERT consent trực tiếp với accepted_at trong tương lai.
-- Chỉ PASS nếu insufficient_privilege và không có dòng consent giả nào tạo.
DO $$
DECLARE v_ok boolean := false; v_before int; v_after int;
        v_s UUID := '11111111-1111-1111-1111-111111111111';
        v_note text;
BEGIN
    SET LOCAL role TO postgres;
    SELECT count(*) INTO v_before FROM public.consent_records WHERE user_id = v_s;
    RESET role;

    SET LOCAL role TO authenticated;
    PERFORM set_config('request.jwt.claim.sub', v_s::text, true);
    BEGIN
        INSERT INTO public.consent_records (user_id, consent_type, policy_version, accepted_at)
        VALUES (v_s, 'spoof', 'v1', now() + interval '30 days');
        v_ok := false;
        v_note := 'INSERT thành công — client giả accepted_at tương lai';
    EXCEPTION
        WHEN insufficient_privilege THEN v_ok := true;
        WHEN OTHERS THEN v_ok := false; v_note := format('SQLSTATE=%s (kỳ vọng 42501)', SQLSTATE);
    END;
    RESET role;

    SET LOCAL role TO postgres;
    SELECT count(*) INTO v_after FROM public.consent_records WHERE user_id = v_s;
    RESET role;

    IF v_ok AND v_after <> v_before THEN
        v_ok := false;
        v_note := format('có %s consent giả bị chèn dù RAISE', v_after - v_before);
    END IF;
    PERFORM pg_temp.rec('I34',
        v_ok,
        COALESCE(v_note, format('permission denied + không consent giả (before=%s after=%s)', v_before, v_after)));
END $$;

DO $$
DECLARE v_ok boolean := true;
BEGIN
    -- I35: helper không nhận UUID → không có API dò role
    -- pg_proc verify signature không tham số
    IF EXISTS (
        SELECT 1 FROM pg_proc
         WHERE proname = 'is_current_user_admin'
           AND pronargs > 0
    ) OR EXISTS (
        SELECT 1 FROM pg_proc
         WHERE proname = 'is_current_user_active'
           AND pronargs > 0
    ) THEN
        v_ok := false;
    END IF;
    PERFORM pg_temp.rec('I35', v_ok, 'helper không nhận tham số');
END $$;

--------------------------------------------------------------------------------
-- I36 Xoá auth.users khi profile còn → FK RESTRICT (SQLSTATE 23503)
--     Sau lỗi: profile/consent/audit/deletion còn nguyên
--------------------------------------------------------------------------------
DO $$
DECLARE v_ok boolean := false;
        v_s UUID := '11111111-1111-1111-1111-111111111111';
        v_prof int; v_consent int; v_audit int; v_del int;
BEGIN
    BEGIN
        DELETE FROM auth.users WHERE id = v_s;
        v_ok := false;
    EXCEPTION WHEN foreign_key_violation THEN v_ok := true;
    END;
    SELECT count(*) INTO v_prof    FROM public.profiles WHERE id = v_s;
    SELECT count(*) INTO v_consent FROM public.consent_records WHERE user_id = v_s;
    SELECT count(*) INTO v_audit   FROM public.audit_logs WHERE actor_id = v_s;
    SELECT count(*) INTO v_del     FROM public.data_deletion_requests WHERE user_id = v_s;
    PERFORM pg_temp.rec('I36',
        v_ok AND v_prof = 1 AND v_consent >= 1 AND v_del >= 1,
        format('FK violation OK; profile=%s consent=%s audit=%s deletion=%s', v_prof, v_consent, v_audit, v_del));
END $$;

--------------------------------------------------------------------------------
-- I37–I46 Khoá tài khoản: admin đặt is_active=false, student vẫn "còn JWT"
--------------------------------------------------------------------------------

-- Setup: admin đặt student S is_active=false
DO $$
DECLARE v_a UUID := '33333333-3333-3333-3333-333333333333';
        v_s UUID := '11111111-1111-1111-1111-111111111111';
BEGIN
    SET LOCAL role TO authenticated;
    PERFORM set_config('request.jwt.claim.sub', v_a::text, true);
    PERFORM public.admin_update_profile_sensitive(v_s, NULL, false, NULL);
    RESET role;
END $$;

-- I37 SELECT profiles → 0 rows
DO $$
DECLARE v_cnt int; v_ok boolean; v_s UUID := '11111111-1111-1111-1111-111111111111';
BEGIN
    SET LOCAL role TO authenticated;
    PERFORM set_config('request.jwt.claim.sub', v_s::text, true);
    SELECT count(*) INTO v_cnt FROM public.profiles;
    v_ok := (v_cnt = 0);
    RESET role;
    PERFORM pg_temp.rec('I37', v_ok, format('SELECT profiles cnt=%s (kỳ vọng 0)', v_cnt));
END $$;

-- I38 SELECT consent → 0 rows
DO $$
DECLARE v_cnt int; v_ok boolean; v_s UUID := '11111111-1111-1111-1111-111111111111';
BEGIN
    SET LOCAL role TO authenticated;
    PERFORM set_config('request.jwt.claim.sub', v_s::text, true);
    SELECT count(*) INTO v_cnt FROM public.consent_records;
    v_ok := (v_cnt = 0);
    RESET role;
    PERFORM pg_temp.rec('I38', v_ok, format('consent cnt=%s (kỳ vọng 0)', v_cnt));
END $$;

-- I39 SELECT deletion → 0 rows
DO $$
DECLARE v_cnt int; v_ok boolean; v_s UUID := '11111111-1111-1111-1111-111111111111';
BEGIN
    SET LOCAL role TO authenticated;
    PERFORM set_config('request.jwt.claim.sub', v_s::text, true);
    SELECT count(*) INTO v_cnt FROM public.data_deletion_requests;
    v_ok := (v_cnt = 0);
    RESET role;
    PERFORM pg_temp.rec('I39', v_ok, format('deletion cnt=%s (kỳ vọng 0)', v_cnt));
END $$;

-- I40 update_own_profile → RAISE 42501
DO $$
DECLARE v_ok boolean := false; v_s UUID := '11111111-1111-1111-1111-111111111111';
BEGIN
    SET LOCAL role TO authenticated;
    PERFORM set_config('request.jwt.claim.sub', v_s::text, true);
    BEGIN
        PERFORM public.update_own_profile('New');
    EXCEPTION WHEN sqlstate '42501' THEN v_ok := true;
    END;
    RESET role;
    PERFORM pg_temp.rec('I40', v_ok, 'update bị chặn (42501)');
END $$;

-- I41 record_consent → RAISE 42501
DO $$
DECLARE v_ok boolean := false; v_s UUID := '11111111-1111-1111-1111-111111111111';
BEGIN
    SET LOCAL role TO authenticated;
    PERFORM set_config('request.jwt.claim.sub', v_s::text, true);
    BEGIN
        PERFORM public.record_consent('new_type', 'v1');
    EXCEPTION WHEN sqlstate '42501' THEN v_ok := true;
    END;
    RESET role;
    PERFORM pg_temp.rec('I41', v_ok, 'consent bị chặn (42501)');
END $$;

-- I42 request_data_deletion → RAISE 42501
DO $$
DECLARE v_ok boolean := false; v_s UUID := '11111111-1111-1111-1111-111111111111';
BEGIN
    SET LOCAL role TO authenticated;
    PERFORM set_config('request.jwt.claim.sub', v_s::text, true);
    BEGIN
        PERFORM public.request_data_deletion('vẫn muốn xoá');
    EXCEPTION WHEN sqlstate '42501' THEN v_ok := true;
    END;
    RESET role;
    PERFORM pg_temp.rec('I42', v_ok, 'deletion bị chặn (42501)');
END $$;

-- I43 Student bị khoá gọi RPC admin → 'Chỉ admin.'
DO $$
DECLARE v_ok boolean := false; v_s UUID := '11111111-1111-1111-1111-111111111111';
BEGIN
    SET LOCAL role TO authenticated;
    PERFORM set_config('request.jwt.claim.sub', v_s::text, true);
    BEGIN
        PERFORM public.admin_update_profile_sensitive(v_s, 'admin', NULL, NULL);
    EXCEPTION WHEN sqlstate '42501' THEN v_ok := true;
    END;
    RESET role;
    PERFORM pg_temp.rec('I43', v_ok, 'admin RPC bị chặn');
END $$;

-- I44 Admin B khoá admin A; A dùng JWT cũ gọi admin RPC → 'Chỉ admin.'
DO $$
DECLARE v_ok boolean := false;
        v_b UUID := '44444444-4444-4444-4444-444444444444';
        v_a UUID := '33333333-3333-3333-3333-333333333333';
        v_s UUID := '11111111-1111-1111-1111-111111111111';
BEGIN
    -- Admin B khoá admin A
    SET LOCAL role TO authenticated;
    PERFORM set_config('request.jwt.claim.sub', v_b::text, true);
    PERFORM public.admin_update_profile_sensitive(v_a, NULL, false, NULL);
    RESET role;

    -- Admin A dùng JWT cũ (claim.sub vẫn = A) — nay bị khoá
    SET LOCAL role TO authenticated;
    PERFORM set_config('request.jwt.claim.sub', v_a::text, true);
    BEGIN
        PERFORM public.admin_update_profile_sensitive(v_s, 'admin', NULL, NULL);
    EXCEPTION WHEN sqlstate '42501' THEN v_ok := true;
    END;
    RESET role;
    PERFORM pg_temp.rec('I44', v_ok, 'admin bị khoá không còn quyền admin');
END $$;

-- I45 Service role mở khoá student S
DO $$
DECLARE v_ok boolean; v_active boolean;
        v_s UUID := '11111111-1111-1111-1111-111111111111';
BEGIN
    SET LOCAL role TO service_role;
    UPDATE public.profiles SET is_active = TRUE WHERE id = v_s;
    RESET role;
    SELECT is_active INTO v_active FROM public.profiles WHERE id = v_s;
    v_ok := (v_active = TRUE);
    PERFORM pg_temp.rec('I45', v_ok, format('is_active=%s', v_active));
END $$;

-- I46 Sau mở khoá, student S có thể gọi update_own_profile
DO $$
DECLARE v_ok boolean; v_name text; v_s UUID := '11111111-1111-1111-1111-111111111111';
BEGIN
    SET LOCAL role TO authenticated;
    PERFORM set_config('request.jwt.claim.sub', v_s::text, true);
    PERFORM public.update_own_profile('Reactivated');
    SELECT full_name INTO v_name FROM public.profiles WHERE id = v_s;
    v_ok := (v_name = 'Reactivated');
    RESET role;
    PERFORM pg_temp.rec('I46', v_ok, format('name=%s (kỳ vọng Reactivated)', v_name));
END $$;

--------------------------------------------------------------------------------
-- I47 Ma trận quyền function sau migration 002 (Codex S1B vòng 2)
--     - anon: KHÔNG có EXECUTE trên bất kỳ function dự án.
--     - authenticated: chỉ EXECUTE đúng allowlist (7 function).
--     - authenticated: KHÔNG có EXECUTE log_audit và 3 trigger function.
--     - service_role: đủ quyền cần thiết cho toàn bộ 11 function.
--------------------------------------------------------------------------------
DO $$
DECLARE
    v_ok boolean := true; v_note text := '';
    v_row record;
    ALLOWLIST_AUTH text[] := ARRAY[
        'public.is_current_user_active()',
        'public.is_current_user_admin()',
        'public.update_own_profile(text)',
        'public.record_consent(text,text)',
        'public.request_data_deletion(text)',
        'public.admin_update_profile_sensitive(uuid,text,boolean,boolean)',
        'public.admin_handle_deletion_request(uuid,text,text)'
    ];
    ALL_FUNCS text[] := ARRAY[
        'public.is_current_user_active()',
        'public.is_current_user_admin()',
        'public.update_own_profile(text)',
        'public.record_consent(text,text)',
        'public.request_data_deletion(text)',
        'public.admin_update_profile_sensitive(uuid,text,boolean,boolean)',
        'public.admin_handle_deletion_request(uuid,text,text)',
        'public.log_audit(text,text,uuid,jsonb)',
        'public.tg_set_updated_at()',
        'public.tg_forbid_modification()',
        'public.tg_handle_new_auth_user()'
    ];
    fn text;
BEGIN
    -- (1) anon: không có EXECUTE cho function nào của dự án
    FOREACH fn IN ARRAY ALL_FUNCS LOOP
        IF has_function_privilege('anon', fn, 'EXECUTE') THEN
            v_ok := false;
            v_note := v_note || format(' anon-can-exec-%s;', fn);
        END IF;
    END LOOP;

    -- (2) authenticated: chỉ EXECUTE allowlist
    FOREACH fn IN ARRAY ALL_FUNCS LOOP
        IF fn = ANY(ALLOWLIST_AUTH) THEN
            IF NOT has_function_privilege('authenticated', fn, 'EXECUTE') THEN
                v_ok := false;
                v_note := v_note || format(' auth-missing-%s;', fn);
            END IF;
        ELSE
            IF has_function_privilege('authenticated', fn, 'EXECUTE') THEN
                v_ok := false;
                v_note := v_note || format(' auth-extra-%s;', fn);
            END IF;
        END IF;
    END LOOP;

    -- (3) service_role: EXECUTE mọi function
    FOREACH fn IN ARRAY ALL_FUNCS LOOP
        IF NOT has_function_privilege('service_role', fn, 'EXECUTE') THEN
            v_ok := false;
            v_note := v_note || format(' srv-missing-%s;', fn);
        END IF;
    END LOOP;

    PERFORM pg_temp.rec('I47', v_ok, COALESCE(NULLIF(v_note, ''), 'ma trận khớp allowlist'));
END $$;

--------------------------------------------------------------------------------
-- I48 Runtime probe — chứng minh function mới do app owner tạo không lộ
--     EXECUTE cho anon/authenticated/PUBLIC sau khi migration 003 khoá
--     default privileges (Codex S1B vòng 3).
--
--     Yêu cầu:
--     1. Lấy owner của 11 function ứng dụng, xác minh cùng owner.
--     2. SET LOCAL role = app owner rồi CREATE FUNCTION probe.
--     3. Explicit REVOKE ALL ON FUNCTION probe FROM PUBLIC (mirror convention
--        migration 001) — kiểm định combo default + REVOKE PUBLIC sạch.
--     4. Dùng aclexplode(COALESCE(proacl, acldefault('f', proowner))) + OID:
--        probe không được có grant EXECUTE cho grantee IN (0=PUBLIC,
--        v_anon_oid, v_auth_oid).
--     5. Dùng aclexplode(defaclacl) trên pg_default_acl của app owner:
--        default ACL không cấp EXECUTE cho PUBLIC/anon/authenticated.
--     6. KHÔNG dùng proacl::text, defaclacl::text, regex, string matching.
--     7. ROLLBACK sẽ xoá probe (nằm trong outer BEGIN).
--------------------------------------------------------------------------------
DO $$
DECLARE
    APP_FUNCS text[] := ARRAY[
        'is_current_user_active','is_current_user_admin','update_own_profile',
        'record_consent','request_data_deletion','admin_update_profile_sensitive',
        'admin_handle_deletion_request','log_audit','tg_set_updated_at',
        'tg_forbid_modification','tg_handle_new_auth_user'
    ];
    v_ok           boolean := true;
    v_note         text    := '';
    v_owner_cnt    int;
    v_present_cnt  int;
    v_owner        text;
    v_owner_oid    oid;
    v_anon_oid     oid;
    v_auth_oid     oid;
    v_probe_bad    int;
    v_default_bad  int;
BEGIN
    -- (1) Xác minh 11 function ứng dụng cùng owner
    SELECT count(*), count(DISTINCT p.proowner)
      INTO v_present_cnt, v_owner_cnt
      FROM pg_proc p
      JOIN pg_namespace n ON n.oid = p.pronamespace
     WHERE n.nspname = 'public'
       AND p.proname = ANY(APP_FUNCS);

    IF v_present_cnt <> array_length(APP_FUNCS, 1) THEN
        v_ok := false;
        v_note := v_note || format('missing-app-funcs=%s/%s;',
                                    v_present_cnt, array_length(APP_FUNCS,1));
    END IF;
    IF v_owner_cnt <> 1 THEN
        v_ok := false;
        v_note := v_note || format('app-funcs-owner-cnt=%s;', v_owner_cnt);
    END IF;

    SELECT r.rolname, p.proowner
      INTO v_owner, v_owner_oid
      FROM pg_proc p
      JOIN pg_namespace n ON n.oid = p.pronamespace
      JOIN pg_roles     r ON r.oid = p.proowner
     WHERE n.nspname = 'public' AND p.proname = 'is_current_user_admin';

    SELECT oid INTO v_anon_oid FROM pg_roles WHERE rolname = 'anon';
    SELECT oid INTO v_auth_oid FROM pg_roles WHERE rolname = 'authenticated';

    IF v_anon_oid IS NULL OR v_auth_oid IS NULL THEN
        v_ok := false;
        v_note := v_note || 'missing-anon-or-auth-oid;';
    END IF;

    -- (2)-(3) Tạo probe DƯỚI role app owner, sau đó REVOKE PUBLIC explicit
    BEGIN
        EXECUTE format('SET LOCAL role TO %I', v_owner);
        CREATE FUNCTION public._probe_i48()
        RETURNS TEXT LANGUAGE sql AS $body$ SELECT 'probe' $body$;
        EXECUTE 'REVOKE ALL ON FUNCTION public._probe_i48() FROM PUBLIC';
        RESET role;
    EXCEPTION WHEN OTHERS THEN
        RESET role;
        v_ok := false;
        v_note := v_note || format('probe-create-failed=%s;', SQLERRM);
    END;

    -- (4) Kiểm ACL probe qua aclexplode + OID (không text/regex)
    SELECT count(*) INTO v_probe_bad
      FROM pg_proc p,
           LATERAL aclexplode(COALESCE(p.proacl, acldefault('f', p.proowner))) AS ax
     WHERE p.pronamespace = (SELECT oid FROM pg_namespace WHERE nspname = 'public')
       AND p.proname = '_probe_i48'
       AND ax.privilege_type = 'EXECUTE'
       AND ax.grantee IN (0, v_anon_oid, v_auth_oid);

    IF v_probe_bad > 0 THEN
        v_ok := false;
        v_note := v_note || format('probe-execute-leaked=%s;', v_probe_bad);
    END IF;

    -- (5) Kiểm default ACL của app owner qua aclexplode + OID
    SELECT count(*) INTO v_default_bad
      FROM pg_default_acl da,
           LATERAL aclexplode(da.defaclacl) AS ax
     WHERE da.defaclrole = v_owner_oid
       AND da.defaclnamespace = (SELECT oid FROM pg_namespace WHERE nspname = 'public')
       AND da.defaclobjtype = 'f'
       AND ax.privilege_type = 'EXECUTE'
       AND ax.grantee IN (0, v_anon_oid, v_auth_oid);

    IF v_default_bad > 0 THEN
        v_ok := false;
        v_note := v_note || format('default-acl-owner-%s-leaked=%s;',
                                    v_owner, v_default_bad);
    END IF;

    PERFORM pg_temp.rec('I48',
        v_ok,
        COALESCE(NULLIF(v_note, ''),
                 format('app owner=%s (oid %s); probe.ACL + default ACL sạch EXECUTE cho PUBLIC/anon/auth',
                        v_owner, v_owner_oid)));
END $$;

--------------------------------------------------------------------------------
-- I49 Documentation test — role hệ thống Supabase nằm NGOÀI phạm vi migration
--     ứng dụng (Codex S1B vòng 3).
--
--     Mục đích: ghi nhận rằng migration 002/003 chỉ khoá EXECUTE cho function
--     do app owner (postgres) tạo. Role hệ thống như supabase_admin có thể có
--     default privileges riêng, nhưng chỉ áp cho function do supabase_admin
--     tạo — KHÔNG áp lên function ứng dụng.
--
--     Test PASS khi:
--     - Không có function ứng dụng nào (11 function) thuộc supabase_admin.
--     - Default ACL của các role KHÁC app owner (nếu tồn tại) không được
--       giả định áp lên function của app owner. Chúng chỉ ảnh hưởng object
--       do chính role đó tạo trong tương lai — nằm ngoài phạm vi.
--
--     Test này không cố ALTER default privilege của supabase_admin
--     (nằm ngoài phạm vi ứng dụng — Codex S1B vòng 3).
--------------------------------------------------------------------------------
DO $$
DECLARE
    APP_FUNCS text[] := ARRAY[
        'is_current_user_active','is_current_user_admin','update_own_profile',
        'record_consent','request_data_deletion','admin_update_profile_sensitive',
        'admin_handle_deletion_request','log_audit','tg_set_updated_at',
        'tg_forbid_modification','tg_handle_new_auth_user'
    ];
    v_ok         boolean := true;
    v_note       text    := '';
    v_sa_funcs   int;
    v_other_owners_default_cnt int;
    v_owner_oid  oid;
BEGIN
    -- (a) Không function ứng dụng nào thuộc supabase_admin
    SELECT count(*) INTO v_sa_funcs
      FROM pg_proc p
      JOIN pg_namespace n ON n.oid = p.pronamespace
      JOIN pg_roles     r ON r.oid = p.proowner
     WHERE n.nspname = 'public'
       AND p.proname = ANY(APP_FUNCS)
       AND r.rolname = 'supabase_admin';

    IF v_sa_funcs > 0 THEN
        v_ok := false;
        v_note := v_note || format('app-funcs-owned-by-supabase_admin=%s;', v_sa_funcs);
    END IF;

    -- (b) Đếm default ACL của role KHÁC app owner (chỉ để ghi nhận, không fail)
    SELECT p.proowner INTO v_owner_oid
      FROM pg_proc p
      JOIN pg_namespace n ON n.oid = p.pronamespace
     WHERE n.nspname = 'public' AND p.proname = 'is_current_user_admin';

    SELECT count(*) INTO v_other_owners_default_cnt
      FROM pg_default_acl da
     WHERE da.defaclnamespace = (SELECT oid FROM pg_namespace WHERE nspname = 'public')
       AND da.defaclobjtype = 'f'
       AND da.defaclrole <> v_owner_oid;

    PERFORM pg_temp.rec('I49',
        v_ok,
        COALESCE(NULLIF(v_note, ''),
                 format('supabase_admin nằm ngoài phạm vi; app-funcs không thuộc supabase_admin; %s default ACL của role khác app owner (ngoài phạm vi)',
                        v_other_owners_default_cnt)));
END $$;

--------------------------------------------------------------------------------
-- Xuất kết quả toàn bộ
--------------------------------------------------------------------------------
SELECT test_id, passed, note FROM _test_results ORDER BY test_id;

ROLLBACK;
