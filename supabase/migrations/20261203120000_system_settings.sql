-- Migration S2C3.13 — system_settings cho trang /admin/settings
--
-- Mục tiêu:
--   Lưu cấu hình key-value cho hệ thống (site display name, maintenance
--   mode message, review policy default…). Chỉ admin đọc/ghi.
--
-- Nguyên tắc:
--   1. CREATE TABLE system_settings (key, value, updated_by, updated_at).
--      PK trên `key` để UPSERT đơn giản.
--   2. RLS: chỉ admin SELECT/UPDATE/INSERT.
--   3. Không dùng RPC — ghi trực tiếp qua policy (admin đã tin cậy). Audit
--      log ghi bằng admin client ở layer app.
--   4. `value` là JSONB để linh hoạt — nhưng bounded 8 KB chống bloating.

BEGIN;

CREATE TABLE IF NOT EXISTS public.system_settings (
    key         TEXT PRIMARY KEY
                 CHECK (char_length(key) BETWEEN 1 AND 64
                        AND key ~ '^[a-z][a-z0-9_.]*$'),
    value       JSONB NOT NULL DEFAULT '{}'::jsonb
                 CHECK (octet_length(value::text) <= 8192),
    updated_by  UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

COMMENT ON TABLE public.system_settings
    IS 'Cấu hình key-value — chỉ admin đọc/ghi. value tối đa 8 KB.';

CREATE OR REPLACE FUNCTION public.tg_system_settings_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = pg_catalog
AS $$
BEGIN
    NEW.updated_at := now();
    RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.tg_system_settings_updated_at() FROM PUBLIC;

DROP TRIGGER IF EXISTS system_settings_set_updated_at ON public.system_settings;
CREATE TRIGGER system_settings_set_updated_at
    BEFORE UPDATE ON public.system_settings
    FOR EACH ROW EXECUTE FUNCTION public.tg_system_settings_updated_at();

ALTER TABLE public.system_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.system_settings FORCE ROW LEVEL SECURITY;

CREATE POLICY system_settings_admin_all
    ON public.system_settings
    FOR ALL
    TO authenticated
    USING (public.is_current_user_admin())
    WITH CHECK (public.is_current_user_admin());

REVOKE ALL ON public.system_settings FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON public.system_settings TO authenticated;

COMMIT;
