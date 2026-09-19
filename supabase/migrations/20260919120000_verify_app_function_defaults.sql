--------------------------------------------------------------------------------
-- Migration 003 — Verify app owner + khoá default privilege (Codex S1B v3)
--
-- Vá lỗi của migration 002:
--   - Migration 002 vòng qua MỌI role có default privileges và WARNING khi
--     không đủ quyền — dẫn tới supabase_admin bị bỏ qua âm thầm. Đó là
--     role hệ thống Supabase, KHÔNG thuộc phạm vi migration ứng dụng.
--   - Migration 003 chỉ khoá default privileges của owner ứng dụng đã
--     được xác minh, kiểm hậu kỳ bằng catalog + OID (không text/regex).
--
-- Nguyên tắc:
--   - 11 function ứng dụng phải cùng một owner. Nếu không → RAISE.
--   - Owner đó phải là role mà migration runner có quyền `ALTER DEFAULT
--     PRIVILEGES FOR ROLE`. Kiểm gián tiếp bằng cách chạy statement — nếu
--     insufficient_privilege thì RAISE (không WARNING).
--   - Nếu function ứng dụng thuộc supabase_admin → RAISE để Codex quyết,
--     KHÔNG tự xử lý.
--   - Sau khi ALTER, dùng `aclexplode(defaclacl)` + role OID để xác minh
--     default ACL của owner ứng dụng KHÔNG cấp EXECUTE cho PUBLIC (grantee=0)
--     hoặc anon hoặc authenticated. Nếu còn → RAISE (rollback).
--------------------------------------------------------------------------------

BEGIN;

DO $$
DECLARE
    APP_FUNCS text[] := ARRAY[
        'is_current_user_active',
        'is_current_user_admin',
        'update_own_profile',
        'record_consent',
        'request_data_deletion',
        'admin_update_profile_sensitive',
        'admin_handle_deletion_request',
        'log_audit',
        'tg_set_updated_at',
        'tg_forbid_modification',
        'tg_handle_new_auth_user'
    ];
    v_owner_cnt        int;
    v_owner            text;
    v_owner_oid        oid;
    v_present_cnt      int;
    v_anon_oid         oid;
    v_auth_oid         oid;
    v_bad_cnt          int;
BEGIN
    ------------------------------------------------------------------
    -- 1. Kiểm 11 function ứng dụng tồn tại và cùng một owner
    ------------------------------------------------------------------
    SELECT count(DISTINCT p.proowner)
      INTO v_owner_cnt
      FROM pg_proc p
      JOIN pg_namespace n ON n.oid = p.pronamespace
     WHERE n.nspname = 'public'
       AND p.proname = ANY(APP_FUNCS);

    SELECT count(*)
      INTO v_present_cnt
      FROM pg_proc p
      JOIN pg_namespace n ON n.oid = p.pronamespace
     WHERE n.nspname = 'public'
       AND p.proname = ANY(APP_FUNCS);

    IF v_present_cnt <> array_length(APP_FUNCS, 1) THEN
        RAISE EXCEPTION
            'Thiếu function ứng dụng: có % / % — migration 001 chưa apply đúng?',
            v_present_cnt, array_length(APP_FUNCS, 1);
    END IF;

    IF v_owner_cnt <> 1 THEN
        RAISE EXCEPTION
            '11 function ứng dụng có % owner khác nhau — cần Codex xử lý',
            v_owner_cnt;
    END IF;

    SELECT r.rolname, p.proowner
      INTO v_owner, v_owner_oid
      FROM pg_proc p
      JOIN pg_namespace n ON n.oid = p.pronamespace
      JOIN pg_roles     r ON r.oid = p.proowner
     WHERE n.nspname = 'public'
       AND p.proname = 'is_current_user_admin';

    RAISE NOTICE 'App function owner = % (oid %)', v_owner, v_owner_oid;

    ------------------------------------------------------------------
    -- 2. Guard: owner không được là supabase_admin (role hệ thống)
    ------------------------------------------------------------------
    IF v_owner = 'supabase_admin' THEN
        RAISE EXCEPTION
            'App function owner = supabase_admin (role hệ thống) — dừng, cần Codex xử lý';
    END IF;

    ------------------------------------------------------------------
    -- 3. ALTER DEFAULT PRIVILEGES cho ĐÚNG app owner đã xác minh
    --    Nếu runner không đủ quyền → EXECUTE sẽ RAISE insufficient_privilege
    --    và outer transaction rollback (KHÔNG WARNING nuốt lỗi).
    ------------------------------------------------------------------
    EXECUTE format(
        'ALTER DEFAULT PRIVILEGES FOR ROLE %I IN SCHEMA public '
        'REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC, anon, authenticated',
        v_owner
    );

    RAISE NOTICE 'Đã REVOKE default EXECUTE của role % trên function public', v_owner;

    ------------------------------------------------------------------
    -- 4. Kiểm hậu kỳ bằng aclexplode + OID (không dùng text/regex)
    --    Phải KHÔNG có bất kỳ default grant EXECUTE nào cho:
    --      - PUBLIC (grantee = 0)
    --      - anon (grantee = OID của anon)
    --      - authenticated (grantee = OID của authenticated)
    ------------------------------------------------------------------
    SELECT oid INTO v_anon_oid FROM pg_roles WHERE rolname = 'anon';
    SELECT oid INTO v_auth_oid FROM pg_roles WHERE rolname = 'authenticated';

    IF v_anon_oid IS NULL OR v_auth_oid IS NULL THEN
        RAISE EXCEPTION 'Không tìm thấy OID của anon hoặc authenticated';
    END IF;

    SELECT count(*) INTO v_bad_cnt
      FROM pg_default_acl da,
           LATERAL aclexplode(da.defaclacl) AS ax
     WHERE da.defaclrole = v_owner_oid
       AND da.defaclnamespace = (SELECT oid FROM pg_namespace WHERE nspname = 'public')
       AND da.defaclobjtype = 'f'
       AND ax.privilege_type = 'EXECUTE'
       AND ax.grantee IN (0, v_anon_oid, v_auth_oid);

    IF v_bad_cnt > 0 THEN
        RAISE EXCEPTION
            'default ACL của owner % vẫn cấp EXECUTE cho PUBLIC/anon/authenticated (% grant)',
            v_owner, v_bad_cnt;
    END IF;

    RAISE NOTICE
        'Kiểm hậu kỳ OK: default ACL của owner % không cấp EXECUTE cho PUBLIC/anon/authenticated',
        v_owner;

    ------------------------------------------------------------------
    -- 5. Ghi chú phạm vi (comment schema-level)
    --    Migration 003 CHỈ khoá owner ứng dụng. Role hệ thống Supabase
    --    (vd. supabase_admin) do Supabase quản lý và nằm ngoài phạm vi
    --    migration này. Function do role hệ thống khác tạo phải được
    --    đánh giá riêng.
    ------------------------------------------------------------------
    COMMENT ON SCHEMA public IS
        'App function owner default privileges đã khoá (migration 003). '
        'Role hệ thống Supabase như supabase_admin nằm ngoài phạm vi.';
END $$;

COMMIT;
