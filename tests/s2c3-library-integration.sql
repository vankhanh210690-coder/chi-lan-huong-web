--------------------------------------------------------------------------------
-- S2C3.10 Library Catalog — integration test suite (migration 009)
--
-- Vòng 4 hardening (Codex findings):
--   (a) FIXTURE_COLLISION_GUARD: RAISE EXCEPTION nếu UUID/code namespace đã có
--       dữ liệu — tuyệt đối không ghi đè dữ liệu sẵn có.
--   (b) FIXTURE_SANITY_ASSERTION: chứng minh fixture load được qua owner view
--       (postgres) với số liệu cụ thể TRƯỚC khi vào case 0-row denial → chống
--       false PASS khi fixture vắng mặt.
--   (c) ROLE_PROOF: assert `current_setting('role')` và `auth.uid()` khi
--       SET LOCAL role authenticated — chứng minh case RLS KHÔNG còn chạy
--       với quyền owner/postgres/service_role.
--   (d) RLS vs CONSTRAINT phân biệt rõ: nhóm V (URL CHECK) + U (UNIQUE +
--       CASCADE) là CONSTRAINT test schema-level, chạy as postgres bypass
--       RLS/GRANT; nhóm A/T/S/X/W/H/M là RLS/GRANT test chạy as
--       authenticated/anon.
--   (e) ROLLBACK: assertion fail → `RAISE EXCEPTION` trong `DO` block hoặc
--       summary → transaction abort → ROLLBACK auto. Fixture không rò.
--
-- Chạy TOÀN BỘ trong 1 transaction BEGIN/ROLLBACK. Không ghi dữ liệu thật.
-- Fixture dùng UUID giả cố định prefix `caaa0909-0909-4909-aaaa-00000000e0XX`.
-- Email marker: `@s2c3l.test`. Resource code prefix: `s2c3l-`.
--
-- 33 case canonical (xem tests/S2C3_LIBRARY_INTEGRATION_PLAN.md):
--   A1-A4  (admin positive, 4)       — RLS
--   T1-T5  (teacher active, 5)       — RLS
--   S1-S3  (student denial, 3)       — RLS (chủ ý fail-closed)
--   X1-X3  (anon/inactive/orphan, 3) — RLS + GRANT (X1)
--   W1-W6  (write denial, 6)         — GRANT (authenticated)
--   V1-V3  (URL CHECK, 3)            — CONSTRAINT (as postgres)
--   U1-U4  (unique+cascade, 4)       — CONSTRAINT (as postgres)
--   H1-H2  (archive hiding, 2)       — RLS
--   M1-M3  (count metadata, 3)       — RLS
--
-- Fail-closed: PRIMARY KEY trên _test_results.test_id + INSERT ONLY → ghi 2
-- lần cùng id raise unique_violation. Cuối block RAISE EXCEPTION nếu FAIL/
-- missing/extra/total ≠ 33.
--
-- Hợp đồng quyền (migration 009 — ĐỌC TỪ SOURCE, không tự phát minh):
--   admin         → SELECT all (bất kể status)
--   teacher act   → SELECT active (bất kể audience); variants của parent active
--   student       → KHÔNG có SELECT policy → 0 row (fail-closed, chủ ý;
--                   luồng student catalog CHƯA hoàn thành — chờ Codex duyệt
--                   migration 010 nếu có)
--   anon          → KHÔNG có GRANT → 42501 insufficient_privilege
--   inactive      → is_current_user_active=FALSE → policy không match → 0 row
--   orphan prof   → policy JOIN profiles trả NULL → 0 row
--   authenticated → KHÔNG có INSERT/UPDATE/DELETE grant → 42501
--------------------------------------------------------------------------------

BEGIN;

-- ============================================================================
-- Khung ghi kết quả (pattern S2C3.5 vòng 4 fail-closed hardening)
-- ============================================================================
CREATE TEMP TABLE _test_results (
    test_id  TEXT PRIMARY KEY,
    status   TEXT NOT NULL CHECK (status IN ('PASS','FAIL','DEFERRED')),
    note     TEXT
) ON COMMIT DROP;

-- INSERT ONLY — không UPSERT. Ghi trùng id → unique_violation → fail immediately.
CREATE OR REPLACE FUNCTION pg_temp.rec(p_id TEXT, p_status TEXT, p_note TEXT DEFAULT NULL)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER AS $$
BEGIN
    INSERT INTO _test_results (test_id, status, note) VALUES (p_id, p_status, p_note);
END;
$$;
CREATE OR REPLACE FUNCTION pg_temp.pass(p_id TEXT, p_note TEXT DEFAULT NULL)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER AS $$ BEGIN PERFORM pg_temp.rec(p_id, 'PASS', p_note); END; $$;
CREATE OR REPLACE FUNCTION pg_temp.fail(p_id TEXT, p_note TEXT DEFAULT NULL)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER AS $$ BEGIN PERFORM pg_temp.rec(p_id, 'FAIL', p_note); END; $$;

DO $$
DECLARE
    v_schema TEXT := (SELECT nspname FROM pg_namespace WHERE oid = pg_my_temp_schema());
BEGIN
    EXECUTE format('GRANT USAGE ON SCHEMA %I TO anon, authenticated', v_schema);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %I.rec(TEXT, TEXT, TEXT), %I.pass(TEXT, TEXT), %I.fail(TEXT, TEXT) TO anon, authenticated',
                   v_schema, v_schema, v_schema);
END $$;

-- ============================================================================
-- (a) FIXTURE_COLLISION_GUARD (Codex vòng 4) — RAISE EXCEPTION nếu dữ liệu
--     thật đã chiếm namespace fixture → không ghi đè. Transaction abort →
--     ROLLBACK auto.
-- ============================================================================
DO $guard$
DECLARE
    v_users INT;
    v_resources INT;
    v_variants INT;
