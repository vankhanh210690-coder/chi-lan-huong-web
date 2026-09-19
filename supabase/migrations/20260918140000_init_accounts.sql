--------------------------------------------------------------------------------
-- Migration 001 — Khởi tạo tài khoản, consent, audit (Codex S1A vòng 2)
--
-- 4 bảng nền tảng cho hệ thống levienlanhuong.com:
--   1. profiles                — thông tin user + role, gắn với auth.users
--   2. consent_records         — bản ghi đồng ý xử lý dữ liệu (immutable)
--   3. data_deletion_requests  — yêu cầu xoá dữ liệu (NĐ 13/2023)
--   4. audit_logs              — nhật ký thao tác nhạy cảm (immutable)
--
-- MÔ HÌNH QUYỀN (Codex S1A vòng 2):
--   - `authenticated` KHÔNG có UPDATE / INSERT trực tiếp cho bảng nghiệp vụ.
--   - `authenticated` chỉ SELECT theo policy hạn chế + gọi RPC.
--   - Mọi thao tác ghi đi qua RPC `SECURITY DEFINER` — function owner mặc
--     định có toàn quyền, kiểm quyền bên trong function bằng `auth.uid()`.
--   - Helper role `is_current_user_admin()` KHÔNG nhận UUID → client không
--     thể dò role của user khác.
--   - Không tin `raw_user_meta_data` cho role/is_active/mfa.
--   - Không hardcode admin email/UUID; xem docs/RUNBOOK_ADMIN_BOOTSTRAP.md.
--------------------------------------------------------------------------------

--------------------------------------------------------------------------------
-- 0. Extensions
--------------------------------------------------------------------------------
CREATE EXTENSION IF NOT EXISTS pgcrypto WITH SCHEMA extensions;

--------------------------------------------------------------------------------
-- 1. Bảng profiles
--   - CHECK độ dài full_name ≤ 150 (chống ghi metadata cực dài).
--   - CHECK role hợp lệ.
--   - FK auth.users dùng ON DELETE RESTRICT (Codex S1A vòng 3):
--     tránh xoá auth.users kéo theo cascade tới consent/audit — vốn là
--     bảng immutable — dẫn tới trigger reject và rollback nửa chừng.
--     Xoá tài khoản thực tế phải theo SOP pháp lý ở giai đoạn sau.
--     Khoá tài khoản dùng is_active=false qua RPC admin.
--------------------------------------------------------------------------------
CREATE TABLE public.profiles (
    id             UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE RESTRICT,
    full_name      TEXT NOT NULL DEFAULT ''
                    CHECK (char_length(full_name) <= 150),
    role           TEXT NOT NULL DEFAULT 'student'
                    CHECK (role IN ('student', 'teacher', 'admin')),
    is_active      BOOLEAN NOT NULL DEFAULT TRUE,
    mfa_enrolled   BOOLEAN NOT NULL DEFAULT FALSE,
    created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);

COMMENT ON TABLE  public.profiles
    IS 'Hồ sơ user. authenticated KHÔNG có UPDATE/INSERT trực tiếp; chỉ qua RPC.';
COMMENT ON COLUMN public.profiles.role
    IS 'Trường nhạy cảm — chỉ đổi qua RPC admin_update_profile_sensitive.';

--------------------------------------------------------------------------------
-- 2. Bảng consent_records (immutable, append-only)
--   - UNIQUE (user_id, consent_type, policy_version) — idempotent.
--   - CHECK độ dài consent_type / policy_version hợp lý.
--------------------------------------------------------------------------------
-- FK user_id dùng ON DELETE RESTRICT (Codex S1A vòng 3): bảng immutable —
-- không được phép cascade delete (trigger tg_forbid_modification sẽ raise).
CREATE TABLE public.consent_records (
    id               UUID PRIMARY KEY DEFAULT extensions.gen_random_uuid(),
    user_id          UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
    consent_type     TEXT NOT NULL
                     CHECK (char_length(consent_type) BETWEEN 1 AND 64),
    policy_version   TEXT NOT NULL
                     CHECK (char_length(policy_version) BETWEEN 1 AND 32),
    accepted_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (user_id, consent_type, policy_version)
);

