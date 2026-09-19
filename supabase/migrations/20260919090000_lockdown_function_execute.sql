--------------------------------------------------------------------------------
-- Migration 002 — Lockdown EXECUTE quyền function (Codex S1B fix I32)
--
-- Nguyên nhân sửa:
--   Supabase project có ALTER DEFAULT PRIVILEGES cấp EXECUTE ON FUNCTIONS
--   trong schema public cho anon/authenticated/service_role. Migration 001
--   chỉ `REVOKE ALL ... FROM PUBLIC` — không thu hồi grant riêng cho anon
--   hay authenticated. Kết quả: `log_audit` và toàn bộ RPC mở cho anon.
--
-- Migration 002 KHÔNG sửa migration 001 (đã apply). Bổ sung 2 lớp:
--   A. Thu hồi EXECUTE hiện tại khỏi PUBLIC/anon/authenticated cho MỌI
--      function public, sau đó GRANT lại cho authenticated theo allowlist.
--   B. Khoá default privilege để function tạo trong tương lai không tự động
--      lộ ra anon/authenticated. Áp cho MỖI role owner của default privileges
--      thay vì hardcode (Codex yêu cầu không hardcode/đoán role).
--
-- log_audit KHÔNG có trong allowlist — chỉ gọi qua RPC server-side khác.
-- Trigger function (tg_*) KHÔNG có trong allowlist.
-- service_role giữ nguyên (kênh máy chủ tin cậy, không bị REVOKE ở đây).
--------------------------------------------------------------------------------

BEGIN;

--------------------------------------------------------------------------------
-- 0. Guard — verify owner của function public khớp với role có default
--    privileges. Migration này CHỈ chạy nếu match; nếu không, RAISE để dừng.
--------------------------------------------------------------------------------
DO $$
DECLARE
    v_fn_owner text;
    v_cnt      int;
BEGIN
    SELECT r.rolname
      INTO v_fn_owner
      FROM pg_proc p
      JOIN pg_namespace n ON n.oid = p.pronamespace
      JOIN pg_roles     r ON r.oid = p.proowner
     WHERE n.nspname = 'public'
       AND p.proname = 'is_current_user_admin'
     LIMIT 1;

    IF v_fn_owner IS NULL THEN
        RAISE EXCEPTION 'Không tìm thấy function public.is_current_user_admin — migration 001 chưa apply?';
    END IF;

    SELECT count(*)
      INTO v_cnt
      FROM pg_default_acl da
      JOIN pg_namespace n ON n.oid = da.defaclnamespace
      JOIN pg_roles     r ON r.oid = da.defaclrole
     WHERE n.nspname = 'public'
       AND da.defaclobjtype = 'f'
       AND r.rolname = v_fn_owner;

    IF v_cnt = 0 THEN
        RAISE EXCEPTION 'Owner % không có default privileges cho function schema public — cần Codex xác nhận', v_fn_owner;
    END IF;

    RAISE NOTICE 'Guard OK: function owner = %, có default privileges tương ứng', v_fn_owner;
END $$;

--------------------------------------------------------------------------------
-- A. Thu hồi + cấp lại allowlist cho function hiện tại
--------------------------------------------------------------------------------
REVOKE EXECUTE ON ALL FUNCTIONS IN SCHEMA public
    FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.is_current_user_active()
    TO authenticated;

GRANT EXECUTE ON FUNCTION public.is_current_user_admin()
    TO authenticated;

GRANT EXECUTE ON FUNCTION public.update_own_profile(TEXT)
    TO authenticated;

GRANT EXECUTE ON FUNCTION public.record_consent(TEXT, TEXT)
    TO authenticated;

GRANT EXECUTE ON FUNCTION public.request_data_deletion(TEXT)
    TO authenticated;

GRANT EXECUTE ON FUNCTION public.admin_update_profile_sensitive(
    UUID, TEXT, BOOLEAN, BOOLEAN
)
    TO authenticated;

GRANT EXECUTE ON FUNCTION public.admin_handle_deletion_request(
    UUID, TEXT, TEXT
)
    TO authenticated;

-- log_audit KHÔNG được GRANT cho anon/authenticated (chỉ RPC server gọi).
-- tg_set_updated_at / tg_forbid_modification / tg_handle_new_auth_user
--     là trigger function — KHÔNG được GRANT cho API roles.

--------------------------------------------------------------------------------
-- B. Khoá default privilege — áp cho MỖI role owner default privileges
--    Không hardcode role. Loop qua pg_default_acl để tìm role thực tế.
--------------------------------------------------------------------------------
DO $$
DECLARE v_role text;
BEGIN
    FOR v_role IN
        SELECT DISTINCT r.rolname
          FROM pg_default_acl da
          JOIN pg_namespace n ON n.oid = da.defaclnamespace
          JOIN pg_roles     r ON r.oid = da.defaclrole
         WHERE n.nspname = 'public'
           AND da.defaclobjtype = 'f'
    LOOP
        BEGIN
            EXECUTE format(
                'ALTER DEFAULT PRIVILEGES FOR ROLE %I IN SCHEMA public REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC, anon, authenticated',
                v_role
            );
            RAISE NOTICE 'Đã REVOKE default EXECUTE của role % trên function schema public', v_role;
        EXCEPTION WHEN insufficient_privilege THEN
            -- Nếu migration runner không có quyền sửa default cho role này,
            -- ghi WARNING nhưng KHÔNG rollback toàn migration.
            RAISE WARNING 'Không đủ quyền sửa default privileges của role % — cần Codex xử lý tay', v_role;
        END;
    END LOOP;
END $$;

COMMIT;