BEGIN
    -- Namespace UUID: 'caaa0909-0909-4909-aaaa-00000000e00[1-7]'
    SELECT COUNT(*) INTO v_users FROM auth.users
     WHERE id::text LIKE 'caaa0909-0909-4909-aaaa-00000000e0%';

    SELECT COUNT(*) INTO v_resources FROM public.learning_resources
     WHERE code LIKE 's2c3l-%' OR code LIKE 's2c3l%';

    SELECT COUNT(*) INTO v_variants FROM public.learning_resource_variants
     WHERE source_url LIKE 'https://docs.example.local/s2c3l/%';

    IF v_users > 0 OR v_resources > 0 OR v_variants > 0 THEN
        RAISE EXCEPTION 'FIXTURE_COLLISION_GUARD: namespace s2c3l đã có dữ liệu — ABORT (users=%, resources=%, variants=%). Transaction rolled back.',
            v_users, v_resources, v_variants;
    END IF;
    RAISE NOTICE 'FIXTURE_COLLISION_GUARD: namespace sạch, tiến hành insert.';
END $guard$;

-- ============================================================================
-- SNAPSHOT PRE-FIXTURE
-- ============================================================================
CREATE TEMP TABLE _pre_counts AS
SELECT 'auth.users'                   AS tbl, (SELECT COUNT(*) FROM auth.users)                   AS cnt UNION ALL
SELECT 'profiles',                           (SELECT COUNT(*) FROM public.profiles)                       UNION ALL
SELECT 'learning_resources',                 (SELECT COUNT(*) FROM public.learning_resources)             UNION ALL
SELECT 'learning_resource_variants',         (SELECT COUNT(*) FROM public.learning_resource_variants);

-- ============================================================================
-- FIXTURE SETUP
-- ============================================================================
DO $outer$
DECLARE
    v_admin_a         UUID := 'caaa0909-0909-4909-aaaa-00000000e001';
    v_admin_inactive  UUID := 'caaa0909-0909-4909-aaaa-00000000e002';
    v_teacher_a       UUID := 'caaa0909-0909-4909-aaaa-00000000e003';
    v_teacher_b       UUID := 'caaa0909-0909-4909-aaaa-00000000e004';
    v_teacher_inactive UUID := 'caaa0909-0909-4909-aaaa-00000000e005';
    v_student_a       UUID := 'caaa0909-0909-4909-aaaa-00000000e006';
    v_orphan_no_prof  UUID := 'caaa0909-0909-4909-aaaa-00000000e007';

    v_r1  UUID; v_r2 UUID; v_r3 UUID; v_r4 UUID; v_r5 UUID; v_r6 UUID;
    v_count INT;
    v_role_now TEXT;
    v_uid_now UUID;
    v_dup1 UUID; v_dup2a UUID; v_dup2b UUID;
    v_rtmp UUID;
BEGIN

-- --- auth.users (NO ON CONFLICT — collision_guard đã verify sạch) ---
-- Codex vòng 4: không dùng ON CONFLICT DO NOTHING ở đây vì guard đã bảo đảm
-- UUID chưa tồn tại; nếu insert fail do collision → RAISE propagate → rollback.
INSERT INTO auth.users (id, instance_id, email, encrypted_password, aud, role, created_at, updated_at)
VALUES
    (v_admin_a,         '00000000-0000-0000-0000-000000000000', 's2c3l-admin-a@s2c3l.test',        '', 'authenticated', 'authenticated', now(), now()),
    (v_admin_inactive,  '00000000-0000-0000-0000-000000000000', 's2c3l-admin-inactive@s2c3l.test', '', 'authenticated', 'authenticated', now(), now()),
    (v_teacher_a,       '00000000-0000-0000-0000-000000000000', 's2c3l-teacher-a@s2c3l.test',      '', 'authenticated', 'authenticated', now(), now()),
    (v_teacher_b,       '00000000-0000-0000-0000-000000000000', 's2c3l-teacher-b@s2c3l.test',      '', 'authenticated', 'authenticated', now(), now()),
    (v_teacher_inactive,'00000000-0000-0000-0000-000000000000', 's2c3l-teacher-inactive@s2c3l.test','', 'authenticated', 'authenticated', now(), now()),
    (v_student_a,       '00000000-0000-0000-0000-000000000000', 's2c3l-student-a@s2c3l.test',      '', 'authenticated', 'authenticated', now(), now()),
    (v_orphan_no_prof,  '00000000-0000-0000-0000-000000000000', 's2c3l-orphan@s2c3l.test',         '', 'authenticated', 'authenticated', now(), now());

-- --- profiles: trigger tg_handle_new_auth_user (migration 001) đã auto
--     tạo row với role='student', is_active=TRUE. UPDATE để set role đúng. ---
UPDATE public.profiles SET role='admin',   is_active=TRUE, full_name='Admin A s2c3l'           WHERE id=v_admin_a;
UPDATE public.profiles SET role='admin',   is_active=TRUE, full_name='Admin Inactive s2c3l'    WHERE id=v_admin_inactive;
UPDATE public.profiles SET role='teacher', is_active=TRUE, full_name='Teacher A s2c3l'         WHERE id=v_teacher_a;
UPDATE public.profiles SET role='teacher', is_active=TRUE, full_name='Teacher B s2c3l'         WHERE id=v_teacher_b;
UPDATE public.profiles SET role='teacher', is_active=TRUE, full_name='Teacher Inactive s2c3l'  WHERE id=v_teacher_inactive;
UPDATE public.profiles SET role='student', is_active=TRUE, full_name='Student A s2c3l'         WHERE id=v_student_a;

-- Orphan: XOÁ profile để auth user tồn tại mà profile không có (X3 test).
DELETE FROM public.profiles WHERE id=v_orphan_no_prof;