CREATE INDEX consent_records_user_idx
    ON public.consent_records(user_id, accepted_at DESC);

COMMENT ON TABLE public.consent_records
    IS 'Immutable — trigger chặn UPDATE/DELETE. INSERT chỉ qua RPC record_consent.';

--------------------------------------------------------------------------------
-- 3. Bảng data_deletion_requests
--   - CHECK độ dài reason.
--   - Partial unique index chặn user tạo nhiều yêu cầu "mở" cùng lúc.
--------------------------------------------------------------------------------
-- FK user_id dùng ON DELETE RESTRICT: đây là bằng chứng tuân thủ NĐ 13/2023,
-- không được biến mất do cascade delete tự động (Codex S1A vòng 3).
-- FK handled_by giữ ON DELETE SET NULL — bảng không immutable, cho phép
-- audit trail tiếp tục hiển thị request kể cả khi profile admin xử lý đã
-- bị RESTRICT ngoài kịch bản này (thực tế RESTRICT khiến case này khó xảy ra;
-- SET NULL là dự phòng phòng vệ, không phải cơ chế xoá thường).
CREATE TABLE public.data_deletion_requests (
    id                UUID PRIMARY KEY DEFAULT extensions.gen_random_uuid(),
    user_id           UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
    status            TEXT NOT NULL DEFAULT 'received'
                       CHECK (status IN ('received','in_review','executing','completed','rejected','withdrawn')),
    reason            TEXT CHECK (reason IS NULL OR char_length(reason) <= 2000),
    requested_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    handled_by        UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    handled_at        TIMESTAMPTZ,
    resolution_note   TEXT CHECK (resolution_note IS NULL OR char_length(resolution_note) <= 2000)
);

CREATE UNIQUE INDEX data_deletion_requests_one_open_per_user
    ON public.data_deletion_requests(user_id)
    WHERE status IN ('received','in_review','executing');

CREATE INDEX data_deletion_requests_status_idx
    ON public.data_deletion_requests(status, requested_at DESC);
CREATE INDEX data_deletion_requests_user_idx
    ON public.data_deletion_requests(user_id, requested_at DESC);

COMMENT ON TABLE public.data_deletion_requests
    IS 'Yêu cầu xoá dữ liệu — INSERT chỉ qua RPC request_data_deletion; UPDATE chỉ qua RPC admin.';

