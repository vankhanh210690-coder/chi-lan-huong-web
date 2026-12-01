-- Migration S2C3.12 — profiles.must_change_password + self-clear RPC
-- =============================================================================
-- MỤC TIÊU:
--   Bulk provisioning tạo tài khoản học viên với mật khẩu một lần → cần ép đổi
--   mật khẩu ngay lần đăng nhập đầu. Lưu flag ở `profiles.must_change_password`
--   (không phải user_metadata — để session-context đọc 1 lần cùng role/status).
--
-- PHẠM VI:
--   1. ADD COLUMN profiles.must_change_password BOOLEAN NOT NULL DEFAULT FALSE.
--   2. GRANT SELECT (must_change_password) cho authenticated — session-context
--      cần đọc. Không cấp UPDATE blanket; chỉ qua RPC bên dưới.
--   3. RPC `set_my_password_changed()` — gọi sau khi student đổi mật khẩu
--      thành công; chuyển flag về FALSE cho chính mình (auth.uid()).
-- =============================================================================

BEGIN;

ALTER TABLE public.profiles
    ADD COLUMN must_change_password BOOLEAN NOT NULL DEFAULT FALSE;

GRANT SELECT (must_change_password) ON public.profiles TO authenticated;

CREATE OR REPLACE FUNCTION public.set_my_password_changed()
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_catalog
AS $$
DECLARE
    v_uid UUID;
BEGIN
    v_uid := auth.uid();
    IF v_uid IS NULL THEN
        RAISE EXCEPTION 'denied: chưa đăng nhập.' USING ERRCODE = '42501';
    END IF;

    UPDATE public.profiles
       SET must_change_password = FALSE,
           updated_at = NOW()
     WHERE id = v_uid
       AND must_change_password = TRUE;

    -- Idempotent: gọi lại khi flag đã FALSE không raise.
    PERFORM public.log_audit(
        'profile.password_changed',
        'profile',
        v_uid,
        '{}'::jsonb
    );
END;
$$;

REVOKE ALL ON FUNCTION public.set_my_password_changed() FROM PUBLIC, anon;
GRANT  EXECUTE ON FUNCTION public.set_my_password_changed() TO authenticated;

COMMENT ON FUNCTION public.set_my_password_changed() IS
'S2C3.12 — Student tự clear flag must_change_password sau khi đổi mật khẩu thành công. Idempotent, SECURITY DEFINER, audit trail.';

--------------------------------------------------------------------------------
-- Sanity
--------------------------------------------------------------------------------
DO $$
BEGIN
    IF NOT has_column_privilege('authenticated', 'public.profiles', 'must_change_password', 'SELECT') THEN
        RAISE EXCEPTION 'S2C3.12 sanity fail: authenticated không SELECT must_change_password';
    END IF;
    IF NOT has_function_privilege('authenticated', 'public.set_my_password_changed()', 'EXECUTE') THEN
        RAISE EXCEPTION 'S2C3.12 sanity fail: authenticated không EXECUTE set_my_password_changed';
    END IF;
    RAISE NOTICE 'S2C3.12 sanity OK: must_change_password column + RPC hiệu lực.';
END
$$;

COMMIT;