-- --- learning_resources (dùng admin_a làm created_by) ---
INSERT INTO public.learning_resources (code, title, program, category_group, audience, status, created_by)
VALUES ('s2c3l-r1', 'R1 CK1 student active',     'CK1',       'lop-hoc',   'student', 'active',   v_admin_a) RETURNING id INTO v_r1;
INSERT INTO public.learning_resources (code, title, program, category_group, audience, status, created_by)
VALUES ('s2c3l-r2', 'R2 CK1 teacher active',     'CK1',       'lop-hoc',   'teacher', 'active',   v_admin_a) RETURNING id INTO v_r2;
INSERT INTO public.learning_resources (code, title, program, category_group, audience, status, created_by)
VALUES ('s2c3l-r3', 'R3 CK1 both active',        'CK1',       'lop-hoc',   'both',    'active',   v_admin_a) RETURNING id INTO v_r3;
INSERT INTO public.learning_resources (code, title, program, category_group, audience, status, created_by)
VALUES ('s2c3l-r4', 'R4 CK1 student archived',   'CK1',       'lop-hoc',   'student', 'archived', v_admin_a) RETURNING id INTO v_r4;
INSERT INTO public.learning_resources (code, title, program, category_group, audience, status, created_by)
VALUES ('s2c3l-r5', 'R5 Giao vien active',       'Giáo viên', 'giao-vien', 'student', 'active',   v_admin_a) RETURNING id INTO v_r5;
INSERT INTO public.learning_resources (code, title, program, category_group, audience, status, created_by)
VALUES ('s2c3l-r6', 'R6 NULL program both active', NULL,     'lop-hoc',   'both',    'active',   v_admin_a) RETURNING id INTO v_r6;

-- --- variants (8 rows) ---
INSERT INTO public.learning_resource_variants (resource_id, variant_code, language, source_url) VALUES
    (v_r1, 'v1', 'vi',        'https://docs.example.local/s2c3l/r1-vi'),
    (v_r1, 'v2', 'bilingual', 'https://docs.example.local/s2c3l/r1-bi'),
    (v_r2, 'v1', 'vi',        'https://docs.example.local/s2c3l/r2-vi-teacher'),
    (v_r3, 'v1', 'vi',        'https://docs.example.local/s2c3l/r3-vi'),
    (v_r3, 'v2', 'en',        'https://docs.example.local/s2c3l/r3-en'),
    (v_r4, 'v1', 'vi',        'https://docs.example.local/s2c3l/r4-vi'),
    (v_r5, 'v1', 'vi',        'https://docs.example.local/s2c3l/r5-vi'),
    (v_r6, 'v1', 'vi',        'https://docs.example.local/s2c3l/r6-vi');

-- Giai đoạn 2: inactive hoá sau khi insert xong.
UPDATE public.profiles SET is_active=FALSE WHERE id=v_admin_inactive;
UPDATE public.profiles SET is_active=FALSE WHERE id=v_teacher_inactive;

-- ============================================================================
-- (b) FIXTURE_SANITY_ASSERTION — chạy as postgres (owner, bypass RLS) để
--     chứng minh fixture ĐÃ load được. Nếu COUNT = 0 ở đây → fixture insert
--     bị silent fail → RAISE để tránh test case 0-row denial false PASS.
-- ============================================================================
SELECT COUNT(*) INTO v_count FROM public.learning_resources WHERE code LIKE 's2c3l-r%';
IF v_count != 6 THEN
    RAISE EXCEPTION 'FIXTURE_SANITY_ASSERTION FAIL: expected 6 learning_resources, got %. Fixture không load — bỏ test để tránh 0-row denial false PASS.', v_count;
END IF;

SELECT COUNT(*) INTO v_count FROM public.learning_resource_variants
 WHERE source_url LIKE 'https://docs.example.local/s2c3l/%';
IF v_count != 8 THEN
    RAISE EXCEPTION 'FIXTURE_SANITY_ASSERTION FAIL: expected 8 variants, got %.', v_count;
END IF;

SELECT COUNT(*) INTO v_count FROM public.profiles
 WHERE id::text LIKE 'caaa0909-0909-4909-aaaa-00000000e0%';
-- 6 profiles: admin_a, admin_inactive, teacher_a, teacher_b, teacher_inactive, student_a
-- (orphan đã bị DELETE)
IF v_count != 6 THEN
    RAISE EXCEPTION 'FIXTURE_SANITY_ASSERTION FAIL: expected 6 profiles (orphan deleted), got %.', v_count;
END IF;
RAISE NOTICE 'FIXTURE_SANITY_ASSERTION PASS: 6 resources + 8 variants + 6 profiles loaded.';

-- ============================================================================
-- (c) ROLE_PROOF — chứng minh SET LOCAL role authenticated THỰC SỰ chạy,
--     không còn quyền owner/postgres bypass. Nếu role vẫn là postgres →
--     RAISE để fail-close toàn bộ test.
-- ============================================================================
SET LOCAL role authenticated;
PERFORM set_config('request.jwt.claim.sub', v_admin_a::text, TRUE);
v_role_now := current_setting('role');
v_uid_now := auth.uid();
IF v_role_now != 'authenticated' THEN
    RESET role;
    RAISE EXCEPTION 'ROLE_PROOF FAIL: current_setting(role)=%, expected authenticated. SET LOCAL không hiệu lực — RLS test không hợp lệ.', v_role_now;
END IF;
IF v_uid_now != v_admin_a THEN
    RESET role;
    RAISE EXCEPTION 'ROLE_PROOF FAIL: auth.uid()=%, expected %. JWT claim không hiệu lực.', v_uid_now, v_admin_a;
END IF;
RESET role;
RESET request.jwt.claim.sub;
RAISE NOTICE 'ROLE_PROOF PASS: SET LOCAL role authenticated + jwt claim hiệu lực.';

-- ============================================================================
-- A1 — Admin + active resources → 5 (R1,R2,R3,R5,R6)  [RLS]
-- ============================================================================
SET LOCAL role authenticated;
PERFORM set_config('request.jwt.claim.sub', v_admin_a::text, TRUE);
SELECT COUNT(*) INTO v_count FROM public.learning_resources
 WHERE status='active' AND code LIKE 's2c3l-r%';