--------------------------------------------------------------------------------
-- 4. Bảng audit_logs (immutable, append-only)
--------------------------------------------------------------------------------
-- FK actor_id dùng ON DELETE RESTRICT (Codex S1A vòng 3): bảng immutable —
-- SET NULL sẽ trigger UPDATE trên hàng cũ, mà trigger tg_forbid_modification
-- chặn UPDATE → cascade xoá profile bị rollback nửa chừng.
-- RESTRICT chặn xoá profile khi còn audit trỏ tới → giữ toàn vẹn bằng chứng.
CREATE TABLE public.audit_logs (
    id            UUID PRIMARY KEY DEFAULT extensions.gen_random_uuid(),
    actor_id      UUID REFERENCES public.profiles(id) ON DELETE RESTRICT,
    action        TEXT NOT NULL CHECK (char_length(action) BETWEEN 1 AND 64),
    target_type   TEXT CHECK (target_type IS NULL OR char_length(target_type) <= 64),
    target_id     UUID,
    meta          JSONB NOT NULL DEFAULT '{}'::jsonb
                   CHECK (octet_length(meta::text) <= 8192),
    created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX audit_logs_actor_idx  ON public.audit_logs(actor_id, created_at DESC);
CREATE INDEX audit_logs_action_idx ON public.audit_logs(action, created_at DESC);
CREATE INDEX audit_logs_target_idx ON public.audit_logs(target_type, target_id, created_at DESC);

COMMENT ON TABLE public.audit_logs
    IS 'Immutable — chỉ RPC bảo mật ghi được; chỉ admin đọc; meta tối đa 8 KB, không chứa dữ liệu nhạy cảm.';

--------------------------------------------------------------------------------
-- 5. Trigger updated_at cho profiles
--------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.tg_set_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = pg_catalog
AS $$
BEGIN
    NEW.updated_at := now();
    RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.tg_set_updated_at() FROM PUBLIC;

CREATE TRIGGER profiles_set_updated_at
    BEFORE UPDATE ON public.profiles
    FOR EACH ROW EXECUTE FUNCTION public.tg_set_updated_at();

--------------------------------------------------------------------------------
-- 6. Trigger immutable cho consent_records + audit_logs
--------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.tg_forbid_modification()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = pg_catalog
AS $$
BEGIN
    RAISE EXCEPTION 'Bảng % là immutable — không cho phép % operation.',
        TG_TABLE_NAME, TG_OP
        USING ERRCODE = '42501';
END;
$$;

REVOKE ALL ON FUNCTION public.tg_forbid_modification() FROM PUBLIC;

CREATE TRIGGER consent_records_immutable
    BEFORE UPDATE OR DELETE ON public.consent_records
    FOR EACH ROW EXECUTE FUNCTION public.tg_forbid_modification();

CREATE TRIGGER audit_logs_immutable
    BEFORE UPDATE OR DELETE ON public.audit_logs
    FOR EACH ROW EXECUTE FUNCTION public.tg_forbid_modification();

--------------------------------------------------------------------------------
-- 7. Trigger tự tạo profile khi có user mới trong auth.users.
--    - Chỉ đọc `full_name` từ raw_user_meta_data.
--    - Trim + cắt ngắn về 150 ký tự để không vượt CHECK.
--    - KHÔNG đọc role/is_active/mfa/admin flag từ metadata.
--------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.tg_handle_new_auth_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_catalog
AS $$
DECLARE
    v_full_name text := '';
BEGIN
    IF NEW.raw_user_meta_data ? 'full_name' THEN
        v_full_name := coalesce(NEW.raw_user_meta_data ->> 'full_name', '');
    END IF;

    v_full_name := btrim(v_full_name);
    IF char_length(v_full_name) > 150 THEN
        v_full_name := substr(v_full_name, 1, 150);
    END IF;

    INSERT INTO public.profiles (id, full_name)
    VALUES (NEW.id, v_full_name)
    ON CONFLICT (id) DO NOTHING;

    RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.tg_handle_new_auth_user() FROM PUBLIC;

CREATE TRIGGER on_auth_user_created
    AFTER INSERT ON auth.users
    FOR EACH ROW EXECUTE FUNCTION public.tg_handle_new_auth_user();

--------------------------------------------------------------------------------
-- 8. Helper trạng thái tài khoản — CHỈ kiểm tra chính caller.
--    - Không nhận UUID → client không thể dò role/trạng thái user khác.
--    - SECURITY DEFINER + SET search_path cứng → không recursion khi
--      được gọi từ RLS policy của bảng khác (function bypass RLS).
--    - Không GRANT cho public.
--
--    `is_current_user_active()`  → TRUE nếu profile tồn tại + is_active=TRUE.
--    `is_current_user_admin()`   → TRUE nếu role='admin' AND is_active=TRUE.
--    Cả hai FALSE khi chưa đăng nhập / profile không tồn tại / bị khoá.
--------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.is_current_user_active()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_catalog
AS $$
    SELECT COALESCE(
        (SELECT is_active FROM public.profiles WHERE id = auth.uid()),
        FALSE
    );
$$;

REVOKE ALL ON FUNCTION public.is_current_user_active() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_current_user_active() TO authenticated;

CREATE OR REPLACE FUNCTION public.is_current_user_admin()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_catalog
AS $$
    SELECT COALESCE(
        (SELECT role = 'admin' AND is_active = TRUE
           FROM public.profiles
          WHERE id = auth.uid()),
        FALSE
    );
$$;

REVOKE ALL ON FUNCTION public.is_current_user_admin() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_current_user_admin() TO authenticated;

--------------------------------------------------------------------------------
-- 9. BẬT ROW LEVEL SECURITY (bắt buộc cho cả 4 bảng)
--------------------------------------------------------------------------------
ALTER TABLE public.profiles                ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.consent_records         ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.data_deletion_requests  ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs              ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.profiles                FORCE ROW LEVEL SECURITY;
ALTER TABLE public.consent_records         FORCE ROW LEVEL SECURITY;
ALTER TABLE public.data_deletion_requests  FORCE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs              FORCE ROW LEVEL SECURITY;

--------------------------------------------------------------------------------
-- 10. RLS policies — profiles
--    - Chỉ SELECT (own + admin). KHÔNG có policy UPDATE/INSERT/DELETE.
--    - Ghi/sửa profile đi qua RPC (SECURITY DEFINER, function owner có quyền).
--------------------------------------------------------------------------------
CREATE POLICY profiles_select_own
    ON public.profiles FOR SELECT
    TO authenticated
    USING (id = (select auth.uid()) AND public.is_current_user_active());

CREATE POLICY profiles_select_admin
    ON public.profiles FOR SELECT
    TO authenticated
    USING (public.is_current_user_admin());

--------------------------------------------------------------------------------
-- 11. RLS policies — consent_records
--    - Chỉ SELECT (own + admin). KHÔNG policy INSERT/UPDATE/DELETE.
--    - INSERT đi qua RPC record_consent.
--    - UPDATE/DELETE bị trigger immutable chặn.
--------------------------------------------------------------------------------
CREATE POLICY consent_select_own
    ON public.consent_records FOR SELECT
    TO authenticated
    USING (user_id = (select auth.uid()) AND public.is_current_user_active());

CREATE POLICY consent_select_admin
    ON public.consent_records FOR SELECT
    TO authenticated
    USING (public.is_current_user_admin());

--------------------------------------------------------------------------------
-- 12. RLS policies — data_deletion_requests
--    - Chỉ SELECT (own + admin). KHÔNG policy INSERT/UPDATE.
--    - INSERT đi qua RPC request_data_deletion.
--    - UPDATE chỉ đi qua RPC admin_handle_deletion_request.
--------------------------------------------------------------------------------
CREATE POLICY deletion_select_own
    ON public.data_deletion_requests FOR SELECT
    TO authenticated
    USING (user_id = (select auth.uid()) AND public.is_current_user_active());

CREATE POLICY deletion_select_admin
    ON public.data_deletion_requests FOR SELECT
    TO authenticated
    USING (public.is_current_user_admin());

--------------------------------------------------------------------------------
-- 13. RLS policies — audit_logs
--    - Chỉ admin SELECT. KHÔNG policy INSERT/UPDATE/DELETE.
--    - Ghi chỉ qua RPC log_audit; UPDATE/DELETE bị trigger chặn.
--------------------------------------------------------------------------------
CREATE POLICY audit_select_admin
    ON public.audit_logs FOR SELECT
    TO authenticated
    USING (public.is_current_user_admin());

--------------------------------------------------------------------------------
-- 14. GRANT / REVOKE — mô hình đơn giản, kiểm chứng được.
--    - PUBLIC / anon: không có gì.
--    - authenticated: chỉ SELECT (theo policy trên) — KHÔNG có UPDATE/INSERT.
--    - service_role: giữ mặc định của Supabase (kênh máy chủ tin cậy).
--------------------------------------------------------------------------------
REVOKE ALL ON public.profiles               FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.consent_records        FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.data_deletion_requests FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.audit_logs             FROM PUBLIC, anon, authenticated;

GRANT SELECT ON public.profiles               TO authenticated;
GRANT SELECT ON public.consent_records        TO authenticated;
GRANT SELECT ON public.data_deletion_requests TO authenticated;
GRANT SELECT ON public.audit_logs             TO authenticated;

--------------------------------------------------------------------------------
-- 15. RPC — cập nhật full_name của chính user hiện tại.
--    - user_id lấy từ auth.uid() (client KHÔNG truyền được).
--    - Trim + reject rỗng + giới hạn 150 ký tự.
--    - Ném lỗi nếu profile không tồn tại.
--    - Không sửa cột nào ngoài full_name và updated_at.
--------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.update_own_profile(p_full_name TEXT)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_catalog
AS $$
DECLARE
    v_uid       UUID := auth.uid();
    v_trimmed   TEXT;
    v_rows      INT;
BEGIN
    IF v_uid IS NULL THEN
        RAISE EXCEPTION 'Chưa xác thực.' USING ERRCODE = '28000';
    END IF;

    IF NOT public.is_current_user_active() THEN
        RAISE EXCEPTION 'Tài khoản đã bị khóa.' USING ERRCODE = '42501';
    END IF;

    IF p_full_name IS NULL THEN
        RAISE EXCEPTION 'full_name không được rỗng.' USING ERRCODE = '22023';
    END IF;

    v_trimmed := btrim(p_full_name);
    IF char_length(v_trimmed) = 0 THEN
        RAISE EXCEPTION 'full_name không được rỗng.' USING ERRCODE = '22023';
    END IF;

    IF char_length(v_trimmed) > 150 THEN
        RAISE EXCEPTION 'full_name vượt 150 ký tự.' USING ERRCODE = '22023';
    END IF;

    UPDATE public.profiles
       SET full_name  = v_trimmed,
           updated_at = now()
     WHERE id = v_uid;

    GET DIAGNOSTICS v_rows = ROW_COUNT;
    IF v_rows = 0 THEN
        RAISE EXCEPTION 'Không tìm thấy profile.' USING ERRCODE = 'P0002';
    END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.update_own_profile(TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.update_own_profile(TEXT) TO authenticated;

--------------------------------------------------------------------------------
-- 16. RPC — ghi consent an toàn.
--    - user_id lấy từ auth.uid().
--    - accepted_at do database sinh.
--    - Idempotent qua ON CONFLICT DO NOTHING (unique consent_type+version).
--    - Trim + limit độ dài.
--------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.record_consent(
    p_consent_type    TEXT,
    p_policy_version  TEXT
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_catalog
AS $$
DECLARE
    v_uid  UUID := auth.uid();
    v_type TEXT;
    v_ver  TEXT;
BEGIN
    IF v_uid IS NULL THEN
        RAISE EXCEPTION 'Chưa xác thực.' USING ERRCODE = '28000';
    END IF;

    IF NOT public.is_current_user_active() THEN
        RAISE EXCEPTION 'Tài khoản đã bị khóa.' USING ERRCODE = '42501';
    END IF;

    IF p_consent_type IS NULL OR p_policy_version IS NULL THEN
        RAISE EXCEPTION 'consent_type / policy_version không được rỗng.' USING ERRCODE = '22023';
    END IF;

    v_type := btrim(p_consent_type);
    v_ver  := btrim(p_policy_version);

    IF char_length(v_type) = 0 OR char_length(v_type) > 64 THEN
        RAISE EXCEPTION 'consent_type ngoài phạm vi 1..64 ký tự.' USING ERRCODE = '22023';
    END IF;

    IF char_length(v_ver) = 0 OR char_length(v_ver) > 32 THEN
        RAISE EXCEPTION 'policy_version ngoài phạm vi 1..32 ký tự.' USING ERRCODE = '22023';
    END IF;

    INSERT INTO public.consent_records (user_id, consent_type, policy_version)
    VALUES (v_uid, v_type, v_ver)
    ON CONFLICT (user_id, consent_type, policy_version) DO NOTHING;
END;
$$;

REVOKE ALL ON FUNCTION public.record_consent(TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.record_consent(TEXT, TEXT) TO authenticated;

--------------------------------------------------------------------------------
-- 17. RPC — user tự gửi yêu cầu xoá dữ liệu.
--    - user_id, status, requested_at do server ghi.
--    - handled_by / handled_at / resolution_note luôn NULL khi khởi tạo.
--    - Partial unique index ngăn yêu cầu "mở" trùng.
--------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.request_data_deletion(p_reason TEXT DEFAULT NULL)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_catalog
AS $$
DECLARE
    v_uid    UUID := auth.uid();
    v_reason TEXT;
    v_id     UUID;
BEGIN
    IF v_uid IS NULL THEN
        RAISE EXCEPTION 'Chưa xác thực.' USING ERRCODE = '28000';
    END IF;

    IF NOT public.is_current_user_active() THEN
        RAISE EXCEPTION 'Tài khoản đã bị khóa.' USING ERRCODE = '42501';
    END IF;

    IF p_reason IS NOT NULL THEN
        v_reason := btrim(p_reason);
        IF char_length(v_reason) > 2000 THEN
            RAISE EXCEPTION 'reason vượt 2000 ký tự.' USING ERRCODE = '22023';
        END IF;
        IF char_length(v_reason) = 0 THEN
            v_reason := NULL;
        END IF;
    END IF;

    INSERT INTO public.data_deletion_requests (user_id, status, reason)
    VALUES (v_uid, 'received', v_reason)
    RETURNING id INTO v_id;

    RETURN v_id;
EXCEPTION
    WHEN unique_violation THEN
        RAISE EXCEPTION
            'Đã có yêu cầu xoá dữ liệu đang mở. Vui lòng chờ xử lý.'
            USING ERRCODE = '23505';
END;
$$;

REVOKE ALL ON FUNCTION public.request_data_deletion(TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.request_data_deletion(TEXT) TO authenticated;

--------------------------------------------------------------------------------
-- 18. RPC — ghi audit log an toàn.
--    - actor bắt buộc = auth.uid() (có thể NULL nếu chạy nội bộ trigger).
--    - Không GRANT cho authenticated → chỉ RPC khác gọi được.
--------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.log_audit(
    p_action       TEXT,
    p_target_type  TEXT DEFAULT NULL,
    p_target_id    UUID DEFAULT NULL,
    p_meta         JSONB DEFAULT '{}'::jsonb
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_catalog
AS $$
DECLARE
    v_id   UUID;
    v_uid  UUID := auth.uid();
    v_meta JSONB := COALESCE(p_meta, '{}'::jsonb);
BEGIN
    IF p_action IS NULL OR char_length(btrim(p_action)) = 0 THEN
        RAISE EXCEPTION 'action không được rỗng.' USING ERRCODE = '22023';
    END IF;

    IF octet_length(v_meta::text) > 8192 THEN
        RAISE EXCEPTION 'meta vượt 8 KB.' USING ERRCODE = '22023';
    END IF;

    INSERT INTO public.audit_logs (actor_id, action, target_type, target_id, meta)
    VALUES (v_uid, btrim(p_action), p_target_type, p_target_id, v_meta)
    RETURNING id INTO v_id;

    RETURN v_id;
END;
$$;

REVOKE ALL ON FUNCTION public.log_audit(TEXT, TEXT, UUID, JSONB) FROM PUBLIC;
-- KHÔNG GRANT cho authenticated: chỉ gọi từ RPC khác.

--------------------------------------------------------------------------------
-- 19. RPC — admin đổi trường nhạy cảm của profile.
--    - Xác minh caller là admin qua DB (is_current_user_admin).
--    - Kiểm ROW_COUNT sau UPDATE → RAISE nếu target không tồn tại.
--    - Chỉ ghi audit SAU KHI UPDATE thành công.
--    - meta audit chỉ ghi flag (đã đổi cột nào), không ghi giá trị.
--------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.admin_update_profile_sensitive(
    p_target_id     UUID,
    p_new_role      TEXT DEFAULT NULL,
    p_new_active    BOOLEAN DEFAULT NULL,
    p_new_mfa       BOOLEAN DEFAULT NULL
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_catalog
AS $$
DECLARE
    v_rows INT;
BEGIN
    IF NOT public.is_current_user_admin() THEN
        RAISE EXCEPTION 'Chỉ admin.' USING ERRCODE = '42501';
    END IF;

    IF p_target_id IS NULL THEN
        RAISE EXCEPTION 'target_id không được rỗng.' USING ERRCODE = '22023';
    END IF;

    IF p_new_role IS NOT NULL
       AND p_new_role NOT IN ('student','teacher','admin')
    THEN
        RAISE EXCEPTION 'role không hợp lệ.' USING ERRCODE = '22023';
    END IF;

    UPDATE public.profiles
       SET role         = COALESCE(p_new_role,   role),
           is_active    = COALESCE(p_new_active, is_active),
           mfa_enrolled = COALESCE(p_new_mfa,    mfa_enrolled),
           updated_at   = now()
     WHERE id = p_target_id;

    GET DIAGNOSTICS v_rows = ROW_COUNT;
    IF v_rows = 0 THEN
        RAISE EXCEPTION 'Không tìm thấy profile.' USING ERRCODE = 'P0002';
    END IF;

    PERFORM public.log_audit(
        'admin_update_profile_sensitive',
        'profile',
        p_target_id,
        jsonb_build_object(
            'role_set',   p_new_role IS NOT NULL,
            'active_set', p_new_active IS NOT NULL,
            'mfa_set',    p_new_mfa IS NOT NULL
        )
    );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_update_profile_sensitive(UUID, TEXT, BOOLEAN, BOOLEAN) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_update_profile_sensitive(UUID, TEXT, BOOLEAN, BOOLEAN) TO authenticated;

--------------------------------------------------------------------------------
-- 20. RPC — admin xử lý yêu cầu xoá dữ liệu.
--    - Kiểm caller là admin qua DB.
--    - Kiểm ROW_COUNT — RAISE nếu request không tồn tại.
--    - Không hard-delete user.
--    - Không ghi resolution_note vào audit meta (có thể chứa thông tin nhạy cảm).
--------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.admin_handle_deletion_request(
    p_request_id      UUID,
    p_new_status      TEXT,
    p_resolution_note TEXT DEFAULT NULL
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_catalog
AS $$
DECLARE
    v_rows INT;
    v_note TEXT;
BEGIN
    IF NOT public.is_current_user_admin() THEN
        RAISE EXCEPTION 'Chỉ admin.' USING ERRCODE = '42501';
    END IF;

    IF p_request_id IS NULL THEN
        RAISE EXCEPTION 'request_id không được rỗng.' USING ERRCODE = '22023';
    END IF;

    IF p_new_status NOT IN ('in_review','executing','completed','rejected') THEN
        RAISE EXCEPTION 'Trạng thái không hợp lệ.' USING ERRCODE = '22023';
    END IF;

    IF p_resolution_note IS NOT NULL THEN
        v_note := btrim(p_resolution_note);
        IF char_length(v_note) = 0 THEN
            v_note := NULL;
        ELSIF char_length(v_note) > 2000 THEN
            RAISE EXCEPTION 'resolution_note vượt 2000 ký tự.' USING ERRCODE = '22023';
        END IF;
    END IF;

    UPDATE public.data_deletion_requests
       SET status          = p_new_status,
           handled_by      = auth.uid(),
           handled_at      = now(),
           resolution_note = COALESCE(v_note, resolution_note)
     WHERE id = p_request_id;

    GET DIAGNOSTICS v_rows = ROW_COUNT;
    IF v_rows = 0 THEN
        RAISE EXCEPTION 'Không tìm thấy yêu cầu xoá.' USING ERRCODE = 'P0002';
    END IF;

    PERFORM public.log_audit(
        'admin_handle_deletion_request',
        'data_deletion_request',
        p_request_id,
        jsonb_build_object('new_status', p_new_status)
    );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_handle_deletion_request(UUID, TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_handle_deletion_request(UUID, TEXT, TEXT) TO authenticated;

--------------------------------------------------------------------------------
-- 21. Đóng migration.
--    Bootstrap admin — xem docs/RUNBOOK_ADMIN_BOOTSTRAP.md.
--------------------------------------------------------------------------------
