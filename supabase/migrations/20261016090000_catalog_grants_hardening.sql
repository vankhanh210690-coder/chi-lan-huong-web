--------------------------------------------------------------------------------
-- Migration 010 — Catalog grants hardening (Codex S2C3.10 vòng 6)
--
-- Mục tiêu: đóng Medium finding ở DB integration vòng 5 — migration 009 line
-- 274-275 chỉ REVOKE ALL FROM PUBLIC, anon (THIẾU authenticated). Hệ quả:
--   `has_table_privilege('authenticated', 'public.learning_resources',
--    'INSERT' | 'UPDATE' | 'DELETE')` = TRUE
-- → phá hợp đồng "mutations only via RPC SECURITY DEFINER" + giảm depth
-- defense (RLS vẫn block vì không có DML policy, nhưng GRANT lockdown
-- defense đã mất).
--
-- Root cause: Supabase project có default privileges trên schema public:
--   `authenticated=arwdDxtm/postgres` cho objtype 'r' (table/relation)
-- → mọi table mới trong schema public tự động cấp ALL cho authenticated.
-- Migration 006 (lessons) handle đúng bằng `REVOKE ALL ... FROM PUBLIC, anon,
-- authenticated;`. Migration 009 skipped `authenticated` → default grants
-- xuyên qua.
--
-- Phạm vi vòng 6 (BẮT BUỘC tuân):
--   - CHỈ sửa grants trên 2 bảng catalog mới: learning_resources + variants.
--   - KHÔNG đổi RLS policy nào.
--   - KHÔNG đổi schema dữ liệu (table/column/constraint/index/trigger).
--   - KHÔNG tạo RPC.
--   - KHÔNG đụng Auth config, service_role grants, default privileges toàn
--     schema (sẽ ảnh hưởng mọi bảng khác, out-of-scope).
--   - KHÔNG mở quyền student (fail-closed theo contract migration 009 giữ nguyên).
--   - KHÔNG thêm data.
--------------------------------------------------------------------------------

-- 1. Preflight — fail-closed nếu migration 009 chưa apply (tables chưa tồn tại).
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_tables
        WHERE schemaname = 'public' AND tablename = 'learning_resources'
    ) THEN
        RAISE EXCEPTION 'Migration 010 cần migration 009 apply trước. Bảng public.learning_resources không tồn tại — ABORT.';
    END IF;
    IF NOT EXISTS (
        SELECT 1 FROM pg_tables
        WHERE schemaname = 'public' AND tablename = 'learning_resource_variants'
    ) THEN
        RAISE EXCEPTION 'Migration 010 cần migration 009 apply trước. Bảng public.learning_resource_variants không tồn tại — ABORT.';
    END IF;
END $$;

--------------------------------------------------------------------------------
-- 2. REVOKE ALL FROM authenticated trên 2 bảng catalog.
--
-- Mig 009 đã REVOKE từ PUBLIC + anon, nhưng không revoke từ authenticated.
-- Lệnh này đóng gap chính xác. Idempotent — chạy lại không side effect.
--------------------------------------------------------------------------------
REVOKE ALL ON public.learning_resources         FROM authenticated;
REVOKE ALL ON public.learning_resource_variants FROM authenticated;

--------------------------------------------------------------------------------
-- 3. Re-GRANT SELECT (giữ hợp đồng đọc từ mig 009).
--
-- Mig 009 đã GRANT SELECT TO authenticated. REVOKE ALL ở trên xóa SELECT
-- cùng INSERT/UPDATE/DELETE. Phải re-GRANT SELECT để giữ UI query được.
--------------------------------------------------------------------------------
GRANT SELECT ON public.learning_resources         TO authenticated;
GRANT SELECT ON public.learning_resource_variants TO authenticated;