RESET role;
IF v_count = 5 THEN PERFORM pg_temp.pass('A1', '5 active fixture resources');
ELSE PERFORM pg_temp.fail('A1', format('expected 5, got %s', v_count)); END IF;

-- ============================================================================
-- A2 — Admin + archived resources → 1 (R4)  [RLS]
-- ============================================================================
SET LOCAL role authenticated;
PERFORM set_config('request.jwt.claim.sub', v_admin_a::text, TRUE);
SELECT COUNT(*) INTO v_count FROM public.learning_resources
 WHERE status='archived' AND code LIKE 's2c3l-r%';
RESET role;
IF v_count = 1 THEN PERFORM pg_temp.pass('A2', 'R4 only');
ELSE PERFORM pg_temp.fail('A2', format('expected 1, got %s', v_count)); END IF;

-- ============================================================================
-- A3 — Admin + all variants → 8 (bao gồm V6 của R4 archived)  [RLS]
-- ============================================================================
SET LOCAL role authenticated;
PERFORM set_config('request.jwt.claim.sub', v_admin_a::text, TRUE);
SELECT COUNT(*) INTO v_count
  FROM public.learning_resource_variants v
  JOIN public.learning_resources r ON r.id = v.resource_id
 WHERE r.code LIKE 's2c3l-r%';
RESET role;
IF v_count = 8 THEN PERFORM pg_temp.pass('A3', '8 fixture variants admin visible');
ELSE PERFORM pg_temp.fail('A3', format('expected 8, got %s', v_count)); END IF;

-- ============================================================================
-- A4 — Admin COUNT learning_resources → 6 (active + archived)  [RLS]
-- ============================================================================
SET LOCAL role authenticated;
PERFORM set_config('request.jwt.claim.sub', v_admin_a::text, TRUE);
SELECT COUNT(*) INTO v_count FROM public.learning_resources WHERE code LIKE 's2c3l-r%';
RESET role;
IF v_count = 6 THEN PERFORM pg_temp.pass('A4', '6 fixture resources');
ELSE PERFORM pg_temp.fail('A4', format('expected 6, got %s', v_count)); END IF;

-- ============================================================================
-- T1 — Teacher active COUNT learning_resources → 5 (chỉ active)  [RLS]
-- ============================================================================
SET LOCAL role authenticated;
PERFORM set_config('request.jwt.claim.sub', v_teacher_a::text, TRUE);
SELECT COUNT(*) INTO v_count FROM public.learning_resources WHERE code LIKE 's2c3l-r%';
RESET role;
IF v_count = 5 THEN PERFORM pg_temp.pass('T1', 'teacher sees only active');
ELSE PERFORM pg_temp.fail('T1', format('expected 5, got %s', v_count)); END IF;

-- ============================================================================
-- T2 — Teacher audience=teacher → 1 (R2)  [RLS]
-- ============================================================================
SET LOCAL role authenticated;
PERFORM set_config('request.jwt.claim.sub', v_teacher_a::text, TRUE);
SELECT COUNT(*) INTO v_count FROM public.learning_resources
 WHERE audience='teacher' AND code LIKE 's2c3l-r%';
RESET role;
IF v_count = 1 THEN PERFORM pg_temp.pass('T2', 'teacher sees teacher-audience');
ELSE PERFORM pg_temp.fail('T2', format('expected 1, got %s', v_count)); END IF;

-- ============================================================================
-- T3 — Teacher audience=both → 2 (R3, R6)  [RLS]
-- ============================================================================
SET LOCAL role authenticated;
PERFORM set_config('request.jwt.claim.sub', v_teacher_a::text, TRUE);
SELECT COUNT(*) INTO v_count FROM public.learning_resources
 WHERE audience='both' AND code LIKE 's2c3l-r%';
RESET role;
IF v_count = 2 THEN PERFORM pg_temp.pass('T3', 'teacher sees both-audience');
ELSE PERFORM pg_temp.fail('T3', format('expected 2, got %s', v_count)); END IF;

-- ============================================================================
-- T4 — Teacher audience=student → 2 (R1, R5)  [RLS]
-- ============================================================================
SET LOCAL role authenticated;
PERFORM set_config('request.jwt.claim.sub', v_teacher_a::text, TRUE);
SELECT COUNT(*) INTO v_count FROM public.learning_resources
 WHERE audience='student' AND code LIKE 's2c3l-r%';
RESET role;
IF v_count = 2 THEN PERFORM pg_temp.pass('T4', 'teacher sees student-audience active');
ELSE PERFORM pg_temp.fail('T4', format('expected 2 (R1,R5 active), got %s', v_count)); END IF;

-- ============================================================================
-- T5 — Teacher COUNT variants → 7 (variants của R1-R3, R5, R6)  [RLS]
-- ============================================================================
SET LOCAL role authenticated;
PERFORM set_config('request.jwt.claim.sub', v_teacher_a::text, TRUE);
SELECT COUNT(*) INTO v_count
  FROM public.learning_resource_variants v
  JOIN public.learning_resources r ON r.id = v.resource_id
 WHERE r.code LIKE 's2c3l-r%';
RESET role;
IF v_count = 7 THEN PERFORM pg_temp.pass('T5', 'teacher sees 7 variants of active parents');
ELSE PERFORM pg_temp.fail('T5', format('expected 7, got %s', v_count)); END IF;

-- ============================================================================
-- S1-S3 (student denial — luồng catalog CHƯA hoàn thành — chủ ý fail-closed)
--
-- CẢNH BÁO: 3 case này chứng minh DENIAL đúng theo hợp đồng hiện tại của
-- migration 009 (student không có SELECT policy). KHÔNG dùng để claim
-- student catalog flow PASS. Luồng student xem thư viện là HƯỚNG DỰ KIẾN
-- (chờ Codex duyệt migration 010 nếu có); không được coi là đã quyết.
--
-- Chống false PASS: FIXTURE_SANITY_ASSERTION ở trên đã verify fixture có
-- 6 resources + 8 variants visible qua owner view. Nếu student view = 0
-- thì DO policy chặn, không phải fixture vắng.
-- ============================================================================

