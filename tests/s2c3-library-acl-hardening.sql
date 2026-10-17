--------------------------------------------------------------------------------
-- S2C3.10 vòng 6.1 — ACL effective check cho migration 010 (REVISED).
--
-- MỤC ĐÍCH: chứng minh `authenticated` chỉ còn SELECT trên 2 bảng catalog
-- sau khi apply migration 010, KHÔNG dựa riêng vào việc RLS chặn ghi.
--
-- CÁCH TIẾP CẬN (vòng 6.1):
--   - Vòng 6 cũ dùng `information_schema.column_privileges = 0 rows` — SAI.
--     View này chỉ list explicit column grants; KHÔNG bắt grant qua PUBLIC
--     hoặc role inheritance. Codex yêu cầu dùng `pg_attribute.attacl` (direct
--     column grant) + has_table_privilege (effective check qua inheritance).
--   - Vòng 6.1 dùng matrix 8 privilege × 2 bảng × 2 role (authenticated+anon)
--     + 1 direct column-grant check qua pg_attribute.attacl + 2 PUBLIC-via-
--     relacl check = **35 assertion** tất cả.
--   - 8 privilege: SELECT, INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES,
--     TRIGGER, MAINTAIN (MAINTAIN hỗ trợ từ PG 17; project dùng PG 17.6).
--   - 2 role: `authenticated` (effective) + `anon` (bắt leak qua PUBLIC vì
--     anon chỉ inherit từ PUBLIC trong Supabase default setup).
--
-- EXPECTED STATE sau mig 010 apply:
--   - (authenticated, SELECT, both tables) = TRUE
--   - Mọi tổ hợp khác = FALSE
--   - 0 direct column grants (attacl IS NULL cho mọi column của 2 bảng)
--   - relacl không có PUBLIC entry (`=.../owner` pattern)
--
-- CHẠY SAU apply migration 010; không cần transaction (chỉ SELECT catalog).
-- Fail-closed: 1 assertion fail → RAISE EXCEPTION → runner thấy lỗi rõ.
-- Không CREATE/INSERT/UPDATE/DELETE dữ liệu. Idempotent.
--------------------------------------------------------------------------------

DO $$
DECLARE
    v_tables TEXT[]       := ARRAY['public.learning_resources', 'public.learning_resource_variants'];
    v_roles  TEXT[]       := ARRAY['authenticated', 'anon'];
    v_privs  TEXT[]       := ARRAY['SELECT', 'INSERT', 'UPDATE', 'DELETE',
                                   'TRUNCATE', 'REFERENCES', 'TRIGGER', 'MAINTAIN'];
    v_table TEXT;
    v_role  TEXT;
    v_priv  TEXT;
    v_expected BOOLEAN;
    v_actual   BOOLEAN;

    v_total       INT := 0;
    v_pass        INT := 0;
    v_fail_lines  TEXT := '';

    v_direct_col_count INT;
    v_public_relacl_count INT;
BEGIN
    -- =====================================================================
    -- SET 1 — Effective privilege matrix (via has_table_privilege)
    -- 2 tables × 2 roles × 8 priv = 32 assertion.
    -- Expected: (authenticated, SELECT, X) = TRUE; mọi tổ hợp khác = FALSE.
    -- `has_table_privilege` bao gồm cả grant qua role membership + PUBLIC.
    -- =====================================================================
    FOREACH v_table IN ARRAY v_tables LOOP
        FOREACH v_role IN ARRAY v_roles LOOP
            FOREACH v_priv IN ARRAY v_privs LOOP
                v_total := v_total + 1;
                v_expected := (v_role = 'authenticated' AND v_priv = 'SELECT');
                BEGIN
                    v_actual := has_table_privilege(v_role, v_table::regclass, v_priv);
                EXCEPTION WHEN undefined_object OR invalid_parameter_value THEN
                    -- Privilege không hỗ trợ ở PG version này — report + skip.
                    v_fail_lines := v_fail_lines || format(E'\n  [%s] %s on %s: SQLSTATE=%s %s',
                        v_role, v_priv, v_table, SQLSTATE, SQLERRM);
                    CONTINUE;
                END;
                IF v_actual = v_expected THEN
                    v_pass := v_pass + 1;
                ELSE
                    v_fail_lines := v_fail_lines || format(
                        E'\n  [%s] %s on %s: expected=%s actual=%s',
                        v_role, v_priv, v_table, v_expected, v_actual);
                END IF;
            END LOOP;
        END LOOP;
    END LOOP;

    -- =====================================================================
    -- SET 2 — Direct column-level grants (pg_attribute.attacl)
    -- 1 assertion: không column nào của 2 bảng có attacl non-null.
    -- attacl non-null nghĩa là có explicit column GRANT; nếu có →
    -- authenticated có thể bypass table-level REVOKE qua column grant.
    -- =====================================================================
    v_total := v_total + 1;
    SELECT COUNT(*) INTO v_direct_col_count
      FROM pg_attribute a
      JOIN pg_class     c ON c.oid = a.attrelid
      JOIN pg_namespace n ON n.oid = c.relnamespace
     WHERE n.nspname = 'public'
       AND c.relname IN ('learning_resources', 'learning_resource_variants')
       AND a.attnum > 0
       AND NOT a.attisdropped
       AND a.attacl IS NOT NULL;
    IF v_direct_col_count = 0 THEN
        v_pass := v_pass + 1;
    ELSE
        v_fail_lines := v_fail_lines || format(
            E'\n  [column-grant] pg_attribute.attacl non-null: %s column (phải = 0 — mỗi column phải inherit từ table-level)',
            v_direct_col_count);
    END IF;

    -- =====================================================================
    -- SET 3 — PUBLIC role entry trong relacl (2 bảng = 2 assertion)
    -- aclitem format `grantee=privs/grantor`; grantee rỗng = PUBLIC.
    -- Nếu có PUBLIC entry → leak quyền ra mọi role (kể cả anon qua inheritance).
    -- =====================================================================
    FOREACH v_table IN ARRAY v_tables LOOP
        v_total := v_total + 1;
        SELECT COUNT(*) INTO v_public_relacl_count
          FROM pg_class c, LATERAL unnest(COALESCE(c.relacl, ARRAY[]::aclitem[])) AS aclitem
         WHERE c.oid = v_table::regclass
           AND aclitem::text LIKE '=%';  -- entries starting with = are PUBLIC
        IF v_public_relacl_count = 0 THEN
            v_pass := v_pass + 1;
        ELSE
            v_fail_lines := v_fail_lines || format(
                E'\n  [PUBLIC-grant] %s có %s PUBLIC entry trong relacl (phải = 0)',
                v_table, v_public_relacl_count);
        END IF;
    END LOOP;

    -- =====================================================================
    -- SUMMARY + FAIL-CLOSED
    -- =====================================================================
    RAISE NOTICE '=== S2C3.10 ACL hardening check summary (SUPPLEMENTAL — tách riêng với 33 case nghiệp vụ) ===';
    RAISE NOTICE 'TOTAL=% PASS=% FAIL=%', v_total, v_pass, (v_total - v_pass);
    RAISE NOTICE 'Breakdown: 32 effective priv (2 tables × 2 roles × 8 privs) + 1 pg_attribute.attacl + 2 PUBLIC relacl = 35 expected';
    IF v_pass < v_total THEN
        RAISE EXCEPTION E'ACL hardening check FAILED (%/%):%',
            v_total - v_pass, v_total, v_fail_lines;
    END IF;
    RAISE NOTICE 'All % ACL assertion PASS — migration 010 grants hardening hiệu lực.', v_total;
END $$;