--------------------------------------------------------------------------------
-- 4. KHÔNG đụng:
--   - PUBLIC/anon: đã REVOKE từ mig 009.
--   - service_role: implicit full (postgres owner).
--   - Default privileges toàn schema public: giữ nguyên (out-of-scope — sẽ
--     ảnh hưởng mọi bảng tương lai, cần migration riêng + bàn với Codex).
--   - RLS policy: không đổi (mig 009 đã có 4 SELECT policy — admin + teacher
--     cho mỗi bảng; không thêm/sửa/xóa).
--   - Column-level grants: KHÔNG đụng ở migration này. Verify sau apply qua
--     `pg_attribute.attacl` (direct grants) + `has_table_privilege` matrix
--     (effective qua inheritance + PUBLIC) — xem
--     `tests/s2c3-library-acl-hardening.sql`. KHÔNG dùng
--     `information_schema.column_privileges = 0` làm bằng chứng (view đó
--     chỉ list explicit column grants, KHÔNG bắt grant qua PUBLIC/role
--     inheritance).
--   - RPC: chưa có — mutation path thuộc migration tương lai nếu cần.
--------------------------------------------------------------------------------

COMMENT ON TABLE public.learning_resources IS
'Codex S2C3.10 — catalog header của thư viện học liệu cô Hương. Grants hardened by migration 010: authenticated có SELECT only; mutations yêu cầu RPC SECURITY DEFINER (chưa có RPC trong 009/010). Nhiều variants URL per resource ở bảng learning_resource_variants.';

COMMENT ON TABLE public.learning_resource_variants IS
'Codex S2C3.10 — URL per resource. 1 resource có N variants (vd bản VI, bản song ngữ). FK ON DELETE CASCADE: khi xóa resource, variants cascade. Grants hardened by migration 010: authenticated có SELECT only.';

--------------------------------------------------------------------------------
-- END migration 010
--
-- Verify sau apply (chạy ở SQL Editor hoặc tests/s2c3-library-acl-hardening.sql):
--
--   -- 1. authenticated SELECT only
--   SELECT has_table_privilege('authenticated', 'public.learning_resources', 'SELECT');   -- true
--   SELECT has_table_privilege('authenticated', 'public.learning_resources', 'INSERT');   -- false
--   SELECT has_table_privilege('authenticated', 'public.learning_resources', 'UPDATE');   -- false
--   SELECT has_table_privilege('authenticated', 'public.learning_resources', 'DELETE');   -- false
--   SELECT has_table_privilege('authenticated', 'public.learning_resource_variants', 'SELECT');  -- true
--   SELECT has_table_privilege('authenticated', 'public.learning_resource_variants', 'INSERT'); -- false
--
--   -- 2. anon vẫn fail-closed
--   SELECT has_table_privilege('anon', 'public.learning_resources', 'SELECT');  -- false
--
--   -- 3. RLS policy không đổi (vẫn 4)
--   SELECT COUNT(*) FROM pg_policy
--    WHERE polrelid IN ('public.learning_resources'::regclass, 'public.learning_resource_variants'::regclass);
--     -- 4
--
--   -- 4. Column-level + PUBLIC leak — verify effective ACL
--   -- (full check 35 assertion: xem tests/s2c3-library-acl-hardening.sql)
--
--   -- 4a. Direct column grants qua pg_attribute.attacl (phải = 0)
--   SELECT COUNT(*) FROM pg_attribute a
--     JOIN pg_class c ON c.oid=a.attrelid
--     JOIN pg_namespace n ON n.oid=c.relnamespace
--    WHERE n.nspname='public'
--      AND c.relname IN ('learning_resources', 'learning_resource_variants')
--      AND a.attnum > 0 AND NOT a.attisdropped
--      AND a.attacl IS NOT NULL;   -- 0
--
--   -- 4b. PUBLIC entry trong relacl (phải = 0 cho mỗi bảng)
--   SELECT c.relname, COUNT(*) FROM pg_class c,
--     LATERAL unnest(COALESCE(c.relacl, ARRAY[]::aclitem[])) AS aclitem
--    WHERE c.relnamespace='public'::regnamespace
--      AND c.relname IN ('learning_resources', 'learning_resource_variants')
--      AND aclitem::text LIKE '=%'  -- entries starting with = are PUBLIC
--    GROUP BY c.relname;   -- 0 rows (hoặc 0 count mỗi bảng)
--
--   -- 4c. KHÔNG dùng information_schema.column_privileges làm proof
--   -- (view đó chỉ list explicit column grants; miss PUBLIC/role inherit).
--------------------------------------------------------------------------------