-- ============================================================================
-- S1 — Student COUNT learning_resources → 0  [RLS]
-- ============================================================================
SET LOCAL role authenticated;
PERFORM set_config('request.jwt.claim.sub', v_student_a::text, TRUE);
SELECT COUNT(*) INTO v_count FROM public.learning_resources WHERE code LIKE 's2c3l-r%';
RESET role;
IF v_count = 0 THEN PERFORM pg_temp.pass('S1', 'student fail-closed denial (fixture-sanity-confirmed)');
ELSE PERFORM pg_temp.fail('S1', format('expected 0 (fail-closed), got %s — SECURITY BUG', v_count)); END IF;

-- ============================================================================
-- S2 — Student COUNT variants → 0  [RLS]
-- ============================================================================
SET LOCAL role authenticated;
PERFORM set_config('request.jwt.claim.sub', v_student_a::text, TRUE);
SELECT COUNT(*) INTO v_count
  FROM public.learning_resource_variants v
  JOIN public.learning_resources r ON r.id = v.resource_id
 WHERE r.code LIKE 's2c3l-r%';
RESET role;
IF v_count = 0 THEN PERFORM pg_temp.pass('S2', 'student cannot see any variant');
ELSE PERFORM pg_temp.fail('S2', format('expected 0, got %s — SECURITY BUG', v_count)); END IF;

-- ============================================================================
-- S3 — Student + audience='student' → vẫn 0  [RLS]
-- ============================================================================
SET LOCAL role authenticated;
PERFORM set_config('request.jwt.claim.sub', v_student_a::text, TRUE);
SELECT COUNT(*) INTO v_count FROM public.learning_resources
 WHERE audience='student' AND code LIKE 's2c3l-r%';
RESET role;
IF v_count = 0 THEN PERFORM pg_temp.pass('S3', 'student audience=student filter still 0 — catalog flow unimplemented');
ELSE PERFORM pg_temp.fail('S3', format('expected 0, got %s', v_count)); END IF;

-- ============================================================================
-- X1 — Anon SELECT learning_resources → 42501 insufficient_privilege [GRANT]
-- ============================================================================
BEGIN
    SET LOCAL role anon;
    PERFORM COUNT(*) FROM public.learning_resources;
    RESET role;
    PERFORM pg_temp.fail('X1', 'anon SELECT không bị chặn (expected 42501)');
EXCEPTION
    WHEN insufficient_privilege THEN RESET role; PERFORM pg_temp.pass('X1', 'anon permission denied (42501)');
    WHEN OTHERS THEN RESET role; PERFORM pg_temp.fail('X1', format('SQLSTATE=%s: %s', SQLSTATE, SQLERRM));
END;

-- ============================================================================
-- X2 — Teacher inactive COUNT → 0 (policy teacher yêu cầu is_active)  [RLS]
-- ============================================================================
SET LOCAL role authenticated;
PERFORM set_config('request.jwt.claim.sub', v_teacher_inactive::text, TRUE);
SELECT COUNT(*) INTO v_count FROM public.learning_resources WHERE code LIKE 's2c3l-r%';
RESET role;
IF v_count = 0 THEN PERFORM pg_temp.pass('X2', 'inactive teacher sees 0');
ELSE PERFORM pg_temp.fail('X2', format('expected 0, got %s', v_count)); END IF;

-- ============================================================================
-- X3 — Auth user KHÔNG có profile → 0 row  [RLS]
-- ============================================================================
SET LOCAL role authenticated;
PERFORM set_config('request.jwt.claim.sub', v_orphan_no_prof::text, TRUE);
SELECT COUNT(*) INTO v_count FROM public.learning_resources WHERE code LIKE 's2c3l-r%';
RESET role;
IF v_count = 0 THEN PERFORM pg_temp.pass('X3', 'orphan auth user sees 0');
ELSE PERFORM pg_temp.fail('X3', format('expected 0, got %s', v_count)); END IF;

-- ============================================================================
-- W1-W6: Write denial [GRANT lockdown]
-- Mỗi case: SET LOCAL role authenticated + JWT, cố INSERT/UPDATE/DELETE →
-- expect 42501 insufficient_privilege.
-- ============================================================================

-- W1 — Admin (authenticated) INSERT learning_resources → 42501
BEGIN
    SET LOCAL role authenticated;
    PERFORM set_config('request.jwt.claim.sub', v_admin_a::text, TRUE);
    INSERT INTO public.learning_resources (code, title, created_by)
    VALUES ('s2c3l-w1', 'W1 admin INSERT denied', v_admin_a);
    RESET role;
    PERFORM pg_temp.fail('W1', 'BUG: admin INSERT thành công (expected 42501)');
EXCEPTION
    WHEN insufficient_privilege THEN RESET role; PERFORM pg_temp.pass('W1', 'admin INSERT denied (42501)');
    WHEN OTHERS THEN RESET role; PERFORM pg_temp.fail('W1', format('SQLSTATE=%s: %s', SQLSTATE, SQLERRM));
END;

-- W2 — Teacher INSERT learning_resources → 42501
BEGIN
    SET LOCAL role authenticated;
    PERFORM set_config('request.jwt.claim.sub', v_teacher_a::text, TRUE);
    INSERT INTO public.learning_resources (code, title, created_by)
    VALUES ('s2c3l-w2', 'W2 teacher INSERT denied', v_teacher_a);
    RESET role;
    PERFORM pg_temp.fail('W2', 'BUG: teacher INSERT thành công');
EXCEPTION
    WHEN insufficient_privilege THEN RESET role; PERFORM pg_temp.pass('W2', 'teacher INSERT denied (42501)');
    WHEN OTHERS THEN RESET role; PERFORM pg_temp.fail('W2', format('SQLSTATE=%s: %s', SQLSTATE, SQLERRM));
END;

-- W3 — Student INSERT learning_resources → 42501
BEGIN
    SET LOCAL role authenticated;
    PERFORM set_config('request.jwt.claim.sub', v_student_a::text, TRUE);
    INSERT INTO public.learning_resources (code, title, created_by)
    VALUES ('s2c3l-w3', 'W3 student INSERT denied', v_student_a);
    RESET role;
    PERFORM pg_temp.fail('W3', 'BUG: student INSERT thành công');
EXCEPTION
    WHEN insufficient_privilege THEN RESET role; PERFORM pg_temp.pass('W3', 'student INSERT denied (42501)');
    WHEN OTHERS THEN RESET role; PERFORM pg_temp.fail('W3', format('SQLSTATE=%s: %s', SQLSTATE, SQLERRM));
END;

-- W4 — Teacher UPDATE learning_resources → 42501
BEGIN
    SET LOCAL role authenticated;
    PERFORM set_config('request.jwt.claim.sub', v_teacher_a::text, TRUE);
    UPDATE public.learning_resources SET status='archived' WHERE id=v_r1;
    RESET role;
    PERFORM pg_temp.fail('W4', 'BUG: teacher UPDATE thành công');
EXCEPTION
    WHEN insufficient_privilege THEN RESET role; PERFORM pg_temp.pass('W4', 'teacher UPDATE denied (42501)');
    WHEN OTHERS THEN RESET role; PERFORM pg_temp.fail('W4', format('SQLSTATE=%s: %s', SQLSTATE, SQLERRM));
END;

-- W5 — Teacher DELETE learning_resources → 42501
BEGIN
    SET LOCAL role authenticated;
    PERFORM set_config('request.jwt.claim.sub', v_teacher_a::text, TRUE);
    DELETE FROM public.learning_resources WHERE id=v_r6;
    RESET role;
    PERFORM pg_temp.fail('W5', 'BUG: teacher DELETE thành công');
EXCEPTION
    WHEN insufficient_privilege THEN RESET role; PERFORM pg_temp.pass('W5', 'teacher DELETE denied (42501)');
    WHEN OTHERS THEN RESET role; PERFORM pg_temp.fail('W5', format('SQLSTATE=%s: %s', SQLSTATE, SQLERRM));
END;

-- W6 — Teacher INSERT learning_resource_variants → 42501
BEGIN
    SET LOCAL role authenticated;
    PERFORM set_config('request.jwt.claim.sub', v_teacher_a::text, TRUE);
    INSERT INTO public.learning_resource_variants (resource_id, variant_code, language, source_url)
    VALUES (v_r1, 'wX', 'vi', 'https://docs.example.local/s2c3l/w6');
    RESET role;
    PERFORM pg_temp.fail('W6', 'BUG: teacher variant INSERT thành công');
EXCEPTION
    WHEN insufficient_privilege THEN RESET role; PERFORM pg_temp.pass('W6', 'teacher variant INSERT denied (42501)');
    WHEN OTHERS THEN RESET role; PERFORM pg_temp.fail('W6', format('SQLSTATE=%s: %s', SQLSTATE, SQLERRM));
END;

-- ============================================================================
-- V1-V3: URL CHECK CONSTRAINT [CONSTRAINT — chạy as postgres bypass
-- RLS/GRANT để cô lập test CHECK; nếu chạy as authenticated thì bị
-- lockdown chặn trước khi CHECK evaluate.]
-- ============================================================================

-- V1 — INSERT variant http:// (not https) → 23514 check_violation
BEGIN
    INSERT INTO public.learning_resource_variants (resource_id, variant_code, language, source_url)
    VALUES (v_r1, 'vhttp', 'vi', 'http://example.local/x');
    PERFORM pg_temp.fail('V1', 'BUG: http:// INSERT thành công (expected CHECK fail)');
EXCEPTION
    WHEN check_violation THEN PERFORM pg_temp.pass('V1', 'http:// rejected by CHECK (23514)');
    WHEN OTHERS THEN PERFORM pg_temp.fail('V1', format('SQLSTATE=%s: %s', SQLSTATE, SQLERRM));
END;

-- V2 — INSERT variant với userinfo (user:pass@host) → 23514
BEGIN
    INSERT INTO public.learning_resource_variants (resource_id, variant_code, language, source_url)
    VALUES (v_r1, 'vuser', 'vi', 'https://user:pass@host.local/x');
    PERFORM pg_temp.fail('V2', 'BUG: userinfo INSERT thành công');
EXCEPTION
    WHEN check_violation THEN PERFORM pg_temp.pass('V2', 'userinfo rejected (23514)');
    WHEN OTHERS THEN PERFORM pg_temp.fail('V2', format('SQLSTATE=%s: %s', SQLSTATE, SQLERRM));
END;

-- V3 — INSERT variant URL quá ngắn (< 12 ký tự) → 23514
BEGIN
    INSERT INTO public.learning_resource_variants (resource_id, variant_code, language, source_url)
    VALUES (v_r1, 'vshort', 'vi', 'https://a');
    PERFORM pg_temp.fail('V3', 'BUG: short URL INSERT thành công');
EXCEPTION
    WHEN check_violation THEN PERFORM pg_temp.pass('V3', 'short URL rejected (23514)');
    WHEN OTHERS THEN PERFORM pg_temp.fail('V3', format('SQLSTATE=%s: %s', SQLSTATE, SQLERRM));
END;

-- ============================================================================
-- U1-U4: UNIQUE + CASCADE [CONSTRAINT — chạy as postgres]
-- ============================================================================

-- U1 — 2 learning_resources cùng code status='active' → 23505 unique_violation
INSERT INTO public.learning_resources (code, title, created_by)
VALUES ('s2c3l-dup', 'U1 first dup', v_admin_a) RETURNING id INTO v_dup1;
BEGIN
    INSERT INTO public.learning_resources (code, title, created_by)
    VALUES ('s2c3l-dup', 'U1 second dup', v_admin_a);
    PERFORM pg_temp.fail('U1', 'BUG: duplicate active code INSERT thành công');
EXCEPTION
    WHEN unique_violation THEN PERFORM pg_temp.pass('U1', 'active code duplicate rejected (23505)');
    WHEN OTHERS THEN PERFORM pg_temp.fail('U1', format('SQLSTATE=%s: %s', SQLSTATE, SQLERRM));
END;

-- U2 — 2 resources cùng code: active + archived → cả 2 INSERT OK (partial index)
BEGIN
    INSERT INTO public.learning_resources (code, title, status, created_by)
    VALUES ('s2c3l-dup2', 'U2 active', 'active', v_admin_a) RETURNING id INTO v_dup2a;
    INSERT INTO public.learning_resources (code, title, status, created_by)
    VALUES ('s2c3l-dup2', 'U2 archived', 'archived', v_admin_a) RETURNING id INTO v_dup2b;
    IF v_dup2a IS NOT NULL AND v_dup2b IS NOT NULL AND v_dup2a != v_dup2b THEN
        PERFORM pg_temp.pass('U2', 'partial index allows active+archived same code');
    ELSE
        PERFORM pg_temp.fail('U2', 'INSERT chưa trả 2 id khác nhau');
    END IF;
EXCEPTION
    WHEN OTHERS THEN PERFORM pg_temp.fail('U2', format('SQLSTATE=%s: %s', SQLSTATE, SQLERRM));
END;

-- U3 — 2 variants cùng (resource_id, variant_code) → 23505 unique_violation
--
-- Vòng 6 fix: variant_code `'uDup'` (uppercase U+D) vi phạm CHECK charset
-- `^[a-z0-9]+(?:[-_][a-z0-9]+)*$` (migration 009 line 147-149) → raise 23514
-- CHECK violation trước khi UNIQUE kịp fire → test setup fail. Đổi `'udup'`
-- (lowercase) để cả 2 INSERT hợp lệ charset; 2nd INSERT trùng (resource_id,
-- variant_code) đúng ý test → raise 23505 unique_violation.
--
-- KHÔNG đổi expected SQLSTATE sang 23514 (sẽ che bug UNIQUE constraint).
-- U3 chỉ PASS khi bắt đúng `unique_violation`.
INSERT INTO public.learning_resource_variants (resource_id, variant_code, language, source_url)
VALUES (v_r6, 'udup', 'vi', 'https://docs.example.local/s2c3l/u3-first');
BEGIN
    INSERT INTO public.learning_resource_variants (resource_id, variant_code, language, source_url)
    VALUES (v_r6, 'udup', 'en', 'https://docs.example.local/s2c3l/u3-second');
    PERFORM pg_temp.fail('U3', 'BUG: variant_code dup trong cùng resource INSERT thành công');
EXCEPTION
    WHEN unique_violation THEN PERFORM pg_temp.pass('U3', 'variant_code dup rejected (23505)');
    WHEN OTHERS THEN PERFORM pg_temp.fail('U3', format('SQLSTATE=%s: %s', SQLSTATE, SQLERRM));
END;

-- U4 — DELETE resource → variants cascade delete
INSERT INTO public.learning_resources (code, title, created_by)
VALUES ('s2c3l-cascade', 'U4 cascade parent', v_admin_a) RETURNING id INTO v_rtmp;
INSERT INTO public.learning_resource_variants (resource_id, variant_code, language, source_url) VALUES
    (v_rtmp, 'ca', 'vi', 'https://docs.example.local/s2c3l/u4-a'),
    (v_rtmp, 'cb', 'en', 'https://docs.example.local/s2c3l/u4-b');

SELECT COUNT(*) INTO v_count FROM public.learning_resource_variants WHERE resource_id=v_rtmp;
IF v_count != 2 THEN
    PERFORM pg_temp.fail('U4', format('pre-delete expected 2 variants, got %s', v_count));
ELSE
    DELETE FROM public.learning_resources WHERE id=v_rtmp;
    SELECT COUNT(*) INTO v_count FROM public.learning_resource_variants WHERE resource_id=v_rtmp;
    IF v_count = 0 THEN
        PERFORM pg_temp.pass('U4', 'variants cascade deleted');
    ELSE
        PERFORM pg_temp.fail('U4', format('post-delete expected 0, got %s', v_count));
    END IF;
END IF;

-- ============================================================================
-- H1 — Teacher SELECT R4 (archived) → 0 row  [RLS]
-- ============================================================================
SET LOCAL role authenticated;
PERFORM set_config('request.jwt.claim.sub', v_teacher_a::text, TRUE);
SELECT COUNT(*) INTO v_count FROM public.learning_resources WHERE id=v_r4;
RESET role;
IF v_count = 0 THEN PERFORM pg_temp.pass('H1', 'teacher cannot see archived R4');
ELSE PERFORM pg_temp.fail('H1', format('expected 0, got %s', v_count)); END IF;

-- ============================================================================
-- H2 — Teacher SELECT variants of R4 → 0 row  [RLS]
-- ============================================================================
SET LOCAL role authenticated;
PERFORM set_config('request.jwt.claim.sub', v_teacher_a::text, TRUE);
SELECT COUNT(*) INTO v_count FROM public.learning_resource_variants WHERE resource_id=v_r4;
RESET role;
IF v_count = 0 THEN PERFORM pg_temp.pass('H2', 'teacher cannot see variants of archived parent');
ELSE PERFORM pg_temp.fail('H2', format('expected 0, got %s', v_count)); END IF;

-- ============================================================================
-- M1 — Student COUNT learning_resources (toàn hệ, không filter fixture) → 0
--     Chống metadata leak: student KHÔNG được biết số resources trong hệ.
-- ============================================================================
SET LOCAL role authenticated;
PERFORM set_config('request.jwt.claim.sub', v_student_a::text, TRUE);
SELECT COUNT(*) INTO v_count FROM public.learning_resources;
RESET role;
IF v_count = 0 THEN PERFORM pg_temp.pass('M1', 'student count = 0 (no leak)');
ELSE PERFORM pg_temp.fail('M1', format('expected 0, got %s — METADATA LEAK', v_count)); END IF;

-- ============================================================================
-- M2 — Teacher COUNT fixture resources = 5 (active, không rò archived)  [RLS]
-- ============================================================================
SET LOCAL role authenticated;
PERFORM set_config('request.jwt.claim.sub', v_teacher_a::text, TRUE);
SELECT COUNT(*) INTO v_count FROM public.learning_resources WHERE code LIKE 's2c3l-r%';
RESET role;
IF v_count = 5 THEN PERFORM pg_temp.pass('M2', 'teacher count = active only');
ELSE PERFORM pg_temp.fail('M2', format('expected 5, got %s', v_count)); END IF;

-- ============================================================================
-- M3 — Admin COUNT fixture resources = 6 (toàn bộ)  [RLS]
-- ============================================================================
SET LOCAL role authenticated;
PERFORM set_config('request.jwt.claim.sub', v_admin_a::text, TRUE);
SELECT COUNT(*) INTO v_count FROM public.learning_resources WHERE code LIKE 's2c3l-r%';
RESET role;
IF v_count = 6 THEN PERFORM pg_temp.pass('M3', 'admin count = all');
ELSE PERFORM pg_temp.fail('M3', format('expected 6, got %s', v_count)); END IF;

END $outer$;

-- Reset role về postgres cho summary block.
RESET role;
RESET request.jwt.claim.sub;

-- ============================================================================
-- SUMMARY + FAIL-CLOSED
-- Assertion fail ở DO block hoặc ở summary → RAISE EXCEPTION → transaction
-- aborted → ROLLBACK auto. Lệnh ROLLBACK cuối file là no-op sau abort,
-- nhưng vẫn giữ cho rõ intent.
-- ============================================================================
DO $$
DECLARE
    v_total INT; v_pass INT; v_fail INT; v_defer INT;
    v_fail_list TEXT;
    v_expected INT := 33;
    v_missing TEXT;
    v_extra TEXT;
    v_unique_count INT;
BEGIN
    SELECT COUNT(*) INTO v_total FROM _test_results;
    SELECT COUNT(DISTINCT test_id) INTO v_unique_count FROM _test_results;
    SELECT COUNT(*) INTO v_pass FROM _test_results WHERE status='PASS';
    SELECT COUNT(*) INTO v_fail FROM _test_results WHERE status='FAIL';
    SELECT COUNT(*) INTO v_defer FROM _test_results WHERE status='DEFERRED';

    SELECT string_agg(test_id || ': ' || COALESCE(note, '(no note)'), E'\n') INTO v_fail_list
    FROM _test_results WHERE status != 'PASS';

    WITH expected(id) AS (
        VALUES ('A1'),('A2'),('A3'),('A4'),
               ('T1'),('T2'),('T3'),('T4'),('T5'),
               ('S1'),('S2'),('S3'),
               ('X1'),('X2'),('X3'),
               ('W1'),('W2'),('W3'),('W4'),('W5'),('W6'),
               ('V1'),('V2'),('V3'),
               ('U1'),('U2'),('U3'),('U4'),
               ('H1'),('H2'),
               ('M1'),('M2'),('M3')
    )
    SELECT string_agg(e.id, ',') INTO v_missing
    FROM expected e LEFT JOIN _test_results r ON r.test_id = e.id
    WHERE r.test_id IS NULL;

    WITH expected(id) AS (
        VALUES ('A1'),('A2'),('A3'),('A4'),
               ('T1'),('T2'),('T3'),('T4'),('T5'),
               ('S1'),('S2'),('S3'),
               ('X1'),('X2'),('X3'),
               ('W1'),('W2'),('W3'),('W4'),('W5'),('W6'),
               ('V1'),('V2'),('V3'),
               ('U1'),('U2'),('U3'),('U4'),
               ('H1'),('H2'),
               ('M1'),('M2'),('M3')
    )
    SELECT string_agg(r.test_id, ',') INTO v_extra
    FROM _test_results r LEFT JOIN expected e ON e.id = r.test_id
    WHERE e.id IS NULL;

    RAISE NOTICE '=== S2C3.10 Library Catalog Integration Summary (vòng 4) ===';
    RAISE NOTICE 'TOTAL=% UNIQUE=% PASS=% FAIL=% DEFERRED=%',
        v_total, v_unique_count, v_pass, v_fail, v_defer;
    IF v_missing IS NOT NULL THEN RAISE NOTICE 'Missing: %', v_missing; END IF;
    IF v_extra   IS NOT NULL THEN RAISE NOTICE 'Extra (ngoài whitelist): %', v_extra; END IF;
    IF v_fail > 0 OR v_defer > 0 THEN RAISE NOTICE 'Non-PASS:\n%', v_fail_list; END IF;

    -- Fail-closed hardening (S2C3.5 pattern): fail trên MỌI deviation.
    IF v_total != v_expected
       OR v_unique_count != v_expected
       OR v_fail > 0
       OR v_defer > 0
       OR v_missing IS NOT NULL
       OR v_extra IS NOT NULL THEN
        RAISE EXCEPTION 'Integration test did not fully PASS (total=%, unique=%, expected=%, fail=%, defer=%, missing=%, extra=%). Non-PASS: %',
            v_total, v_unique_count, v_expected, v_fail, v_defer,
            COALESCE(v_missing, 'none'), COALESCE(v_extra, 'none'),
            COALESCE(v_fail_list, 'none');
    END IF;
END $$;

-- ============================================================================
-- POST-ROLLBACK HINT
-- ============================================================================
DO $$
DECLARE r RECORD;
BEGIN
    RAISE NOTICE '=== Fixture pre-counts snapshot (compare manual sau ROLLBACK) ===';
    FOR r IN SELECT tbl, cnt FROM _pre_counts LOOP
        RAISE NOTICE '  % pre_cnt=%', r.tbl, r.cnt;
    END LOOP;
END $$;

ROLLBACK;
